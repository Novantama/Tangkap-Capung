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

  // Compute rest-pose Hips local position & quaternion (crucial for Blender glTF Armature +90°X / Hips -90°X!)
  const hipsBone = boneByKey.get('hips');
  const hipsRestPos = hipsBone ? hipsBone.position.clone() : new THREE.Vector3(0, 0.72, 0);
  const hipsRestQuat = hipsBone ? hipsBone.quaternion.clone() : new THREE.Quaternion();
  const zIsVertical = Math.abs(hipsRestPos.z) > Math.abs(hipsRestPos.y);
  const restVertical = zIsVertical ? hipsRestPos.z : hipsRestPos.y;
  const verticalSign = restVertical >= 0 ? 1 : -1;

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

  const rawIsOffset = !hasIdleSample || Math.abs(rawIdleHipY) < 0.35;
  const absRest = Math.abs(restVertical);
  const hipScale = rawIsOffset
    ? Math.max(0.05, absRest / 0.95)
    : absRest / Math.max(0.1, rawIdleHipY);

  const tmpAnimQ = new THREE.Quaternion();
  const tmpOutQ = new THREE.Quaternion();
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
        if (normKey === 'hips') {
          // Pre-multiply by Blender glTF Hips rest quaternion (-90° X) so boy stands 100% UPRIGHT!
          const qOut = new Float32Array(raw.v.length);
          for (let i = 0; i < raw.t.length; i++) {
            const i4 = i * 4;
            tmpAnimQ.set(raw.v[i4], raw.v[i4 + 1], raw.v[i4 + 2], raw.v[i4 + 3]);
            tmpOutQ.multiplyQuaternions(hipsRestQuat, tmpAnimQ);
            qOut[i4] = tmpOutQ.x;
            qOut[i4 + 1] = tmpOutQ.y;
            qOut[i4 + 2] = tmpOutQ.z;
            qOut[i4 + 3] = tmpOutQ.w;
          }
          tracks.push(
            new THREE.QuaternionKeyframeTrack(`${targetBone.name}.quaternion`, raw.t, qOut),
          );
        } else {
          tracks.push(
            new THREE.QuaternionKeyframeTrack(`${targetBone.name}.quaternion`, raw.t, raw.v),
          );
        }
      } else if (prop === 'position' && normKey === 'hips' && raw.v.length === raw.t.length * 3) {
        const vOut = new Float32Array(raw.v.length);
        const firstY = raw.v[1];
        for (let i = 0; i < raw.t.length; i++) {
          const i3 = i * 3;
          const rawY = raw.v[i3 + 1];
          const delta = rawIsOffset
            ? rawY * hipScale
            : (rawY - (hasIdleSample ? rawIdleHipY : firstY)) * hipScale;
          const vert = THREE.MathUtils.clamp(
            absRest + delta,
            absRest * 0.48,
            absRest * 1.15,
          ) * verticalSign;

          if (zIsVertical) {
            vOut[i3] = hipsRestPos.x;
            vOut[i3 + 1] = hipsRestPos.y;
            vOut[i3 + 2] = vert;
          } else {
            vOut[i3] = hipsRestPos.x;
            vOut[i3 + 1] = vert;
            vOut[i3 + 2] = hipsRestPos.z;
          }
        }
        tracks.push(
          new THREE.VectorKeyframeTrack(`${targetBone.name}.position`, raw.t, vOut),
        );
      }
    }

    if (tracks.length > 0) {
      result[stateName] = new THREE.AnimationClip(stateName, json.duration, tracks);
    }
  }

  return result;
}
