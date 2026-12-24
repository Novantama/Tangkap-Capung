import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  alphaMap?: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeatX > 1 || repeatY > 1) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates Unreal-style PBR ground textures (rich tropical kampung grass, loam soil, tiny clover & fallen leaf detail).
 */
export function createTerrainTextures(): PbrTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#3b5724';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Organic soil & lush moss blotches
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 10 + Math.random() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = Math.random();
    if (tone < 0.35) {
      g.addColorStop(0, 'rgba(84, 66, 38, 0.38)');
      g.addColorStop(1, 'rgba(84, 66, 38, 0)');
    } else if (tone < 0.72) {
      g.addColorStop(0, 'rgba(54, 92, 30, 0.42)');
      g.addColorStop(1, 'rgba(54, 92, 30, 0)');
    } else {
      g.addColorStop(0, 'rgba(98, 118, 42, 0.32)');
      g.addColorStop(1, 'rgba(98, 118, 42, 0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine blades, twigs, and micro-pebbles for tactile ground bump
  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 3 + Math.random() * 8;
    const ang = Math.random() * Math.PI * 2;
    const shade = 45 + Math.floor(Math.random() * 55);
    ctx.strokeStyle = `rgba(${shade}, ${shade + 35}, ${Math.floor(shade * 0.42)}, 0.45)`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    const bVal = 95 + Math.floor(Math.random() * 90);
    bCtx.strokeStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.lineWidth = 1.4;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  // Occasional warm dry fallen leaves
  for (let i = 0; i < 65; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.random() * Math.PI * 2);
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(136, 94, 46, 0.55)' : 'rgba(110, 78, 36, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return {
    map: finishTexture(cCol, true, 12, 12),
    bumpMap: finishTexture(cBump, false, 12, 12),
  };
}

/**
 * Generates deeply grooved tropical jackfruit tree bark with mossy crevices.
 */
export function createBarkTextures(): PbrTextureSet {
  const size = 512;
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#4c3525';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#757575';
  bCtx.fillRect(0, 0, size, size);

  // Vertical fibrous bark ridges & dark fissures
  for (let x = 0; x < size; x += 3) {
    const ridge = Math.sin(x * 0.17) * 0.5 + Math.sin(x * 0.43) * 0.5;
    const isCrevice = ridge < -0.25;
    ctx.fillStyle = isCrevice ? 'rgba(26, 17, 11, 0.48)' : 'rgba(112, 84, 58, 0.25)';
    ctx.fillRect(x, 0, 3, size);

    const b = isCrevice ? 38 : 165;
    bCtx.fillStyle = `rgb(${b},${b},${b})`;
    bCtx.fillRect(x, 0, 3, size);
  }

  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const h = 16 + Math.random() * 58;
    const w = 1.5 + Math.random() * 4;
    const dark = Math.random() > 0.45;
    ctx.fillStyle = dark ? 'rgba(28, 18, 12, 0.42)' : 'rgba(128, 98, 70, 0.28)';
    ctx.fillRect(x, y, w, h);

    const b = dark ? 40 : 195;
    bCtx.fillStyle = `rgba(${b},${b},${b},0.65)`;
    bCtx.fillRect(x, y, w, h);
  }

  // Subtle tropical green moss patches on lower bark
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 10 + Math.random() * 24;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(66, 98, 40, 0.42)');
    g.addColorStop(1, 'rgba(66, 98, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  return {
    map: finishTexture(cCol, true, 3, 4),
    bumpMap: finishTexture(cBump, false, 3, 4),
  };
}

/**
 * Generates an alpha-tested cluster of tropical jackfruit (daun nangka) glossy leaves.
 */
export function createLeafSprigTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // Woody central twig
  ctx.strokeStyle = '#4e3820';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.95);
  ctx.quadraticCurveTo(size * 0.48, size * 0.5, size * 0.52, size * 0.14);
  ctx.stroke();

  const leaves: [number, number, number, number, number][] = [
    [0.5, 0.2, 0.0, 44, 24],
    [0.34, 0.34, -0.78, 46, 25],
    [0.66, 0.34, 0.78, 46, 25],
    [0.28, 0.56, -1.05, 50, 27],
    [0.72, 0.56, 1.05, 50, 27],
    [0.36, 0.76, -1.2, 42, 23],
    [0.64, 0.76, 1.2, 42, 23],
    [0.5, 0.48, 0.15, 42, 24],
  ];

  leaves.forEach(([nx, ny, rot, rx, ry], idx) => {
    ctx.save();
    ctx.translate(nx * size, ny * size);
    ctx.rotate(rot);

    const g = ctx.createLinearGradient(-rx, 0, rx, 0);
    const bright = idx % 2 === 0;
    g.addColorStop(0, bright ? '#204b19' : '#183d14');
    g.addColorStop(0.5, bright ? '#367422' : '#2b611d');
    g.addColorStop(1, bright ? '#53942a' : '#3d7924');
    ctx.fillStyle = g;

    ctx.beginPath();
    ctx.moveTo(0, -rx);
    ctx.bezierCurveTo(ry, -rx * 0.5, ry * 0.95, rx * 0.55, 0, rx);
    ctx.bezierCurveTo(-ry * 0.95, rx * 0.55, -ry, -rx * 0.5, 0, -rx);
    ctx.closePath();
    ctx.fill();

    // Central golden-green midrib vein
    ctx.strokeStyle = 'rgba(168, 206, 98, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -rx * 0.85);
    ctx.lineTo(0, rx * 0.85);
    ctx.stroke();

    ctx.restore();
  });

  return finishTexture(c, true, 1, 1);
}

