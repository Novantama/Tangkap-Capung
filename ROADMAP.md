# Roadmap Produksi — Tangkap Capung: Getah Pohon

Berdasarkan dokumen *Rancangan Produksi 3D — Tangkap Capung: Getah Pohon (Blender & Three.js)*:

## Fase 1: Greybox & Core Feel (Selesai — Tahap 1)
- [x] Fondasi proyek **Vite + TypeScript + Three.js** (`ACESFilmicToneMapping`, DPR maks `1.5x`, 1 Directional Light shadow frustum mengikuti karakter)
- [x] Kontrol multi-perangkat: Keyboard+Mouse, Touch Joystick (pelan = mengendap), dan Gamepad Bluetooth
- [x] Sistem Stealth-Arcade: mode Mengendap / Jalan / Lari + *awareness ring* di tanah
- [x] Mekanik **Oles Getah** di batang Pohon Nangka (`MeshPhysicalMaterial` clearcoat `1.0`, IOR `1.48`, 5 muatan, berkurang saat tersangkut semak, kamera zoom-in saat mengoles)
- [x] 6 Spesies Capung dengan perilaku AI berbeda: Merah, Biru, Hijau, Kuning, Ungu (muncul saat senja jingga), dan Pelangi (muncul saat kombo 3x / cahaya senja menyentuh kolam)
- [x] `InstancedMesh` 4.000 helai rumput & ilalang (1 draw call) dengan shader angin + *interactive bend* menjauh dari kaki anak
- [x] Transisi pencahayaan Golden Hour (16:00) → Senja Jingga → Ungu Magrib (18:00)
- [x] Audio prosedural Web Audio API (burung & angin → tonggeret/jangkrik magrib, nada pentatonis gamelan naik per kombo)
- [x] Buku Koleksi Capung & layar rangkuman Magrib

## Fase 2: Blender Look-Dev & Rigging (Pipeline Siap — Menunggu Aset `.glb`)
- [x] Loader `.glb` di Three.js (`GLTFLoader` + `DRACOLoader` + `KTX2Loader`) dengan *fallback* otomatis di `src/game/AssetLoader.ts` + panduan ekspor di `docs/BLENDER_PIPELINE.md`
- [ ] Pemodelan & rigging Blender 4.x: Karakter Anak 10 Tahun (4.500–6.000 tris, armature 24 tulang) → `public/models/child.glb`
- [ ] Model 6 spesies capung (650–900 tris/ekor) + Lidi & Morph Target Getah → `public/models/dragonfly.glb`
- [ ] Pohon Nangka, Kolam Teratai, Pagar Bambu + Cycles Lightmap & AO baking → `public/models/jackfruit_tree.glb`

## Fase 3: Shader, Audio & Juice (Selesai — Tahap 2)
- [x] Post-processing **Selective Bloom** (`EffectComposer` + `UnrealBloomPass` + `OutputPass`) khusus matahari, sayap Capung Pelangi, kunang-kunang, dan kilau getah + tombol toggle hemat daya (`✨`)
- [x] **SkyDome** atmosferik prosedural (matahari turun ke cakrawala, awan sore bergerak, bintang magrib muncul) + kunang-kunang/pollen emas (`InstancedMesh`)
- [x] Refleksi specular matahari di air Kolam Teratai + Pohon Pisang tepi kolam
- [x] Audio spasial stereo (`StereoPannerNode`) dengung sayap capung saat mengendap dekat

## Fase 4: Optimasi & Rilis Publik (Sebagian Selesai)
- [x] PWA Manifest (`public/manifest.webmanifest`) + ikon vektor (`public/icon.svg`) untuk mode layar penuh di HP
- [x] Workflow auto-deploy GitHub Pages (`.github/workflows/deploy.yml`)
- [ ] Kompresi aset Blender via `gltf-transform` (Draco + Basis Universal KTX2, total unduhan < 12 MB)
- [ ] Uji performa akhir 60 FPS di perangkat Android/iOS & rilis publik
