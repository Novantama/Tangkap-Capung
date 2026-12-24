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

## Fase 2: Blender Look-Dev & Rigging (Tahap Berikutnya)
- [ ] Pemodelan & rigging Blender 4.x: Karakter Anak 10 Tahun (4.500–6.000 tris, armature 24 tulang)
- [ ] Model 6 spesies capung (650–900 tris/ekor) + Lidi & Morph Target Getah
- [ ] Pohon Nangka, Kolam Teratai, Pagar Bambu + Cycles Lightmap & AO baking
- [ ] Loader `.glb` di Three.js (`GLTFLoader` + `DRACOLoader` + `KTX2Loader`) menggantikan mesh prosedural Fase 1

## Fase 3: Shader, Audio & Juice
- [ ] Post-processing selective Bloom (UnrealBloomPass / postprocessing) khusus sayap Capung Pelangi & kilau getah
- [ ] Shader translucency daun nangka + refleksi air kolam tingkat lanjut
- [ ] Peningkatan animasi, efek partikel, dan audio spasial 3D (PannerNode)

## Fase 4: Optimasi & Rilis Publik
- [ ] Kompresi aset via `gltf-transform` (Draco + Basis Universal KTX2, total unduhan < 12 MB)
- [ ] PWA Manifest + Service Worker (layar penuh di HP)
- [ ] Uji performa 60 FPS (< 60 draw calls) di Android/iOS & deploy publik (GitHub Pages / Cloudflare Pages)
