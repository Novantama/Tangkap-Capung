# Tangkap Capung: Getah Pohon — AAA Ultra-Detail Edition

Game web 3D bertema sore kampung Indonesia — berburu enam spesies capung menggunakan lidi bambu dan getah pohon nangka sebelum langit berubah magrib. Di-upgrade total ke standar grafis **HDR `HalfFloatType` + N8AO + Volumetric GodRays + Planar Water Reflection + 3-Biome PBR Terrain Splatting + 22.000 Helai Rumput SSS + Karakter Mocap Mixamo (Blender 5.3)**.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Build produksi & pratinjau:

```bash
npm run build
npm run preview
```

## Arsitektur Grafis & Pipeline Aset

| Sistem | Implementasi |
| :--- | :--- |
| **Post-Processing HDR** (`src/game/PostProcessingPipeline.ts`) | `pmndrs/postprocessing` `HalfFloatType` MSAA + `N8AOPostPass` + `GodRaysEffect` + Mipmap HDR `BloomEffect` + Bokeh `DepthOfFieldEffect` (saat mode Potret `V` / Oles Getah) + Golden-Hour Split-Tone Grade + `ACES_FILMIC` + `SMAAEffect` |
| **Terrain 3-Biome PBR** (`src/game/Environment.ts`) | Mesh `192×192` FBM + splatting shader (`onBeforeCompile`) memadukan 3 set PBR **Poly Haven CC0** (`aerial_grass_rock`, `forrest_ground_01`, `mud_forest`) + efek tepi kolam basah (`roughness 0.14`) |
| **Air Kolam Planar** (`src/game/WaterSystem.ts`) | Render target refleksi cermin planar setengah resolusi (bebas feedback loop) + gelombang multi-oktaf + penyerapan Beer-Lambert + kaustik emas + riak konsentris interaktif |
| **Rumput SSS** (`src/game/GrassSystem.ts`) | Hingga **22.000 helai** rumput melengkung 7-vertex (1 draw call `InstancedMesh`) dengan gelombang angin 2D, *Subsurface Scattering* matahari sore, root AO, dan tekuk interaktif |
| **Langit & IBL 3 Fase** (`src/game/SkyDome.ts`) | Rayleigh + Mie physical scattering, awan FBM volumetrik dengan *silver-lining*, bintang magrib, serta transisi **3 HDRI CC0** (`golden_bay`, `sunset`, `evening_road_01_puresky`) |
| **Karakter & Animasi Mocap** (`src/game/Player.ts`, `MixamoClipLoader.ts`) | **`public/models/child.glb`** (Mixamo Boy01 dinormalisasi Blender 5.3 ke 1,38 m + PBR maps) dengan 8 klip animasi skeletal (`idle`, `walk`, `run`, `sneak`, `crouchWalk`, `open`/oles, `punch`/ayun, `victory`) + lidi & getah menempel langsung di tulang `mixamorig:RightHand` |
| **Capung Anatomis 3D** (`src/game/DragonflyManager.ts`) | **`public/models/dragonfly.glb`** (Blender 5.3) dengan abdomen 10 segmen, mata majemuk *compound eyes* bermikro-normal, 6 kaki berduri, dan 4 sayap bertekstur venasi RGBA mengepak 42 Hz |
| **Aset Kampung & Fotogrametri** (`public/models/manifest.json`) | **Poly Haven CC0** terkompresi Draco Blender 5.3 (`island_tree_01`, `island_tree_02`, `modular_wooden_pier` yang bisa diinjak, `rock_moss_set_01`, `boulder_01`, `shrub_01`, `shrub_02`, `fern_02`, `tree_stump_01`, `wooden_bucket_01`, `wooden_lantern_01`, `flower_gazania`) + **`kampung_hero_kit.glb`** (Buah Nangka, Luka Getah Amber, Daun & Bunga Teratai 3D, Ilalang Cattail, Rumah Joglo/Limasan) |
| **VFX HDR** (`src/game/VfxSystem.ts`) | Serbuk sari keemasan, kunang-kunang bioluminesen magrib, pita jejak getah (*ribbon trail*) pada ayunan lidi, dan percikan tangkapan iridisens |

## 4 Preset Kualitas Grafis Live (`⚙️`)

- **Ultra**: DPR maks `1.75x`, Shadow `4096×4096`, `22.000` rumput, N8AO full-res, GodRays, Planar Water Reflection, Bokeh DOF.
- **Tinggi** *(default)*: DPR maks `1.5x`, Shadow `2048×2048`, `14.000` rumput, N8AO half-res, GodRays, Planar Water Reflection.
- **Imbang**: DPR maks `1.25x`, Shadow `2048×2048`, `8.000` rumput, N8AO half-res.
- **Hemat**: DPR maks `1.0x`, Shadow `1024×1024`, `4.000` rumput, renderer langsung ACES tanpa composer.

## Skill Agent Terpasang di `.agents/skills/` (Dari GitHub)

20 file skill & referensi dari 4 repositori komunitas terbaik telah dipasang ke workspace:
- `majidmanzarpour/threejs-game-skills`: `threejs-aaa-graphics-builder` (+4 referensi), `threejs-aaa-vfx-builder`, `threejs-game-ui-designer`, `threejs-debug-profiler`
- `CloudAI-X/threejs-skills`: `threejs-lighting`, `threejs-materials`, `threejs-postprocessing`, `threejs-shaders`, `threejs-animation`, `threejs-asset-pipeline`
- `EL4CTEO/blender-skills`: `blender-pbr-materials`, `blender-export-pipelines`, `blender-game-optimization`
- `gamedev-skills/awesome-gamedev-agent-skills`: `shader-programming`, `game-visuals`, `game-feel`

## Skrip Pipeline Reproduksibel (`scripts/`)

- `scripts/install_github_skills.mjs` — Mengunduh ulang seluruh skill GitHub ke `.agents/skills/`
- `scripts/fetch_photogrammetry_assets.mjs` — Mengunduh aset Poly Haven CC0 (model, PBR terrain, HDRI)
- `scripts/fetch_character_and_anims.mjs` — Mengunduh `Aj.fbx`, tekstur PBR `Boy01_*`, dan klip mocap Mixamo
- `scripts/build_child_glb.py` — Pipeline Blender 5.3 untuk mengekspor `public/models/child.glb`
- `scripts/build_hero_models.py` — Pipeline Blender 5.3 untuk `dragonfly.glb` & `kampung_hero_kit.glb`
- `scripts/optimize_ph_models.py` — Desimasi & kompresi Draco Blender 5.3 untuk pohon & prop besar

## Kontrol

- **Keyboard & Mouse**: `WASD`/Panah (Jalan), `C`/`Ctrl` (Mengendap), `Shift` (Lari), `Spasi`/`Klik Kiri` (Tempel Lidi), `E` (Oles Getah di Pohon Nangka), `Klik Kanan + Geser` / `Q` & `R` (Putar Kamera), `V` (Kamera Potret Bokeh), `B` (Buku Koleksi), `F3` (Diagnostik Performa).
- **Layar Sentuh & Gamepad Bluetooth**: Didukung penuh.
