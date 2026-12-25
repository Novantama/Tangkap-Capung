import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetUrl } from './WebGLPreflight';

export type ModelSlot =
  | 'child'
  | 'dragonfly'
  | 'pohon_nangka'
  | 'kampung_90s_kit'
  | 'kampung_farm_shop_pack'
  | 'kampung_architecture_pack'
  | 'pasar_90s_pack'
  | 'island_tree_01'
  | 'island_tree_02'
  | 'rock_01'
  | 'rock_02'
  | 'shrub_single'
  | 'fern_single'
  | 'flower_single'
  | 'tree_stump_01'
  | 'wooden_bucket_01'
  | 'wooden_lantern_01';

export type LoadedAssetBundle = Partial<Record<ModelSlot, GLTF>>;

interface ModelManifest {
  models?: Partial<Record<ModelSlot, string>>;
}

export type AssetProgressCallback = (pct: number, label: string, done: boolean) => void;

const SLOT_LABELS: Partial<Record<ModelSlot, string>> = {
  child: 'Karakter bocah 90-an',
  dragonfly: 'Model capung 1:1',
  pohon_nangka: 'Pohon nangka',
  kampung_90s_kit: 'Properti Kampung RT 04',
  kampung_farm_shop_pack: 'Aset ladang, ayam & warung 3D',
  kampung_architecture_pack: 'Bangunan & warung kampung 3D',
  pasar_90s_pack: 'Suasana Pasar Sore 90-an 3D',
  island_tree_01: 'Pepohonan kampung',
  island_tree_02: 'Pepohonan belakang',
  rock_01: 'Batu kolam',
  rock_02: 'Batu tepi empang',
  shrub_single: 'Semak pekarangan',
  fern_single: 'Pakis taman',
  flower_single: 'Bunga pekarangan',
  tree_stump_01: 'Tunggul kayu',
  wooden_bucket_01: 'Ember kayu',
  wooden_lantern_01: 'Lentera sore',
};

export class AssetLoader {
  private readonly manager: THREE.LoadingManager;
  private readonly gltfLoader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly ktx2Loader: KTX2Loader;
  private progressCb: AssetProgressCallback | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.manager = new THREE.LoadingManager();
    this.gltfLoader = new GLTFLoader(this.manager);

    this.dracoLoader = new DRACOLoader(this.manager);
    this.dracoLoader.setDecoderPath(assetUrl('draco/'));
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    this.ktx2Loader = new KTX2Loader(this.manager);
    this.ktx2Loader.setTranscoderPath(assetUrl('basis/'));
    try {
      this.ktx2Loader.detectSupport(renderer);
    } catch (err) {
      console.warn('[AssetLoader] KTX2 detectSupport skipped:', err);
    }
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
  }

  public async loadAvailableAssets(onProgress?: AssetProgressCallback): Promise<LoadedAssetBundle> {
    this.progressCb = onProgress ?? null;
    const bundle: LoadedAssetBundle = {};

    this.emitProgress(4, 'Membaca daftar aset kampung...', false);

    try {
      const res = await fetch(assetUrl('models/manifest.json'));
      if (!res.ok) {
        this.emitProgress(100, 'Kampung siap (mode prosedural)', true);
        return bundle;
      }
      const manifest = (await res.json()) as ModelManifest;
      const entries = (Object.entries(manifest.models ?? {}) as [ModelSlot, string][]).filter(
        ([, p]) => Boolean(p),
      );
      const total = Math.max(1, entries.length);
      let completed = 0;

      this.manager.onProgress = (_url, itemsLoaded, itemsTotal) => {
        if (itemsTotal > 0) {
          const managerPct = itemsLoaded / itemsTotal;
          const slotPct = completed / total;
          const blended = Math.min(98, Math.round(5 + Math.max(slotPct, managerPct * 0.85) * 93));
          this.emitProgress(blended, 'Menyiapkan tekstur & model...', false);
        }
      };

      await Promise.all(
        entries.map(async ([slot, relPath]) => {
          const url = assetUrl(relPath);
          try {
            bundle[slot] = await this.gltfLoader.loadAsync(url);
          } catch (err) {
            console.warn(`[AssetLoader] Failed to load ${slot} from ${url}:`, err);
          } finally {
            completed++;
            const pct = Math.min(99, Math.round(6 + (completed / total) * 92));
            const label = SLOT_LABELS[slot] ?? slot;
            this.emitProgress(pct, `Memuat ${label}...`, false);
          }
        }),
      );
    } catch (err) {
      console.warn('[AssetLoader] Manifest unavailable:', err);
    }

    this.emitProgress(100, 'Kampung RT 04 siap!', true);
    return bundle;
  }

  private emitProgress(pct: number, label: string, done: boolean): void {
    this.progressCb?.(Math.max(0, Math.min(100, pct)), label, done);
  }

  public dispose(): void {
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
