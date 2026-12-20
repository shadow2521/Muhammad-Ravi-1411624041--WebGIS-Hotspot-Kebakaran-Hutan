# Jambi Hotspot Explorer 2024

WebGIS interaktif untuk eksplorasi, visualisasi, dan analisis sebaran titik panas (*hotspot*) di Provinsi Jambi sepanjang tahun **2024** menggunakan data historis **NASA FIRMS VIIRS 375 m** (S-NPP & NOAA-20) dan batas administrasi kabupaten/kota **geoBoundaries gbOpen**.

> **Catatan Penting:** Website ini menampilkan **data historis 1 Januari – 31 Desember 2024** (bukan pemantauan *real-time*). Hotspot merupakan anomali termal permukaan yang terdeteksi satelit dan belum tentu merupakan kejadian kebakaran lahan, serta jumlah titik tidak sama dengan luas area terbakar.

## Fitur Utama

- **Peta Interaktif (Leaflet.js):**
  - 3 mode visualisasi hotspot: **Marker Clustering** (`Leaflet.markercluster`), **Titik Canvas**, dan **Heatmap** (`Leaflet.heat`).
  - **Choropleth Kabupaten/Kota** berdasarkan jumlah hotspot atau kepadatan per 100 km².
  - 5 pilihan **Basemap**: Street (OSM), Terang (Esri Light Gray), Dark (Esri Dark Gray), Satelit (Esri World Imagery), dan Topografi (OpenTopoMap).
  - Kontrol visibilitas layer, pengaturan opasitas titik dan batas wilayah, legenda dinamis, skala peta, arah utara, dan mode *Fullscreen*.
  - Alat analisis **Radius Buffer**, **Pengukuran Jarak & Luas** geodesik, serta pencarian Kabupaten/Kota & lokasi (Nominatim).
  - **Timeline Animasi** harian/kumulatif dengan kontrol Play, Pause, Reset, dan kecepatan (`0.5x`–`4x`).
- **Dashboard Statistik Dinamis (Chart.js):**
  - Seluruh KPI dan grafik dihitung dinamis berdasarkan filter aktif (5.146 titik panas & 11 kab/kota).
  - Tren bulanan & harian, perbandingan kab/kota, distribusi confidence, satelit, jenis sumber panas, analisis FRP, dan tabel kepadatan per 100 km².
- **Filter & Tabel Atribut:**
  - Filter berdasarkan confidence, bulan, rentang tanggal UTC, kab/kota, satelit, jenis sumber panas, dan rentang FRP (Min–Maks).
  - Konversi **UTC ke WIB (UTC+7)** akurat termasuk perpindahan hari/bulan/tahun.
  - Pencarian tabel, sorting multi-kolom, dan pagination (50 baris/halaman).
- **Ekspor Data & Laporan:**
  - **CSV** (UTF-8 BOM), **Excel (.xlsx)** (sheet Ringkasan + Data), **GeoJSON**, **Peta PNG** kartografis (judul, legenda, skala, arah utara, sumber, periode), dan **Laporan PDF**.
- **UI/UX Modern:**
  - Desain *Modern Professional GIS Dashboard* dengan Light Mode & Dark Mode, font Inter & Plus Jakarta Sans, ikon SVG konsisten, serta responsif di desktop, tablet, dan mobile.

## Cara Menjalankan Secara Lokal

Website ini adalah aplikasi **statis 100%** (HTML/CSS/JS murni) sehingga tidak memerlukan build step atau backend server.

1. Ekstrak folder proyek.
2. Jalankan server HTTP statis di dalam folder proyek:
   ```bash
   # Menggunakan Python 3
   python -m http.server 8765

   # Atau menggunakan Node.js
   npx serve .
   ```
3. Buka browser dan akses `http://localhost:8765`.

## Cara Deployment

Karena bersifat statis, seluruh isi folder dapat langsung di-deploy ke:
- **GitHub Pages:** Push ke repository dan aktifkan Pages pada branch utama (`/`).
- **Netlify / Vercel / Cloudflare Pages:** Drag-and-drop folder proyek atau hubungkan repository tanpa perintah build (*build command* kosong, *output directory* `.`).

## Struktur Folder

```text
jambi-hotspot-explorer-2024/
├── index.html          # Struktur utama WebGIS, Dashboard, Tabel, & Modal Ilmiah
├── css/
│   └── style.css       # Desain Light/Dark mode & responsivitas
├── js/
│   ├── utils.js        # Sanitasi XSS, konversi UTC->WIB, kalkulasi geodesik, toast
│   ├── stats.js        # Perhitungan statistik dinamis & Chart.js
│   ├── export.js       # Ekspor CSV, Excel, GeoJSON, Peta PNG, & Laporan PDF
│   └── app.js          # Logika utama Leaflet, filter, timeline, & tabel
├── data/
│   ├── batas.js        # GeoJSON batas 11 kab/kota Jambi (geoBoundaries)
│   └── titik.js        # Dataset asli 5.146 deteksi hotspot 2024 (NASA FIRMS)
├── README.md
└── CHANGELOG.md
```
