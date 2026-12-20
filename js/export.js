/* =========================================================
   Jambi Hotspot Explorer 2024 — Export Engine
   CSV, Excel (.xlsx), GeoJSON, Cartographic PNG, PDF Report
   ========================================================= */
'use strict';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getActiveFilterSummary() {
  const dFrom = $('d-from')?.value || '2024-01-01';
  const dTo = $('d-to')?.value || '2024-12-31';
  const selectedKabs = typeof getSelectedKabs === 'function' ? getSelectedKabs() : [];
  const kab = selectedKabs.length ? selectedKabs.join(', ') : 'Semua Kab/Kota';
  const sat = $('sat-sel')?.value ? SAT_NAME[$('sat-sel').value] : 'Semua Satelit';
  return `Periode UTC: ${dFrom} s.d. ${dTo} | Wilayah: ${kab} | Satelit: ${sat} | Jumlah: ${nf(visible.length)} titik`;
}

// 1. CSV
function exportCSV() {
  if (!visible.length) { showToast('Tidak ada data untuk diekspor.', 'warn'); return; }
  const hdr = 'ID,KAB_KOTA,LINTANG,BUJUR,TANGGAL_UTC,JAM_UTC,TANGGAL_WIB,JAM_WIB,SATELIT,KEYAKINAN,FRP_MW,JENIS_SUMBER';
  const rows = visible.map(r => [
    r.id,
    `"${r.kab.replace(/"/g, '""')}"`,
    r.lat,
    r.lng,
    r.tglUtc,
    r.jamUtc,
    r.wib.date,
    r.wib.time,
    SAT_NAME[r.sat] || r.sat,
    r.conf,
    r.frp,
    `"${(JENIS_NAME[r.jenis] || r.jenis).replace(/"/g, '""')}"`
  ].join(','));

  const bom = '\uFEFF';
  const blob = new Blob([bom + [hdr, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, 'jambi_hotspot_2024.csv');
  setStatus(`CSV diekspor (${nf(visible.length)} baris)`);
  showToast(`Berhasil mengekspor ${nf(visible.length)} data ke CSV.`, 'success');
}

// 2. Excel (.xlsx)
function exportExcel() {
  if (typeof XLSX === 'undefined') {
    showToast('Library SheetJS (XLSX) belum termuat. Gunakan ekspor CSV.', 'error');
    return;
  }
  if (!visible.length) { showToast('Tidak ada data untuk diekspor.', 'warn'); return; }

  const st = computeStats(visible, BATAS.features);
  const summaryRows = [
    ['Jambi Hotspot Explorer 2024 — Laporan Ringkasan'],
    ['Periode Pengamatan', '1 Januari – 31 Desember 2024 (Data Historis)'],
    ['Filter Aktif', getActiveFilterSummary()],
    ['Sumber Data', 'NASA FIRMS VIIRS 375 m (S-NPP & NOAA-20) & geoBoundaries gbOpen'],
    [],
    ['Statistik Utama', 'Nilai'],
    ['Total Deteksi Hotspot', st.total],
    ['Confidence Tinggi', st.conf.Tinggi],
    ['Confidence Nominal', st.conf.Nominal],
    ['Confidence Rendah', st.conf.Rendah],
    ['Rata-rata FRP (MW)', Number(st.frpAvg.toFixed(2))],
    ['FRP Maksimum (MW)', Number(st.frpMax.toFixed(2))],
    [],
    ['Kabupaten/Kota', 'Luas (km2)', 'Jumlah Hotspot', 'Kepadatan (/100 km2)', 'Rata-rata FRP (MW)'],
    ...st.kabList.map(k => [k.name, k.area, k.count, Number(k.density.toFixed(2)), Number(k.avgFrp.toFixed(2))])
  ];

  const dataRows = visible.map(r => ({
    ID: r.id,
    Kab_Kota: r.kab,
    Lintang: r.lat,
    Bujur: r.lng,
    Tanggal_UTC: r.tglUtc,
    Jam_UTC: r.jamUtc,
    Tanggal_WIB: r.wib.date,
    Jam_WIB: r.wib.time,
    Satelit: SAT_NAME[r.sat] || r.sat,
    Keyakinan: r.conf,
    FRP_MW: r.frp,
    Jenis_Sumber: JENIS_NAME[r.jenis] || r.jenis,
  }));

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  const wsData = XLSX.utils.json_to_sheet(dataRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');
  XLSX.utils.book_append_sheet(wb, wsData, 'Data Hotspot');
  XLSX.writeFile(wb, 'jambi_hotspot_2024.xlsx');
  setStatus(`Excel diekspor (${nf(visible.length)} baris)`);
  showToast(`Berhasil mengekspor ${nf(visible.length)} data ke Excel (.xlsx).`, 'success');
}

// 3. GeoJSON
function exportGeoJSON() {
  if (!visible.length) { showToast('Tidak ada data untuk diekspor.', 'warn'); return; }
  const fc = {
    type: 'FeatureCollection',
    name: 'jambi_hotspot_2024',
    metadata: {
      title: 'Jambi Hotspot Explorer 2024',
      source: 'NASA FIRMS VIIRS 375 m (S-NPP & NOAA-20)',
      filter: getActiveFilterSummary(),
      exportedAt: new Date().toISOString(),
    },
    features: visible.map(r => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [r.lng, r.lat] },
      properties: {
        id: r.id,
        kab_kota: r.kab,
        lintang: r.lat,
        bujur: r.lng,
        tanggal_utc: r.tglUtc,
        jam_utc: r.jamUtc,
        tanggal_wib: r.wib.date,
        jam_wib: r.wib.time,
        satelit: SAT_NAME[r.sat] || r.sat,
        keyakinan: r.conf,
        frp_mw: r.frp,
        jenis_sumber: JENIS_NAME[r.jenis] || r.jenis,
      },
    })),
  };
  const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json;charset=utf-8;' });
  downloadBlob(blob, 'jambi_hotspot_2024.geojson');
  setStatus(`GeoJSON diekspor (${nf(visible.length)} fitur)`);
  showToast(`Berhasil mengekspor ${nf(visible.length)} fitur ke GeoJSON.`, 'success');
}

