import * as THREE from 'three';
import bridgeSpec from '../config/mega/bridge-plank-spec.json';
import pondSpec from '../config/mega/pond-organic-contour.json';
import { assetUrl } from './WebGLPreflight';

export const ORGANIC_POND_WATER_Y: number = pondSpec.waterLevelY;
export const ORGANIC_POND_REED_ANCHORS: [number, number][] = pondSpec.reedClusterAnchorsXZ as [number, number][];
export const ORGANIC_POND_STONE_ANCHORS: [number, number][] = pondSpec.riverStoneAnchorsXZ as [number, number][];
export const BRIDGE_SPEC = bridgeSpec;

// Smooth the 18-point asymmetric polygon using a closed CatmullRom spline for organic shoreline curves
const rawPts3 = (pondSpec.polygonXZ as [number, number][]).map(([x, z]) => new THREE.Vector3(x, 0, z));
const pondCurve = new THREE.CatmullRomCurve3(rawPts3, true, 'centripetal', 0.45);
export const ORGANIC_POND_POINTS: [number, number][] = pondCurve
  .getPoints(48)
  .slice(0, 48)
  .map((v) => [v.x, v.z]);

// Precompute centroid & AABB for fast early-out
let cSumX = 0;
let cSumZ = 0;
let minPX = Infinity;
let maxPX = -Infinity;
let minPZ = Infinity;
let maxPZ = -Infinity;
for (const [px, pz] of ORGANIC_POND_POINTS) {
  cSumX += px;
  cSumZ += pz;
  if (px < minPX) minPX = px;
  if (px > maxPX) maxPX = px;
  if (pz < minPZ) minPZ = pz;
  if (pz > maxPZ) maxPZ = pz;
}
export const ORGANIC_POND_CENTROID = new THREE.Vector2(
  cSumX / ORGANIC_POND_POINTS.length,
  cSumZ / ORGANIC_POND_POINTS.length,
);

/**
 * Ray-casting point-in-polygon check against the smooth organic pond contour.
 */
export function isPointInOrganicPond(x: number, z: number): boolean {
  if (x < minPX || x > maxPX || z < minPZ || z > maxPZ) return false;
  let inside = false;
  const pts = ORGANIC_POND_POINTS;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Signed distance to the organic pond shoreline:
 *  < 0 inside water, 0 on shoreline, > 0 outside pond.
 */
export function signedDistToOrganicPond(x: number, z: number): number {
  // Fast AABB early-out for distant terrain vertices
  if (x < minPX - 4 || x > maxPX + 4 || z < minPZ - 4 || z > maxPZ + 4) {
    return Math.hypot(
      Math.max(minPX - x, 0, x - maxPX),
      Math.max(minPZ - z, 0, z - maxPZ),
    );
  }
  const pts = ORGANIC_POND_POINTS;
  let minSq = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j][0];
    const az = pts[j][1];
    const bx = pts[i][0];
    const bz = pts[i][1];
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / lenSq)) : 0;
    const dx = x - (ax + abx * t);
    const dz = z - (az + abz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  const dist = Math.sqrt(minSq);
  return isPointInOrganicPond(x, z) ? -dist : dist;
}

// Bridge vector precomputation
const bStartX = bridgeSpec.startXZ[0];
const bStartZ = bridgeSpec.startXZ[1];
const bEndX = bridgeSpec.endXZ[0];
const bEndZ = bridgeSpec.endXZ[1];
const bDx = bEndX - bStartX;
const bDz = bEndZ - bStartZ;
const bLen = Math.hypot(bDx, bDz);
const bDirX = bDx / bLen;
const bDirZ = bDz / bLen;
// Right-hand perpendicular vector in XZ
const bPerpX = -bDirZ;
const bPerpZ = bDirX;

export interface BridgeProjection {
  t: number;
  lateral: number;
  surfaceY: number;
  onBridge: boolean;
}

export function getBridgeDeckY(t: number, baseY: number): number {
  const clampedT = THREE.MathUtils.clamp(t, 0, 1);
  return baseY + Math.sin(clampedT * Math.PI) * bridgeSpec.archHeightMeters;
}

export function projectOntoWoodenBridge(x: number, z: number, baseDeckY = 0.24): BridgeProjection {
  const rx = x - bStartX;
  const rz = z - bStartZ;
  const along = rx * bDirX + rz * bDirZ;
  const lateral = rx * bPerpX + rz * bPerpZ;
  const t = along / bLen;
  const halfW = bridgeSpec.widthMeters * 0.5;
  const onBridge = t >= -0.04 && t <= 1.04 && Math.abs(lateral) <= halfW + 0.08;
  const surfaceY = getBridgeDeckY(t, baseDeckY);
  return { t, lateral, surfaceY, onBridge };
}