/**
 * Generates veined tropical banana palm frond texture with natural edge splits.
 */
export function createBananaLeafTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  const g = ctx.createLinearGradient(0, 0, 256, 512);
  g.addColorStop(0, '#2c681c');
  g.addColorStop(0.5, '#468d26');
  g.addColorStop(1, '#68aa32');
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.moveTo(128, 12);
  ctx.bezierCurveTo(232, 84, 242, 340, 128, 500);
  ctx.bezierCurveTo(14, 340, 24, 84, 128, 12);
  ctx.closePath();
  ctx.fill();

  // Midrib + parallel lateral veins
  ctx.strokeStyle = '#97c954';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(128, 16);
  ctx.lineTo(128, 496);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(20, 52, 12, 0.32)';
  ctx.lineWidth = 2;
  for (let y = 52; y < 460; y += 16) {
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(220, y + 20);
    ctx.moveTo(128, y);
    ctx.lineTo(36, y + 20);
    ctx.stroke();
  }

  // Natural tropical wind tears along frond edge
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#000';
  [140, 230, 320, 390].forEach((y, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(128 + side * 110, y);
    ctx.lineTo(128 + side * 48, y - 12);
    ctx.stroke();
  });
  ctx.globalCompositeOperation = 'source-over';

  return finishTexture(c, true, 1, 1);
}

/**
 * Generates iconic Indonesian tropical taro / keladi (daun talas) heart-shaped veined leaf texture.
 */
export function createTaroLeafTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const g = ctx.createRadialGradient(128, 92, 12, 128, 128, 125);
  g.addColorStop(0, '#5a9432');
  g.addColorStop(0.5, '#356b22');
  g.addColorStop(1, '#1d4714');
  ctx.fillStyle = g;

  // Heart / arrow shaped elephant-ear leaf
  ctx.beginPath();
  ctx.moveTo(128, 246);
  ctx.bezierCurveTo(228, 182, 248, 86, 206, 30);
  ctx.bezierCurveTo(176, 4, 144, 24, 128, 66);
  ctx.bezierCurveTo(112, 24, 80, 4, 50, 30);
  ctx.bezierCurveTo(8, 86, 28, 182, 128, 246);
  ctx.closePath();
  ctx.fill();

  // Prominent pale-green radiating taro veins
  ctx.strokeStyle = 'rgba(164, 206, 108, 0.65)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 68);
  ctx.lineTo(128, 236);
  ctx.stroke();

  ctx.lineWidth = 2.4;
  const ribs: [number, number][] = [
    [52, 46],
    [204, 46],
    [34, 112],
    [222, 112],
    [62, 174],
    [194, 174],
  ];
  ribs.forEach(([rx, ry]) => {
    ctx.beginPath();
    ctx.moveTo(128, 92);
    ctx.quadraticCurveTo((128 + rx) * 0.5, ry - 10, rx, ry);
    ctx.stroke();
  });

  return finishTexture(c, true, 1, 1);
}

/**
 * Generates tropical Indonesian village fern (daun pakis) frond texture for pond shore lushness.
 */
export function createFernTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = '#3b6d20';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 246);
  ctx.quadraticCurveTo(124, 130, 128, 14);
  ctx.stroke();

  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const y = 228 - t * 204;
    const span = (1 - t * 0.82) * 88;
    const width = 9 - t * 4;
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(128, y);
      ctx.rotate(side * (0.38 - t * 0.12));
      ctx.fillStyle = i % 2 === 0 ? '#488827' : '#356f1e';
      ctx.beginPath();
      ctx.ellipse(side * span * 0.5, 0, span * 0.52, width * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  return finishTexture(c, true, 1, 1);
}

/**
 * Generates bamboo culm texture with realistic fibrous grain and dark segment rings.
 */
