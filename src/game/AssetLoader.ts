import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

export type ModelSlot =
  | 'child'
  | 'dragonfly'
  | 'kampung_hero_kit'
  | 'island_tree_01'
  | 'island_tree_02'
  | 'tree_stump_01'
  | 'rock_moss_set_01'
  | 'boulder_01'
  | 'modular_wooden_pier'
  | 'wooden_bucket_01'
  | 'wooden_lantern_01'
  | 'shrub_01'
  | 'shrub_02'
  | 'fern_02'
  | 'grass_medium_01'
  | 'flower_gazania';

export type LoadedAssetBundle = Partial<Record<ModelSlot, GLTF>>;

interface ModelManifest {
  models?: Partial<Record<ModelSlot, string>>;
}

/**
 * Production Asset Loader (GLB/glTF + Draco + Basis Universal KTX2).
 * Reads `public/models/manifest.json` and loads all registered hero GLBs
 * and Poly Haven CC0 photogrammetry bundles in parallel with zero 404 noise.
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
          } catch (err) {
            console.warn(`[AssetLoader] Failed to load ${slot} from ${path}:`, err);
          }
        }),
      );
    } catch (err) {
      console.warn('[AssetLoader] Manifest unavailable:', err);
    }
    return bundle;
  }

  public dispose(): void {
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
