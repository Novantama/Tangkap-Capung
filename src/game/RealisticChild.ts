import * as THREE from 'three';
import { createChildFaceTextures, createClothTexture } from './ProceduralTextures';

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
 * with sculpted facial contours (jaw, cheekbones, nose, brow ridge, ears), high-res PBR face map,
 * realistic subsurface-like skin sheen, cloth weave t-shirt & shorts, layered dark hair, and baseball cap.
 * Designed as the high-fidelity procedural character until a Blender/MetaHuman `child.glb` is dropped in.
 */
export function buildRealisticChildRig(): ChildRigHandles {
  const root = new THREE.Group();
  const faceTex = createChildFaceTextures();
  const shirtTex = createClothTexture('#0d7a7c', 'rgba(6, 48, 52, 0.25)');
  const shortsTex = createClothTexture('#3f342b', 'rgba(20, 14, 10, 0.28)');
  const capTex = createClothTexture('#c73124', 'rgba(92, 16, 12, 0.25)');

  // Unreal-inspired realistic skin material with warm subsurface sheen & IBL reflections
  const faceSkinMat = new THREE.MeshPhysicalMaterial({
    map: faceTex.map,
    roughnessMap: faceTex.roughnessMap,
    roughness: 0.62,
    metalness: 0.0,
    sheen: 0.35,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xff9b7a),
    clearcoat: 0.08,
    clearcoatRoughness: 0.55,
  });

  const bodySkinMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4966e,
    roughness: 0.62,
    metalness: 0.0,
    sheen: 0.32,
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
    color: 0x1a1310,
    roughness: 0.52,
    metalness: 0.05,
  });

  const sandalMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.65,
  });

  // --- TORSO GROUP (hips -> chest -> shoulders -> collar) ---
  const torsoGroup = new THREE.Group();
  root.add(torsoGroup);

  // Pelvis / Shorts with realistic leg cuffs
  const shortsWaist = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.19, 0.22, 16), shortsMat);
  shortsWaist.position.y = 0.69;
  shortsWaist.scale.set(1.08, 1.0, 0.82);
  shortsWaist.castShadow = true;
  torsoGroup.add(shortsWaist);

  // Sculpted natural child torso (narrower waist, gentle chest/shoulder taper)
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

  // Realistic neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.11, 12), bodySkinMat);
  neck.position.set(0, 1.24, 0.01);
  neck.castShadow = true;
  torsoGroup.add(neck);

  // --- SCULPTED ANATOMICAL 10-YEAR-OLD HEAD ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.38, 0.015);
  torsoGroup.add(headGroup);

  // High-res deformed sphere sculpted into realistic human child cranium, cheekbones, jaw & chin!
  const headGeo = new THREE.SphereGeometry(0.145, 36, 28);
  // Rotate so UV seam is in back (u=0.5 faces +Z front!)
  headGeo.rotateY(-Math.PI / 2);

  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.145;
    const ny = y / 0.145;
    const nz = z / 0.145;

    // Natural human oval proportions (slightly taller cranium, softer jaw)
    y *= 1.14;
    x *= 0.91;
    z *= 0.98;

    // Taper lower jaw & chin gently for a realistic 10yo face silhouette
    if (ny < -0.1) {
      const jawT = Math.min(1, (-ny - 0.1) / 0.9);
      x *= 1.0 - jawT * 0.24;
      if (nz > 0.2) {
        // Subtle chin projection
        z += Math.exp(-Math.pow(nx * 2.8, 2)) * jawT * 0.012;
      }
    }

    // Subtle brow ridge & recessed eye sockets
    if (nz > 0.55) {
      const eyeSocketL = Math.exp(-(Math.pow((nx + 0.34) * 4.5, 2) + Math.pow((ny - 0.04) * 5.2, 2)));
      const eyeSocketR = Math.exp(-(Math.pow((nx - 0.34) * 4.5, 2) + Math.pow((ny - 0.04) * 5.2, 2)));
      z -= (eyeSocketL + eyeSocketR) * 0.011;

      // Sculpted nose bridge & soft child nose tip!
      const noseBridge = Math.exp(-(Math.pow(nx * 9.5, 2) + Math.pow((ny + 0.12) * 3.8, 2)));
      const noseTip = Math.exp(-(Math.pow(nx * 8.2, 2) + Math.pow((ny + 0.22) * 6.5, 2)));
      z += noseBridge * 0.018 + noseTip * 0.019;

      // Soft youthful cheekbones
      const cheekL = Math.exp(-(Math.pow((nx + 0.44) * 3.4, 2) + Math.pow((ny + 0.22) * 3.6, 2)));
      const cheekR = Math.exp(-(Math.pow((nx - 0.44) * 3.4, 2) + Math.pow((ny + 0.22) * 3.6, 2)));
      z += (cheekL + cheekR) * 0.01;

      // Subtle lip volume
      const lipVol = Math.exp(-(Math.pow(nx * 4.6, 2) + Math.pow((ny + 0.46) * 7.2, 2)));
      z += lipVol * 0.011;
    }

    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();

  const headMesh = new THREE.Mesh(headGeo, faceSkinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Realistic ears
  const earGeo = new THREE.SphereGeometry(0.032, 10, 8);
  earGeo.scale(0.45, 1.15, 0.72);
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, bodySkinMat);
    ear.position.set(side * 0.132, -0.01, -0.01);
    ear.rotation.y = side * 0.25;
    headGroup.add(ear);
  });

  // REAL 3D Glossy Realistic Child Eyes (sclera + dark-brown iris + pupil + corneal catchlight + upper lash + blink lid!)
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7f2ec,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const irisMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b2114,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0b0706 });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
  const lashMat = new THREE.MeshStandardMaterial({ color: 0x1e130e, roughness: 0.7 });

  const eyelids: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.046, 0.008, 0.119);
    eyeGroup.rotation.y = side * 0.22;

    // Eyeball sclera
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.021, 14, 12), scleraMat);
    sclera.scale.set(1.08, 0.88, 0.72);
    eyeGroup.add(sclera);

    // Dark-brown iris disc protruding gently on front of eyeball
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 12, 10), irisMat);
    iris.position.set(0, 0, 0.0115);
    iris.scale.set(1.0, 1.0, 0.48);
    eyeGroup.add(iris);

    // Deep black pupil
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 10, 8), pupilMat);
    pupil.position.set(0, 0, 0.0155);
    pupil.scale.set(1.0, 1.0, 0.35);
    eyeGroup.add(pupil);

    // Bright corneal catchlight dot
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 6, 6), catchlightMat);
    glint.position.set(-0.0045, 0.0045, 0.0172);
    eyeGroup.add(glint);

    // Subtle sculpted upper eyelid rim + lash line
    const upperLidRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.021, 0.0032, 6, 14, Math.PI),
      lashMat,
    );
    upperLidRim.position.set(0, 0.002, 0.008);
    upperLidRim.rotation.x = -0.22;
    eyeGroup.add(upperLidRim);

    // Blinking skin eyelid dome (hidden until blink frames!)
    const blinkLid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0235, 12, 8),
      bodySkinMat,
    );
    blinkLid.scale.set(1.1, 0.9, 0.78);
    blinkLid.visible = false;
    eyeGroup.add(blinkLid);
    eyelids.push(blinkLid);

    headGroup.add(eyeGroup);
  });

  // Natural short dark hair covering ONLY back & sides of cranium (never covers eyes or pokes through cap!)
  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.146, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.44),
    hairMat,
  );
  hairBack.scale.set(0.95, 1.08, 1.01);
  hairBack.position.set(0, 0.036, -0.018);
  hairBack.rotation.x = -0.34; // Tilts cleanly toward nape of neck, leaving forehead & eyes 100% clear!
  headGroup.add(hairBack);

  // Realistic curved red baseball cap sitting cleanly atop the brow
  const capCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.44),
    capMat,
  );
  capCrown.scale.set(0.96, 1.02, 1.04);
  capCrown.position.set(0, 0.062, -0.006);
  capCrown.rotation.x = -0.1;
  capCrown.castShadow = true;
  headGroup.add(capCrown);

  // Curved cap visor brim (raised slightly so sunlight illuminates the child's face & eyes!)
  const brimGeo = new THREE.CylinderGeometry(0.142, 0.162, 0.012, 16, 1, false, -0.78, 1.56);
  const capBrim = new THREE.Mesh(brimGeo, capMat);
  capBrim.position.set(0, 0.072, 0.095);
  capBrim.rotation.x = -0.06;
  capBrim.scale.set(1.0, 1.0, 1.24);
  headGroup.add(capBrim);

  // --- ANATOMICAL LEGS (shorts cuff + thigh + knee + calf + flip-flop) ---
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

  // --- ANATOMICAL ARMS (rounded shoulder cap + tapered t-shirt sleeve + forearm + hand) ---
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