/**
 * Bangun kanvas peta kartografis (judul, peta vektor/canvas, legenda, skala, arah utara, sumber, periode).
 * Menggunakan proyeksi viewport peta Leaflet saat ini agar aman dari CORS tainting.
 */
function buildCartographicCanvas() {
  const W = 1280;
  const H = 820;
  const headerH = 74;
  const footerH = 72;
  const mapH = H - headerH - footerH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, headerH, W, mapH);
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, headerH + mapH, W, footerH);

  // Header text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px "Plus Jakarta Sans", Inter, sans-serif';
  ctx.fillText('Jambi Hotspot Explorer 2024 — Peta Sebaran Titik Panas', 24, 34);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '13px Inter, sans-serif';
  ctx.fillText(`Periode Pengamatan: 1 Jan – 31 Des 2024 (Data Historis)  |  ${getActiveFilterSummary()}`, 24, 57);

  // Project geo coordinates to export map box using current Leaflet map bounds
  const bounds = map.getBounds();
  const minLng = bounds.getWest();
  const maxLng = bounds.getEast();
  const minLat = bounds.getSouth();
  const maxLat = bounds.getNorth();
  const padX = 0;
  const project = (lat, lng) => {
    const x = padX + ((lng - minLng) / (maxLng - minLng)) * W;
    const y = headerH + ((maxLat - lat) / (maxLat - minLat)) * mapH;
    return [x, y];
  };

  // Clip to map viewport
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, headerH, W, mapH);
  ctx.clip();

  // Draw Kab/Kota Polygons
  const drawRing = ring => {
    ring.forEach((pt, idx) => {
      const [x, y] = project(pt[1], pt[0]);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };

  BATAS.features.forEach(f => {
    ctx.beginPath();
    const g = f.geometry;
    if (g.type === 'Polygon') {
      g.coordinates.forEach(drawRing);
    } else if (g.type === 'MultiPolygon') {
      g.coordinates.forEach(poly => poly.forEach(drawRing));
    }
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#1e40af';
    ctx.stroke();

    // Label kab/kota
    if (kabBounds[f.properties.NAMA]) {
      const c = kabBounds[f.properties.NAMA].getCenter();
      const [lx, ly] = project(c.lat, c.lng);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.properties.NAMA, lx, ly);
      ctx.textAlign = 'left';
    }
  });

  // Draw Hotspots
  visible.forEach(r => {
    const [x, y] = project(r.lat, r.lng);
    if (x < -10 || x > W + 10 || y < headerH - 10 || y > headerH + mapH + 10) return;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(3, Math.min(9, 2.5 + Math.sqrt(r.frp) * 0.9)), 0, Math.PI * 2);
    ctx.fillStyle = CONF_COLOR[r.conf] || '#f97316';
    ctx.globalAlpha = 0.82;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  });

  ctx.restore();

  // North Arrow (Top-Left of Map)
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.fillRect(18, headerH + 16, 46, 56);
  ctx.strokeRect(18, headerH + 16, 46, 56);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('U', 41, headerH + 31);
  ctx.beginPath();
  ctx.moveTo(41, headerH + 35);
  ctx.lineTo(33, headerH + 62);
  ctx.lineTo(41, headerH + 56);
  ctx.closePath();
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(41, headerH + 35);
  ctx.lineTo(49, headerH + 62);
  ctx.lineTo(41, headerH + 56);
  ctx.closePath();
  ctx.fillStyle = '#334155';
  ctx.fill();
  ctx.textAlign = 'left';

  // Legend Box (Bottom-Left of Map)
  const legX = 18;
  const legY = headerH + mapH - 122;
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.fillRect(legX, legY, 210, 106);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(legX, legY, 210, 106);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 12px Inter, sans-serif';
  ctx.fillText('Legenda Keyakinan Deteksi', legX + 12, legY + 20);
  const legItems = [
    ['Tinggi (High)', '#dc2626'],
    ['Nominal', '#f97316'],
    ['Rendah (Low)', '#eab308'],
  ];
  legItems.forEach(([lbl, col], i) => {
    const iy = legY + 38 + i * 20;
    ctx.beginPath();
    ctx.arc(legX + 18, iy - 4, 5, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = '11.5px Inter, sans-serif';
    ctx.fillText(lbl, legX + 30, iy);
  });
  ctx.strokeStyle = '#1e40af';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(legX + 13, legY + 86, 12, 10);
  ctx.fillStyle = '#334155';
  ctx.fillText('Batas Kab/Kota (11 Wilayah)', legX + 30, legY + 95);

  // Scale Bar (Bottom-Right of Map)
  const centerLat = bounds.getCenter().lat;
  const metersPerDegLng = 111320 * Math.cos((centerLat * Math.PI) / 180);
  const mapWidthKm = ((maxLng - minLng) * metersPerDegLng) / 1000;
  const targetKm = mapWidthKm > 200 ? 50 : mapWidthKm > 80 ? 20 : mapWidthKm > 30 ? 10 : 5;
  const scalePx = (targetKm / mapWidthKm) * W;
  const sx = W - scalePx - 24;
  const sy = headerH + mapH - 28;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(sx - 10, sy - 20, scalePx + 20, 34);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx, sy - 4);
  ctx.lineTo(sx, sy + 2);
  ctx.lineTo(sx + scalePx, sy + 2);
  ctx.lineTo(sx + scalePx, sy - 4);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 11px Inter, sans-serif';
  ctx.fillText(`0`, sx - 3, sy - 7);
  ctx.fillText(`${targetKm} km`, sx + scalePx - 22, sy - 7);

  // Footer Metadata
  ctx.fillStyle = '#334155';
  ctx.font = '11.5px Inter, sans-serif';
  ctx.fillText('Sumber Data: NASA FIRMS VIIRS 375 m (S-NPP & NOAA-20), 1 Jan–31 Des 2024 | Batas: geoBoundaries gbOpen (CC BY 3.0 IGO) | CRS: WGS 1984', 24, headerH + mapH + 28);
  ctx.fillStyle = '#64748b';
  ctx.fillText('Catatan: Hotspot adalah anomali termal satelit, belum tentu kebakaran lahan. Jumlah titik tidak sama dengan luas area terbakar.', 24, headerH + mapH + 50);

  return canvas;
}

