# Pipeline Aset Blender 4.x → Three.js (Fase 2)

Engine di `src/game/AssetLoader.ts` sudah siap memuat aset `.glb` terkompresi **Draco + Basis Universal KTX2** dari folder `public/models/` dengan *fallback* otomatis ke model prosedural Fase 1 jika file `.glb` belum tersedia.

## 1. Slot File & Anggaran Poligon

Letakkan file `.glb` hasil ekspor Blender ke `public/models/`, lalu daftarkan slotnya di `public/models/manifest.json` (contoh: `{ "models": { "child": "./models/child.glb" } }`):

| Slot File | Target Poligon | Tekstur PBR (KTX2) | Rig & Animasi Wajib |
| :--- | :--- | :--- | :--- |
| `public/models/child.glb` | `4.500–6.000 tris` | 1 atlas `1024 px` (Albedo, ORM, Normal) | Armature 24 tulang (`Idle`, `Walk`, `Crouch`, `Run`, `Swing`, `Dip`) + empty socket `StickTip` |
| `public/models/dragonfly.glb` | `650–900 tris` | 1 atlas `512 px` + alpha sayap | Tulang sayap depan/belakang + material slot `Wings` untuk iridescence Fresnel |
| `public/models/jackfruit_tree.glb` | `≤ 8.000 tris` | Lightmap `2048 px` (UV2) + Trim Sheet `1024 px` | Vertex color R untuk goyang angin dahan, empty `SapSpot` pada batang |
| `public/models/pond_props.glb` | `≤ 4.000 tris` | Trim Sheet `1024 px` | Statis (batu kolam, daun teratai, bunga) |

## 2. Baking Pencahayaan di Blender Cycles

1. Buat **UV Map kedua** bernama `UVLightmap` (non-overlapping, margin 4 px) pada aset statis (tanah, batang pohon nangka, pagar bambu).
2. Atur **World Sky Texture (Nishita)** pada elevasi matahari sore (`10°–15°`, Golden Hour) untuk pantulan GI hangat.
3. Bake `Combined` atau `Diffuse (Indirect + Direct)` ke gambar `2048×2048` 16-bit PNG, lalu pasang pada kanal `lightMap` Three.js (UV2).

## 3. Kompresi Produksi (`gltf-transform`)

Setelah ekspor `.glb` mentah dari Blender (`glTF Binary`, centang *Apply Modifiers*, *Punctual Lights* off, *Compression* off dulu agar diolah `gltf-transform`):

```bash
npm i -g @gltf-transform/cli

# Kompresi geometri Draco + tekstur GPU KTX2 (UASTC untuk normal/ORM, ETC1S untuk albedo)
gltf-transform draco raw/child.glb tmp/child-draco.glb --method edgebreaker
gltf-transform etc1s tmp/child-draco.glb public/models/child.glb --quality 180
```

> Salin decoder Draco (`three/examples/jsm/libs/draco/`) ke `public/draco/` dan Basis transcoder (`three/examples/jsm/libs/basis/`) ke `public/basis/` saat mulai menaruh file `.glb` terkompresi di `public/models/`.

## 4. Upgrade Karakter ke Photorealistic GTA VI / MetaHuman (Wajah Anak 10 Tahun Real)

Engine sudah otomatis menormalkan tinggi karakter ke **1,38 m** dan memasang **Sunset HDR IBL + 2048px Soft Shadows + ACES Color Grading**. Untuk mengganti karakter prosedural Tahap 3 dengan model wajah manusia real kelas AAA:

1. **Opsi 1 — MetaHuman Creator (Gratis, Kualitas Unreal Engine 5)**:
   - Buat karakter anak usia ~10 tahun di **MetaHuman Creator**, ekspor via Quixel Bridge ke Blender (LOD2 ~12k–18k tris agar tetap 60 FPS di browser), bake tekstur kulit + mata ke 1–2 atlas 1024 px.
2. **Opsi 2 — MakeHuman / MPFB2 di Blender 4.x (Gratis & Open-Source)**:
   - Pasang add-on **MPFB2** di Blender 4.x, atur slider **Age = 10 tahun**, ras Asia Tenggara/Indonesia, rambut pendek, kaus teal, celana pendek, dan topi merah.
3. **Opsi 3 — AI Photo-to-3D (Tripo3D / Meshy / Rodin) + Rig Mixamo**:
   - Generate foto potret 3D anak 10 tahun → auto-rig di **Mixamo** (`Idle`, `Walk`, `Crouch`, `Run`, `Swing`, `Dip`) → ekspor ke `public/models/child.glb`.
4. Tambahkan empty node bernama `StickTip` di ujung lidi, kompres dengan `gltf-transform`, lalu daftarkan di `public/models/manifest.json`:
   ```json
   {
     "models": {
       "child": "./models/child.glb"
     }
   }
   ```

## 5. Target Akhir Produksi
- Total seluruh file `.glb` di `public/models/` **di bawah 8 MB** (total unduhan web **< 12 MB**).
- Karakter anak menggunakan **1 SkinnedMesh draw call** sehingga total draw calls frame tetap **< 60 draw calls** di 60 FPS.