export function createBambooTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, '#8d743e');
  g.addColorStop(0.45, '#bfa25a');
  g.addColorStop(1, '#826a36');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Fine bamboo fibers
  for (let i = 0; i < 400; i++) {
    const x = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(65, 52, 22, 0.2)' : 'rgba(235, 218, 155, 0.16)';
    ctx.fillRect(x, 0, 1.5, 256);
  }

  // Bamboo node rings
  [64, 192].forEach((y) => {
    ctx.fillStyle = 'rgba(58, 44, 20, 0.65)';
    ctx.fillRect(0, y - 3, 256, 6);
    ctx.fillStyle = 'rgba(232, 214, 152, 0.45)';
    ctx.fillRect(0, y + 3, 256, 2);
  });

  return finishTexture(c, true, 1, 2);
}

/**
 * Generates cotton jersey weave texture for realistic child clothing folds & fabric feel.
 */
export function createClothTexture(baseHex: string, accentHex: string): PbrTextureSet {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [b, bCtx] = makeCanvas(size, size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine knitted fabric micro-grid
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(0, y, size, 1.5);
    bCtx.fillStyle = y % 6 === 0 ? '#989898' : '#686868';
    bCtx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = 'rgba(0,0,0,0.03)';
    ctx.fillRect(x, 0, 1, size);
  }

  // Soft cloth crease shading
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const g = ctx.createRadialGradient(x, y, 4, x, y, 48);
    g.addColorStop(0, accentHex);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 48, y - 48, 96, 96);
  }

  return {
    map: finishTexture(c, true, 2, 2),
    bumpMap: finishTexture(b, false, 2, 2),
  };
}

/**
 * Generates a high-resolution (1024x1024) realistic 10-year-old Indonesian child face PBR texture
 * mapped to a standard spherical/cylindrical head UV (front of face centered at u = 0.5, v = 0.5).
 * Supports natural warm skin tone, subtle pore micro-texture, realistic multi-ring eyes, eyebrows,
 * shaded nose bridge & nostrils, natural lips, and warm sunlight cheek flush.
 */