// 4. Map PNG
function exportMapPNG() {
  try {
    const canvas = buildCartographicCanvas();
    canvas.toBlob(blob => {
      if (!blob) { showToast('Gagal membuat gambar PNG.', 'error'); return; }
      downloadBlob(blob, 'peta_jambi_hotspot_2024.png');
      setStatus('Peta PNG diekspor');
      showToast('Peta PNG kartografis berhasil diekspor.', 'success');
    }, 'image/png');
  } catch (err) {
    console.error(err);
    showToast('Gagal mengekspor peta PNG: ' + err.message, 'error');
  }
}

// 5. PDF Report
function exportPDFReport() {
  if (typeof window.jspdf === 'undefined' || !window.jspdf.jsPDF) {
    showToast('Library jsPDF belum termuat.', 'error');
    return;
  }
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const st = computeStats(visible, BATAS.features);

    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.setFont('helvetica', 'bold');
    doc.text('Laporan Analisis Jambi Hotspot Explorer 2024', 14, 12);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`Periode Pengamatan: 1 Jan - 31 Des 2024 (Data Historis) | Diekspor: ${new Date().toLocaleDateString('id-ID')}`, 14, 19);

    // Filter summary
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(9.5);
    doc.text(getActiveFilterSummary(), 14, 34, { maxWidth: 182 });

    // KPI Box
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(14, 40, 182, 24, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Total Hotspot: ${nf(st.total)}`, 18, 48);
    doc.text(`Confidence: Tinggi (${nf(st.conf.Tinggi)}) | Nominal (${nf(st.conf.Nominal)}) | Rendah (${nf(st.conf.Rendah)})`, 18, 54);
    doc.text(`FRP Rata-rata: ${nf(st.frpAvg, 2)} MW (Maks: ${nf(st.frpMax, 2)} MW) | Kab/Kota Tertinggi: ${st.topKab.name}`, 18, 60);

    // Map Snapshot
    const canvas = buildCartographicCanvas();
    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 14, 68, 182, 116);

    // Density Table
    let y = 192;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Ringkasan per Kabupaten/Kota (Urutan Jumlah Deteksi)', 14, y);
    y += 5;
    doc.setFontSize(8.5);
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 7, 'F');
    doc.text('Kabupaten/Kota', 16, y + 5);
    doc.text('Luas (km2)', 84, y + 5);
    doc.text('Deteksi', 118, y + 5);
    doc.text('Kepadatan (/100 km2)', 144, y + 5);
    y += 7;
    doc.setFont('helvetica', 'normal');
    st.kabList.slice(0, 11).forEach(k => {
      doc.text(k.name, 16, y + 5);
      doc.text(nf(k.area, 1), 84, y + 5);
      doc.text(nf(k.count), 118, y + 5);
      doc.text(nf(k.density, 2), 144, y + 5);
      doc.setDrawColor(226, 232, 240);
      doc.line(14, y + 7, 196, y + 7);
      y += 7;
    });

    // Footer disclaimer
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Sumber: NASA FIRMS VIIRS 375 m & geoBoundaries gbOpen. Hotspot adalah deteksi anomali termal satelit, bukan jumlah kejadian kebakaran.', 14, 286);

    doc.save('laporan_jambi_hotspot_2024.pdf');
    setStatus('Laporan PDF diekspor');
    showToast('Laporan PDF berhasil diekspor.', 'success');
  } catch (err) {
    console.error(err);
    showToast('Gagal membuat laporan PDF: ' + err.message, 'error');
  }
}
