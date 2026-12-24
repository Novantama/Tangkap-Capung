# Tangkap Capung: Getah Pohon

Game web 3D bertema sore kampung Indonesia — berburu enam spesies capung menggunakan lidi bambu dan getah pohon nangka sebelum langit berubah magrib. Dibangun dengan **Vite + TypeScript + Three.js** dan disiapkan untuk pipeline aset **Blender 4.x (GLB + Draco + KTX2)**.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Build produksi:

```bash
npm run build
npm run preview
```

## Kontrol

- **Keyboard & Mouse**:
  - `WASD` / `Panah` — Jalan
  - `C` / `Ctrl` — Mengendap pelan *(tiptoe crouch, tidak bikin capung kaget)*
  - `Shift` — Lari cepat *(berisik di rumput)*
  - `Spasi` / `Klik Kiri` — Ayun & tempel lidi bergetah
  - `E` — Oles getah segar di batang Pohon Nangka
  - `Klik Kanan + Geser` / `Q` & `R` — Putar kamera
  - `B` — Buku Koleksi Capung
  - `F3` — Panel Performa (FPS, Draw Calls, Triangles, DPR)
- **HP / Tablet (Sentuh)**: Joystick kiri otomatis mendeteksi geser pelan sebagai **Mengendap**, ditambah tombol **Tempel** & **Oles**.
- **Gamepad Bluetooth**: Stik analog kiri (dorong pelan = mengendap), stik kanan putar kamera, `A/R2` tempel lidi, `X/Y` oles getah.

## Sinkronisasi Antar Komputer (GitHub)

```bash
# Sebelum mulai kerja di komputer lain:
git pull

# Setelah selesai edit:
git add .
git commit -m "update progress"
git push
```
