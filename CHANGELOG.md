# Changelog — Jambi Hotspot Explorer 2024

## [2.0.0] — Redesigned & Upgraded WebGIS

### Fitur Baru
- **Redesign UI/UX Modern Professional GIS Dashboard:** Palet warna Navy/White/Blue/Orange/Red, tipografi `Plus Jakarta Sans` & `Inter`, ikon SVG konsisten, Light Mode & Dark Mode (`localStorage`), sidebar collapsible, serta responsivitas penuh (`360px`–`1440px`).
- **Visualisasi Peta Lanjutan:** Marker Clustering (`Leaflet.markercluster`), Heatmap (`Leaflet.heat`), Choropleth Kabupaten/Kota (berdasarkan jumlah hotspot & kepadatan per 100 km²), Legenda Dinamis, Skala Peta, Arah Utara, dan Fullscreen.
- **Alat Analisis Spasial:** Pengukuran Luas Poligon geodesik melengkapi pengukuran jarak multi-titik, serta peningkatan Radius Buffer.
- **Timeline Animasi Persebaran:** Kontrol Play, Pause, Reset, pengaturan kecepatan (`0.5x`–`4x`), dan mode Kumulatif/Harian.
- **Dashboard Statistik Interaktif:** 5 kartu KPI dan 6 grafik Chart.js (Tren Bulanan & Harian, Perbandingan Kab/Kota, Confidence, Satelit, Jenis Sumber Panas, Histogram FRP) serta tabel kepadatan hotspot per 100 km².
- **Filter & Tabel Atribut:** Tambahan filter Bulan, rentang FRP (Min–Maks), pencarian tabel real-time, dan pagination (50 baris/halaman).
- **Ekspor Lengkap:** Penambahan ekspor **Excel (.xlsx)**, **GeoJSON**, **Peta PNG** kartografis (judul, legenda, skala, arah utara, sumber, periode), dan **Laporan PDF**, serta perbaikan ekspor CSV dengan UTF-8 BOM.
- **Informasi Ilmiah & Metadata:** Panel lengkap mencakup latar belakang, tujuan, sumber dataset, metodologi, definisi hotspot/confidence/FRP, perbedaan hotspot vs kejadian kebakaran, dan keterbatasan data satelit.

### Perbaikan Bug & Optimasi Keamanan
- **Perbaikan Konversi UTC ke WIB:** Memperbaiki fungsi konversi waktu agar menghitung perpindahan tanggal, bulan, dan tahun secara akurat (termasuk tahun kabisat 2024 saat jam UTC ≥ 17:00).
- **Sinkronisasi Detail Fitur:** Membersihkan panel detail dan popup hotspot terpilih secara otomatis apabila tidak lagi sesuai dengan filter aktif.
- **Keamanan XSS:** Mengganti rendering `innerHTML` mentah dengan fungsi sanitasi `escHtml()` dan memindahkan inline `onclick` dinamis ke `addEventListener`.
- **Performa Rendering:** Menggunakan `L.canvas({ padding: 0.5 })` dan `chunkedLoading` pada `MarkerClusterGroup` untuk menjaga performa saat menampilkan 5.146 titik.
- **Penanganan Error:** Menambahkan penanganan error untuk kegagalan tile basemap (`tileerror`), validasi input rentang tanggal/FRP/buffer, loading state, empty state, dan notifikasi toast.
- **Perbaikan Responsivitas:** Memperbaiki overflow navbar pada `1024px`, `390px`, dan `360px`, serta memposisikan atribusi Leaflet agar tidak menumpuk di atas bilah koordinat.
