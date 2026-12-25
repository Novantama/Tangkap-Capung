import * as THREE from 'three';
import { loadCutoutBotanicalTexture, loadHyperPBRTexture } from './NanoBananaTextures';
import { assetUrl } from './WebGLPreflight';

export interface TropicalTreesHandle {
  group: THREE.Group;
  updateWind: (elapsedTime: number, windActive: boolean) => void;
}

interface WindUniforms {
  uTime: { value: number };
  uWind: { value: number };
}

function attachFrondWindShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: WindUniforms,
  cacheKey: string,
  amp = 0.08,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWind;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float tipWeight = clamp(position.z * 0.42, 0.0, 1.0);
         tipWeight *= tipWeight;
         vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           instOrigin = instanceMatrix * instOrigin;
         #endif
         float phase = uTime * (1.7 + uWind * 1.6) + instOrigin.x * 0.55 + instOrigin.z * 0.45;
         float gust = (1.0 + uWind * 1.4) * ${amp.toFixed(4)};
         transformed.y += sin(phase) * gust * tipWeight;
         transformed.x += cos(phase * 0.78) * gust * 0.55 * tipWeight;`,
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

function mergeGeometriesWithColors(parts: { geo: THREE.BufferGeometry; color: THREE.Color }[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const p of parts) {
    const pos = p.geo.attributes.position;
    totalVerts += pos.count;
    totalIndices += p.geo.index ? p.geo.index.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const p of parts) {
    const pos = p.geo.attributes.position as THREE.BufferAttribute;
    if (!p.geo.attributes.normal) p.geo.computeVertexNormals();
    const nrm = p.geo.attributes.normal as THREE.BufferAttribute;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const o = (vOffset + i) * 3;
      positions[o] = pos.getX(i);
      positions[o + 1] = pos.getY(i);
      positions[o + 2] = pos.getZ(i);
      normals[o] = nrm.getX(i);
      normals[o + 1] = nrm.getY(i);
      normals[o + 2] = nrm.getZ(i);
      colors[o] = p.color.r;
      colors[o + 1] = p.color.g;
      colors[o + 2] = p.color.b;
    }

    if (p.geo.index) {
      const idx = p.geo.index;
      for (let i = 0; i < idx.count; i++) {
        indices[iOffset + i] = idx.getX(i) + vOffset;
      }
      iOffset += idx.count;
    } else {
      for (let i = 0; i < count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += count;
    }
    vOffset += count;
    p.geo.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  return out;
}

/**
 * Generates a high-resolution procedural pinnate coconut palm frond texture (RGBA + Sobel normal)
 * with a central woody rachis and 38 pairs of individual tapering tropical leaflets.
 */
function createPinnatePalmFrondMaps(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;

  // Draw 42 pairs of lush tapering pinnate leaflets from base (y=size) to tip (y=12)
  const pairs = 42;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1); // 0 = near crown base, 1 = frond tip
    const baseY = size * (0.94 - t * 0.89);
    const envelope = Math.sin(Math.pow(t, 0.70) * Math.PI * 0.96);
    const maxLen = (0.16 + 0.34 * envelope) * size;
    const sweepUp = (0.045 + 0.068 * t) * size;
    const width = (6.4 - t * 2.2) * (0.88 + 0.28 * envelope);

    for (const side of [-1, 1]) {
      const jitter = Math.sin(i * 3.7 + side * 1.9) * 0.08;
      const len = maxLen * (0.92 + jitter);
      const endX = cx + side * len;
      const endY = baseY - sweepUp * (0.85 + jitter);
      const ctrlX = cx + side * len * 0.56;
      const ctrlY = baseY - sweepUp * 0.72;

      const grad = ctx.createLinearGradient(cx, baseY, endX, endY);
      const shade = 0.86 + Math.sin(i * 2.1 + side) * 0.14;
      grad.addColorStop(0, `rgb(${Math.round(52 * shade)}, ${Math.round(98 * shade)}, ${Math.round(28 * shade)})`);
      grad.addColorStop(0.55, `rgb(${Math.round(68 * shade)}, ${Math.round(126 * shade)}, ${Math.round(34 * shade)})`);
      grad.addColorStop(1, `rgb(${Math.round(108 * shade)}, ${Math.round(146 * shade)}, ${Math.round(44 * shade)})`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx + side * 2, baseY - width * 0.55);
      ctx.quadraticCurveTo(ctrlX, ctrlY - width * 0.5, endX, endY);
      ctx.quadraticCurveTo(ctrlX, ctrlY + width * 0.65, cx + side * 2, baseY + width * 0.55);
      ctx.closePath();
      ctx.fill();

      // Subtle bright midvein on each leaflet
      ctx.strokeStyle = 'rgba(165, 198, 76, 0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + side * 2, baseY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
      ctx.stroke();
    }
  }

  // Central woody golden-olive rachis (pelepah utama)
  const rachisGrad = ctx.createLinearGradient(0, size, 0, 14);
  rachisGrad.addColorStop(0, '#6e642e');
  rachisGrad.addColorStop(0.5, '#7c8b34');
  rachisGrad.addColorStop(1, '#98ad42');
  ctx.fillStyle = rachisGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 7, size);
  ctx.lineTo(cx + 7, size);
  ctx.lineTo(cx + 1.5, 16);
  ctx.lineTo(cx - 1.5, 16);
  ctx.closePath();
  ctx.fill();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // Synthesize matching Sobel normal map from frond luminance
  const src = ctx.getImageData(0, 0, size, size).data;
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nd = nImg.data;
  const lum = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    const a = src[o + 3] / 255;
    lum[i] = ((src[o] * 0.3 + src[o + 1] * 0.59 + src[o + 2] * 0.11) / 255) * a;
  }
  const at = (x: number, y: number) => lum[Math.max(0, Math.min(size - 1, y)) * size + Math.max(0, Math.min(size - 1, x))];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.4;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.4;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      nd[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nd[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nd[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nd[o + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;

  return { map, normalMap };
}

/**
 * Curved, segmented 3D banana pseudostem (unit height 1.0, origin at base).
 */
function createBananaStemGeo(): THREE.BufferGeometry {
  const radSegs = 9;
  const hSegs = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const baseCol = new THREE.Color(0x52452b);
  const midCol = new THREE.Color(0x5f7432);
  const topCol = new THREE.Color(0x7d9e3c);
  const tmpCol = new THREE.Color();

  for (let iy = 0; iy <= hSegs; iy++) {
    const t = iy / hSegs;
    const y = t;
    const curveX = Math.sin(t * Math.PI * 0.55) * 0.055;
    const baseFlare = Math.pow(1 - t, 3.0) * 0.055;
    const sheathRing = Math.sin(t * Math.PI * 10) * 0.006;
    const r = 0.105 * (1 - t * 0.34) + baseFlare + sheathRing;

    if (t < 0.45) {
      tmpCol.copy(baseCol).lerp(midCol, t / 0.45);
    } else {
      tmpCol.copy(midCol).lerp(topCol, (t - 0.45) / 0.55);
    }

    for (let ix = 0; ix <= radSegs; ix++) {
      const u = ix / radSegs;
      const ang = u * Math.PI * 2;
      positions.push(curveX + Math.cos(ang) * r, y, Math.sin(ang) * r);
      uvs.push(u, t * 2.5);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  const stride = radSegs + 1;
  for (let iy = 0; iy < hSegs; iy++) {
    for (let ix = 0; ix < radSegs; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3D arched, V-folded banana frond mesh extending along +Z from petiole origin (0,0,0).
 */
function createBananaFrondGeo(): THREE.BufferGeometry {
  const segLen = 9;
  const segWid = 4;
  const length = 1.85;
  const width = 0.68;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segLen; iz++) {
    const v = iz / segLen;
    const z = v * length;
    const archY = Math.sin(v * Math.PI * 0.78) * 0.46 - Math.pow(v, 2.35) * 0.48;
    const env = Math.sin(Math.pow(v, 0.72) * Math.PI);

    for (let ix = 0; ix <= segWid; ix++) {
      const uNorm = ix / segWid;
      const u = uNorm * 2 - 1; // -1 .. +1
      const x = u * (width * 0.5);
      // Realistic 3D V-trough midrib + gentle downward edge curl
      const vFold = Math.abs(u) * 0.08 * env - u * u * 0.055 * env;
      positions.push(x, archY + vFold, z);
      uvs.push(uNorm, v);
    }
  }

  const stride = segWid + 1;
  for (let iz = 0; iz < segLen; iz++) {
    for (let ix = 0; ix < segWid; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = (iz + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3D hanging banana bunch (tandan pisang) + maroon teardrop jantung pisang.
 */
function createBananaBunchGeo(): THREE.BufferGeometry {
  const parts: { geo: THREE.BufferGeometry; color: THREE.Color }[] = [];
  const stalkCol = new THREE.Color(0x4b5c24);
  const fruitCol = new THREE.Color(0x699a28);
  const fruitTipCol = new THREE.Color(0x88b332);
  const jantungCol = new THREE.Color(0x6b1a2e);

  const stalk = new THREE.CylinderGeometry(0.022, 0.015, 0.62, 6);
  stalk.translate(0, -0.31, 0.16);
  parts.push({ geo: stalk, color: stalkCol });

  // 4 tiered hands of green bananas
  for (let tier = 0; tier < 4; tier++) {
    const ty = -0.14 - tier * 0.095;
    const count = 6;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + tier * 0.45;
      const finger = new THREE.SphereGeometry(0.026, 6, 5);
      finger.scale(0.85, 2.35, 0.85);
      finger.rotateZ(0.45);
      finger.rotateY(ang);
      finger.translate(Math.cos(ang) * 0.075, ty, 0.16 + Math.sin(ang) * 0.075);
      parts.push({ geo: finger, color: tier % 2 === 0 ? fruitCol : fruitTipCol });
    }
  }

  // Deep maroon jantung pisang (banana flower bud)
  const jantung = new THREE.ConeGeometry(0.062, 0.22, 8);
  jantung.rotateX(Math.PI);
  jantung.translate(0, -0.68, 0.16);
  parts.push({ geo: jantung, color: jantungCol });

  return mergeGeometriesWithColors(parts);
}

/**
 * Curved, ringed 3D Indonesian coconut palm trunk (height 9.6m, natural graceful curve).
 */
function createPalmTrunkGeo(): { geo: THREE.BufferGeometry; crownTop: THREE.Vector3; crownTiltZ: number } {
  const height = 9.6;
  const radSegs = 10;
  const hSegs = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const baseCol = new THREE.Color(0x584c3e);
  const midCol = new THREE.Color(0x8a7d6c);
  const crownCol = new THREE.Color(0x52402b);
  const tmpCol = new THREE.Color();

  const curveAt = (t: number) => Math.sin(t * Math.PI * 0.72) * 1.05 + t * t * 0.55;

  for (let iy = 0; iy <= hSegs; iy++) {
    const t = iy / hSegs;
    const y = t * height;
    const cx = curveAt(t);
    const flare = Math.pow(1 - t, 4.0) * 0.16;
    const ringBump = Math.pow(0.5 + 0.5 * Math.sin(t * 46 * Math.PI), 2.0) * 0.018;
    const r = THREE.MathUtils.lerp(0.22, 0.125, t) + flare + ringBump;

    if (t < 0.75) {
      tmpCol.copy(baseCol).lerp(midCol, t / 0.75);
    } else {
      tmpCol.copy(midCol).lerp(crownCol, (t - 0.75) / 0.25);
    }
    // Slight ring shadowing in vertex colors
    const ringShade = 0.88 + 0.16 * (0.5 + 0.5 * Math.sin(t * 46 * Math.PI));
    tmpCol.multiplyScalar(ringShade);

    for (let ix = 0; ix <= radSegs; ix++) {
      const u = ix / radSegs;
      const ang = u * Math.PI * 2;
      positions.push(cx + Math.cos(ang) * r, y, Math.sin(ang) * r);
      uvs.push(u * 1.5, t * 7.0);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  const stride = radSegs + 1;
  for (let iy = 0; iy < hSegs; iy++) {
    for (let ix = 0; ix < radSegs; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const crownTop = new THREE.Vector3(curveAt(1.0), height - 0.1, 0);
  const dx = curveAt(1.0) - curveAt(0.92);
  const dy = 0.08 * height;
  const crownTiltZ = -Math.atan2(dx, dy) * 0.45;
  return { geo, crownTop, crownTiltZ };
}

/**
 * 3D arched pinnate coconut frond mesh extending along +Z from crown origin (0,0,0).
 */
function createPalmFrondGeo(): THREE.BufferGeometry {
  const segLen = 10;
  const segWid = 4;
  const length = 3.75;
  const width = 1.68;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segLen; iz++) {
    const v = iz / segLen;
    const z = v * length;
    const archY = Math.sin(v * Math.PI * 0.74) * 0.78 - Math.pow(v, 2.25) * 1.05;
    const env = Math.sin(Math.pow(v, 0.7) * Math.PI);

    for (let ix = 0; ix <= segWid; ix++) {
      const uNorm = ix / segWid;
      const u = uNorm * 2 - 1;
      const x = u * (width * 0.5);
      // Inverted-V downward tent fold typical of coconut palm leaflets
      const tentDrop = -Math.abs(u) * 0.16 * env;
      positions.push(x, archY + tentDrop, z);
      uvs.push(uNorm, v);
    }
  }

  const stride = segWid + 1;
  for (let iz = 0; iz < segLen; iz++) {
    for (let ix = 0; ix < segWid; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = (iz + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3D cluster of 6 glossy green-gold coconuts + fibrous crown heart.
 */
function createCoconutClusterGeo(): THREE.BufferGeometry {
  const parts: { geo: THREE.BufferGeometry; color: THREE.Color }[] = [];
  const heart = new THREE.SphereGeometry(0.22, 8, 6);
  heart.scale(1, 1.3, 1);
  parts.push({ geo: heart, color: new THREE.Color(0x5c4328) });

  const nutCols = [
    new THREE.Color(0x4b7d26),
    new THREE.Color(0x638e2b),
    new THREE.Color(0x7c9630),
  ];

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.25;
    const nut = new THREE.SphereGeometry(0.135, 8, 6);
    nut.scale(0.92, 1.18, 0.92);
    nut.translate(Math.cos(ang) * 0.24, -0.22 - (i % 2) * 0.08, Math.sin(ang) * 0.24);
    parts.push({ geo: nut, color: nutCols[i % nutCols.length] });
  }
  return mergeGeometriesWithColors(parts);
}

export const BANANA_CLUMP_SPOTS: [number, number, number][] = [
  [30.2, -5.5, 1.12],
  [30.5, 1.5, 1.08],
  [30.2, 8.8, 1.14],
  [29.6, 15.8, 1.04],
  [14.2, 16.5, 1.02],
  [11.5, 22.8, 1.00],
  [-9.2, 23.2, 1.06],
  [-25.8, 17.2, 1.04],
  [-28.8, 2.5, 1.08],
  [-28.6, -7.8, 1.02],
  [13.8, -21.2, 0.98],
  [-13.5, -24.5, 1.02],
];

/**
 * Builds true volumetric 3D Indonesian Banana Groves & 3D Coconut Palms
 * using heavily instanced meshes (6 total draw calls across the entire kampung!).
 */
export function buildTropicalTrees3D(
  getTerrainHeight: (x: number, z: number) => number,
): TropicalTreesHandle {
  const group = new THREE.Group();
  const windUniforms: WindUniforms = {
    uTime: { value: 0 },
    uWind: { value: 0 },
  };

  // Shared bark PBR maps for banana pseudostems & coconut palm trunks
  const barkPbr = loadHyperPBRTexture(assetUrl('assets/jackfruit-bark.jpg'), {
    repeatX: 1,
    repeatY: 3,
    normalStrength: 2.2,
    baseRoughness: 0.86,
    roughnessVariance: 0.22,
  });

  // =========================================================================
  // 1. TRUE 3D BANANA GROVES (Rumpun Pisang 3D — framing Kebun Timur & Kampung!)
  // =========================================================================
  const bananaSpots = BANANA_CLUMP_SPOTS;

  const stemGeo = createBananaStemGeo();
  const stemMat = new THREE.MeshStandardMaterial({
    map: barkPbr.map,
    normalMap: barkPbr.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });

  const bananaLeafTex = loadCutoutBotanicalTexture(assetUrl('assets/banana-leaf.jpg'), 18, 2.4);
  const bFrondGeo = createBananaFrondGeo();
  const bFrondMat = new THREE.MeshStandardMaterial({
    map: bananaLeafTex.map,
    normalMap: bananaLeafTex.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    alphaTest: 0.34,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.50,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
  attachFrondWindShader(bFrondMat, windUniforms, 'banana-frond-3d-wind-v1', 0.085);

  const bunchGeo = createBananaBunchGeo();
  const bunchMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.02,
    envMapIntensity: 0.5,
  });

  // Deterministic PRNG for organic variation
  let seed = 199708;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  interface StemTransform {
    pos: THREE.Vector3;
    rot: THREE.Euler;
    scale: THREE.Vector3;
    crownWorld: THREE.Vector3;
    frondCount: number;
    frondScale: number;
    hasBunch: boolean;
  }
  const stemList: StemTransform[] = [];
  let totalBananaFronds = 0;
  let totalBunches = 0;

  for (const [cx, cz, clumpSc] of bananaSpots) {
    const gy = getTerrainHeight(cx, cz);
    const stemSpecs = [
      { ox: 0, oz: 0, h: 2.25 * clumpSc, r: 1.05 * clumpSc, fronds: 8, fSc: 1.02 * clumpSc, lean: 0.08, bunch: true },
      { ox: 0.48, oz: 0.32, h: 1.55 * clumpSc, r: 0.82 * clumpSc, fronds: 6, fSc: 0.80 * clumpSc, lean: 0.16, bunch: false },
      { ox: -0.44, oz: 0.28, h: 1.05 * clumpSc, r: 0.68 * clumpSc, fronds: 4, fSc: 0.62 * clumpSc, lean: 0.20, bunch: false },
    ];
    const clumpRot = rand() * Math.PI * 2;
    const cosR = Math.cos(clumpRot);
    const sinR = Math.sin(clumpRot);

    for (const sp of stemSpecs) {
      const wx = cx + sp.ox * cosR - sp.oz * sinR;
      const wz = cz + sp.ox * sinR + sp.oz * cosR;
      const yaw = Math.atan2(wx - cx + (rand() - 0.5) * 0.2, wz - cz + (rand() - 0.5) * 0.2);
      const tiltX = sp.lean * (0.7 + rand() * 0.5);
      const pos = new THREE.Vector3(wx, gy - 0.12, wz);
      const rot = new THREE.Euler(tiltX, yaw, (rand() - 0.5) * 0.08, 'YXZ');
      const scale = new THREE.Vector3(sp.r, sp.h, sp.r);

      const crownLocal = new THREE.Vector3(0.055 * sp.r, sp.h * 0.96, 0);
      crownLocal.applyEuler(rot).add(pos);

      stemList.push({
        pos,
        rot,
        scale,
        crownWorld: crownLocal,
        frondCount: sp.fronds,
        frondScale: sp.fSc,
        hasBunch: sp.bunch,
      });
      totalBananaFronds += sp.fronds;
      if (sp.bunch) totalBunches++;
    }
  }

  const stemInst = new THREE.InstancedMesh(stemGeo, stemMat, stemList.length);
  stemInst.castShadow = true;
  stemInst.receiveShadow = true;

  const bFrondInst = new THREE.InstancedMesh(bFrondGeo, bFrondMat, totalBananaFronds);
  bFrondInst.castShadow = true;
  bFrondInst.receiveShadow = true;

  const bunchInst = new THREE.InstancedMesh(bunchGeo, bunchMat, totalBunches);
  bunchInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const frondColor = new THREE.Color();
  let fIdx = 0;
  let bIdx = 0;

  stemList.forEach((st, si) => {
    dummy.position.copy(st.pos);
    dummy.rotation.copy(st.rot);
    dummy.scale.copy(st.scale);
    dummy.updateMatrix();
    stemInst.setMatrixAt(si, dummy.matrix);

    const baseAng = rand() * Math.PI * 2;
    for (let k = 0; k < st.frondCount; k++) {
      const t = k / Math.max(1, st.frondCount - 1); // 0 = lower older leaf, 1 = upper young leaf
      const yaw = baseAng + k * 2.39996 + (rand() - 0.5) * 0.25;
      const pitch = THREE.MathUtils.lerp(0.28, -0.58, t) + (rand() - 0.5) * 0.14;
      const roll = (rand() - 0.5) * 0.24;
      const sc = st.frondScale * (0.84 + rand() * 0.30) * (1.0 - t * 0.16);

      dummy.position.set(
        st.crownWorld.x,
        st.crownWorld.y - (1 - t) * 0.28,
        st.crownWorld.z,
      );
      dummy.rotation.set(pitch, yaw, roll, 'YXZ');
      dummy.scale.set(sc * (0.9 + rand() * 0.2), sc, sc);
      dummy.updateMatrix();
      bFrondInst.setMatrixAt(fIdx, dummy.matrix);

      // Subtle warm sunlight variation per leaf
      frondColor.setHSL(0.24 + (rand() - 0.5) * 0.035, 0.52 + t * 0.12, 0.44 + t * 0.12);
      bFrondInst.setColorAt(fIdx, frondColor);
      fIdx++;
    }

    if (st.hasBunch) {
      dummy.position.set(st.crownWorld.x, st.crownWorld.y - 0.12, st.crownWorld.z);
      dummy.rotation.set(0, baseAng + 0.8, 0);
      dummy.scale.setScalar(st.frondScale * 0.95);
      dummy.updateMatrix();
      bunchInst.setMatrixAt(bIdx++, dummy.matrix);
    }
  });

  stemInst.instanceMatrix.needsUpdate = true;
  bFrondInst.instanceMatrix.needsUpdate = true;
  if (bFrondInst.instanceColor) bFrondInst.instanceColor.needsUpdate = true;
  bunchInst.instanceMatrix.needsUpdate = true;

  group.add(stemInst, bFrondInst, bunchInst);

  // =========================================================================
  // 2. TRUE 3D COCONUT PALMS (Pohon Kelapa 3D — Kampung skyline!)
  // =========================================================================
  const palmSpots: [number, number, number][] = [
    [-31.5, -31.0, 1.12],
    [-19.5, -34.5, 1.18],
    [-5.5, -36.0, 1.10],
    [9.5, -35.0, 1.20],
    [26.5, -32.0, 1.14],
    [35.5, -18.5, 1.08],
    [36.5, -2.5, 1.16],
    [36.0, 13.5, 1.06],
    [32.0, 26.5, 1.10],
    [16.5, 30.0, 1.04],
    [-12.5, 30.5, 1.08],
    [-34.5, 22.0, 1.14],
    [-36.0, 6.5, 1.10],
    [-36.5, -12.5, 1.18],
    [24.5, -40.0, 1.22],
    [-12.0, -41.5, 1.18],
  ];

  const { geo: palmTrunkGeo, crownTop, crownTiltZ } = createPalmTrunkGeo();
  const palmTrunkMat = new THREE.MeshStandardMaterial({
    map: barkPbr.map,
    normalMap: barkPbr.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });

  const palmFrondMaps = createPinnatePalmFrondMaps();
  const palmFrondGeo = createPalmFrondGeo();
  const palmFrondMat = new THREE.MeshStandardMaterial({
    map: palmFrondMaps.map,
    normalMap: palmFrondMaps.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    alphaTest: 0.36,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.48,
  });
  attachFrondWindShader(palmFrondMat, windUniforms, 'coconut-frond-3d-wind-v1', 0.14);

  const coconutGeo = createCoconutClusterGeo();
  const coconutMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.04,
    envMapIntensity: 0.55,
  });

  const frondsPerPalm = 14;
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmSpots.length);
  palmTrunkInst.castShadow = true;
  palmTrunkInst.receiveShadow = true;

  const palmFrondInst = new THREE.InstancedMesh(
    palmFrondGeo,
    palmFrondMat,
    palmSpots.length * frondsPerPalm,
  );
  palmFrondInst.castShadow = false;
  palmFrondInst.receiveShadow = true;

  const coconutInst = new THREE.InstancedMesh(coconutGeo, coconutMat, palmSpots.length);

  const crownPos = new THREE.Vector3();
  const palmCol = new THREE.Color();
  let pfIdx = 0;

  palmSpots.forEach(([px, pz, sc], pi) => {
    const gy = getTerrainHeight(px, pz) - 0.35;
    const yaw = pi * 1.15 + rand() * 0.7;
    const leanExtra = (rand() - 0.5) * 0.07;
    const trunkEuler = new THREE.Euler(leanExtra, yaw, (rand() - 0.5) * 0.05, 'YXZ');

    dummy.position.set(px, gy, pz);
    dummy.rotation.copy(trunkEuler);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(pi, dummy.matrix);

    // Exact world-space crown position at top of curved trunk
    crownPos.copy(crownTop).multiplyScalar(sc).applyEuler(trunkEuler).add(dummy.position);

    // Coconut cluster tucked cleanly under the crown
    dummy.position.copy(crownPos);
    dummy.rotation.set(0, yaw, crownTiltZ);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    coconutInst.setMatrixAt(pi, dummy.matrix);

    // 14 arching 3D pinnate fronds in 3 lush tiers (lower drooping, mid spreading, upper young)
    const tiers = [
      { count: 4, pitchMin: 0.32, pitchMax: 0.50, yOff: -0.18, fScale: 0.98 },
      { count: 6, pitchMin: -0.08, pitchMax: 0.14, yOff: 0.0, fScale: 1.08 },
      { count: 4, pitchMin: -0.60, pitchMax: -0.32, yOff: 0.14, fScale: 0.88 },
    ];
    let localK = 0;
    for (const tier of tiers) {
      for (let tIdx = 0; tIdx < tier.count; tIdx++) {
        const az = yaw + (tIdx / tier.count) * Math.PI * 2 + localK * 0.42 + (rand() - 0.5) * 0.22;
        const pitch = THREE.MathUtils.lerp(tier.pitchMin, tier.pitchMax, rand());
        const roll = (rand() - 0.5) * 0.18;
        const fSc = sc * tier.fScale * (0.9 + rand() * 0.2);

        dummy.position.set(crownPos.x, crownPos.y + tier.yOff * sc, crownPos.z);
        dummy.rotation.set(pitch, az, roll, 'YXZ');
        dummy.scale.setScalar(fSc);
        dummy.updateMatrix();
        palmFrondInst.setMatrixAt(pfIdx, dummy.matrix);

        palmCol.setHSL(0.24 + (rand() - 0.5) * 0.04, 0.48, 0.52 + (rand() - 0.5) * 0.14);
        palmFrondInst.setColorAt(pfIdx, palmCol);
        pfIdx++;
        localK++;
      }
    }
  });

  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmFrondInst.instanceMatrix.needsUpdate = true;
  if (palmFrondInst.instanceColor) palmFrondInst.instanceColor.needsUpdate = true;
  coconutInst.instanceMatrix.needsUpdate = true;

  group.add(palmTrunkInst, palmFrondInst, coconutInst);

  return {
    group,
    updateWind: (elapsedTime: number, windActive: boolean) => {
      windUniforms.uTime.value = elapsedTime;
      const targetWind = windActive ? 1.0 : 0.18;
      windUniforms.uWind.value += (targetWind - windUniforms.uWind.value) * 0.06;
    },
  };
}
