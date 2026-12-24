import * as THREE from 'three';
import { loadHyperPBRTexture, type HyperPbrMaps } from './NanoBananaTextures';
import { assetUrl } from './WebGLPreflight';

export interface SolidBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface HouseSpec {
  x: number;
  z: number;
  rotY: number;
  width: number;
  depth: number;
  wallColor: number;
  roofColor: number;
  roofType: 'limasan' | 'pelana';
  hasWarung?: boolean;
  isBackground?: boolean;
  hasPorchPots?: boolean;
}

/**
 * Builds an authentic 1990s Indonesian Kampung neighborhood:
 *  - 6 organically arranged resident houses (North & West) with varied wall colors
 *    (krem hangat, hijau pupus, putih kusam, biru muda pudar, krem kapur),
 *    limasan & pelana terracotta roofs, tiled terraces, wooden pillars, reflective windows,
 *    and warm yellow porch lamps that turn on automatically around 17:22–17:30!
 *  - 1 Warung Kelontong kecil tucked under Rumah 1's front terrace (with 1 shared PointLight).
 *  - 2 curving kampung alley gaps (Gang Utara & Gang Barat) with natural blockers (gerobak, pots, bench).
 *  - 90s clothesline with swaying shirts/sarung.
 *  - Background Musholla kampung (2-tier tumpang roof + dome/mustaka) & 8 distant neighbor roofs.
 */
export class KampungBuildings {
  public readonly group = new THREE.Group();
  public readonly solidBoxes: SolidBox[] = [];
  public readonly porchFlowerPerches: THREE.Vector3[] = [];
  public readonly clotheslinePos = new THREE.Vector3(-10.4, 1.45, -4.1);

  private readonly porchLampMats: THREE.MeshStandardMaterial[] = [];
  private readonly windowGlowMats: THREE.MeshStandardMaterial[] = [];
  private readonly mushollaGlowMats: THREE.MeshStandardMaterial[] = [];
  private readonly warungLight: THREE.PointLight;
  private readonly clothMeshes: THREE.Mesh[] = [];

