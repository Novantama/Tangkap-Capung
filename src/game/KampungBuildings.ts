import * as THREE from 'three';
import villageLayout from '../config/mega/village-houses-layout.json';
import { assetUrl } from './WebGLPreflight';

export interface SolidBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface MegaBuildingSpec {
  id: string;
  role: string;
  posXZ: number[];
  yawDeg: number;
  facade: string;
  roofType: string;
  decal: string;
}

function buildCrossedPlantGeo(width: number, height: number, planes = 2): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const hw = width * 0.5;
  for (let p = 0; p < planes; p++) {
    const ang = (p / planes) * Math.PI;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const base = p * 4;
    positions.push(
      -hw * ca, 0, -hw * sa,
      hw * ca, 0, hw * sa,
      -hw * ca, height, -hw * sa,
      hw * ca, height, hw * sa,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 1990s Indonesian Kampung Neighborhood built from `src/config/mega/village-houses-layout.json`
 * and `public/assets/mega/` (PBR facades, clay tiles, rusty zinc, teak pillars, river-stone plinths,
 * 90s kampung decals, non-spherical crossed-plane porch plants, and 90s clothesline).
 */
export class KampungBuildings {
  public readonly group = new THREE.Group();
  public readonly solidBoxes: SolidBox[] = [];
  public readonly poleColliders: { x: number; z: number; radius: number }[] = [];
  public readonly porchFlowerPerches: THREE.Vector3[] = [];
  public readonly clotheslinePos = new THREE.Vector3(12.75, 1.35, -14.3);

  private readonly texLoader = new THREE.TextureLoader();
  private readonly porchLampMats: THREE.MeshStandardMaterial[] = [];
  private readonly porchHaloMats: THREE.SpriteMaterial[] = [];
  private readonly lampHaloTex: THREE.CanvasTexture;
  private readonly mushollaGlowMats: THREE.MeshStandardMaterial[] = [];
  private readonly warungLight: THREE.PointLight;
  private readonly swayMeshes: THREE.Object3D[] = [];

  private readonly woodBeamMat: THREE.MeshStandardMaterial;
  private readonly teakPostMat: THREE.MeshStandardMaterial;
  private readonly stonePlinthMat: THREE.MeshStandardMaterial;
  private readonly clayRoofMat: THREE.MeshStandardMaterial;
  private readonly zincRoofMat: THREE.MeshStandardMaterial;
  private readonly bambooMat: THREE.MeshStandardMaterial;
  private readonly weatheredPlasterTex: THREE.CanvasTexture;
  private readonly plasterNormalTex: THREE.Texture;
  private readonly potMat = new THREE.MeshStandardMaterial({ color: 0x8f4328, roughness: 0.86 });
  private readonly terraceMats: THREE.MeshStandardMaterial[];
  private readonly plantMats: THREE.MeshStandardMaterial[];
  private readonly plantGeo2 = buildCrossedPlantGeo(0.76, 0.72, 2);
  private readonly plantGeo3 = buildCrossedPlantGeo(0.68, 0.64, 3);
  private readonly facadeCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly getHeight: (x: number, z: number) => number;
  private readonly shopGlbAnchors: {
    name: string;
    parent: THREE.Group;
    pos: THREE.Vector3;
    rotY: number;
    scale: number;
    fallback: THREE.Object3D;
  }[] = [];
  private readonly buildingGlbSlots: { glbName: string; holder: THREE.Group }[] = [];
  private readonly porchPotSlots: { holder: THREE.Group; x: number; z: number; rotY: number }[] = [];
  private readonly gangSignSlots: { group: THREE.Group; x: number; y: number; z: number; rotY: number }[] = [];
  private readonly fallbackBgGroup = new THREE.Group();
  private readonly bgHouseSpots: [number, number, number][] = [];

  constructor(getHeight: (x: number, z: number) => number) {
    this.getHeight = getHeight;

    // Soft warm radial halo texture for hanging porch bulbs & Pos Ronda lamp
    const hc = document.createElement('canvas');
    hc.width = 64;
    hc.height = 64;
    const hctx = hc.getContext('2d')!;
    const hgrad = hctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    hgrad.addColorStop(0.0, 'rgba(255, 214, 120, 0.85)');
    hgrad.addColorStop(0.35, 'rgba(255, 196, 92, 0.35)');
    hgrad.addColorStop(1.0, 'rgba(255, 180, 70, 0.0)');
    hctx.fillStyle = hgrad;
    hctx.fillRect(0, 0, 64, 64);
    this.lampHaloTex = new THREE.CanvasTexture(hc);
    this.lampHaloTex.colorSpace = THREE.SRGBColorSpace;

    const loadTex = (rel: string, isColor: boolean, rx = 1, ry = 1) => {
      const t = this.texLoader.load(assetUrl(rel));
      t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = rx > 1 || ry > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.wrapT = rx > 1 || ry > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      if (rx > 1 || ry > 1) t.repeat.set(rx, ry);
      t.anisotropy = 8;
      return t;
    };

    const loadTileTex = (rel: string, isColor: boolean, rx: number, ry: number) => {
      const t = this.texLoader.load(assetUrl(rel));
      t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = 8;
      return t;
    };

    this.woodBeamMat = new THREE.MeshStandardMaterial({
      map: loadTileTex('assets/ultimate/surfaces/07_atap_kayu_lisplang_ukir.jpg', true, 3, 1),
      normalMap: loadTileTex('assets/ultimate/pbr/07_atap_kayu_lisplang_ukir_normal.jpg', false, 3, 1),
      roughnessMap: loadTileTex('assets/ultimate/pbr/07_atap_kayu_lisplang_ukir_roughness.jpg', false, 3, 1),
      roughness: 0.84,
      envMapIntensity: 0.48,
    });

    this.teakPostMat = new THREE.MeshStandardMaterial({
      map: loadTileTex('assets/ultimate/surfaces/07_atap_kayu_lisplang_ukir.jpg', true, 1, 2),
      normalMap: loadTileTex('assets/ultimate/pbr/07_atap_kayu_lisplang_ukir_normal.jpg', false, 1, 2),
      roughnessMap: loadTileTex('assets/ultimate/pbr/07_atap_kayu_lisplang_ukir_roughness.jpg', false, 1, 2),
      roughness: 0.84,
      envMapIntensity: 0.45,
    });

    this.stonePlinthMat = new THREE.MeshStandardMaterial({
      map: loadTileTex('assets/ultimate/surfaces/10_pondasi_batu_kali_lumut.jpg', true, 4, 1),
      normalMap: loadTileTex('assets/ultimate/pbr/10_pondasi_batu_kali_lumut_normal.jpg', false, 4, 1),
      roughnessMap: loadTileTex('assets/ultimate/pbr/10_pondasi_batu_kali_lumut_roughness.jpg', false, 4, 1),
      roughness: 0.90,
      envMapIntensity: 0.38,
    });

    this.clayRoofMat = new THREE.MeshStandardMaterial({
      map: loadTileTex('assets/ultimate/surfaces/06_atap_genteng_tanah_liat.jpg', true, 3, 2),
      normalMap: loadTileTex('assets/ultimate/pbr/06_atap_genteng_tanah_liat_normal.jpg', false, 3, 2),
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: loadTileTex('assets/ultimate/pbr/06_atap_genteng_tanah_liat_roughness.jpg', false, 3, 2),
      roughness: 0.80,
      envMapIntensity: 0.48,
    });

    this.zincRoofMat = new THREE.MeshStandardMaterial({
      map: loadTileTex('assets/mega/materials/seng_gelombang_karat.jpg', true, 2, 2),
      roughness: 0.56,
      metalness: 0.48,
      envMapIntensity: 0.6,
    });

    this.bambooMat = new THREE.MeshStandardMaterial({
      map: loadTileTex('assets/mega/materials/bambu_tiang_segar.jpg', true, 1, 2),
      roughness: 0.78,
    });

    // Procedural weathered 1990s kampung lime-plaster stucco texture (cracks, rain drips & mossy base!)
    const pc = document.createElement('canvas');
    pc.width = 512;
    pc.height = 512;
    const pctx = pc.getContext('2d')!;
    pctx.fillStyle = '#e5dfd2';
    pctx.fillRect(0, 0, 512, 512);
    let pSeed = 199701;
    const pRand = () => {
      pSeed = (pSeed * 16807) % 2147483647;
      return (pSeed - 1) / 2147483646;
    };
    for (let i = 0; i < 2400; i++) {
      const px = pRand() * 512;
      const py = pRand() * 512;
      const pr = 4 + pRand() * 16;
      const shade = 205 + Math.round((pRand() - 0.5) * 40);
      pctx.fillStyle = `rgba(${shade},${shade - 6},${shade - 15},0.16)`;
      pctx.beginPath();
      pctx.arc(px, py, pr, 0, Math.PI * 2);
      pctx.fill();
    }
    // Rain-drip patina from top eaves
    const topGrad = pctx.createLinearGradient(0, 0, 0, 120);
    topGrad.addColorStop(0, 'rgba(68, 56, 42, 0.34)');
    topGrad.addColorStop(1, 'rgba(68, 56, 42, 0.0)');
    pctx.fillStyle = topGrad;
    pctx.fillRect(0, 0, 512, 120);
    // Damp mossy band along bottom 18%
    const botGrad = pctx.createLinearGradient(0, 415, 0, 512);
    botGrad.addColorStop(0, 'rgba(66, 78, 50, 0.0)');
    botGrad.addColorStop(1, 'rgba(54, 66, 42, 0.44)');
    pctx.fillStyle = botGrad;
    pctx.fillRect(0, 415, 512, 97);
    // Subtle hairline stucco cracks
    pctx.strokeStyle = 'rgba(72, 64, 52, 0.28)';
    pctx.lineWidth = 1.2;
    for (let c = 0; c < 12; c++) {
      let cx = pRand() * 512;
      let cy = 60 + pRand() * 380;
      pctx.beginPath();
      pctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (pRand() - 0.5) * 28;
        cy += 10 + pRand() * 20;
        pctx.lineTo(cx, cy);
      }
      pctx.stroke();
    }
    this.weatheredPlasterTex = new THREE.CanvasTexture(pc);
    this.weatheredPlasterTex.colorSpace = THREE.SRGBColorSpace;
    this.weatheredPlasterTex.wrapS = THREE.RepeatWrapping;
    this.weatheredPlasterTex.wrapT = THREE.RepeatWrapping;
    this.weatheredPlasterTex.repeat.set(2, 1);
    this.weatheredPlasterTex.anisotropy = 4;
    this.plasterNormalTex = loadTileTex('assets/ultimate/pbr/11_jalan_tanah_kampung_normal.jpg', false, 2, 1);

    const ultimateTegelMat = new THREE.MeshStandardMaterial({
      map: loadTileTex('assets/ultimate/surfaces/12_tegel_kunci_90s.jpg', true, 4, 2),
      normalMap: loadTileTex('assets/ultimate/pbr/12_tegel_kunci_90s_normal.jpg', false, 4, 2),
      roughnessMap: loadTileTex('assets/ultimate/pbr/12_tegel_kunci_90s_roughness.jpg', false, 4, 2),
      roughness: 0.68,
    });

    this.terraceMats = [
      ultimateTegelMat,
      new THREE.MeshStandardMaterial({ map: loadTileTex('assets/mega/materials/tegel_teras_terakota.jpg', true, 4, 2), roughness: 0.72 }),
      new THREE.MeshStandardMaterial({ map: loadTileTex('assets/mega/materials/tegel_kunci_hijau.jpg', true, 4, 2), roughness: 0.70 }),
    ];

    // Photorealistic Ultimate Pack non-spherical crossed-plane porch plants (ZERO SphereGeometry!)
    const plantAssets = [
      'assets/ultimate/sprites/17_tanaman_hias_soka_bougenville_alpha.png',
      'assets/ultimate/sprites/18_semak_kembang_sepatu_melati_alpha.png',
      'assets/mega/hero/10_tanaman_hias_pekarangan_alpha.png',
    ];
    this.plantMats = plantAssets.map(
      (rel) =>
        new THREE.MeshStandardMaterial({
          map: loadTex(rel, true, 1, 1),
          alphaTest: 0.4,
          transparent: false,
          side: THREE.DoubleSide,
          roughness: 0.68,
          envMapIntensity: 0.48,
        }),
    );

    // 1 shared PointLight at Warung Bu Siti (Pos Ronda uses the other PointLight in Environment -> 2 total!)
    this.warungLight = new THREE.PointLight(0xffcb6e, 0.0, 15, 1.6);
    this.warungLight.position.set(7.0, getHeight(7.0, -15.5) + 2.4, -15.5);
    this.group.add(this.warungLight);

    // Build all 7 kampung buildings from `village-houses-layout.json`
    const buildings = villageLayout.buildings as MegaBuildingSpec[];
    buildings.forEach((b, idx) => {
      if (b.role === 'musholla_background') {
        this.buildMusholla(b);
      } else if (b.role === 'pos_ronda') {
        this.buildPosRonda(b);
      } else {
        this.buildResidentOrWarungHouse(b, idx);
      }
    });

    this.buildGangSignpostsAndUmbul();
    this.buildClothesline90s();
    this.buildPondWarningSign();
    this.buildExtraShops90s();
    this.buildBackgroundCluster();
  }

  private createSignCanvasTexture(
    title: string,
    subtitle: string,
    bgHex: string,
    borderHex: string,
    titleHex: string,
  ): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 488, 168);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = titleHex;
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(title, 256, 74);
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(subtitle, 256, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private createStripedAwningTexture(colorA: string, colorB: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const stripes = 8;
    const sw = c.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(i * sw, 0, sw, c.height);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private getFacadeMaterial(facadePath: string, buildingId?: string): THREE.MeshStandardMaterial {
    // Route directly to Photorealistic Ultimate Pack 3-variation facades + Warung bilik bambu!
    let resolved = facadePath;
    if (buildingId === 'rumah_04') {
      resolved = 'assets/ultimate/surfaces/04_rumah_biru_nako_facade.jpg';
    } else if (facadePath.includes('02_rumah_krem_facade')) {
      resolved = 'assets/ultimate/surfaces/02_rumah_krem_facade.jpg';
    } else if (facadePath.includes('03_rumah_hijau_kayu_facade')) {
      resolved = 'assets/ultimate/surfaces/03_rumah_hijau_kayu_facade.jpg';
    } else if (facadePath.includes('04_warung_bilik_bambu')) {
      resolved = 'assets/ultimate/surfaces/05_warung_bilik_bambu.jpg';
    }

    const cached = this.facadeCache.get(resolved);
    if (cached) return cached;

    const map = this.texLoader.load(assetUrl(resolved));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;

    const baseName = resolved.split('/').pop()?.replace(/\.(jpg|png)$/i, '') ?? '';
    const isUltimate = resolved.includes('assets/ultimate/');
    const pbrDir = isUltimate ? 'assets/ultimate/pbr' : 'assets/mega/pbr';
    const normalMap = this.texLoader.load(assetUrl(`${pbrDir}/${baseName}_normal.jpg`));
    normalMap.colorSpace = THREE.NoColorSpace;
    const roughnessMap = this.texLoader.load(assetUrl(`${pbrDir}/${baseName}_roughness.jpg`));
    roughnessMap.colorSpace = THREE.NoColorSpace;
    const aoMap = isUltimate ? this.texLoader.load(assetUrl(`${pbrDir}/${baseName}_ao.jpg`)) : null;
    if (aoMap) aoMap.colorSpace = THREE.NoColorSpace;

    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap,
      aoMap: aoMap ?? undefined,
      aoMapIntensity: 0.65,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.48,
    });
    this.facadeCache.set(resolved, mat);
    return mat;
  }

  private makeDecalMesh(decalPath: string, width: number, height: number): THREE.Mesh {
    const tex = this.texLoader.load(assetUrl(decalPath));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.2,
      transparent: true,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  }

  private loadTileTex(rel: string, isColor: boolean, rx: number, ry: number): THREE.Texture {
    const t = this.texLoader.load(assetUrl(rel));
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    return t;
  }

  private buildResidentOrWarungHouse(spec: MegaBuildingSpec, idx: number): void {
    const [x, z] = spec.posXZ;
    const rotY = THREE.MathUtils.degToRad(spec.yawDeg);
    const isWarung = spec.role === 'warung';
    const w = isWarung ? 6.6 : 7.4;
    const d = isWarung ? 4.8 : 5.4;
    const wallH = 2.9;
    const terraceD = 1.75;

    const holder = new THREE.Group();
    const gy = this.getHeight(x, z);
    holder.position.set(x, gy, z);
    holder.rotation.y = rotY;

    const sideWallColors = [0xd9c7a6, 0xaec4a8, 0xccbba0, 0xb0c2c7, 0xcfc7b6];
    const sideWallMat = isWarung
      ? new THREE.MeshStandardMaterial({
          map: this.loadTileTex('assets/ultimate/surfaces/05_warung_bilik_bambu.jpg', true, 2, 1),
          normalMap: this.loadTileTex('assets/ultimate/pbr/05_warung_bilik_bambu_normal.jpg', false, 2, 1),
          roughnessMap: this.loadTileTex('assets/ultimate/pbr/05_warung_bilik_bambu_roughness.jpg', false, 2, 1),
          color: 0xd8c9b0,
          roughness: 0.88,
          envMapIntensity: 0.42,
        })
      : new THREE.MeshStandardMaterial({
          map: this.weatheredPlasterTex,
          normalMap: this.plasterNormalTex,
          normalScale: new THREE.Vector2(0.35, 0.35),
          color: sideWallColors[idx % sideWallColors.length],
          roughness: 0.92,
          envMapIntensity: 0.36,
        });
    const facadeMat = this.getFacadeMaterial(spec.facade, spec.id);

    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c4,
      emissive: 0xffc759,
      emissiveIntensity: 0.08,
      roughness: 0.15,
    });
    this.porchLampMats.push(lampMat);

    // River-stone foundation plinth
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.55, 1.4, d + terraceD + 0.55),
      this.stonePlinthMat,
    );
    plinth.position.set(0, -0.35, terraceD * 0.5);
    plinth.receiveShadow = true;
    holder.add(plinth);

    // Tiled 90s terrace (tegel terakota / tegel kunci)
    const terrace = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.45, 0.14, terraceD + 0.35),
      this.terraceMats[idx % this.terraceMats.length],
    );
    terrace.position.set(0, 0.36, d * 0.5 + terraceD * 0.5);
    terrace.receiveShadow = true;
    holder.add(terrace);

    // House body
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), sideWallMat);
    body.position.set(0, 0.32 + wallH * 0.5, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    holder.add(body);

    // PBR Front Facade Panel
    const facadePanel = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.98, wallH * 0.98), facadeMat);
    facadePanel.position.set(0, 0.32 + wallH * 0.5, d * 0.5 + 0.025);
    facadePanel.receiveShadow = true;
    holder.add(facadePanel);

    // Side-wall recessed dark teak krepyak louver windows on resident houses
    if (!isWarung) {
      const darkWindowMat = new THREE.MeshStandardMaterial({ color: 0x261c14, roughness: 0.72 });
      [-1, 1].forEach((side) => {
        const sx = side * (w * 0.5 + 0.012);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.92), this.teakPostMat);
        frame.position.set(sx, 1.82, -0.35);
        holder.add(frame);
        const recess = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.72, 0.76), darkWindowMat);
        recess.position.set(sx + side * 0.018, 1.82, -0.35);
        holder.add(recess);
        for (let sl = -2; sl <= 2; sl++) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.76), this.woodBeamMat);
          slat.position.set(sx + side * 0.028, 1.82 + sl * 0.13, -0.35);
          holder.add(slat);
        }
      });
    }

    // Roof (clay genteng limasan / pelana, or corrugated zinc for Warung Bu Siti)
    const roofBaseY = 0.32 + wallH;
    const roofOverW = w + 1.25;
    const roofOverD = d + terraceD + 1.25;
    const roofCenterZ = terraceD * 0.42;
    const activeRoofMat = spec.roofType === 'pelana_seng' ? this.zincRoofMat : this.clayRoofMat;

    if (spec.roofType.startsWith('limasan')) {
      const geo = new THREE.ConeGeometry(1, 2.15, 4);
      geo.rotateY(Math.PI / 4);
      const roof = new THREE.Mesh(geo, activeRoofMat);
      roof.scale.set(roofOverW * 0.78, 1, roofOverD * 0.78);
      roof.position.set(0, roofBaseY + 1.0, roofCenterZ);
      roof.castShadow = true;
      roof.receiveShadow = true;
      holder.add(roof);
    } else {
      const ridgeH = 2.0;
      const halfW = roofOverW * 0.5;
      const halfD = roofOverD * 0.5;
      const verts = new Float32Array([
        -halfW, 0, halfD, halfW, 0, halfD, halfW, ridgeH, 0,
        -halfW, 0, halfD, halfW, ridgeH, 0, -halfW, ridgeH, 0,
        halfW, 0, -halfD, -halfW, 0, -halfD, -halfW, ridgeH, 0,
        halfW, 0, -halfD, -halfW, ridgeH, 0, halfW, ridgeH, 0,
        -halfW, 0, -halfD, -halfW, 0, halfD, -halfW, ridgeH, 0,
        halfW, 0, halfD, halfW, 0, -halfD, halfW, ridgeH, 0,
      ]);
      const uvs = new Float32Array([
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1,
      ]);
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      pGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      pGeo.computeVertexNormals();
      const roof = new THREE.Mesh(pGeo, activeRoofMat);
      roof.position.set(0, roofBaseY - 0.05, roofCenterZ);
      roof.castShadow = true;
      roof.receiveShadow = true;
      holder.add(roof);
    }

    // Wooden fascia / kaso rafters along eaves
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(roofOverW, 0.16, 0.12), this.woodBeamMat);
    fascia.position.set(0, roofBaseY - 0.02, roofCenterZ + roofOverD * 0.48);
    holder.add(fascia);

    // 4 Teak porch pillars
    const pillarZ = d * 0.5 + terraceD - 0.12;
    [-w * 0.44, -w * 0.18, w * 0.18, w * 0.44].forEach((px) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH - 0.05, 0.16), this.teakPostMat);
      col.position.set(px, 0.36 + (wallH - 0.05) * 0.5, pillarZ);
      col.castShadow = true;
      holder.add(col);
    });

    // Hanging warm yellow porch bulb + soft additive halo sprite
    const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), this.teakPostMat);
    lampCord.position.set(0, roofBaseY - 0.22, d * 0.5 + terraceD * 0.65);
    holder.add(lampCord);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), lampMat);
    bulb.position.set(0, roofBaseY - 0.42, d * 0.5 + terraceD * 0.65);
    holder.add(bulb);

    const haloMat = new THREE.SpriteMaterial({
      map: this.lampHaloTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.0,
    });
    this.porchHaloMats.push(haloMat);
    const halo = new THREE.Sprite(haloMat);
    halo.position.copy(bulb.position);
    halo.scale.set(1.35, 1.35, 1);
    holder.add(halo);

    // Primary decal (House number plate or Warung Bu Siti signboard)
    if (spec.decal) {
      if (isWarung) {
        const sign = this.makeDecalMesh(spec.decal, 2.35, 0.72);
        sign.position.set(0, roofBaseY - 0.18, roofCenterZ + roofOverD * 0.49 + 0.06);
        holder.add(sign);
      } else {
        const numPlate = this.makeDecalMesh(spec.decal, 0.54, 0.36);
        numPlate.position.set(w * 0.38, 2.35, d * 0.5 + 0.05);
        holder.add(numPlate);
      }
    }

    // Extra 90s nostalgia decals on specific houses
    if (spec.id === 'rumah_01') {
      const pbb = this.makeDecalMesh('assets/mega/decals/stiker_lunas_pbb_97.svg', 0.42, 0.26);
      pbb.position.set(-0.78, 1.95, d * 0.5 + 0.05);
      holder.add(pbb);
    } else if (spec.id === 'rumah_02') {
      const cal = this.makeDecalMesh('assets/mega/decals/kalender_dinding_1997.svg', 0.48, 0.68);
      cal.position.set(-1.15, 1.88, d * 0.5 + 0.05);
      holder.add(cal);
    } else if (spec.id === 'rumah_04') {
      const dog = this.makeDecalMesh('assets/mega/decals/papan_awas_anjing.svg', 0.62, 0.42);
      dog.position.set(w * 0.44, 1.45, pillarZ + 0.10);
      holder.add(dog);
    }

    // Warung Bu Siti counter + glass snack display + wooden bench
    if (isWarung) {
      const warung = new THREE.Group();
      warung.position.set(-0.4, 0.42, d * 0.5 + terraceD * 0.68);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.72), this.teakPostMat);
      counter.position.y = 0.45;
      counter.castShadow = true;
      warung.add(counter);

      // Crisp framed-glass 1990s Warung etalase with wooden shelves & colorful kerupuk jars
      const etalaseGroup = new THREE.Group();
      etalaseGroup.position.set(-0.35, 1.18, 0);
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0xdff2f6,
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      });
      const glassBox = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.58, 0.48), glassMat);
      etalaseGroup.add(glassBox);

      // Wooden frame corner posts & top/mid/bottom shelf planks
      [[-0.64, -0.22], [0.64, -0.22], [-0.64, 0.22], [0.64, 0.22]].forEach(([fx, fz]) => {
        const fp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.60, 0.04), this.teakPostMat);
        fp.position.set(fx, 0, fz);
        etalaseGroup.add(fp);
      });
      [-0.28, 0.0, 0.28].forEach((sy) => {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.032, 0.48), this.teakPostMat);
        shelf.position.set(0, sy, 0);
        etalaseGroup.add(shelf);
      });

      const snackCols = [0xdc2626, 0xf59e0b, 0x16a34a, 0x2563eb, 0xeab308, 0xec4899];
      const lidCols = [0xb91c1c, 0x1d4ed8, 0xdc2626, 0x2563eb, 0xb91c1c, 0x1d4ed8];
      snackCols.forEach((col, si) => {
        const rowY = si < 3 ? -0.17 : 0.11;
        const colX = -0.38 + (si % 3) * 0.36;
        const jar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.078, 0.072, 0.20, 8),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 }),
        );
        jar.position.set(colX, rowY, 0.02);
        etalaseGroup.add(jar);
        const lid = new THREE.Mesh(
          new THREE.CylinderGeometry(0.082, 0.082, 0.032, 8),
          new THREE.MeshStandardMaterial({ color: lidCols[si], roughness: 0.42 }),
        );
        lid.position.set(colX, rowY + 0.105, 0.02);
        etalaseGroup.add(lid);
      });
      warung.add(etalaseGroup);

      // 3 hanging colorful "rencengan" snack sachet strips from left roof beam
      const stripColors = [0xef4444, 0xf59e0b, 0x22c55e];
      stripColors.forEach((sc, si) => {
        const sx = -w * 0.28 + si * 0.24;
        for (let pk = 0; pk < 4; pk++) {
          const pkt = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.16, 0.03),
            new THREE.MeshStandardMaterial({ color: sc, roughness: 0.45 }),
          );
          pkt.position.set(sx, roofBaseY - 0.35 - pk * 0.175, pillarZ - 0.04);
          holder.add(pkt);
        }
      });

      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.42, 0.42), this.woodBeamMat);
      bench.position.set(0.35, 0.21, 0.92);
      bench.castShadow = true;
      warung.add(bench);

      // A-frame chalk menu board beside Warung Bu Siti bench
      const menuGroup = new THREE.Group();
      menuGroup.position.set(2.35, 0.48, d * 0.5 + terraceD + 0.52);
      menuGroup.rotation.y = -0.35;
      const menuTex = this.createSignCanvasTexture(
        'WARUNG BU SITI',
        'ES LILIN Rp 200 • GORENGAN • MIE REBUS',
        '#1f2937',
        '#d97706',
        '#fde68a',
      );
      const boardFace = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.62, 0.04),
        [
          this.teakPostMat,
          this.teakPostMat,
          this.teakPostMat,
          this.teakPostMat,
          new THREE.MeshStandardMaterial({ map: menuTex, roughness: 0.78 }),
          this.teakPostMat,
        ],
      );
      boardFace.position.y = 0.26;
      boardFace.rotation.x = -0.14;
      boardFace.castShadow = true;
      menuGroup.add(boardFace);
      const legBack = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.03), this.teakPostMat);
      legBack.position.set(0, 0.20, -0.16);
      legBack.rotation.x = 0.24;
      menuGroup.add(legBack);
      holder.add(menuGroup);

      // Blue plastic water gallon & red soda crate on right terrace corner
      const gallon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.48, 10),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22, transparent: true, opacity: 0.85 }),
      );
      gallon.position.set(w * 0.34, 0.66, d * 0.5 + terraceD * 0.62);
      gallon.castShadow = true;
      holder.add(gallon);
      this.shopGlbAnchors.push({
        name: 'GalonAir',
        parent: holder,
        pos: new THREE.Vector3(w * 0.34, 0.43, d * 0.5 + terraceD * 0.62),
        rotY: 0.3,
        scale: 1.0,
        fallback: gallon,
      });

      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.28, 0.34),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 }),
      );
      crate.position.set(w * 0.34 - 0.52, 0.56, d * 0.5 + terraceD * 0.62);
      crate.castShadow = true;
      holder.add(crate);
      this.shopGlbAnchors.push({
        name: 'KratBotol90s',
        parent: holder,
        pos: new THREE.Vector3(w * 0.34 - 0.52, 0.43, d * 0.5 + terraceD * 0.62),
        rotY: -0.15,
        scale: 1.0,
        fallback: crate,
      });

      holder.add(warung);
    }

    // Non-spherical crossed-plane ornamental porch pots (ZERO SphereGeometry!)
    [-w * 0.42, w * 0.42].forEach((px, pIdx) => {
      const pz = d * 0.5 + terraceD + 0.34;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.14, 0.30, 8), this.potMat);
      pot.position.set(px, 0.15, pz);
      pot.castShadow = true;
      holder.add(pot);

      const matIdx = (idx + pIdx) % this.plantMats.length;
      const geo = matIdx === 1 ? this.plantGeo3 : this.plantGeo2;
      const plant = new THREE.Mesh(geo, this.plantMats[matIdx]);
      plant.position.set(px, 0.26, pz);
      plant.rotation.y = idx * 0.9 + pIdx * 1.4;
      plant.scale.setScalar(0.95 + (pIdx % 2) * 0.18);
      holder.add(plant);

      const wp = new THREE.Vector3(px, 0.78, pz).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      this.porchFlowerPerches.push(new THREE.Vector3(x + wp.x, gy + wp.y, z + wp.z));
      this.porchPotSlots.push({ holder, x: px, z: pz, rotY: idx * 0.9 + pIdx * 1.4 });
    });

    this.group.add(holder);
    const glbName = isWarung
      ? 'WarungBuSiti'
      : spec.id === 'rumah_04'
        ? 'RumahBiruNako'
        : spec.roofType === 'pelana'
          ? 'RumahHijauPelana'
          : 'RumahKremLimasan';
    this.buildingGlbSlots.push({ glbName, holder });

    // Full-depth world-space AABB collider covering body, front terrace, pillars, pots & Warung counter
    const fwdOffset = terraceD * 0.55 + (isWarung ? 0.25 : 0.08);
    const cx = x + Math.sin(rotY) * fwdOffset;
    const cz = z + Math.cos(rotY) * fwdOffset;
    const fullW = w + 0.45;
    const fullD = d + terraceD + (isWarung ? 0.85 : 0.45);
    const cosR = Math.abs(Math.cos(rotY));
    const sinR = Math.abs(Math.sin(rotY));
    const effW = fullW * cosR + fullD * sinR;
    const effD = fullW * sinR + fullD * cosR;
    this.solidBoxes.push({
      minX: cx - effW * 0.5,
      maxX: cx + effW * 0.5,
      minZ: cz - effD * 0.5,
      maxZ: cz + effD * 0.5,
    });
  }

  private buildPosRonda(spec: MegaBuildingSpec): void {
    const [x, z] = spec.posXZ;
    const rotY = THREE.MathUtils.degToRad(spec.yawDeg);
    const gy = this.getHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    g.rotation.y = rotY;

    // Raised wooden/bamboo guard platform
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.55, 2.6), this.stonePlinthMat);
    base.position.y = 0.22;
    base.receiveShadow = true;
    g.add(base);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 2.5), this.woodBeamMat);
    floor.position.y = 0.54;
    floor.receiveShadow = true;
    g.add(floor);

    // 4 Corner teak posts
    [[-1.2, -1.1], [1.2, -1.1], [-1.2, 1.1], [1.2, 1.1]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 0.14), this.teakPostMat);
      post.position.set(px, 1.65, pz);
      post.castShadow = true;
      g.add(post);
    });

    // Back woven-bamboo wall (`04_warung_bilik_bambu.jpg`)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.65, 0.08), this.getFacadeMaterial(spec.facade));
    backWall.position.set(0, 1.38, -1.1);
    backWall.castShadow = true;
    g.add(backWall);

    // Hanging Kentongan (bamboo alarm drum)
    const kentongan = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.62, 8), this.bambooMat);
    kentongan.position.set(1.18, 1.95, 1.05);
    g.add(kentongan);

    // Clay tile Limasan roof
    const roofGeo = new THREE.ConeGeometry(1, 1.35, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, this.clayRoofMat);
    roof.scale.set(2.85, 1, 2.75);
    roof.position.y = 3.35;
    roof.castShadow = true;
    g.add(roof);

    // Pos Ronda signboard + Jadwal Ronda Malam decal!
    const sign = this.makeDecalMesh(spec.decal, 1.55, 0.48);
    sign.position.set(0, 2.68, 1.25);
    g.add(sign);

    const jadwal = this.makeDecalMesh('assets/mega/decals/jadwal_ronda_malam.svg', 0.72, 0.52);
    jadwal.position.set(-0.45, 1.68, -1.03);
    g.add(jadwal);

    // Warm Pos Ronda light bulb
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c4,
      emissive: 0xffc759,
      emissiveIntensity: 0.1,
      roughness: 0.15,
    });
    this.porchLampMats.push(lampMat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), lampMat);
    bulb.position.set(0, 2.52, 0.1);
    g.add(bulb);

    const prHaloMat = new THREE.SpriteMaterial({
      map: this.lampHaloTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.0,
    });
    this.porchHaloMats.push(prHaloMat);
    const prHalo = new THREE.Sprite(prHaloMat);
    prHalo.position.copy(bulb.position);
    prHalo.scale.set(1.35, 1.35, 1);
    prHalo.userData.keepOnArchUpgrade = true;
    g.add(prHalo);

    this.group.add(g);
    this.buildingGlbSlots.push({ glbName: 'PosRondaRT04', holder: g });
    this.solidBoxes.push({ minX: x - 1.55, maxX: x + 1.55, minZ: z - 1.55, maxZ: z + 1.55 });
  }

  private buildMusholla(spec: MegaBuildingSpec): void {
    const [mx, mz] = spec.posXZ;
    const rotY = THREE.MathUtils.degToRad(spec.yawDeg);
    const my = this.getHeight(mx, mz);
    const g = new THREE.Group();
    g.position.set(mx, my, mz);
    g.rotation.y = rotY;

    const wallMat = new THREE.MeshStandardMaterial({
      map: this.weatheredPlasterTex,
      color: 0xbcc8ba,
      roughness: 0.92,
      envMapIntensity: 0.34,
    });
    const trimGreen = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.78 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x6b4e2a,
      emissive: 0xd98a2b,
      emissiveIntensity: 0.08,
      roughness: 0.35,
    });
    this.mushollaGlowMats.push(winMat);

    const body = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.4, 7.0), wallMat);
    body.position.y = 1.7;
    g.add(body);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(7.85, 0.35, 7.25), trimGreen);
    trim.position.y = 3.35;
    g.add(trim);

    // 2-tier traditional Javanese tajug tumpang clay-tile roof
    const r1Geo = new THREE.ConeGeometry(1, 1.95, 4);
    r1Geo.rotateY(Math.PI / 4);
    const r1 = new THREE.Mesh(r1Geo, this.clayRoofMat);
    r1.scale.set(7.2, 1, 6.8);
    r1.position.y = 4.35;
    g.add(r1);

    const r2Geo = new THREE.ConeGeometry(1, 1.75, 4);
    r2Geo.rotateY(Math.PI / 4);
    const r2 = new THREE.Mesh(r2Geo, this.clayRoofMat);
    r2.scale.set(4.1, 1, 3.9);
    r2.position.y = 5.85;
    g.add(r2);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.65 }),
    );
    dome.position.y = 6.9;
    g.add(dome);

    [-1.9, 0, 1.9].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.12), winMat);
      win.position.set(wx, 1.95, 3.55);
      g.add(win);
    });

    this.group.add(g);
    this.buildingGlbSlots.push({ glbName: 'MushollaAlIkhlas', holder: g });
  }

  private makeBackedSignMesh(decalPath: string, width: number, height: number): THREE.Group {
    const grp = new THREE.Group();
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.06, height + 0.06, 0.03),
      this.teakPostMat,
    );
    grp.add(back);

    const tex = this.texLoader.load(assetUrl(decalPath));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.2,
      transparent: true,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      side: THREE.FrontSide,
    });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    face.position.z = 0.022;
    grp.add(face);
    return grp;
  }

  private buildGangSignpostsAndUmbul(): void {
    const openings = villageLayout.gangOpeningsXZ as { name: string; posXZ: number[]; decal: string }[];
    openings.forEach((op, idx) => {
      const [gx, gz] = op.posXZ;
      const gy = this.getHeight(gx, gz);
      const sg = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.35, 7), this.teakPostMat);
      post.position.set(gx, gy + 1.15, gz);
      post.castShadow = true;
      sg.add(post);

      const board = this.makeBackedSignMesh(op.decal, 1.15, 0.42);
      const rotY = idx === 0 ? 0.08 : 1.38;
      board.position.set(gx, gy + 2.05, gz + 0.04);
      board.rotation.y = rotY;
      sg.add(board);
      this.group.add(sg);
      this.gangSignSlots.push({ group: sg, x: gx, y: gy, z: gz, rotY });
      this.poleColliders.push({ x: gx, z: gz, radius: 0.22 });
    });

    // 17-Agustus Umbul-umbul colorful kampung pennants in collision-free roadside spots
    const umbulSpots: [number, number, number][] = [
      [-1.0, -15.6, 0.12],
      [1.7, -16.4, -0.12],
      [-11.8, -10.2, 0.22],
    ];
    for (const [ux, uz, rotY] of umbulSpots) {
      const uy = this.getHeight(ux, uz);
      const pivot = new THREE.Group();
      pivot.position.set(ux, uy, uz);
      pivot.rotation.y = rotY;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 3.8, 6), this.bambooMat);
      pole.position.set(0, 1.9, 0);
      pole.rotation.z = 0.06;
      pivot.add(pole);

      const flag = this.makeDecalMesh('assets/mega/decals/bendera_umbul_17an.svg', 0.62, 2.6);
      flag.position.set(0.32, 2.32, 0);
      flag.rotation.y = 0;
      this.swayMeshes.push(flag);
      pivot.add(flag);

      this.group.add(pivot);
      this.poleColliders.push({ x: ux, z: uz, radius: 0.22 });
    }
  }

  private buildClothesline90s(): void {
    // 90s Clothesline tucked cleanly in the side drying yard between Warung Bu Siti & Pos Ronda
    const p1 = new THREE.Vector3(11.6, this.getHeight(11.6, -14.8), -14.8);
    const p2 = new THREE.Vector3(13.9, this.getHeight(13.9, -13.8), -13.8);
    const midX = (p1.x + p2.x) * 0.5;
    const midZ = (p1.z + p2.z) * 0.5;
    const avgGroundY = (p1.y + p2.y) * 0.5;
    this.clotheslinePos.set(midX, avgGroundY + 1.35, midZ);

    const tex = this.texLoader.load(assetUrl('assets/ultimate/sprites/23_jemuran_baju_90s_alpha.png'));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;

    const clothMat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.48,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.88,
    });
    // Sprite already contains left/right bamboo poles — no duplicate 3D poles needed!
    const clothPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 1.52), clothMat);
    clothPlane.position.set(midX, avgGroundY + 0.72, midZ);
    clothPlane.rotation.y = -Math.atan2(p2.z - p1.z, p2.x - p1.x);
    clothPlane.castShadow = true;
    this.swayMeshes.push(clothPlane);
    this.group.add(clothPlane);

    this.solidBoxes.push({
      minX: 11.45,
      maxX: 14.05,
      minZ: -15.0,
      maxZ: -13.6,
    });
  }

  private buildPondWarningSign(): void {
    // Classic "Jaga Kebersihan / Dilarang Buang Sampah" signpost facing players approaching from north courtyard!
    const sx = -5.6;
    const sz = -0.7;
    const sy = this.getHeight(sx, sz);
    const rotY = Math.PI - 0.25;
    const holder = new THREE.Group();
    holder.position.set(sx, sy, sz);
    holder.rotation.y = rotY;

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 1.25, 6), this.teakPostMat);
    post.position.set(0, 0.62, 0);
    post.castShadow = true;
    holder.add(post);

    const sign = this.makeBackedSignMesh('assets/mega/decals/papan_dilarang_buang_sampah.svg', 0.72, 0.48);
    sign.position.set(0, 1.08, 0.048);
    holder.add(sign);

    this.group.add(holder);
    this.poleColliders.push({ x: sx, z: sz, radius: 0.22 });
  }

  private addShopSolidBox(x: number, z: number, rotY: number, fullW: number, fullD: number, fwdOffset: number): void {
    const cx = x + Math.sin(rotY) * fwdOffset;
    const cz = z + Math.cos(rotY) * fwdOffset;
    const cosR = Math.abs(Math.cos(rotY));
    const sinR = Math.abs(Math.sin(rotY));
    const effW = fullW * cosR + fullD * sinR;
    const effD = fullW * sinR + fullD * cosR;
    this.solidBoxes.push({
      minX: cx - effW * 0.5,
      maxX: cx + effW * 0.5,
      minZ: cz - effD * 0.5,
      maxZ: cz + effD * 0.5,
    });
  }

  private addPorchBulb(holder: THREE.Group, x: number, y: number, z: number): void {
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c4,
      emissive: 0xffc759,
      emissiveIntensity: 0.08,
      roughness: 0.15,
    });
    this.porchLampMats.push(lampMat);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 5), this.teakPostMat);
    cord.position.set(x, y + 0.17, z);
    holder.add(cord);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), lampMat);
    bulb.position.set(x, y, z);
    holder.add(bulb);
    const haloMat = new THREE.SpriteMaterial({
      map: this.lampHaloTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.0,
    });
    this.porchHaloMats.push(haloMat);
    const halo = new THREE.Sprite(haloMat);
    halo.position.copy(bulb.position);
    halo.scale.set(1.35, 1.35, 1);
    halo.userData.keepOnArchUpgrade = true;
    holder.add(halo);
  }

  private addPorchPot(
    holder: THREE.Group,
    px: number,
    pz: number,
    worldX: number,
    worldY: number,
    worldZ: number,
    rotY: number,
    variant: number,
  ): void {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.14, 0.30, 8), this.potMat);
    pot.position.set(px, 0.15, pz);
    pot.castShadow = true;
    holder.add(pot);
    const matIdx = variant % this.plantMats.length;
    const plant = new THREE.Mesh(matIdx === 1 ? this.plantGeo3 : this.plantGeo2, this.plantMats[matIdx]);
    plant.position.set(px, 0.26, pz);
    plant.rotation.y = variant * 1.1;
    holder.add(plant);
    const wp = new THREE.Vector3(px, 0.78, pz).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    this.porchFlowerPerches.push(new THREE.Vector3(worldX + wp.x, worldY + wp.y, worldZ + wp.z));
    this.porchPotSlots.push({ holder, x: px, z: pz, rotY: variant * 1.1 });
  }

  private buildExtraShops90s(): void {
    // 1. Toko Sembako & Es Lilin Pak Haji (Northeast road corner)
    {
      const x = 24.5;
      const z = -16.5;
      const rotY = THREE.MathUtils.degToRad(-22);
      const gy = this.getHeight(x, z);
      const w = 6.2;
      const d = 4.6;
      const wallH = 2.85;
      const terraceD = 1.65;
      const holder = new THREE.Group();
      holder.position.set(x, gy, z);
      holder.rotation.y = rotY;

      const wallMat = new THREE.MeshStandardMaterial({
        map: this.weatheredPlasterTex,
        normalMap: this.plasterNormalTex,
        color: 0xd4e2cf,
        roughness: 0.90,
      });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 1.35, d + terraceD + 0.5), this.stonePlinthMat);
      plinth.position.set(0, -0.34, terraceD * 0.5);
      plinth.receiveShadow = true;
      holder.add(plinth);
      const terrace = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.14, terraceD + 0.35), this.terraceMats[1]);
      terrace.position.set(0, 0.36, d * 0.5 + terraceD * 0.5);
      terrace.receiveShadow = true;
      holder.add(terrace);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
      body.position.set(0, 0.32 + wallH * 0.5, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      holder.add(body);

      // Folding wooden plank doors (pintu lipat kayu)
      const doorMat = new THREE.MeshStandardMaterial({ color: 0x3b6e58, roughness: 0.72 });
      for (let i = -2; i <= 2; i++) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.15, 0.08), doorMat);
        panel.position.set(i * 0.72, 1.44, d * 0.5 + 0.05);
        holder.add(panel);
      }

      // Clay limasan roof + blue-and-white striped zinc awning
      const roofGeo = new THREE.ConeGeometry(1, 2.0, 4);
      roofGeo.rotateY(Math.PI / 4);
      const roof = new THREE.Mesh(roofGeo, this.clayRoofMat);
      roof.scale.set((w + 1.1) * 0.78, 1, (d + terraceD + 1.0) * 0.78);
      roof.position.set(0, 0.32 + wallH + 0.92, terraceD * 0.35);
      roof.castShadow = true;
      holder.add(roof);

      const awningMat = new THREE.MeshStandardMaterial({
        map: this.createStripedAwningTexture('#1d4ed8', '#f8fafc'),
        roughness: 0.52,
        side: THREE.DoubleSide,
      });
      const awning = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.06, 1.85), awningMat);
      awning.position.set(0, 2.58, d * 0.5 + terraceD * 0.62);
      awning.rotation.x = 0.28;
      awning.castShadow = true;
      holder.add(awning);

      // Signboard
      const signTex = this.createSignCanvasTexture(
        'TOKO SEMBAKO PAK HAJI',
        'BERAS • GULA • ES LILIN • JAJANAN',
        '#1e3a8a',
        '#fbbf24',
        '#fef08a',
      );
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.85, 0.08),
        [
          this.teakPostMat, this.teakPostMat, this.teakPostMat, this.teakPostMat,
          new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.62 }), this.teakPostMat,
        ],
      );
      sign.position.set(0, 3.06, d * 0.5 + terraceD + 0.72);
      sign.castShadow = true;
      holder.add(sign);

      // 3 stacked burlap rice sacks (karung beras) + red soda crate
      const sackMat = new THREE.MeshStandardMaterial({ color: 0xc2a273, roughness: 0.92 });
      [
        [-1.95, 0.43, d * 0.5 + 0.65, 0.1],
        [-1.32, 0.43, d * 0.5 + 0.68, -0.18],
        [-1.65, 0.80, d * 0.5 + 0.60, 0.24],
      ].forEach(([sx, sy, sz, sr]) => {
        const sack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), sackMat);
        sack.scale.set(0.85, 0.72, 1.15);
        sack.position.set(sx, sy + 0.14, sz);
        sack.rotation.y = sr;
        sack.castShadow = true;
        holder.add(sack);
        this.shopGlbAnchors.push({
          name: 'KarungBeras',
          parent: holder,
          pos: new THREE.Vector3(sx, sy, sz),
          rotY: sr,
          scale: 0.92,
          fallback: sack,
        });
      });
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, 0.30, 0.36),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.60 }),
      );
      crate.position.set(1.85, 0.57, d * 0.5 + 0.72);
      crate.castShadow = true;
      holder.add(crate);
      this.shopGlbAnchors.push({
        name: 'KratBotol90s',
        parent: holder,
        pos: new THREE.Vector3(1.85, 0.43, d * 0.5 + 0.72),
        rotY: 0.12,
        scale: 1.05,
        fallback: crate,
      });

      // Colorful hanging sachet rencengan strips
      [0xef4444, 0x2563eb, 0xf59e0b].forEach((sc, si) => {
        for (let pk = 0; pk < 4; pk++) {
          const pkt = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.16, 0.03),
            new THREE.MeshStandardMaterial({ color: sc, roughness: 0.45 }),
          );
          pkt.position.set(0.85 + si * 0.24, 2.38 - pk * 0.18, d * 0.5 + terraceD * 0.86);
          holder.add(pkt);
        }
      });

      this.addPorchBulb(holder, 0, 2.42, d * 0.5 + terraceD * 0.62);
      this.addPorchPot(holder, -w * 0.44, d * 0.5 + terraceD + 0.26, x, gy, z, rotY, 0);
      this.addPorchPot(holder, w * 0.44, d * 0.5 + terraceD + 0.26, x, gy, z, rotY, 1);

      this.group.add(holder);
      this.buildingGlbSlots.push({ glbName: 'TokoSembakoPakHaji', holder });
      this.addShopSolidBox(x, z, rotY, w + 0.5, d + terraceD + 0.65, terraceD * 0.55);
    }

    // 2. Warung Kopi & Gorengan Mbak Yati (Southwest corner facing pond & south patch)
    {
      const x = -16.5;
      const z = 19.5;
      const rotY = THREE.MathUtils.degToRad(162);
      const gy = this.getHeight(x, z);
      const w = 5.4;
      const d = 3.8;
      const wallH = 2.6;
      const holder = new THREE.Group();
      holder.position.set(x, gy, z);
      holder.rotation.y = rotY;

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.9, d + 1.4), this.stonePlinthMat);
      plinth.position.set(0, -0.22, 0.5);
      plinth.receiveShadow = true;
      holder.add(plinth);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.12, d + 1.3), this.terraceMats[2]);
      floor.position.set(0, 0.28, 0.5);
      floor.receiveShadow = true;
      holder.add(floor);

      // Woven bamboo back & side walls (open front!)
      const bambooWallMat = this.getFacadeMaterial('assets/ultimate/surfaces/05_warung_bilik_bambu.jpg');
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, 0.14), bambooWallMat);
      backWall.position.set(0, 0.28 + wallH * 0.5, -d * 0.5);
      backWall.castShadow = true;
      holder.add(backWall);
      [-w * 0.5, w * 0.5].forEach((sx) => {
        const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.14, wallH, d), bambooWallMat);
        sideW.position.set(sx, 0.28 + wallH * 0.5, 0);
        sideW.castShadow = true;
        holder.add(sideW);
      });

      // Front teak posts & zinc overhang roof
      [-w * 0.46, w * 0.46].forEach((px) => {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, wallH, 0.14), this.teakPostMat);
        p.position.set(px, 0.28 + wallH * 0.5, d * 0.5 + 0.45);
        p.castShadow = true;
        holder.add(p);
      });
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.12, d + 1.85), this.zincRoofMat);
      roof.position.set(0, 0.28 + wallH + 0.22, 0.28);
      roof.rotation.x = 0.14;
      roof.castShadow = true;
      holder.add(roof);

      // Wooden counter, glass gorengan case, kettle & enamel mugs
      const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.88, 0.68), this.teakPostMat);
      counter.position.set(-0.3, 0.72, d * 0.5 - 0.12);
      counter.castShadow = true;
      holder.add(counter);

      const fallbackEtalase = new THREE.Group();
      const glassBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.52, 0.44),
        new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          roughness: 0.08,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        }),
      );
      glassBox.position.set(-0.85, 1.42, d * 0.5 - 0.12);
      fallbackEtalase.add(glassBox);
      // Golden gorengan fritters inside case
      const fritterMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72 });
      for (let i = 0; i < 6; i++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.12), fritterMat);
        f.position.set(-1.2 + (i % 3) * 0.32, 1.24 + Math.floor(i / 3) * 0.14, d * 0.5 - 0.12);
        fallbackEtalase.add(f);
      }
      holder.add(fallbackEtalase);
      this.shopGlbAnchors.push({
        name: 'EtalaseGorengan',
        parent: holder,
        pos: new THREE.Vector3(-0.85, 1.16, d * 0.5 - 0.12),
        rotY: 0,
        scale: 1.0,
        fallback: fallbackEtalase,
      });
      // Kettle & mugs
      const kettle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.10, 0.12, 0.24, 8),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.25 }),
      );
      kettle.position.set(0.32, 1.28, d * 0.5 - 0.12);
      holder.add(kettle);
      [0x22c55e, 0xeab308, 0x3b82f6].forEach((mc, mi) => {
        const mug = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.042, 0.09, 7),
          new THREE.MeshStandardMaterial({ color: mc, roughness: 0.35 }),
        );
        mug.position.set(0.62 + mi * 0.16, 1.21, d * 0.5 - 0.04);
        holder.add(mug);
      });

      // 2 seating benches
      [-0.85, 1.05].forEach((bx) => {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.40, 0.38), this.woodBeamMat);
        bench.position.set(bx, 0.48, d * 0.5 + 0.72);
        bench.castShadow = true;
        holder.add(bench);
      });

      // Signboard
      const signTex = this.createSignCanvasTexture(
        'WARUNG KOPI MBAK YATI',
        'KOPI TUBRUK • GORENGAN • TEH MANIS',
        '#78350f',
        '#fcd34d',
        '#fef3c7',
      );
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 0.74, 0.07),
        [
          this.teakPostMat, this.teakPostMat, this.teakPostMat, this.teakPostMat,
          new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.65 }), this.teakPostMat,
        ],
      );
      sign.position.set(0, 2.68, d * 0.5 + 1.28);
      sign.castShadow = true;
      holder.add(sign);

      this.addPorchBulb(holder, 0, 2.48, d * 0.5 + 0.15);
      this.addPorchPot(holder, w * 0.42, d * 0.5 + 0.85, x, gy, z, rotY, 2);

      this.group.add(holder);
      this.buildingGlbSlots.push({ glbName: 'WarungKopiMbakYati', holder });
      this.addShopSolidBox(x, z, rotY, w + 0.5, d + 1.85, 0.35);
    }

    // 3. Toko Mainan & Alat Tulis 90-an (Northwest corner beside rumah_01)
    {
      const x = -24.8;
      const z = -14.8;
      const rotY = THREE.MathUtils.degToRad(32);
      const gy = this.getHeight(x, z);
      const w = 4.6;
      const d = 3.8;
      const wallH = 2.65;
      const holder = new THREE.Group();
      holder.position.set(x, gy, z);
      holder.rotation.y = rotY;

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 1.0, d + 1.2), this.stonePlinthMat);
      plinth.position.set(0, -0.22, 0.4);
      plinth.receiveShadow = true;
      holder.add(plinth);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(w, wallH, d),
        new THREE.MeshStandardMaterial({
          map: this.weatheredPlasterTex,
          color: 0xf4dfb6,
          roughness: 0.88,
        }),
      );
      body.position.set(0, 0.28 + wallH * 0.5, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      holder.add(body);

      const roofGeo = new THREE.ConeGeometry(1, 1.65, 4);
      roofGeo.rotateY(Math.PI / 4);
      const roof = new THREE.Mesh(roofGeo, this.clayRoofMat);
      roof.scale.set((w + 0.9) * 0.78, 1, (d + 1.0) * 0.78);
      roof.position.set(0, 0.28 + wallH + 0.78, 0.15);
      roof.castShadow = true;
      holder.add(roof);

      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.1, 0.06, 1.45),
        new THREE.MeshStandardMaterial({
          map: this.createStripedAwningTexture('#dc2626', '#fef3c7'),
          roughness: 0.55,
          side: THREE.DoubleSide,
        }),
      );
      awning.position.set(0, 2.38, d * 0.5 + 0.65);
      awning.rotation.x = 0.3;
      awning.castShadow = true;
      holder.add(awning);

      // Wooden shutter window + toy kite rack
      const shutter = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.4, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.78 }),
      );
      shutter.position.set(0, 1.38, d * 0.5 + 0.04);
      holder.add(shutter);

      const kiteCols = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981];
      kiteCols.forEach((kc, ki) => {
        const kite = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.42, 0.02),
          new THREE.MeshStandardMaterial({ color: kc, roughness: 0.55 }),
        );
        kite.position.set(-1.35 + ki * 0.88, 1.55, d * 0.5 + 0.42);
        kite.rotation.z = Math.PI * 0.25;
        holder.add(kite);
      });

      const signTex = this.createSignCanvasTexture(
        'TOKO MAINAN & ATK',
        'LAYANGAN • KELERENG • BUKU TULIS',
        '#991b1b',
        '#fde68a',
        '#fef08a',
      );
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(2.65, 0.72, 0.07),
        [
          this.teakPostMat, this.teakPostMat, this.teakPostMat, this.teakPostMat,
          new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.62 }), this.teakPostMat,
        ],
      );
      sign.position.set(0, 2.86, d * 0.5 + 0.82);
      sign.castShadow = true;
      holder.add(sign);

      this.addPorchBulb(holder, 0, 2.25, d * 0.5 + 0.55);
      this.group.add(holder);
      this.buildingGlbSlots.push({ glbName: 'TokoMainan90s', holder });
      this.addShopSolidBox(x, z, rotY, w + 0.5, d + 1.4, 0.3);
    }
  }

  private buildBackgroundCluster(): void {
    const spots: [number, number, number, number][] = [
      [-18.5, -36.5, 0.25, 0x9e927f],
      [3.5, -38.0, -0.18, 0x8d9b89],
      [28.5, -36.0, -0.35, 0xa39582],
      [-37.5, -10.5, 1.4, 0x87989e],
      [-36.5, 8.5, 1.62, 0x999284],
      [38.0, -6.5, -1.45, 0x9c8e7c],
      [37.5, 12.5, -1.62, 0x8c9b88],
      [-22.0, -44.0, 0.1, 0x9b907e],
      [9.5, -45.5, -0.25, 0x8a9787],
    ];

    const wallGeo = new THREE.BoxGeometry(6.4, 2.9, 5.0);
    const roofGeo = new THREE.ConeGeometry(1, 2.0, 4);
    roofGeo.rotateY(Math.PI / 4);

    const bgWallMat = new THREE.MeshStandardMaterial({
      map: this.weatheredPlasterTex,
      roughness: 0.94,
      envMapIntensity: 0.28,
    });
    const bgWallsInst = new THREE.InstancedMesh(wallGeo, bgWallMat, spots.length);
    const bgRoofsInst = new THREE.InstancedMesh(roofGeo, this.clayRoofMat, spots.length);
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    spots.forEach(([x, z, rotY, wCol], i) => {
      const gy = this.getHeight(x, z);
      dummy.position.set(x, gy + 1.15, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bgWallsInst.setMatrixAt(i, dummy.matrix);
      tmpCol.setHex(wCol);
      bgWallsInst.setColorAt(i, tmpCol);

      dummy.position.set(x, gy + 3.55, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(6.4, 1, 5.2);
      dummy.updateMatrix();
      bgRoofsInst.setMatrixAt(i, dummy.matrix);
    });
    bgWallsInst.instanceMatrix.needsUpdate = true;
    if (bgWallsInst.instanceColor) bgWallsInst.instanceColor.needsUpdate = true;
    bgRoofsInst.instanceMatrix.needsUpdate = true;
    for (const [x, z, rotY] of spots) this.bgHouseSpots.push([x, z, rotY]);
    this.fallbackBgGroup.add(bgWallsInst, bgRoofsInst);
    this.group.add(this.fallbackBgGroup);
  }

  public attachArchitectureGlbPack(packScene: THREE.Object3D): void {
    // 1. Swap all 9 hero buildings/shops/landmarks + Musholla with Blender 5.3 GLBs
    for (const slot of this.buildingGlbSlots) {
      const src = packScene.getObjectByName(slot.glbName);
      if (!src) continue;
      for (const child of slot.holder.children) {
        if (!child.userData.keepOnArchUpgrade) child.visible = false;
      }
      const clone = src.clone(true);
      clone.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        m.castShadow = slot.glbName !== 'MushollaAlIkhlas';
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.envMapIntensity = 0.65;
            if (mat.name.includes('PorchBulbGlow') && !this.porchLampMats.includes(mat)) {
              this.porchLampMats.push(mat);
            } else if (mat.name.includes('MushollaWindowGlow') && !this.mushollaGlowMats.includes(mat)) {
              this.mushollaGlowMats.push(mat);
            }
          }
        }
      });
      clone.userData.isArchGlb = true;
      slot.holder.add(clone);
    }

    // 2. Replace porch pots with sculpted Blender PotTanamanTeras GLB
    const potSrc = packScene.getObjectByName('PotTanamanTeras');
    if (potSrc) {
      for (const slot of this.porchPotSlots) {
        const clone = potSrc.clone(true);
        clone.position.set(slot.x, 0, slot.z);
        clone.rotation.y = slot.rotY;
        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
        });
        clone.userData.keepOnArchUpgrade = true;
        slot.holder.add(clone);
      }
    }

    // 3. Replace Gang Melati signposts with PapanGangKampung GLB
    const gangSrc = packScene.getObjectByName('PapanGangKampung');
    if (gangSrc) {
      for (const s of this.gangSignSlots) {
        s.group.visible = false;
        const clone = gangSrc.clone(true);
        clone.position.set(s.x, s.y, s.z);
        clone.rotation.y = s.rotY;
        clone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            (obj as THREE.Mesh).castShadow = true;
            (obj as THREE.Mesh).receiveShadow = true;
          }
        });
        this.group.add(clone);
      }
    }

    // 4. Instance RumahLatarKampung across all distant background village spots
    const bgSrc = packScene.getObjectByName('RumahLatarKampung');
    if (bgSrc && this.bgHouseSpots.length > 0) {
      this.fallbackBgGroup.visible = false;
      const clone = bgSrc.clone(true);
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, 0, 0);
      clone.scale.setScalar(1);
      clone.updateMatrixWorld(true);
      const parts: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; localMat: THREE.Matrix4 }[] = [];
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          parts.push({ geo: m.geometry, mat: m.material, localMat: m.matrixWorld.clone() });
        }
      });
      const dummy = new THREE.Object3D();
      const combined = new THREE.Matrix4();
      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geo, part.mat, this.bgHouseSpots.length);
        inst.receiveShadow = true;
        this.bgHouseSpots.forEach(([x, z, rotY], i) => {
          dummy.position.set(x, this.getHeight(x, z), z);
          dummy.rotation.set(0, rotY, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          combined.multiplyMatrices(dummy.matrix, part.localMat);
          inst.setMatrixAt(i, combined);
        });
        inst.instanceMatrix.needsUpdate = true;
        this.group.add(inst);
      }
    }
  }

  public attachShopGlbPack(packScene: THREE.Object3D): SolidBox[] {
    const addedBoxes: SolidBox[] = [];

    for (const anchor of this.shopGlbAnchors) {
      const src = packScene.getObjectByName(anchor.name);
      if (!src) continue;
      anchor.fallback.visible = false;
      const clone = src.clone(true);
      clone.position.copy(anchor.pos);
      clone.rotation.set(0, anchor.rotY, 0);
      clone.scale.setScalar(anchor.scale);
      clone.userData.keepOnArchUpgrade = true;
      clone.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.envMapIntensity = 0.72;
          }
        }
      });
      anchor.parent.add(clone);
    }

    // Bonus centerpiece: Iconic 1990s Gerobak Bakso & Mie Ayam parked beside kampung road!
    const gerobakSrc = packScene.getObjectByName('GerobakBakso90s');
    if (gerobakSrc) {
      const gx = 11.6;
      const gz = -11.4;
      const gy = this.getHeight(gx, gz);
      const g = gerobakSrc.clone(true);
      g.position.set(gx, gy, gz);
      g.rotation.y = -0.35;
      g.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.envMapIntensity = 0.72;
          }
        }
      });
      this.group.add(g);
      const box: SolidBox = { minX: 10.7, maxX: 12.5, minZ: -12.1, maxZ: -10.7 };
      this.solidBoxes.push(box);
      addedBoxes.push(box);
    }

    return addedBoxes;
  }

  public update(elapsedTime: number, dayProgress: number, windActive: boolean): void {
    // Porch lights auto-on at 17:30 (`porchLightAutoOnHour: 17.5` -> dayProgress = 0.75)
    const autoOnProgress = (villageLayout.porchLightAutoOnHour - 16.0) / 2.0;
    const lampOn = THREE.MathUtils.smoothstep(dayProgress, autoOnProgress - 0.06, autoOnProgress + 0.03);
    this.warungLight.intensity = lampOn * 3.0 + Math.sin(elapsedTime * 5.2) * 0.06 * lampOn;
    for (const m of this.porchLampMats) m.emissiveIntensity = 0.08 + lampOn * 3.6;
    for (const h of this.porchHaloMats) h.opacity = lampOn * 0.52;
    for (const m of this.mushollaGlowMats) m.emissiveIntensity = 0.08 + lampOn * 0.95;

    const swayAmp = windActive ? 0.22 : 0.065;
    this.swayMeshes.forEach((m, i) => {
      m.rotation.z = Math.sin(elapsedTime * (windActive ? 4.2 : 1.8) + i * 1.1) * swayAmp;
    });
  }
}