/**
 * Clamps a player's lateral offset inside the wooden bridge handrails while
 * crossing the span (`0.04 < t < 0.96`).
 */
export function clampLateralOnWoodenBridge(
  x: number,
  z: number,
  margin = 0.26,
): { x: number; z: number; clamped: boolean } {
  const rx = x - bStartX;
  const rz = z - bStartZ;
  const along = rx * bDirX + rz * bDirZ;
  const lateral = rx * bPerpX + rz * bPerpZ;
  const t = along / bLen;
  const halfW = bridgeSpec.widthMeters * 0.5;
  if (t > 0.04 && t < 0.96 && Math.abs(lateral) <= halfW + 0.25) {
    const maxLat = Math.max(0.15, halfW - margin);
    const clampedLat = THREE.MathUtils.clamp(lateral, -maxLat, maxLat);
    if (Math.abs(clampedLat - lateral) > 1e-4) {
      return {
        x: bStartX + bDirX * along + bPerpX * clampedLat,
        z: bStartZ + bDirZ * along + bPerpZ * clampedLat,
        clamped: true,
      };
    }
  }
  return { x, z, clamped: false };
}

/**
 * Builds the 26-plank arched wooden empang bridge from `bridge-plank-spec.json`
 * with real weathered plank PBR maps (albedo, normal, roughness), teak support posts
 * anchored into the pond bed, stringer beams, and left/right handrails.
 */