  private readonly woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.88 });
  private readonly woodPlankMat = new THREE.MeshStandardMaterial({ color: 0x6b472a, roughness: 0.82 });
  private readonly stonePlinthMat = new THREE.MeshStandardMaterial({ color: 0x45413b, roughness: 0.94 });
  private readonly tileTerraceMat = new THREE.MeshStandardMaterial({ color: 0x9e8d77, roughness: 0.72 });
  private readonly bambooMat = new THREE.MeshStandardMaterial({ color: 0x9c7b42, roughness: 0.80 });
  private readonly zincMat = new THREE.MeshStandardMaterial({ color: 0x7b8185, roughness: 0.48, metalness: 0.55 });
  private readonly potMat = new THREE.MeshStandardMaterial({ color: 0x8f4328, roughness: 0.86 });
  private readonly leafMat = new THREE.MeshStandardMaterial({ color: 0x2e5e22, roughness: 0.75 });
  private readonly facadePbr: HyperPbrMaps;

  private readonly getHeight: (x: number, z: number) => number;

  constructor(getHeight: (x: number, z: number) => number) {
    this.getHeight = getHeight;
    this.facadePbr = loadHyperPBRTexture(assetUrl('assets/rumah-kampung-90s-facade-nb.jpg'), {
      normalStrength: 2.0,
      baseRoughness: 0.86,
      roughnessVariance: 0.2,
    });

    // 1 single PointLight for Warung Kelontong terrace (Pos Ronda has the other PointLight in Environment)
    this.warungLight = new THREE.PointLight(0xffcb6e, 0.0, 12, 1.7);
    this.warungLight.position.set(-3.1, getHeight(-3.1, -9.8) + 2.35, -9.8);
    this.group.add(this.warungLight);

    const primaryHouses: HouseSpec[] = [
      // Rumah 1 — Krem hangat, limasan, Warung Kelontong kecil di sisi kiri teras
      { x: -1.5, z: -12.6, rotY: 0.06, width: 7.4, depth: 5.4, wallColor: 0xe4d2b2, roofColor: 0x9a4224, roofType: 'limasan', hasWarung: true, hasPorchPots: true },
      // Rumah 2 — Hijau pupus, pelana
      { x: 7.8, z: -12.9, rotY: -0.14, width: 6.8, depth: 5.2, wallColor: 0xb5cdb0, roofColor: 0x8b3b20, roofType: 'pelana', hasPorchPots: true },
      // Rumah 3 — Putih kusam, limasan (membentuk sudut Gang Utara)
      { x: -12.6, z: -10.5, rotY: 0.52, width: 6.6, depth: 5.2, wallColor: 0xdcd7cb, roofColor: 0xa14926, roofType: 'limasan', hasPorchPots: true },
      // Rumah 4 — Biru muda pudar, pelana (sisi barat pekarangan)
      { x: -13.6, z: -0.6, rotY: 1.48, width: 6.8, depth: 5.0, wallColor: 0xadc5ce, roofColor: 0x8d3d22, roofType: 'pelana', hasPorchPots: true },
      // Rumah 5 — Krem kapur, limasan (ujung barat daya)
      { x: -12.8, z: 9.8, rotY: 1.70, width: 6.4, depth: 5.0, wallColor: 0xd7c7ad, roofColor: 0x9c4523, roofType: 'limasan', hasPorchPots: true },
      // Rumah 6 — Ujung belokan Gang Utara agar permukiman terasa berlanjut
      { x: -6.8, z: -20.8, rotY: 0.22, width: 6.6, depth: 5.0, wallColor: 0xd2c4a8, roofColor: 0x883920, roofType: 'pelana', isBackground: true },
    ];

    for (const spec of primaryHouses) {
      this.buildKampungHouse(spec);
    }

    this.buildAlleyBlockers();
    this.buildClothesline();
    this.buildMusholla();
    this.buildBackgroundCluster();
  }

  private buildKampungHouse(spec: HouseSpec): void {
    const holder = new THREE.Group();
    const gy = this.getHeight(spec.x, spec.z);
    holder.position.set(spec.x, gy, spec.z);
    holder.rotation.y = spec.rotY;

    const w = spec.width;
    const d = spec.depth;
    const wallH = 2.85;
    const terraceD = 1.65;

    const wallMat = new THREE.MeshStandardMaterial({ color: spec.wallColor, roughness: 0.90 });
    const roofMat = new THREE.MeshStandardMaterial({ color: spec.roofColor, roughness: 0.84 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x453b2c,
      emissive: 0xffb857,
      emissiveIntensity: 0.12,
      roughness: 0.22,
      metalness: 0.45,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c4,
      emissive: 0xffc759,
      emissiveIntensity: 0.08,
      roughness: 0.15,
    });
    this.windowGlowMats.push(winMat);
    this.porchLampMats.push(lampMat);

    // Stone foundation plinth extending below ground to avoid floating on gentle slopes
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.5, 1.35, d + terraceD + 0.5),
      this.stonePlinthMat,
    );
    plinth.position.set(0, -0.35, terraceD * 0.5);
    plinth.receiveShadow = true;
    holder.add(plinth);

    // Tiled front terrace slab
    const terrace = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.45, 0.14, terraceD + 0.35),
      this.tileTerraceMat,
    );
    terrace.position.set(0, 0.36, d * 0.5 + terraceD * 0.5);
    terrace.receiveShadow = true;
    holder.add(terrace);

    // Main house walls
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
    body.position.set(0, 0.32 + wallH * 0.5, 0);
    body.castShadow = !spec.isBackground;
    body.receiveShadow = true;
    holder.add(body);

    // Photorealistic 1990s Kampung Facade Panel (tinted per house wallColor!)
    const facadeMat = new THREE.MeshStandardMaterial({
      map: this.facadePbr.map,
      normalMap: this.facadePbr.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: this.facadePbr.roughnessMap,
      color: spec.wallColor,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.45,
    });
    const facadePanel = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.96, wallH * 0.96), facadeMat);
    facadePanel.position.set(0, 0.32 + wallH * 0.5, d * 0.5 + 0.025);
    facadePanel.receiveShadow = true;
    holder.add(facadePanel);

    // Roof (limasan or pelana)
    const roofBaseY = 0.32 + wallH;
    const roofOverW = w + 1.1;
    const roofOverD = d + terraceD + 1.1;
    const roofCenterZ = terraceD * 0.42;

    if (spec.roofType === 'limasan') {
      const geo = new THREE.ConeGeometry(1, 2.05, 4);
      geo.rotateY(Math.PI / 4);
      const roof = new THREE.Mesh(geo, roofMat);
      roof.scale.set(roofOverW * 0.78, 1, roofOverD * 0.78);
      roof.position.set(0, roofBaseY + 0.96, roofCenterZ);
      roof.castShadow = !spec.isBackground;
      roof.receiveShadow = true;
      holder.add(roof);
    } else {
      const ridgeH = 1.95;
      const halfW = roofOverW * 0.5;
      const halfD = roofOverD * 0.5;
      const verts = new Float32Array([
        // Front slope
        -halfW, 0, halfD,  halfW, 0, halfD,  halfW, ridgeH, 0,
        -halfW, 0, halfD,  halfW, ridgeH, 0, -halfW, ridgeH, 0,
        // Back slope
        halfW, 0, -halfD, -halfW, 0, -halfD, -halfW, ridgeH, 0,
        halfW, 0, -halfD, -halfW, ridgeH, 0,  halfW, ridgeH, 0,
        // Left gable
        -halfW, 0, -halfD, -halfW, 0, halfD, -halfW, ridgeH, 0,
        // Right gable
        halfW, 0, halfD,   halfW, 0, -halfD,  halfW, ridgeH, 0,
      ]);
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      pGeo.computeVertexNormals();
      const roof = new THREE.Mesh(pGeo, roofMat);
      roof.position.set(0, roofBaseY - 0.05, roofCenterZ);
      roof.castShadow = !spec.isBackground;
      roof.receiveShadow = true;
      holder.add(roof);
    }

    // Wooden fascia trim along front eaves
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(roofOverW, 0.14, 0.10), this.woodDarkMat);
    fascia.position.set(0, roofBaseY - 0.02, roofCenterZ + roofOverD * 0.48);
    holder.add(fascia);

    // 4 Front terrace pillars
    const pillarZ = d * 0.5 + terraceD - 0.12;
    [-w * 0.44, -w * 0.18, w * 0.18, w * 0.44].forEach((px) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH - 0.05, 0.16), this.woodDarkMat);
      col.position.set(px, 0.36 + (wallH - 0.05) * 0.5, pillarZ);
      col.castShadow = !spec.isBackground;
      holder.add(col);
    });

    // Front wooden door
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.0, 0.10), this.woodDarkMat);
    door.position.set(0, 1.38, d * 0.5 + 0.04);
    holder.add(door);

    // 2 Shuttered wooden windows with reflective glass
    [-w * 0.30, w * 0.30].forEach((wx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.08, 0.10), this.woodDarkMat);
      frame.position.set(wx, 1.82, d * 0.5 + 0.04);
      holder.add(frame);

      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.84, 0.06), winMat);
      glass.position.set(wx, 1.82, d * 0.5 + 0.07);
      holder.add(glass);

      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.88, 0.08), this.woodDarkMat);
      crossV.position.set(wx, 1.82, d * 0.5 + 0.08);
      holder.add(crossV);
    });

    // Warm yellow porch lamp bulb hanging in front center
    const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 5), this.woodDarkMat);
    lampCord.position.set(0, roofBaseY - 0.22, d * 0.5 + terraceD * 0.65);
    holder.add(lampCord);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), lampMat);
    bulb.position.set(0, roofBaseY - 0.42, d * 0.5 + terraceD * 0.65);
    holder.add(bulb);

    // Optional Warung Kelontong kecil on front-left terrace!
    if (spec.hasWarung) {
      const warung = new THREE.Group();
      warung.position.set(-w * 0.28, 0.42, d * 0.5 + terraceD * 0.72);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.88, 0.68), this.woodPlankMat);
      counter.position.y = 0.44;
      counter.castShadow = true;
      warung.add(counter);

      // Etalase kaca display box with colorful snack packs
      const etalase = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.52, 0.45),
        new THREE.MeshStandardMaterial({ color: 0xe6f4f7, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.5 }),
      );
      etalase.position.set(-0.35, 1.14, 0.0);
      warung.add(etalase);

      const snackColors = [0xdc2626, 0xf59e0b, 0x16a34a, 0x2563eb];
      snackColors.forEach((col, i) => {
        const jar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.075, 0.075, 0.22, 8),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 }),
        );
        jar.position.set(-0.72 + i * 0.25, 1.0, 0.04);
        warung.add(jar);
      });

      // Small slanted corrugated zinc awning over warung
      const awning = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.06, 1.35), this.zincMat);
      awning.position.set(0, 2.02, 0.35);
      awning.rotation.x = 0.26;
      warung.add(awning);

      // Signboard
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.32, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.7 }),
      );
      sign.position.set(0, 2.22, 0.92);
      warung.add(sign);

      holder.add(warung);
    }

    // Porch flower pots (soka / bougenville) & record perch positions for Capung Merah!
    if (spec.hasPorchPots) {
      const potColors = [0xe11d48, 0xf43f5e, 0xf97316];
      [-w * 0.42, w * 0.42].forEach((px, idx) => {
        const pz = d * 0.5 + terraceD + 0.32;
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.28, 8), this.potMat);
        pot.position.set(px, 0.14, pz);
        holder.add(pot);

        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.24, 7, 6), this.leafMat);
        bush.position.set(px, 0.40, pz);
        holder.add(bush);

        const bloom = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 6, 5),
          new THREE.MeshStandardMaterial({ color: potColors[(idx + Math.round(spec.x)) % 3], roughness: 0.65 }),
        );
        bloom.position.set(px + 0.06, 0.55, pz + 0.04);
        holder.add(bloom);

        const wp = new THREE.Vector3(px, 0.68, pz).applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.rotY);
        this.porchFlowerPerches.push(new THREE.Vector3(spec.x + wp.x, gy + wp.y, spec.z + wp.z));
      });
    }

    this.group.add(holder);

    // Register conservative world-space AABB collider for solid houses
    if (!spec.isBackground) {
      const cosR = Math.abs(Math.cos(spec.rotY));
      const sinR = Math.abs(Math.sin(spec.rotY));
      const effW = w * cosR + (d + terraceD * 0.5) * sinR;
      const effD = w * sinR + (d + terraceD * 0.5) * cosR;
      this.solidBoxes.push({
        minX: spec.x - effW * 0.5 - 0.15,
        maxX: spec.x + effW * 0.5 + 0.15,
        minZ: spec.z - effD * 0.5 - 0.15,
        maxZ: spec.z + effD * 0.5 + 0.15,
      });
    }
  }

  private buildAlleyBlockers(): void {
    // 1. Gang Utara (between Rumah 1 & Rumah 3): rustic wooden cart (gerobak) + pot at the bend
    const gx = -7.6;
    const gz = -14.8;
    const gy = this.getHeight(gx, gz);
    const cart = new THREE.Group();
    cart.position.set(gx, gy, gz);
    cart.rotation.y = 0.25;
    const cartBox = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 0.95), this.woodPlankMat);
    cartBox.position.y = 0.92;
    cartBox.castShadow = true;
    cart.add(cartBox);
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    [-0.95, 0.95].forEach((wx) => {
      const wh = new THREE.Mesh(wheelGeo, this.woodDarkMat);
      wh.position.set(wx, 0.32, 0);
      cart.add(wh);
    });
    const cartRoof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 1.15), this.zincMat);
    cartRoof.position.y = 1.95;
    cartRoof.rotation.x = 0.1;
    cart.add(cartRoof);
    this.group.add(cart);
    this.solidBoxes.push({ minX: gx - 1.25, maxX: gx + 1.25, minZ: gz - 0.9, maxZ: gz + 0.9 });

    // 2. Gang Barat (between Rumah 4 & Rumah 5): wooden bench + large potted plant
    const bx = -13.1;
    const bz = 4.6;
    const by = this.getHeight(bx, bz);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 1.75), this.woodPlankMat);
    bench.position.set(bx, by + 0.24, bz);
    bench.castShadow = true;
    this.group.add(bench);
    const bigPot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.48, 8), this.potMat);
    bigPot.position.set(bx + 0.3, by + 0.24, bz - 1.25);
    this.group.add(bigPot);
    const bigLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.45, 7, 6), this.leafMat);
    bigLeaf.position.set(bx + 0.3, by + 0.72, bz - 1.25);
    this.group.add(bigLeaf);
    this.solidBoxes.push({ minX: bx - 0.85, maxX: bx + 0.85, minZ: bz - 1.8, maxZ: bz + 1.3 });
  }

  private buildClothesline(): void {
    const p1 = new THREE.Vector3(-9.6, this.getHeight(-9.6, -5.6), -5.6);
    const p2 = new THREE.Vector3(-11.2, this.getHeight(-11.2, -2.5), -2.5);
    this.clotheslinePos.set((p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5 + 1.4, (p1.z + p2.z) * 0.5);

    [p1, p2].forEach((p) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.95, 6), this.bambooMat);
      pole.position.set(p.x, p.y + 0.95, p.z);
      pole.castShadow = true;
      this.group.add(pole);
    });

    const lineCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(p1.x, p1.y + 1.82, p1.z),
      new THREE.Vector3(this.clotheslinePos.x, this.clotheslinePos.y + 0.25, this.clotheslinePos.z),
      new THREE.Vector3(p2.x, p2.y + 1.82, p2.z),
    );
    const lineGeo = new THREE.TubeGeometry(lineCurve, 12, 0.008, 4, false);
    this.group.add(new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: 0x222222 })));

    const colors = [0xe5e7eb, 0x3b82f6, 0xef4444, 0xfbbf24, 0x10b981];
    colors.forEach((col, i) => {
      const t = (i + 1) / (colors.length + 1);
      const pt = lineCurve.getPoint(t);
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.56, 0.025),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.92 }),
      );
      cloth.position.set(pt.x, pt.y - 0.28, pt.z);
      cloth.rotation.y = Math.atan2(p2.x - p1.x, p2.z - p1.z) + Math.PI * 0.5;
      this.clothMeshes.push(cloth);
      this.group.add(cloth);
    });
  }

  private buildMusholla(): void {
    const mx = -23.0;
    const mz = -18.5;
    const my = this.getHeight(mx, mz);
    const g = new THREE.Group();
    g.position.set(mx, my, mz);
    g.rotation.y = 0.45;

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6f0e4, roughness: 0.88 });
    const trimGreen = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.78 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8f3e22, roughness: 0.82 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xffc65c,
      emissiveIntensity: 0.15,
      roughness: 0.25,
    });
    this.mushollaGlowMats.push(winMat);

    const body = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.3, 6.8), wallMat);
    body.position.y = 1.65;
    g.add(body);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(7.45, 0.35, 7.05), trimGreen);
    trim.position.y = 3.25;
    g.add(trim);

    // 2-tier traditional Javanese tumpang roof
    const r1Geo = new THREE.ConeGeometry(1, 1.85, 4);
    r1Geo.rotateY(Math.PI / 4);
    const r1 = new THREE.Mesh(r1Geo, roofMat);
    r1.scale.set(6.8, 1, 6.4);
    r1.position.y = 4.25;
    g.add(r1);

    const r2Geo = new THREE.ConeGeometry(1, 1.65, 4);
    r2Geo.rotateY(Math.PI / 4);
    const r2 = new THREE.Mesh(r2Geo, roofMat);
    r2.scale.set(3.8, 1, 3.6);
    r2.position.y = 5.65;
    g.add(r2);

    // Small golden mustaka finial dome
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.65 }),
    );
    dome.position.y = 6.65;
    g.add(dome);

    [-1.8, 0, 1.8].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.25, 0.12), winMat);
      win.position.set(wx, 1.9, 3.42);
      g.add(win);
    });

    this.group.add(g);
  }

  private buildBackgroundCluster(): void {
    const spots: [number, number, number, number, number][] = [
      [-15.5, -24.5, 0.25, 0xd8cdb8, 0x8b3a22],
      [2.5, -24.0, -0.18, 0xc3d1be, 0x994425],
      [14.0, -23.0, -0.35, 0xe0d2bc, 0x7e341e],
      [-25.5, -5.5, 1.4, 0xb7c9cf, 0x944022],
      [-25.0, 6.5, 1.62, 0xdcd5c5, 0x89391f],
      [21.5, -20.5, -0.6, 0xcfc4ad, 0x8f3f24],
      [-18.0, -32.0, 0.1, 0xd9ceb9, 0x80361f],
      [8.5, -31.5, -0.25, 0xbfcfbc, 0x964324],
    ];

    const wallGeo = new THREE.BoxGeometry(6.2, 2.8, 4.8);
    const roofGeo = new THREE.ConeGeometry(1, 1.9, 4);
    roofGeo.rotateY(Math.PI / 4);

    for (const [x, z, rotY, wCol, rCol] of spots) {
      const gy = this.getHeight(x, z);
      const wall = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ color: wCol, roughness: 0.92 }));
      wall.position.set(x, gy + 1.1, z);
      wall.rotation.y = rotY;
      this.group.add(wall);

      const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ color: rCol, roughness: 0.86 }));
      roof.scale.set(5.4, 1, 4.4);
      roof.position.set(x, gy + 3.4, z);
      roof.rotation.y = rotY;
      this.group.add(roof);
    }
  }

  public update(elapsedTime: number, dayProgress: number, windActive: boolean): void {
    // Porch lamps & windows turn on smoothly around 17:22 -> full glow by 17:30!
    const lampOn = THREE.MathUtils.smoothstep(dayProgress, 0.68, 0.78);
    this.warungLight.intensity = lampOn * 2.8 + Math.sin(elapsedTime * 5.2) * 0.06 * lampOn;
    for (const m of this.porchLampMats) m.emissiveIntensity = 0.08 + lampOn * 3.4;
    for (const m of this.windowGlowMats) m.emissiveIntensity = 0.12 + lampOn * 1.75;
    for (const m of this.mushollaGlowMats) m.emissiveIntensity = 0.15 + lampOn * 2.45;

    // Gentle breeze sway on hanging clothesline laundry
    const swayAmp = windActive ? 0.34 : 0.09;
    this.clothMeshes.forEach((c, i) => {
      c.rotation.x = Math.sin(elapsedTime * (windActive ? 4.4 : 1.9) + i * 0.9) * swayAmp;
    });
  }
}
