import * as THREE from 'three';
import { createClothTexture } from './ProceduralTextures';

export interface ChildRigHandles {
  root: THREE.Group;
  headGroup: THREE.Group;
  torsoGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  stickPivot: THREE.Group;
  eyelids: THREE.Mesh[];
}

/**
 * Builds an anatomically proportioned ~1.38m 10-year-old Indonesian child character
 * using the Nano Banana photorealistic front face albedo (`public/assets/child-face-front.jpg`)
 * projected cleanly onto a sculpted 3D anatomical head (cheekbones, nose bridge/tip, lips, chin, ears),
 * paired with warm subsurface skin sheen, cloth weave t-shirt & shorts, and curved red cap.
 */
export function buildRealisticChildRig(): ChildRigHandles {
  const root = new THREE.Group();
  const texLoader = new THREE.TextureLoader();

  // Load Nano Banana photorealistic 10-year-old Indonesian child face texture!
  const facePhotoTex = texLoader.load('./assets/child-face-front.jpg');
  facePhotoTex.colorSpace = THREE.SRGBColorSpace;
  facePhotoTex.anisotropy = 4;

  const shirtTex = createClothTexture('#0d7a7c', 'rgba(6, 48, 52, 0.25)');
  const shortsTex = createClothTexture('#382f28', 'rgba(18, 12, 10, 0.28)');
  const capTex = createClothTexture('#b82d22', 'rgba(84, 14, 10, 0.25)');

  // Unreal-style photorealistic skin PBR material mapped with Nano Banana real child face
  const faceSkinMat = new THREE.MeshPhysicalMaterial({
    map: facePhotoTex,
    roughness: 0.56,
    metalness: 0.0,
    sheen: 0.32,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xff9b7a),
    clearcoat: 0.08,
    clearcoatRoughness: 0.5,
  });

  // Skin tone carefully color-matched to `child-face-front.jpg` (warm Indonesian sawo matang)
  const bodySkinMat = new THREE.MeshPhysicalMaterial({
    color: 0xc58b64,
    roughness: 0.6,
    metalness: 0.0,
    sheen: 0.3,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0xff9b7a),
  });

  const shirtMat = new THREE.MeshStandardMaterial({
    map: shirtTex.map,
    bumpMap: shirtTex.bumpMap,
    bumpScale: 0.012,
    roughness: 0.86,
  });

  const shortsMat = new THREE.MeshStandardMaterial({
    map: shortsTex.map,
    bumpMap: shortsTex.bumpMap,
    bumpScale: 0.014,
    roughness: 0.88,
  });

  const capMat = new THREE.MeshStandardMaterial({
    map: capTex.map,
    bumpMap: capTex.bumpMap,
    bumpScale: 0.015,
    roughness: 0.78,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x18120f,
    roughness: 0.55,
    metalness: 0.05,
  });

  const sandalMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.65,
  });

  // --- TORSO GROUP ---
  const torsoGroup = new THREE.Group();
  root.add(torsoGroup);

  const shortsWaist = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.19, 0.22, 16), shortsMat);
  shortsWaist.position.y = 0.69;
  shortsWaist.scale.set(1.08, 1.0, 0.82);
  shortsWaist.castShadow = true;
  torsoGroup.add(shortsWaist);

  const torsoProfile = [
    new THREE.Vector2(0.155, 0.0),
    new THREE.Vector2(0.162, 0.12),
    new THREE.Vector2(0.178, 0.28),
    new THREE.Vector2(0.195, 0.4),
    new THREE.Vector2(0.145, 0.46),
    new THREE.Vector2(0.068, 0.48),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 18);
  const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
  torsoMesh.position.y = 0.74;
  torsoMesh.scale.set(1.06, 1.0, 0.74);
  torsoMesh.castShadow = true;
  torsoGroup.add(torsoMesh);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.11, 12), bodySkinMat);
  neck.position.set(0, 1.24, 0.01);
  neck.castShadow = true;
  torsoGroup.add(neck);

  // --- SCULPTED ANATOMICAL 10-YEAR-OLD HEAD WITH FRONT-PROJECTED NANO BANANA FACE ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.38, 0.015);
  torsoGroup.add(headGroup);

  const headGeo = new THREE.SphereGeometry(0.145, 42, 32);
  const pos = headGeo.attributes.position;
  const uv = headGeo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.145;
    const ny = y / 0.145;
    const nz = z / 0.145;

    // Human child cranium & gentle jaw oval proportions
    y *= 1.14;
    x *= 0.92;
    z *= 0.98;

    if (ny < -0.1) {
      const jawT = Math.min(1, (-ny - 0.1) / 0.9);
      x *= 1.0 - jawT * 0.22;
      if (nz > 0.15) {
        z += Math.exp(-Math.pow(nx * 2.8, 2)) * jawT * 0.012;
      }
    }

    // Sculpt subtle 3D facial relief aligned directly to `child-face-front.jpg` landmarks!
    if (nz > 0.45) {
      // Soft recessed eye sockets (around ny = 0.04)
      const eyeL = Math.exp(-(Math.pow((nx + 0.36) * 4.6, 2) + Math.pow((ny - 0.04) * 5.4, 2)));
      const eyeR = Math.exp(-(Math.pow((nx - 0.36) * 4.6, 2) + Math.pow((ny - 0.04) * 5.4, 2)));
      z -= (eyeL + eyeR) * 0.008;

      // Sculpted nose bridge & rounded child nose tip (around ny = -0.22)
      const noseBridge = Math.exp(-(Math.pow(nx * 9.0, 2) + Math.pow((ny + 0.12) * 3.8, 2)));
      const noseTip = Math.exp(-(Math.pow(nx * 7.8, 2) + Math.pow((ny + 0.25) * 6.0, 2)));
      z += noseBridge * 0.015 + noseTip * 0.018;

      // Soft youthful cheekbones
      const cheekL = Math.exp(-(Math.pow((nx + 0.46) * 3.2, 2) + Math.pow((ny + 0.22) * 3.5, 2)));
      const cheekR = Math.exp(-(Math.pow((nx - 0.46) * 3.2, 2) + Math.pow((ny + 0.22) * 3.5, 2)));
      z += (cheekL + cheekR) * 0.009;

      // Gentle lip contour (around ny = -0.54)
      const lipVol = Math.exp(-(Math.pow(nx * 4.5, 2) + Math.pow((ny + 0.54) * 7.0, 2)));
      z += lipVol * 0.009;
    }

    pos.setXYZ(i, x, y, z);

    // Smooth cylindrical-planar UV projection for `child-face-front.jpg` (zero side seam!)
    const theta = Math.atan2(x, z); // 0 at front (+Z), +-PI/2 at ears
    if (Math.abs(theta) < Math.PI * 0.54) {
      const normalizedX = Math.sin(theta) * 0.92 + (theta / (Math.PI * 0.54)) * 0.08;
      // Keep UV cleanly inside cheeks/temples (0.27..0.73) so 3D ears never double with 2D photo ears
      const uProj = THREE.MathUtils.clamp(0.5 + normalizedX * 0.215, 0.27, 0.73);
      const vProj = THREE.MathUtils.clamp(0.535 + (y / 0.165) * 0.345, 0.22, 0.91);
      uv.setXY(i, uProj, vProj);
    } else {
      if (y > -0.05) {
        uv.setXY(i, 0.5, 0.86); // Natural dark hair pixels
      } else {
        uv.setXY(i, 0.5, 0.12); // Warm neck skin pixels
      }
    }
  }
  headGeo.computeVertexNormals();
  uv.needsUpdate = true;

  const headMesh = new THREE.Mesh(headGeo, faceSkinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Subtle 3D sculpted ears matching warm skin tone
  const earGeo = new THREE.SphereGeometry(0.03, 10, 8);
  earGeo.scale(0.42, 1.15, 0.72);
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, bodySkinMat);
    ear.position.set(side * 0.132, -0.008, -0.008);
    ear.rotation.y = side * 0.25;
    headGroup.add(ear);
  });

  // Subtle blink eyelid patches aligned directly over the projected photorealistic eyes
  const eyelidGeo = new THREE.SphereGeometry(0.022, 10, 8);
  const eyelids: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const lid = new THREE.Mesh(eyelidGeo, bodySkinMat);
    lid.position.set(side * 0.052, 0.004, 0.128);
    lid.scale.set(1.25, 0.52, 0.38);
    lid.visible = false;
    headGroup.add(lid);
    eyelids.push(lid);
  });

  // Natural dark hair volume on back/nape of head (keeps forehead & photorealistic hairline clear!)
  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.146, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
    hairMat,
  );
  hairBack.scale.set(0.96, 1.08, 1.02);
  hairBack.position.set(0, 0.032, -0.02);
  hairBack.rotation.x = -0.38;
  headGroup.add(hairBack);

  // Seamless red baseball cap crown + visor brim (zero gap!)
  const capCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.157, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.51),
    capMat,
  );
  capCrown.scale.set(0.97, 0.98, 1.05);
  capCrown.position.set(0, 0.068, -0.008);
  capCrown.rotation.x = -0.1;
  capCrown.castShadow = true;
  headGroup.add(capCrown);

  const brimGeo = new THREE.CylinderGeometry(0.146, 0.164, 0.014, 18, 1, false, -0.8, 1.6);
  const capBrim = new THREE.Mesh(brimGeo, capMat);
  capBrim.position.set(0, 0.078, 0.088);
  capBrim.rotation.x = -0.05;
  capBrim.scale.set(1.0, 1.0, 1.25);
  headGroup.add(capBrim);

  // --- ANATOMICAL LEGS ---
  const buildLeg = (): THREE.Group => {
    const g = new THREE.Group();
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.082, 0.22, 12), shortsMat);
    cuff.position.y = -0.1;
    cuff.castShadow = true;

    const lowerLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.36, 6, 10), bodySkinMat);
    lowerLeg.position.y = -0.37;
    lowerLeg.castShadow = true;

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.045, 0.21), bodySkinMat);
    foot.position.set(0, -0.61, 0.045);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.022, 0.23), sandalMat);
    sole.position.set(0, -0.64, 0.045);

    g.add(cuff, lowerLeg, foot, sole);
    return g;
  };

  const leftLeg = buildLeg();
  leftLeg.position.set(-0.095, 0.65, 0);
  const rightLeg = buildLeg();
  rightLeg.position.set(0.095, 0.65, 0);
  root.add(leftLeg, rightLeg);

  // --- ANATOMICAL ARMS ---
  const buildArm = (): THREE.Group => {
    const g = new THREE.Group();
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), shirtMat);
    shoulder.position.y = -0.01;
    shoulder.castShadow = true;

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.058, 0.15, 12), shirtMat);
    sleeve.position.y = -0.085;
    sleeve.castShadow = true;

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.34, 6, 10), bodySkinMat);
    arm.position.y = -0.29;
    arm.castShadow = true;

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), bodySkinMat);
    hand.scale.set(0.85, 1.05, 1.15);
    hand.position.set(0, -0.49, 0.02);

    g.add(shoulder, sleeve, arm, hand);
    return g;
  };

  const leftArm = buildArm();
  leftArm.position.set(-0.205, 1.13, 0);
  torsoGroup.add(leftArm);

  const rightArm = buildArm();
  rightArm.position.set(0.205, 1.13, 0);
  torsoGroup.add(rightArm);

  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, -0.49, 0.05);
  rightArm.add(stickPivot);

  return {
    root,
    headGroup,
    torsoGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    stickPivot,
    eyelids,
  };
}
