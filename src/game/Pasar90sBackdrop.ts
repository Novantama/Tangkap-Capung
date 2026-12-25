import * as THREE from 'three';
import type { SolidBox } from './KampungBuildings';

export const PASAR_KIOS_POS = { x: -1.8, z: -13.2 };

interface PasarAssetPlacement {
  name: string;
  x: number;
  z: number;
  rotY: number;
  scale?: number;
  castShadow?: boolean;
  isVillager?: boolean;
  phase?: number;
  isSateSmokeSource?: boolean;
}

interface AnimatedVillager {
  obj: THREE.Object3D;
  baseY: number;
  baseRotY: number;
  phase: number;
  speed: number;
}

interface FlyingKite {
  root: THREE.Group;
  tail: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
}

interface SmokePuff {
  originX: number;
  originY: number;
  originZ: number;
  age: number;
  maxAge: number;
  driftX: number;
  driftZ: number;
  phase: number;
}

function makeSoftCircleTexture(innerHex: string, outerRgba: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
  grad.addColorStop(0.0, innerHex);
  grad.addColorStop(0.42, outerRgba);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 1990s Indonesian "Pasar Sore Kampung" living background & foreground touchpoint:
 *  - Bustling northern market terrace visible right through Gang Melati & behind houses
 *  - Secondary southwest kaki-lima vendor cluster beside Warung Kopi Mbak Yati
 *  - Foreground interactive Gerobak Es Cendol & Jajanan 90-an + parked Becak & Onthel
 *  - Swaying colorful bunting garlands, dusk-glowing incandescent bulbs, rising sate smoke,
 *    animated background shoppers/vendors, and high-flying 90s diamond kites (layangan aduan).
 */
export class Pasar90sBackdrop {
  public readonly group = new THREE.Group();
  public readonly solidBoxes: SolidBox[] = [];
  public readonly propColliders: { x: number; z: number; radius: number }[] = [];

  private readonly getHeight: (x: number, z: number) => number;
  private readonly fallbackGroup = new THREE.Group();
  private readonly glbGroup = new THREE.Group();

  private readonly bulbGlowMats: THREE.MeshStandardMaterial[] = [];
  private readonly festoonBulbMat: THREE.MeshBasicMaterial;
  private readonly festoonHaloMat: THREE.MeshBasicMaterial;
  private readonly festoonHaloInst: THREE.InstancedMesh;
  private readonly pennantInst: THREE.InstancedMesh;
  private readonly pennantBase: { pos: THREE.Vector3; yaw: number; phase: number }[] = [];

  private readonly villagers: AnimatedVillager[] = [];
  private readonly kites: FlyingKite[] = [];
  private readonly smokeInst: THREE.InstancedMesh;
  private readonly smokePuffs: SmokePuff[] = [];

  private readonly kiosRingMesh: THREE.Mesh;
  private animTick = 0;
  private readonly snackPickupGroup = new THREE.Group();
  private readonly snackOrbMesh: THREE.Mesh;
  private readonly snackBeamMesh: THREE.Mesh;
  private snackActive = false;
  private snackAccentHex = 0x38bdf8;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  private readonly placements: PasarAssetPlacement[] = [
    // === FOREGROUND INTERACTIVE PASAR TOUCHPOINTS (inside walkBounds, clear of rumah_02 porch!) ===
    { name: 'GerobakEsCendol90s', x: PASAR_KIOS_POS.x, z: PASAR_KIOS_POS.z, rotY: 0.22, scale: 1.0, castShadow: true },
    { name: 'Becak90s', x: -11.8, z: -14.2, rotY: 0.58, scale: 1.0, castShadow: true },
    { name: 'SepedaOnthelKeranjang', x: 3.1, z: -14.8, rotY: -0.75, scale: 1.0, castShadow: true },
    { name: 'WargaPedagangPasar', x: PASAR_KIOS_POS.x - 0.15, z: PASAR_KIOS_POS.z - 0.88, rotY: 0.22, isVillager: true, phase: 0.4, castShadow: true },

    // === NORTHERN MAIN PASAR SORE TERRACE (visible straight down Gang Melati & above rooftops!) ===
    { name: 'GapuraPasar90s', x: 0.5, z: -23.8, rotY: 0.0, scale: 1.06, castShadow: true },
    { name: 'LosPasarInpres', x: -12.6, z: -27.2, rotY: 0.14, scale: 1.02 },
    { name: 'LosPasarInpres', x: 20.8, z: -26.4, rotY: -0.18, scale: 1.02 },
    { name: 'KiosJajanan90s', x: -3.8, z: -28.4, rotY: 0.14 },
    { name: 'KiosJajanan90s', x: 5.8, z: -26.8, rotY: -0.18 },

    { name: 'TendaTerpalBiru', x: -20.8, z: -25.4, rotY: 0.26 },
    { name: 'TendaTerpalMerah', x: -7.2, z: -24.6, rotY: 0.10 },
    { name: 'TendaTerpalBiru', x: 5.2, z: -23.4, rotY: -0.22 },
    { name: 'TendaTerpalMerah', x: 13.0, z: -23.2, rotY: -0.10 },
    { name: 'TendaTerpalBiru', x: 27.6, z: -24.0, rotY: -0.35 },
    { name: 'TendaTerpalMerah', x: -17.8, z: -30.5, rotY: 0.18 },

    { name: 'GerobakSateKakiLima', x: -4.2, z: -23.6, rotY: 0.35, isSateSmokeSource: true },
    { name: 'GerobakSateKakiLima', x: 15.6, z: -23.4, rotY: -0.32, isSateSmokeSource: true },
    { name: 'GerobakEsCendol90s', x: 9.2, z: -25.4, rotY: -0.20 },

    { name: 'PayungPasarTampah', x: -0.6, z: -29.8, rotY: 0.3 },
    { name: 'PayungPasarTampah', x: 2.2, z: -27.6, rotY: 1.2 },
    { name: 'PayungPasarTampah', x: -15.4, z: -24.4, rotY: 0.8 },
    { name: 'PayungPasarTampah', x: 25.2, z: -22.6, rotY: 2.1 },

    { name: 'Becak90s', x: 3.6, z: -25.6, rotY: -0.85 },
    { name: 'Becak90s', x: -14.4, z: -23.4, rotY: 0.92 },
    { name: 'SepedaOnthelKeranjang', x: -2.2, z: -26.2, rotY: 1.45 },
    { name: 'SepedaOnthelKeranjang', x: 17.2, z: -25.0, rotY: -1.1 },

    { name: 'PapanIklanPasar90s', x: -26.6, z: -21.8, rotY: 0.44 },
    { name: 'PapanIklanPasar90s', x: 29.0, z: -18.8, rotY: -0.58 },

    // === SOUTHWEST KAKI-LIMA PASAR CORNER (clear of western sunset corridor!) ===
    { name: 'TendaTerpalMerah', x: -31.8, z: 16.5, rotY: 1.42 },
    { name: 'TendaTerpalBiru', x: -30.5, z: 22.8, rotY: 1.20 },
    { name: 'GerobakSateKakiLima', x: -29.2, z: 18.8, rotY: 1.45, isSateSmokeSource: true },
    { name: 'GerobakEsCendol90s', x: -29.4, z: 12.6, rotY: 1.62 },
    { name: 'PayungPasarTampah', x: -26.8, z: 25.2, rotY: 0.5 },
    { name: 'Becak90s', x: -29.8, z: 14.8, rotY: 1.85 },
    { name: 'PapanIklanPasar90s', x: -24.6, z: 26.2, rotY: 2.48 },

    // === LIVELY ANIMATED 90s PASAR CROWD (pedagang & ibu belanja) ===
    { name: 'WargaIbuBelanja', x: -0.9, z: -25.2, rotY: 0.4, isVillager: true, phase: 0.2 },
    { name: 'WargaIbuBelanja', x: 1.8, z: -25.8, rotY: -0.7, isVillager: true, phase: 1.1 },
    { name: 'WargaPedagangPasar', x: -4.4, z: -22.5, rotY: 0.2, isVillager: true, phase: 2.0 },
    { name: 'WargaIbuBelanja', x: -6.8, z: -23.3, rotY: 2.7, isVillager: true, phase: 2.8 },
    { name: 'WargaPedagangPasar', x: 5.5, z: -22.2, rotY: -0.4, isVillager: true, phase: 3.5 },
    { name: 'WargaIbuBelanja', x: 12.2, z: -22.1, rotY: 2.9, isVillager: true, phase: 4.1 },
    { name: 'WargaPedagangPasar', x: 15.8, z: -22.3, rotY: -0.3, isVillager: true, phase: 4.9 },
    { name: 'WargaIbuBelanja', x: -12.0, z: -25.6, rotY: 0.6, isVillager: true, phase: 5.4 },
    { name: 'WargaPedagangPasar', x: -13.2, z: -26.6, rotY: 0.1, isVillager: true, phase: 0.8 },
    { name: 'WargaIbuBelanja', x: 20.2, z: -24.8, rotY: -0.4, isVillager: true, phase: 1.9 },
    { name: 'WargaPedagangPasar', x: 21.4, z: -25.6, rotY: -0.1, isVillager: true, phase: 3.1 },
    { name: 'WargaIbuBelanja', x: -28.4, z: 17.6, rotY: 1.4, isVillager: true, phase: 2.4 },
    { name: 'WargaPedagangPasar', x: -28.9, z: 19.6, rotY: 1.5, isVillager: true, phase: 4.4 },
  ];

  constructor(getHeight: (x: number, z: number) => number) {
    this.getHeight = getHeight;
    this.group.add(this.fallbackGroup, this.glbGroup);

    // Colliders for foreground interactive Pasar props inside walkBounds
    this.solidBoxes.push({
      minX: PASAR_KIOS_POS.x - 0.95,
      maxX: PASAR_KIOS_POS.x + 0.95,
      minZ: PASAR_KIOS_POS.z - 0.65,
      maxZ: PASAR_KIOS_POS.z + 0.65,
    });
    this.propColliders.push(
      { x: -11.8, z: -14.2, radius: 0.85 },
      { x: 3.1, z: -14.8, radius: 0.65 },
    );

    // Subtle interactive ground ring at Gerobak Es Cendol / Kios Jajanan 90-an
    const ky = getHeight(PASAR_KIOS_POS.x, PASAR_KIOS_POS.z);
    const ringGeo = new THREE.RingGeometry(1.55, 1.72, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });
    this.kiosRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.kiosRingMesh.position.set(PASAR_KIOS_POS.x, ky + 0.06, PASAR_KIOS_POS.z);
    this.group.add(this.kiosRingMesh);

    // Glowing Pasar Jajanan Power-Up pickup floating beside Gerobak Es Cendol
    this.snackOrbMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.4, 2.0, 2.4),
        toneMapped: false,
      }),
    );
    const beamGeo = new THREE.CylinderGeometry(0.18, 0.36, 4.6, 12, 1, true);
    this.snackBeamMesh = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.5, 1.4, 1.9),
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    this.snackBeamMesh.position.y = 2.3;
    this.snackPickupGroup.add(this.snackOrbMesh, this.snackBeamMesh);
    this.snackPickupGroup.position.set(PASAR_KIOS_POS.x + 1.35, ky + 1.05, PASAR_KIOS_POS.z + 0.95);
    this.snackPickupGroup.visible = false;
    this.group.add(this.snackPickupGroup);

    // Build colorful 90s market bunting garlands & dusk festoon string lights
    const { bulbMat, haloMat, haloInst, pennantInst } = this.buildBuntingAndFestoonLights();
    this.festoonBulbMat = bulbMat;
    this.festoonHaloMat = haloMat;
    this.festoonHaloInst = haloInst;
    this.pennantInst = pennantInst;

    // Build rising charcoal sate smoke plume instanced system
    this.smokeInst = this.buildSateSmokeSystem();

    // Build 5 high-flying 90s Indonesian diamond kites (layangan aduan)
    this.buildFlyingKites90s();

    // Build lightweight procedural fallback silhouettes until pasar_90s_pack.glb attaches
    this.buildFallbackSilhouettes();
  }

  private buildFallbackSilhouettes(): void {
    const canopyCols = [0x2563eb, 0xdc2626, 0xea580c, 0x0d9488, 0xf59e0b];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8b6b3e, roughness: 0.85 });
    this.placements.forEach((p, idx) => {
      if (p.isVillager) return;
      const gy = this.getHeight(p.x, p.z);
      const isBig = p.name === 'LosPasarInpres' || p.name === 'GapuraPasar90s';
      const w = isBig ? 5.6 : 2.6;
      const h = isBig ? 3.5 : 2.2;
      const d = isBig ? 3.4 : 2.0;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.25, d),
        new THREE.MeshStandardMaterial({ color: canopyCols[idx % canopyCols.length], roughness: 0.72 }),
      );
      box.position.set(p.x, gy + h, p.z);
      box.rotation.y = p.rotY;
      this.fallbackGroup.add(box);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, h, 5), poleMat);
      post.position.set(p.x, gy + h * 0.5, p.z);
      this.fallbackGroup.add(post);
    });
  }

  private buildBuntingAndFestoonLights(): {
    bulbMat: THREE.MeshBasicMaterial;
    haloMat: THREE.MeshBasicMaterial;
    haloInst: THREE.InstancedMesh;
    pennantInst: THREE.InstancedMesh;
  } {
    const spans: [THREE.Vector3, THREE.Vector3][] = [
      // Gang Melati approach into Gapura Pasar
      [new THREE.Vector3(-3.8, this.getHeight(-3.8, -19.2) + 3.4, -19.2), new THREE.Vector3(4.8, this.getHeight(4.8, -19.2) + 3.4, -19.2)],
      // Main Pasar Sore overhead festive spans
      [new THREE.Vector3(-21.5, this.getHeight(-21.5, -24.5) + 3.6, -24.5), new THREE.Vector3(-3.2, this.getHeight(-3.2, -23.8) + 4.0, -23.8)],
      [new THREE.Vector3(4.2, this.getHeight(4.2, -23.8) + 4.0, -23.8), new THREE.Vector3(22.5, this.getHeight(22.5, -24.2) + 3.6, -24.2)],
      [new THREE.Vector3(-14.5, this.getHeight(-14.5, -27.5) + 3.8, -27.5), new THREE.Vector3(14.5, this.getHeight(14.5, -27.2) + 3.8, -27.2)],
      // Southwest Pasar corner garland
      [new THREE.Vector3(-28.8, this.getHeight(-28.8, 12.0) + 3.3, 12.0), new THREE.Vector3(-28.2, this.getHeight(-28.2, 24.5) + 3.3, 24.5)],
    ];

    const cableMat = new THREE.LineBasicMaterial({ color: 0x26211c });
    const pennantPositions: { pos: THREE.Vector3; yaw: number; phase: number; color: number }[] = [];
    const bulbPositions: THREE.Vector3[] = [];
    const flagColors = [0xef4444, 0xfacc15, 0x2563eb, 0x10b981, 0xf97316, 0xf8fafc];

    spans.forEach(([a, b], sIdx) => {
      const pts: THREE.Vector3[] = [];
      const segs = 16;
      const dist = a.distanceTo(b);
      const sag = Math.min(1.15, dist * 0.048);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = new THREE.Vector3().lerpVectors(a, b, t);
        p.y -= Math.sin(t * Math.PI) * sag;
        pts.push(p);
        if (i > 0 && i < segs) {
          pennantPositions.push({
            pos: p.clone(),
            yaw,
            phase: sIdx * 1.7 + i * 0.55,
            color: flagColors[(sIdx * 3 + i) % flagColors.length],
          });
          if (i % 2 === 0) {
            bulbPositions.push(p.clone().add(new THREE.Vector3(0, -0.09, 0)));
          }
        }
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      this.group.add(new THREE.Line(lineGeo, cableMat));
    });

    // Triangle pennant InstancedMesh (1 draw call for all market bunting flags!)
    const triGeo = new THREE.BufferGeometry();
    triGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [-0.16, 0, 0, 0.16, 0, 0, 0, -0.34, 0],
        3,
      ),
    );
    triGeo.computeVertexNormals();
    const triMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const pennantInst = new THREE.InstancedMesh(triGeo, triMat, pennantPositions.length);
    pennantPositions.forEach((fp, i) => {
      this.pennantBase.push({ pos: fp.pos, yaw: fp.yaw, phase: fp.phase });
      this.dummy.position.copy(fp.pos);
      this.dummy.rotation.set(0, fp.yaw + Math.PI * 0.5, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      pennantInst.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.setHex(fp.color);
      pennantInst.setColorAt(i, this.tmpColor);
    });
    pennantInst.instanceMatrix.needsUpdate = true;
    if (pennantInst.instanceColor) pennantInst.instanceColor.needsUpdate = true;
    this.group.add(pennantInst);

    // Festoon warm incandescent bulbs (1 draw call!)
    const bulbGeo = new THREE.SphereGeometry(0.068, 7, 5);
    const bulbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.4, 1.05, 0.5),
      toneMapped: false,
    });
    const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbPositions.length);
    bulbPositions.forEach((bp, i) => {
      this.dummy.position.copy(bp);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      bulbInst.setMatrixAt(i, this.dummy.matrix);
    });
    bulbInst.instanceMatrix.needsUpdate = true;
    this.group.add(bulbInst);

    // Soft glowing bulb halos (1 draw call, billboards gently as flat planes facing +Z / rotated)
    const haloTex = makeSoftCircleTexture('rgba(255, 224, 130, 0.92)', 'rgba(255, 178, 66, 0.34)');
    const haloGeo = new THREE.PlaneGeometry(0.82, 0.82);
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      color: new THREE.Color(1.4, 1.0, 0.45),
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const haloInst = new THREE.InstancedMesh(haloGeo, haloMat, bulbPositions.length);
    bulbPositions.forEach((bp, i) => {
      this.dummy.position.copy(bp);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      haloInst.setMatrixAt(i, this.dummy.matrix);
    });
    haloInst.instanceMatrix.needsUpdate = true;
    this.group.add(haloInst);

    return { bulbMat, haloMat, haloInst, pennantInst };
  }

  private buildSateSmokeSystem(): THREE.InstancedMesh {
    const sources = this.placements.filter((p) => p.isSateSmokeSource);
    const puffsPerSource = 9;
    const total = sources.length * puffsPerSource;

    const smokeTex = makeSoftCircleTexture('rgba(255, 240, 218, 0.48)', 'rgba(220, 205, 190, 0.20)');
    const geo = new THREE.PlaneGeometry(0.95, 0.95);
    const mat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      color: 0xfff0dc,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, total));
    inst.frustumCulled = false;

    sources.forEach((src, sIdx) => {
      const gy = this.getHeight(src.x, src.z);
      for (let i = 0; i < puffsPerSource; i++) {
        this.smokePuffs.push({
          originX: src.x + Math.cos(src.rotY) * 0.55,
          originY: gy + 2.55,
          originZ: src.z - Math.sin(src.rotY) * 0.55,
          age: (i / puffsPerSource) * 4.5,
          maxAge: 4.5 + (i % 3) * 0.4,
          driftX: 0.25 + (sIdx % 2) * 0.14,
          driftZ: 0.18,
          phase: sIdx * 2.1 + i * 0.9,
        });
      }
    });

    this.group.add(inst);
    return inst;
  }

  private buildFlyingKites90s(): void {
    const specs: [number, number, number, number, number][] = [
      [-14, 17.5, -28, 0xef4444, 0.4],
      [8, 21.0, -33, 0xfacc15, 1.3],
      [26, 18.5, -24, 0x38bdf8, 2.2],
      [-26, 16.0, 14, 0x10b981, 3.1],
      [18, 22.5, 18, 0xf97316, 4.0],
    ];

    const kiteShape = new THREE.Shape();
    kiteShape.moveTo(0, 0.65);
    kiteShape.lineTo(0.46, 0.08);
    kiteShape.lineTo(0, -0.58);
    kiteShape.lineTo(-0.46, 0.08);
    kiteShape.closePath();
    const kiteGeo = new THREE.ShapeGeometry(kiteShape);
    const tailGeo = new THREE.PlaneGeometry(0.11, 2.2, 1, 5);
    tailGeo.translate(0, -1.65, 0);

    for (const [bx, by, bz, col, phase] of specs) {
      const root = new THREE.Group();
      const body = new THREE.Mesh(
        kiteGeo,
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }),
      );
      const tail = new THREE.Mesh(
        tailGeo,
        new THREE.MeshBasicMaterial({ color: 0xfef3c7, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }),
      );
      root.add(body, tail);
      root.position.set(bx, by, bz);
      root.scale.setScalar(1.35);
      this.group.add(root);
      this.kites.push({
        root,
        tail,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        phase,
        speed: 0.65 + (phase % 0.4),
      });
    }
  }

  public attachPasarGlbPack(packScene: THREE.Object3D): void {
    this.fallbackGroup.visible = false;
    this.glbGroup.clear();
    this.villagers.length = 0;

    // Group static repeated Pasar assets by name for InstancedMesh draw-call batching!
    const staticGroups = new Map<string, PasarAssetPlacement[]>();
    const villagerPlacements: PasarAssetPlacement[] = [];

    for (const p of this.placements) {
      if (p.isVillager) {
        villagerPlacements.push(p);
      } else {
        const list = staticGroups.get(p.name) ?? [];
        list.push(p);
        staticGroups.set(p.name, list);
      }
    }

    const dummy = new THREE.Object3D();
    const combined = new THREE.Matrix4();

    // 1. Batch static Pasar models via InstancedMesh (cuts ~240+ draw calls!)
    for (const [assetName, list] of staticGroups.entries()) {
      const src = packScene.getObjectByName(assetName);
      if (!src || list.length === 0) continue;
      const tmpl = src.clone(true);
      tmpl.position.set(0, 0, 0);
      tmpl.rotation.set(0, 0, 0);
      tmpl.scale.setScalar(1);
      tmpl.updateMatrixWorld(true);

      const parts: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; localMat: THREE.Matrix4 }[] = [];
      tmpl.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.envMapIntensity = 0.62;
            if (mat.name.includes('PasarBulbGlow') && !this.bulbGlowMats.includes(mat)) {
              this.bulbGlowMats.push(mat);
            }
          }
        }
        parts.push({ geo: m.geometry, mat: m.material, localMat: m.matrixWorld.clone() });
      });

      const anyCastShadow = list.some((p) => p.castShadow);
      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geo, part.mat, list.length);
        inst.castShadow = anyCastShadow;
        inst.receiveShadow = true;
        list.forEach((p, idx) => {
          dummy.position.set(p.x, this.getHeight(p.x, p.z), p.z);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.setScalar(p.scale ?? 1);
          dummy.updateMatrix();
          combined.multiplyMatrices(dummy.matrix, part.localMat);
          inst.setMatrixAt(idx, combined);
        });
        inst.instanceMatrix.needsUpdate = true;
        this.glbGroup.add(inst);
      }
    }

    // 2. Mount animated Pasar villagers individually so each sways/chats independently
    for (const p of villagerPlacements) {
      const src = packScene.getObjectByName(p.name);
      if (!src) continue;
      const clone = src.clone(true);
      const gy = this.getHeight(p.x, p.z);
      clone.position.set(p.x, gy, p.z);
      clone.rotation.set(0, p.rotY, 0);
      if (p.scale && p.scale !== 1) clone.scale.setScalar(p.scale);
      clone.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        m.castShadow = Boolean(p.castShadow);
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) mat.envMapIntensity = 0.62;
        }
      });
      this.glbGroup.add(clone);
      this.villagers.push({
        obj: clone,
        baseY: gy,
        baseRotY: p.rotY,
        phase: p.phase ?? 0,
        speed: 1.5 + ((p.phase ?? 0) % 0.8),
      });
    }
  }

  public isNearPasarKios(x: number, z: number): boolean {
    return Math.hypot(x - PASAR_KIOS_POS.x, z - PASAR_KIOS_POS.z) < 3.15;
  }

  public getSnackPickupPosition(): THREE.Vector3 {
    return this.snackPickupGroup.position;
  }

  public setSnackPickupState(active: boolean, accentHex = 0x38bdf8): void {
    this.snackActive = active;
    this.snackAccentHex = accentHex;
    this.snackPickupGroup.visible = active;
    if (active) {
      this.tmpColor.setHex(accentHex).multiplyScalar(1.8);
      (this.snackOrbMesh.material as THREE.MeshBasicMaterial).color.copy(this.tmpColor);
      (this.snackBeamMesh.material as THREE.MeshBasicMaterial).color.setHex(accentHex);
    }
  }

  public update(dt: number, elapsedTime: number, dayProgress: number, windActive: boolean): void {
    // 1. Warm Pasar incandescent bulbs glow richer as sunset -> Magrib approaches
    const duskGlow = THREE.MathUtils.smoothstep(dayProgress, 0.25, 0.78);
    const flicker = 1.0 + Math.sin(elapsedTime * 6.5) * 0.04;
    for (const mat of this.bulbGlowMats) {
      mat.emissiveIntensity = (0.65 + duskGlow * 3.1) * flicker;
    }
    this.festoonBulbMat.color.setRGB(
      (1.1 + duskGlow * 1.1) * flicker,
      (0.85 + duskGlow * 0.78) * flicker,
      0.38 + duskGlow * 0.25,
    );
    this.festoonHaloMat.opacity = (0.12 + duskGlow * 0.56) * flicker;
    this.festoonHaloInst.visible = this.festoonHaloMat.opacity > 0.04;

    // 2. Fluttering market pennant flags reacting to afternoon wind
    const stepHeavy = windActive || ((++this.animTick & 1) === 0);
    if (stepHeavy) {
      const windMult = windActive ? 2.6 : 1.0;
      const swayAmp = windActive ? 0.52 : 0.16;
      for (let i = 0; i < this.pennantBase.length; i++) {
        const b = this.pennantBase[i];
        const swing = Math.sin(elapsedTime * 3.2 * windMult + b.phase) * swayAmp;
        this.dummy.position.copy(b.pos);
        this.dummy.rotation.set(swing, b.yaw + Math.PI * 0.5, swing * 0.45);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.pennantInst.setMatrixAt(i, this.dummy.matrix);
      }
      this.pennantInst.instanceMatrix.needsUpdate = true;

      // 3. Lively gently animated market villagers (chatting, fanning, browsing)
      for (const v of this.villagers) {
        v.obj.position.y = v.baseY + Math.abs(Math.sin(elapsedTime * v.speed + v.phase)) * 0.032;
        v.obj.rotation.y = v.baseRotY + Math.sin(elapsedTime * 0.75 + v.phase) * 0.24;
        v.obj.rotation.z = Math.sin(elapsedTime * v.speed * 0.8 + v.phase) * 0.03;
      }
    }

    // 4. Rising warm charcoal sate smoke plumes
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const sp = this.smokePuffs[i];
      sp.age += dt * (windActive ? 1.45 : 1.0);
      if (sp.age >= sp.maxAge) sp.age -= sp.maxAge;
      const t = sp.age / sp.maxAge;
      const windPush = windActive ? 2.2 : 1.0;
      this.dummy.position.set(
        sp.originX + sp.driftX * t * 2.2 * windPush + Math.sin(elapsedTime * 1.4 + sp.phase) * 0.22 * t,
        sp.originY + t * 3.8,
        sp.originZ + sp.driftZ * t * 1.8 * windPush,
      );
      this.dummy.rotation.set(0, elapsedTime * 0.35 + sp.phase, t * 0.9);
      const sc = Math.sin(t * Math.PI) * (0.65 + t * 1.45);
      this.dummy.scale.setScalar(Math.max(0.01, sc));
      this.dummy.updateMatrix();
      this.smokeInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.smokeInst.instanceMatrix.needsUpdate = true;

    // 5. High-flying 1990s diamond kites dancing in golden-hour wind
    for (const k of this.kites) {
      const spd = k.speed * (windActive ? 1.8 : 1.0);
      k.root.position.set(
        k.baseX + Math.sin(elapsedTime * spd + k.phase) * (windActive ? 3.2 : 1.7),
        k.baseY + Math.sin(elapsedTime * spd * 1.4 + k.phase * 1.3) * (windActive ? 1.4 : 0.75),
        k.baseZ + Math.cos(elapsedTime * spd * 0.8 + k.phase) * 1.2,
      );
      k.root.rotation.set(
        0.35 + Math.sin(elapsedTime * spd * 1.7 + k.phase) * 0.22,
        Math.sin(elapsedTime * 0.5 + k.phase) * 0.5,
        Math.sin(elapsedTime * spd * 2.1 + k.phase) * (windActive ? 0.45 : 0.24),
      );
      k.tail.rotation.z = Math.sin(elapsedTime * (windActive ? 9.0 : 4.8) + k.phase) * 0.28;
    }

    // 6. Foreground Kios ring & Pasar Jajanan power-up orb
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.4);
    const ringMat = this.kiosRingMesh.material as THREE.MeshBasicMaterial;
    if (this.snackActive) {
      ringMat.color.setHex(this.snackAccentHex);
      ringMat.opacity = 0.42 + pulse * 0.42;
      this.kiosRingMesh.scale.setScalar(0.96 + pulse * 0.12);
      this.snackOrbMesh.rotation.y = elapsedTime * 2.4;
      this.snackOrbMesh.rotation.x = elapsedTime * 1.4;
      this.snackOrbMesh.position.y = Math.sin(elapsedTime * 3.8) * 0.18;
      (this.snackBeamMesh.material as THREE.MeshBasicMaterial).opacity = 0.16 + pulse * 0.20;
    } else {
      ringMat.color.setHex(0x38bdf8);
      ringMat.opacity = 0.18 + pulse * 0.16;
      this.kiosRingMesh.scale.setScalar(0.98 + pulse * 0.04);
    }
  }
}
