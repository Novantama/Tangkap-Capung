import * as THREE from 'three';

interface RawMixamoTrack {
  n: string;
  t: number[];
  v: number[];
}

interface RawMixamoClip {
  name: string;
  duration: number;
  tracks: RawMixamoTrack[];
}

function normalizeBoneName(raw: string): string {
  return raw
    .replace(/^.*mixamorig:?/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

export interface RetargetedClipMap {
  [key: string]: THREE.AnimationClip;
}

/**
 * Loads Mixamo skeletal animation JSON clips (`public/models/animations/*.json`)
 * and retargets them onto `child.glb`'s exact bone hierarchy.
 *
 * Key guarantees:
 *  - Normalizes bone names (`mixamorigHips` <-> `mixamorig:Hips` <-> `Hips`)
 *  - Strips horizontal X/Z root motion drift from `Hips.position`
 *  - Scales vertical Y hip delta relative to the model's rest-pose hip height
 *    so crouch/sneak lowers cleanly without sinking through the floor or exploding!
 */
export async function loadAndRetargetMixamoClips(
  model: THREE.Object3D,
  clipUrls: Record<string, string>,
): Promise<RetargetedClipMap> {
  // Collect bone objects by normalized name
  const boneByKey = new Map<string, THREE.Object3D>();
  model.traverse((obj) => {
    const key = normalizeBoneName(obj.name);
    if (!key) return;
    if ((obj as THREE.Bone).isBone || obj.name.toLowerCase().includes('mixamorig')) {
      if (!boneByKey.has(key)) {
        boneByKey.set(key, obj);
      }
    }
  });

  // Compute rest-pose Hips local position & height
  const hipsBone = boneByKey.get('hips');
  const hipsRestPos = hipsBone ? hipsBone.position.clone() : new THREE.Vector3(0, 0.72, 0);

  // Measure source hip baseline from idle.json if present so vertical crouch offset scales accurately
  const entries = await Promise.all(
    Object.entries(clipUrls).map(async ([stateName, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const json = (await res.json()) as RawMixamoClip;
        return { stateName, json };
      } catch {
        return null;
      }
    }),
  );

  // Estimate raw idle hip Y average (usually ~0.95m on standard Mixamo adult rig vs ~0 or delta)
  let rawIdleHipY = 0;
  let hasIdleSample = false;
  const idleEntry = entries.find((e) => e?.stateName === 'idle');
  if (idleEntry) {
    const hipPosTrack = idleEntry.json.tracks.find((tr) => {
      const dotIdx = tr.n.lastIndexOf('.');
      const b = normalizeBoneName(dotIdx >= 0 ? tr.n.slice(0, dotIdx) : tr.n);
      const p = dotIdx >= 0 ? tr.n.slice(dotIdx + 1) : '';
      return b === 'hips' && p === 'position';
    });
    if (hipPosTrack && hipPosTrack.v.length >= 3) {
      rawIdleHipY = hipPosTrack.v[1];
      hasIdleSample = true;
    }
  }

  // Scale factor for hip Y movement when raw JSON tracks encode meter offsets vs absolute height.
  // Works seamlessly for both meter-unit rigs (hips ~0.72) and Mixamo centimeter-unit rigs (hips ~83.2).
  const rawIsOffset = !hasIdleSample || Math.abs(rawIdleHipY) < 0.35;
  const hipScale = rawIsOffset
    ? Math.max(0.05, hipsRestPos.y / 0.95)
    : hipsRestPos.y / Math.max(0.1, rawIdleHipY);

  const result: RetargetedClipMap = {};

  for (const entry of entries) {
    if (!entry) continue;
    const { stateName, json } = entry;
    const tracks: THREE.KeyframeTrack[] = [];

    for (const raw of json.tracks) {
      const dotIdx = raw.n.lastIndexOf('.');
      if (dotIdx < 0) continue;
      const rawBone = raw.n.slice(0, dotIdx);
      const prop = raw.n.slice(dotIdx + 1);
      const normKey = normalizeBoneName(rawBone);
      const targetBone = boneByKey.get(normKey);
      if (!targetBone) continue;

      if (prop === 'quaternion' && raw.v.length === raw.t.length * 4) {
        tracks.push(
          new THREE.QuaternionKeyframeTrack(
            `${targetBone.name}.quaternion`,
            raw.t,
            raw.v,
          ),
        );
      } else if (prop === 'position' && normKey === 'hips' && raw.v.length === raw.t.length * 3) {
        // Strip horizontal XZ drift and anchor around model's real rest-pose Hips position
        const vOut = new Float32Array(raw.v.length);
        const firstY = raw.v[1];
        for (let i = 0; i < raw.t.length; i++) {
          const i3 = i * 3;
          vOut[i3] = hipsRestPos.x;
          const rawY = raw.v[i3 + 1];
          let yVal: number;
          if (rawIsOffset) {
            // Wali-00 clips encode relative offset from standing pose (e.g. sneak = -0.19)
            yVal = hipsRestPos.y + rawY * hipScale;
          } else {
            yVal = hipsRestPos.y + (rawY - (hasIdleSample ? rawIdleHipY : firstY)) * hipScale;
          }
          // Safety clamp so character never sinks underground or flies up
          vOut[i3 + 1] = THREE.MathUtils.clamp(yVal, hipsRestPos.y * 0.45, hipsRestPos.y * 1.18);
          vOut[i3 + 2] = hipsRestPos.z;
        }
        tracks.push(
          new THREE.VectorKeyframeTrack(`${targetBone.name}.position`, raw.t, vOut),
        );
      }
    }

    if (tracks.length > 0) {
      const clip = new THREE.AnimationClip(stateName, json.duration, tracks);
      result[stateName] = clip;
    }
  }

  return result;
}
