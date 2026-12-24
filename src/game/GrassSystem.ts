import * as THREE from 'three';
import { getTerrainHeight } from './Environment';
import { POND_CENTER, POND_RADIUS, TREE_POS, TREE_TRUNK_RADIUS, WORLD_RADIUS } from './types';

/**
 * 4,000 grass & tall reed (ilalang) blades rendered in a SINGLE draw call via InstancedMesh.
 * Features procedural height gradient, rolling afternoon wind wave, and interactive bend away from the player's feet.
 */
export class GrassSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly uniforms: {
    uTime: { value: number };
    uPlayerPos: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogNear: { value: number };
    uFogFar: { value: number };
  };

  constructor(reedCenters: THREE.Vector2[]) {
    const bladeCount = 4000;

    // Tapered grass blade geometry (5 vertices, 3 triangles -> crisp & cheap)
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array([
      -0.055, 0.0, 0.0,
       0.055, 0.0, 0.0,
      -0.035, 0.45, 0.02,
       0.035, 0.45, 0.02,
       0.0,   1.0,  0.07,
    ]);
    const uvs = new Float32Array([
      0.0, 0.0,
      1.0, 0.0,
      0.1, 0.45,
      0.9, 0.45,
      0.5, 1.0,
    ]);
    const indices = [0, 1, 2, 1, 3, 2, 2, 3, 4];
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.uniforms = {
      uTime: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3(0, 0, 0) },
      uSunColor: { value: new THREE.Color(0xffc978) },
      uFogColor: { value: new THREE.Color(0xf6be7a) },
      uFogNear: { value: 24 },
      uFogFar: { value: 68 },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uPlayerPos;
        varying float vHeight;
        varying float vTint;
        varying float vFogDepth;

        void main() {
          vHeight = uv.y;
          vec4 worldBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vTint = fract(sin(dot(worldBase.xz, vec2(12.9898, 78.233))) * 43758.5453);

          vec3 pos = position;

          // Smooth wind gust wave proportional to blade height^2
          float gust = sin(uTime * 1.85 + worldBase.x * 0.42 + worldBase.z * 0.31) * 0.16
                     + sin(uTime * 3.1 + worldBase.x * 0.9 - worldBase.z * 0.7) * 0.05;
          float bendMask = vHeight * vHeight;

          vec4 worldPos = instanceMatrix * vec4(pos, 1.0);
          worldPos.x += gust * bendMask;
          worldPos.z += gust * 0.65 * bendMask;

          // Interactive bend: push grass away from child's feet
          vec2 toBlade = worldPos.xz - uPlayerPos.xz;
          float dist = length(toBlade);
          float interactRadius = 1.65;
          if (dist < interactRadius && dist > 0.001) {
            float push = (1.0 - dist / interactRadius);
            push = push * push * bendMask * 0.85;
            vec2 dir = toBlade / dist;
            worldPos.x += dir.x * push;
            worldPos.z += dir.y * push;
            worldPos.y -= push * 0.35;
          }

          vec4 mvPosition = viewMatrix * worldPos;
          vFogDepth = -mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        varying float vHeight;
        varying float vTint;
        varying float vFogDepth;

        void main() {
          // Linear-space lush kampung grass colors (gamma-encoded by OutputPass)
          vec3 baseCol = vec3(0.025, 0.08, 0.015);
          vec3 midCol = mix(vec3(0.06, 0.19, 0.03), vec3(0.1, 0.24, 0.04), vTint);
          vec3 tipCol = mix(vec3(0.22, 0.34, 0.05), uSunColor * 0.48, 0.42);

          vec3 col = mix(baseCol, midCol, smoothstep(0.0, 0.55, vHeight));
          col = mix(col, tipCol, smoothstep(0.45, 1.0, vHeight));

          // Subtle golden backlit translucency on blade tips
          col += uSunColor * 0.06 * smoothstep(0.7, 1.0, vHeight);

          float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
          col = mix(col, uFogColor, fogFactor);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.mesh = new THREE.InstancedMesh(geo, material, bladeCount);
    this.mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    let placed = 0;
    let attempts = 0;

    while (placed < bladeCount && attempts < bladeCount * 5) {
      attempts++;
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * (WORLD_RADIUS - 0.8);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // Keep clear of lotus pond water & tree trunk
      const distPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
      if (distPond < POND_RADIUS + 0.55) continue;

      const distTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);
      if (distTree < TREE_TRUNK_RADIUS + 1.0) continue;

      // Keep clear of central sandy footpath around spawn
      if (Math.hypot(x, z - 4) < 1.8) continue;

      // Taller ilalang inside reed zones
      let isTallReed = false;
      for (const rc of reedCenters) {
        if (Math.hypot(x - rc.x, z - rc.y) < 3.4) {
          isTallReed = true;
          break;
        }
      }

      const scaleY = isTallReed
        ? 0.95 + Math.random() * 0.72
        : 0.35 + Math.random() * 0.45;
      const scaleX = isTallReed ? 1.15 : 0.8 + Math.random() * 0.55;

      dummy.position.set(x, getTerrainHeight(x, z) - 0.02, z);
      dummy.rotation.set(
        (Math.random() - 0.5) * 0.18,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.18,
      );
      dummy.scale.set(scaleX, scaleY, scaleX);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(placed, dummy.matrix);
      placed++;
    }

    this.mesh.count = placed;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public update(
    elapsedTime: number,
    playerPos: THREE.Vector3,
    sunColor: THREE.Color,
    fogColor: THREE.Color,
  ): void {
    this.uniforms.uTime.value = elapsedTime;
    this.uniforms.uPlayerPos.value.copy(playerPos);
    this.uniforms.uSunColor.value.copy(sunColor);
    this.uniforms.uFogColor.value.copy(fogColor);
  }
}
