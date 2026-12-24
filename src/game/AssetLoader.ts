import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

export type ModelSlot = 'child' | 'dragonfly' | 'jackfruit_tree' | 'pond_props';

export interface LoadedAssetBundle {
  child?: GLTF;
  dragonfly?: GLTF;
  jackfruit_tree?: GLTF;
  pond_props?: GLTF;
}

interface ModelManifest {
  models?: Partial<Record<ModelSlot, string>>;
}

/**
 * Fase 2 Blender 4.x Asset Loader (GLB + Draco + Basis Universal KTX2).
 * Reads `public/models/manifest.json` (zero 404 network noise!) and loads any
 * exported `.glb` models registered there, falling back cleanly to procedural meshes otherwise.
 */
export class AssetLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly ktx2Loader: KTX2Loader;

  constructor(renderer: THREE.WebGLRenderer) {
    this.gltfLoader = new GLTFLoader();

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./draco/');
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath('./basis/');
    this.ktx2Loader.detectSupport(renderer);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
  }

  public async loadAvailableAssets(): Promise<LoadedAssetBundle> {
    const bundle: LoadedAssetBundle = {};
    try {
      const res = await fetch('./models/manifest.json');
      if (!res.ok) return bundle;
      const manifest = (await res.json()) as ModelManifest;
      const entries = Object.entries(manifest.models ?? {}) as [ModelSlot, string][];

      await Promise.all(
        entries.map(async ([slot, path]) => {
          if (!path) return;
          try {
            bundle[slot] = await this.gltfLoader.loadAsync(path);
          } catch {
            // Keep procedural fallback if an asset fails to load
          }
        }),
      );
    } catch {
      // Manifest unavailable; keep procedural fallback
    }
    return bundle;
  }

  public dispose(): void {
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