export function createChildFaceTextures(): PbrTextureSet {
  const w = 1024;
  const h = 1024;
  const [c, ctx] = makeCanvas(w, h);
  const [rCanvas, rCtx] = makeCanvas(w, h);

  // Base warm Indonesian child skin tone (sawo matang cerah hangat)
  const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
  skinGrad.addColorStop(0, '#c88c64');
  skinGrad.addColorStop(0.35, '#d79b72');
  skinGrad.addColorStop(0.62, '#d2946a');
  skinGrad.addColorStop(1, '#b5764e');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  // Roughness base: realistic matte skin (~0.56) with glossier eyes & lips
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, w, h);

  // Subtle realistic skin tone variation & micro-pores
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255, 224, 198, 0.05)' : 'rgba(130, 74, 42, 0.045)';
    ctx.fillRect(x, y, 2.5, 2.5);
  }

  // Face front center is at u = 0.5 (x = 512), eye line around y = 490
  const cx = w * 0.5;
  const eyeY = h * 0.485;
  const eyeOffset = 58;

  // Soft facial contouring: forehead glow, warm rosy sunlit cheeks, jaw & eye-socket AO
  const drawSoftRadial = (
    x: number,
    y: number,
    r: number,
    innerColor: string,
    targetCtx = ctx,
  ) => {
    const g = targetCtx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, innerColor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    targetCtx.fillStyle = g;
    targetCtx.fillRect(x - r, y - r, r * 2, r * 2);
  };

  // Warm sunlight cheek blush (youthful 10-year-old outdoor glow!)
  drawSoftRadial(cx - 72, eyeY + 56, 58, 'rgba(220, 108, 86, 0.25)');
  drawSoftRadial(cx + 72, eyeY + 56, 58, 'rgba(220, 108, 86, 0.25)');
  // Forehead & nose bridge highlight
  drawSoftRadial(cx, eyeY - 72, 68, 'rgba(255, 224, 194, 0.22)');
  drawSoftRadial(cx, eyeY + 26, 26, 'rgba(255, 226, 198, 0.24)');
  // Subtle eye-socket ambient occlusion
  drawSoftRadial(cx - eyeOffset, eyeY + 4, 38, 'rgba(116, 66, 44, 0.22)');
  drawSoftRadial(cx + eyeOffset, eyeY + 4, 38, 'rgba(116, 66, 44, 0.22)');
  // Under-chin shadow
  drawSoftRadial(cx, eyeY + 178, 95, 'rgba(92, 52, 34, 0.32)');

  // Natural dark hair hairline cleanly ABOVE the forehead (u < 0.26 or u > 0.74, upper crown y < 0.24)
  ctx.fillStyle = '#1b1411';
  ctx.fillRect(0, 0, w, h * 0.23);
  ctx.fillRect(0, 0, w * 0.24, h * 0.62);
  ctx.fillRect(w * 0.76, 0, w * 0.24, h * 0.62);

  // Soft feathery front hairline wisps well above eyebrows
  for (let i = 0; i < 120; i++) {
    const hx = cx - 170 + (i / 120) * 340;
    const hLen = 14 + Math.sin(i * 0.7) * 8 + Math.random() * 10;
    ctx.strokeStyle = 'rgba(26, 18, 14, 0.78)';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(hx, h * 0.22);
    ctx.quadraticCurveTo(hx + (Math.random() - 0.5) * 8, h * 0.23 + hLen * 0.6, hx, h * 0.23 + hLen);
    ctx.stroke();
  }

  // Painted eyebrows & upper lash crease complementing the real 3D eyeballs!
  [-1, 1].forEach((side) => {
    const ex = cx + side * eyeOffset;
    const ey = eyeY;

    // Subtle lower-lid crease
    ctx.strokeStyle = 'rgba(128, 76, 52, 0.35)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ex - 24, ey + 14);
    ctx.quadraticCurveTo(ex, ey + 21, ex + 24, ey + 14);
    ctx.stroke();

    // Natural feathered child eyebrows (individual hair strokes)
    for (let b = 0; b < 36; b++) {
      const t = b / 35;
      const bx = ex - 29 + t * 58;
      const arch = Math.sin(t * Math.PI) * 7;
      const by = ey - 31 - arch + (side === -1 ? t * 2 : (1 - t) * 2);
      ctx.strokeStyle = 'rgba(32, 20, 14, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(bx, by + 3);
      ctx.lineTo(bx + side * 4, by - 4);
      ctx.stroke();
    }
  });

  // Realistic soft child nose (nose bridge shadow + rounded tip + subtle nostrils)
  drawSoftRadial(cx - 14, eyeY + 34, 16, 'rgba(130, 76, 48, 0.2)');
  drawSoftRadial(cx + 14, eyeY + 34, 16, 'rgba(130, 76, 48, 0.2)');
  drawSoftRadial(cx, eyeY + 56, 20, 'rgba(116, 64, 40, 0.24)');
  drawSoftRadial(cx, eyeY + 46, 14, 'rgba(255, 228, 200, 0.28)');

  ctx.fillStyle = 'rgba(72, 34, 22, 0.68)';
  ctx.beginPath();
  ctx.ellipse(cx - 11, eyeY + 56, 5.5, 3.2, -0.22, 0, Math.PI * 2);
  ctx.ellipse(cx + 11, eyeY + 56, 5.5, 3.2, 0.22, 0, Math.PI * 2);
  ctx.fill();

  // Natural smiling 10-year-old child lips (subtle warm coral-brown tone, realistic cupid's bow)
  const mouthY = eyeY + 102;
  // Upper lip
  ctx.fillStyle = '#b46256';
  ctx.beginPath();
  ctx.moveTo(cx - 34, mouthY);
  ctx.quadraticCurveTo(cx - 14, mouthY - 11, cx, mouthY - 6);
  ctx.quadraticCurveTo(cx + 14, mouthY - 11, cx + 34, mouthY);
  ctx.quadraticCurveTo(cx, mouthY + 3, cx - 34, mouthY);
  ctx.fill();

  // Lower lip with natural soft highlight
  const lipGrad = ctx.createLinearGradient(0, mouthY, 0, mouthY + 18);
  lipGrad.addColorStop(0, '#c67264');
  lipGrad.addColorStop(0.55, '#d48272');
  lipGrad.addColorStop(1, '#ad5e52');
  ctx.fillStyle = lipGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 32, mouthY + 1);
  ctx.quadraticCurveTo(cx, mouthY + 20, cx + 32, mouthY + 1);
  ctx.quadraticCurveTo(cx, mouthY + 4, cx - 32, mouthY + 1);
  ctx.fill();

  // Gentle mouth parting crease (warm confident smile)
  ctx.strokeStyle = 'rgba(78, 32, 26, 0.68)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 35, mouthY - 1);
  ctx.quadraticCurveTo(cx, mouthY + 6, cx + 35, mouthY - 1);
  ctx.stroke();

  // Lip glossiness on roughness map
  rCtx.fillStyle = '#5a5a5a';
  rCtx.beginPath();
  rCtx.ellipse(cx, mouthY + 4, 32, 12, 0, 0, Math.PI * 2);
  rCtx.fill();

  return {
    map: finishTexture(c, true, 1, 1),
    roughnessMap: finishTexture(rCanvas, false, 1, 1),
  };
}
