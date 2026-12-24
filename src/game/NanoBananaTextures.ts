import * as THREE from 'three';

export interface HyperPbrMaps {
  map: THREE.Texture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface BotanicalCutoutMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

function makeInitialCanvas(size: number, r: number, g: number, b: number, a = 255): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = `rgba(${r},${g},${b},${a / 255})`;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/**
 * Generates a real tangent-space Sobel Normal Map + Roughness Map directly from a loaded
 * Nano Banana photorealistic image, giving every surface authentic 3D micro-relief under golden-hour light.
 */
function buildSobelMapsFromImage(
  img: HTMLImageElement,
  normalCanvas: HTMLCanvasElement,
  roughCanvas: HTMLCanvasElement,
  strength: number,
  baseRoughness: number,
  roughnessVariance: number,
): void {
  const size = 512;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = size;
  srcCanvas.height = size;
  const sCtx = srcCanvas.getContext('2d')!;
  sCtx.drawImage(img, 0, 0, size, size);
  const srcData = sCtx.getImageData(0, 0, size, size).data;

  // Luminance height buffer
  const lum = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const o = i * 4;
    lum[i] = (srcData[o] * 0.299 + srcData[o + 1] * 0.587 + srcData[o + 2] * 0.114) / 255;
  }

  if (normalCanvas.width !== size) normalCanvas.width = size;
  if (normalCanvas.height !== size) normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nData = nImg.data;

  if (roughCanvas.width !== size) roughCanvas.width = size;
  if (roughCanvas.height !== size) roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const rData = rImg.data;

  const sample = (x: number, y: number): number => {
    const wx = (x + size) % size;
    const wy = (y + size) % size;
    return lum[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const c = sample(x, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const o = (y * size + x) * 4;
      nData[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nData[o + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nData[o + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nData[o + 3] = 255;

      // Darker crevices are rougher; higher sunlit ridges catch slightly sharper highlights
      const rough = THREE.MathUtils.clamp(baseRoughness + (0.5 - c) * roughnessVariance, 0.12, 0.98);
      const rv = Math.round(rough * 255);
      rData[o] = rv;
      rData[o + 1] = rv;
      rData[o + 2] = rv;
      rData[o + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
}

/**
 * Loads a seamless Nano Banana PBR texture and auto-synthesizes its 3D Sobel Normal & Roughness maps.
 */
export function loadHyperPBRTexture(
  url: string,
  options: {
    repeatX?: number;
    repeatY?: number;
    normalStrength?: number;
    baseRoughness?: number;
    roughnessVariance?: number;
  } = {},
): HyperPbrMaps {
  const repeatX = options.repeatX ?? 1;
  const repeatY = options.repeatY ?? 1;
  const normalStrength = options.normalStrength ?? 2.4;
  const baseRoughness = options.baseRoughness ?? 0.78;
  const roughnessVariance = options.roughnessVariance ?? 0.35;

  const normalCanvas = makeInitialCanvas(512, 128, 128, 255);
  const roughCanvas = makeInitialCanvas(512, 195, 195, 195);

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);

  const configure = (tex: THREE.Texture, isColor: boolean) => {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (repeatX > 1 || repeatY > 1) tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
  };

  configure(normalMap, false);
  configure(roughnessMap, false);

  const map = new THREE.TextureLoader().load(url, (loaded) => {
    const img = loaded.image as HTMLImageElement | undefined;
    if (!img) return;
    buildSobelMapsFromImage(
      img,
      normalCanvas,
      roughCanvas,
      normalStrength,
      baseRoughness,
      roughnessVariance,
    );
    normalMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  });
  configure(map, true);

  return { map, normalMap, roughnessMap };
}

/**
 * Loads a black-background Nano Banana botanical photo (leaves, lotus pads, ferns, flowers)
 * and cleanly keys out pure black (#000000) into crisp RGBA transparency + Sobel Normal Map
 * so foliage cards have zero black fringes and catch real sunlight along veins.
 */
export function loadCutoutBotanicalTexture(
  url: string,
  threshold = 22,
  normalStrength = 2.0,
): BotanicalCutoutMaps {
  const colorCanvas = makeInitialCanvas(512, 45, 92, 32, 0);
  const normalCanvas = makeInitialCanvas(512, 128, 128, 255, 255);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const size = 512;
    if (colorCanvas.width !== size) colorCanvas.width = size;
    if (colorCanvas.height !== size) colorCanvas.height = size;
    const ctx = colorCanvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, size, size);
    const imgData = ctx.getImageData(0, 0, size, size);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const maxC = Math.max(r, g, b);
      if (maxC <= threshold) {
        d[i + 3] = 0;
      } else if (maxC < threshold + 28) {
        const t = (maxC - threshold) / 28;
        d[i + 3] = Math.round(t * 255);
        // Subtle defringe boost on semi-transparent border pixels
        const boost = 1 / Math.max(0.35, t);
        d[i] = Math.min(255, Math.round(r * boost * 0.72));
        d[i + 1] = Math.min(255, Math.round(g * boost * 0.85));
        d[i + 2] = Math.min(255, Math.round(b * boost * 0.72));
      } else {
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const dummyRough = document.createElement('canvas');
    buildSobelMapsFromImage(img, normalCanvas, dummyRough, normalStrength, 0.55, 0.25);

    map.needsUpdate = true;
    normalMap.needsUpdate = true;
  };
  img.src = url;

  return { map, normalMap };
}