export function buildOrganicWoodenBridge(
  getTerrainHeight: (x: number, z: number) => number,
): { group: THREE.Group; baseDeckY: number } {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();

  const loadTex = (relPath: string, isColor: boolean, rx = 1, ry = 1) => {
    const t = loader.load(assetUrl(relPath));
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    return t;
  };

  const plankAlbedo = loadTex('assets/ultimate/surfaces/08_jembatan_papan_kayu.jpg', true, 1, 1);
  const plankNormal = loadTex('assets/ultimate/pbr/08_jembatan_papan_kayu_normal.jpg', false, 1, 1);
  const plankRough = loadTex('assets/ultimate/pbr/08_jembatan_papan_kayu_roughness.jpg', false, 1, 1);
  const postAlbedo = loadTex('assets/ultimate/surfaces/07_atap_kayu_lisplang_ukir.jpg', true, 1, 2);
  const postNormal = loadTex('assets/ultimate/pbr/07_atap_kayu_lisplang_ukir_normal.jpg', false, 1, 2);
  const postRough = loadTex('assets/ultimate/pbr/07_atap_kayu_lisplang_ukir_roughness.jpg', false, 1, 2);

  const plankMat = new THREE.MeshStandardMaterial({
    map: plankAlbedo,
    normalMap: plankNormal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: plankRough,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.52,
  });

  const postMat = new THREE.MeshStandardMaterial({
    map: postAlbedo,
    normalMap: postNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: postRough,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.48,
  });

  const startY = getTerrainHeight(bStartX, bStartZ);
  const endY = getTerrainHeight(bEndX, bEndZ);
  const baseDeckY = Math.max(0.24, Math.max(startY, endY) + 0.08);
  const yaw = Math.atan2(bDirX, bDirZ);

  // 1. 26 Individual wooden planks with organic jitter & gaps
  const plankCount = bridgeSpec.plankCount;
  const stepLen = bLen / plankCount;
  const plankDepth = Math.max(0.18, stepLen - bridgeSpec.plankGapMeters);
  const plankGeo = new THREE.BoxGeometry(bridgeSpec.widthMeters, 0.075, plankDepth);

  let seed = 199726;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const plankInst = new THREE.InstancedMesh(plankGeo, plankMat, plankCount);
  plankInst.castShadow = true;
  plankInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const px = THREE.MathUtils.lerp(bStartX, bEndX, t);
    const pz = THREE.MathUtils.lerp(bStartZ, bEndZ, t);
    const y = getBridgeDeckY(t, baseDeckY) + (rand() - 0.5) * 2 * bridgeSpec.plankHeightJitter;

    // Arch slope pitch
    const slope = (Math.cos(t * Math.PI) * Math.PI * bridgeSpec.archHeightMeters) / bLen;
    const pitch = -Math.atan(slope);
    const yawJit = (rand() - 0.5) * 2 * bridgeSpec.plankYawJitterRad;

    dummy.position.set(px, y - 0.037, pz);
    dummy.rotation.set(pitch, yaw + yawJit, (rand() - 0.5) * 0.015, 'YXZ');
    dummy.scale.set(0.98 + rand() * 0.04, 1.0, 0.96 + rand() * 0.06);
    dummy.updateMatrix();
    plankInst.setMatrixAt(i, dummy.matrix);

    const v = 0.86 + rand() * 0.24;
    tint.setRGB(v, v * (0.96 + rand() * 0.05), v * 0.92);
    plankInst.setColorAt(i, tint);
  }
  plankInst.instanceMatrix.needsUpdate = true;
  if (plankInst.instanceColor) plankInst.instanceColor.needsUpdate = true;
  group.add(plankInst);

  // 2. Two curved longitudinal wooden stringer beams under the planks
  const halfW = bridgeSpec.widthMeters * 0.5;
  for (const side of [-1, 1]) {
    const beamPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const bx = THREE.MathUtils.lerp(bStartX, bEndX, t) + bPerpX * side * (halfW - 0.18);
      const bz = THREE.MathUtils.lerp(bStartZ, bEndZ, t) + bPerpZ * side * (halfW - 0.18);
      const by = getBridgeDeckY(t, baseDeckY) - 0.11;
      beamPts.push(new THREE.Vector3(bx, by, bz));
    }
    const curve = new THREE.CatmullRomCurve3(beamPts);
    const beam = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.065, 6, false), postMat);
    beam.castShadow = true;
    beam.receiveShadow = true;
    group.add(beam);
  }

  // 3. Support post pairs plunging into pond bed + extending up for handrails (1 InstancedMesh draw call!)
  const pairCount = bridgeSpec.supportPostPairs;
  const railSides: number[] = [];
  if (bridgeSpec.handrailSides.includes('left')) railSides.push(-1);
  if (bridgeSpec.handrailSides.includes('right')) railSides.push(1);

  const railPtsBySide: Record<number, THREE.Vector3[]> = { '-1': [], '1': [] };
  const midRailPtsBySide: Record<number, THREE.Vector3[]> = { '-1': [], '1': [] };
  const postGeo = new THREE.CylinderGeometry(0.055, 0.068, 1.0, 8);
  const postInst = new THREE.InstancedMesh(postGeo, postMat, pairCount * 2);
  postInst.castShadow = true;
  postInst.receiveShadow = true;
  let postIdx = 0;

  for (let p = 0; p < pairCount; p++) {
    const t = p / Math.max(1, pairCount - 1);
    const cx = THREE.MathUtils.lerp(bStartX, bEndX, t);
    const cz = THREE.MathUtils.lerp(bStartZ, bEndZ, t);
    const deckY = getBridgeDeckY(t, baseDeckY);

    for (const side of [-1, 1]) {
      const px = cx + bPerpX * side * (halfW - 0.06);
      const pz = cz + bPerpZ * side * (halfW - 0.06);
      const topY = deckY + (railSides.includes(side) ? bridgeSpec.handrailHeightMeters : 0.12);
      const bottomY = -1.25;
      const postH = topY - bottomY;

      dummy.position.set(px, bottomY + postH * 0.5, pz);
      dummy.rotation.set(0, 0, (rand() - 0.5) * 0.03);
      dummy.scale.set(1, postH, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(postIdx++, dummy.matrix);

      if (railSides.includes(side)) {
        railPtsBySide[side].push(new THREE.Vector3(px, topY - 0.04, pz));
        midRailPtsBySide[side].push(new THREE.Vector3(px, deckY + bridgeSpec.handrailHeightMeters * 0.52, pz));
      }
    }
  }
  postInst.instanceMatrix.needsUpdate = true;
  group.add(postInst);

  // 4. Curved wooden/bamboo handrails on left & right sides
  for (const side of railSides) {
    const topCurve = new THREE.CatmullRomCurve3(railPtsBySide[side]);
    const topRail = new THREE.Mesh(new THREE.TubeGeometry(topCurve, 24, 0.038, 7, false), postMat);
    topRail.castShadow = true;
    group.add(topRail);

    const midCurve = new THREE.CatmullRomCurve3(midRailPtsBySide[side]);
    const midRail = new THREE.Mesh(new THREE.TubeGeometry(midCurve, 24, 0.024, 6, false), postMat);
    midRail.castShadow = true;
    group.add(midRail);
  }

  return { group, baseDeckY };
}
