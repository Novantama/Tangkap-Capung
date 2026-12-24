# Roadmap Produksi — Tangkap Capung: Getah Pohon (AAA Ultra-Detail Edition)

## Tahap 1 — Fondasi Repo, GitHub AAA Skills & Dependensi (Selesai)
- [x] Clone `Novantama/Tangkap-Capung` ke `D:\ANTIGRAVITY\GAME`
- [x] Pasang 20 skill & referensi AAA dari GitHub ke `.agents/skills/` (`majidmanzarpour/threejs-game-skills`, `CloudAI-X/threejs-skills`, `EL4CTEO/blender-skills`, `gamedev-skills/awesome-gamedev-agent-skills`)
- [x] Tambah `postprocessing@^6.39.6` & `n8ao@^2.1.2` + salin decoder Draco/Basis ke `public/draco/` dan `public/basis/`

## Tahap 2 — Aset GitHub, Fotogrametri Poly Haven CC0 & Pipeline Blender 5.3 (Selesai)
- [x] Unduh 12 model fotogrametri Poly Haven CC0, 3 set tekstur PBR terrain (`aerial_grass_rock`, `forrest_ground_01`, `mud_forest`), dan 2 HDRI tambahan (`golden_bay`, `evening_road_01_puresky`)
- [x] Unduh karakter Mixamo `Aj.fbx` (6.8 MB), PBR `Boy01_*`, dan 9 klip animasi skeletal Mixamo (`public/models/animations/*.json`)
- [x] Ekspor Blender 5.3 `public/models/child.glb` (4.47 MB, tinggi 1.38 m, 83 tulang)
- [x] Ekspor Blender 5.3 `public/models/dragonfly.glb` (0.25 MB, anatomis multi-part + 4 sayap corrugated bervenasi RGBA)
- [x] Ekspor Blender 5.3 `public/models/kampung_hero_kit.glb` (0.32 MB: Buah Nangka, Luka Getah Amber, Daun & Bunga Teratai 3D, Cattail Reed, Rumah Joglo/Limasan)
- [x] Desimasi & kompresi Draco Blender 5.3 pohon & prop besar (`island_tree_01`: 64 MB -> 6.52 MB, `island_tree_02`: 45 MB -> 5.82 MB, `shrub_01`, `modular_wooden_pier`, `rock_moss_set_01`, `boulder_01`)
- [x] Daftarkan semua 16 slot model di `public/models/manifest.json`

## Tahap 3 — Rendering HDR, Terrain 3-Biome, Planar Water, Rumput SSS & Langit (Selesai)
- [x] `PostProcessingPipeline.ts`: `HalfFloatType` MSAA + `N8AOPostPass` + `GodRaysEffect` + Mipmap HDR Bloom + Bokeh DOF + Golden-Hour Split-Tone Grade + `ACES_FILMIC` + `SMAAEffect` + 4 Preset Kualitas (`ultra`/`high`/`medium`/`low`)
- [x] `Environment.ts`: Terrain `192×192` splatting 3-biome PBR + tepi kolam basah + dermaga kayu walkable (`modular_wooden_pier`) + aset kampung lengkap
- [x] `WaterSystem.ts`: Refleksi cermin planar half-res + Beer-Lambert depth + kaustik emas + riak konsentris interaktif
- [x] `GrassSystem.ts`: Hingga 22.000 helai rumput melengkung 7-vertex + angin 2D + SSS back-lit translucency + tekuk interaktif
- [x] `SkyDome.ts`: Rayleigh + Mie atmospheric scattering + awan FBM volumetrik + disc matahari HDR + bintang magrib + 3-phase HDRI switching

## Tahap 4 — Karakter Mocap Mixamo, Capung 3D & VFX (Selesai)
- [x] `MixamoClipLoader.ts` + `Player.ts`: Cross-fade animasi skeletal real (termasuk skala hip Y akurat untuk rig cm Mixamo!) + lidi bambu menempel pada tulang `mixamorig:RightHand`
- [x] `DragonflyManager.ts`: Render multi-part `dragonfly.glb` dengan kepakan 4 sayap 42 Hz, *iridescence*, dan riak saat menyentuh air
- [x] `VfxSystem.ts`: Serbuk sari emas, kunang-kunang dusk, dan *ribbon trail* getah pada ayunan lidi

## Tahap 5 — Audio Spasial & HUD Glass (Selesai)
- [x] Integrasi tombol ganti kualitas grafis live (`⚙️ Ultra / Tinggi / Imbang / Hemat`)
- [x] Panel diagnostik `F3` diperluas (Grafis aktif & jumlah model GLB/glTF termuat)

## Tahap 6 — Build Produksi & QA (Build + HTTP Integrity Selesai)
- [x] `npm run build` (`tsc && vite build`) lulus bersih dalam 1.14s tanpa error
- [x] Verifikasi HTTP 200 seluruh 16 model, animasi JSON, HDRI, PBR terrain, dan decoder Draco/Basis
- [ ] Uji visual interaktif langsung di Chrome *(menunggu Chrome remote debugging aktif atau uji manual di `http://127.0.0.1:4173/`)*

## Tahap 7 — Dokumentasi & Rilis (Selesai)
- [x] Pembaruan `README.md` & `ROADMAP.md`
- [ ] Push ke GitHub (`Novantama/Tangkap-Capung`) atas konfirmasi pengguna
