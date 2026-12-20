/* =========================================================
   Jambi Hotspot Explorer 2024 — Main WebGIS Application
   ========================================================= */
'use strict';

// ── Validasi Ketersediaan Library & Dataset ───────────────────────────
if (typeof L === 'undefined' || typeof TITIK === 'undefined' || typeof BATAS === 'undefined') {
  alert('Gagal memuat Leaflet atau dataset. Periksa koneksi internet atau file data.');
  throw new Error('Missing Leaflet or dataset');
}

// ── Persiapan Dataset (Mempertahankan Integritas Data Asli) ───────────
const ALL = TITIK.map(r => ({
  id: r[0],
  lat: r[1],
  lng: r[2],
  tglUtc: r[3],
  jamUtc: String(r[4]).padStart(4, '0'),
  sat: r[5],
  conf: r[6],
  frp: r[7],
  jenis: r[8],
  kabIdx: r[9],
  kab: KABKOTA[r[9]] || 'Tidak diketahui',
  wib: utcToWib(r[3], r[4]),
}));

const HOME = { center: [-1.65, 102.7], zoom: 8 };
const PAGE_SIZE = 50;

// ── Inisialisasi Peta Leaflet ─────────────────────────────────────────
const canvasRenderer = L.canvas({ padding: 0.5 });
const map = L.map('map', {
  zoomControl: false,
  preferCanvas: true,
  renderer: canvasRenderer,
}).setView(HOME.center, HOME.zoom);

L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const BASEMAPS = {
  osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }),
  light: L.tileLayer(ESRI + '/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, maxNativeZoom: 16,
    attribution: 'Tiles © Esri',
  }),
  dark: L.tileLayer(ESRI + '/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, maxNativeZoom: 16,
    attribution: 'Tiles © Esri',
  }),
  sat: L.tileLayer(ESRI + '/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Tiles © Esri, Maxar, Earthstar Geographics',
  }),
  topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: '© OpenTopoMap',
  }),
};

let tileErrorNotified = false;
Object.values(BASEMAPS).forEach(layer => {
  layer.on('tileerror', () => {
    if (!tileErrorNotified) {
      tileErrorNotified = true;
      showToast('Sebagian tile basemap gagal dimuat. Periksa koneksi internet atau ganti basemap.', 'warn', 5000);
    }
  });
});

let activeBm = 'osm';
BASEMAPS.osm.addTo(map);

// ── Layer Peta ────────────────────────────────────────────────────────
const batasLabels = L.layerGroup().addTo(map);
const kabBounds = {};
const kabAreaMap = {};
let batasOpacity = 0.65;

const batasLayer = L.geoJSON(BATAS, {
  style: () => getBatasStyle(null),
  onEachFeature: (f, layer) => {
    const nama = f.properties.NAMA;
    kabAreaMap[nama] = f.properties.LUAS_KM2 || 0;
    kabBounds[nama] = layer.getBounds();
    const center = layer.getBounds().getCenter();
    L.tooltip({ permanent: true, direction: 'center', className: 'kab-label' })
      .setLatLng(center)
      .setContent(escHtml(nama))
      .addTo(batasLabels);

    layer.on({
      mouseover: e => {
        if ($('chk-choropleth').checked) {
          e.target.setStyle({ weight: 2.5, color: '#0f172a' });
        }
      },
      mouseout: e => {
        batasLayer.resetStyle(e.target);
      },
      click: e => {
        if (bufferMode || measureMode) return;
        const metric = $('choro-metric').value;
        const st = computeStats(visible, BATAS.features).kabList.find(k => k.name === nama);
        if (st && $('chk-choropleth').checked) {
          L.popup()
            .setLatLng(e.latlng)
            .setContent(`
              <div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.5">
                <b>${escHtml(nama)}</b><br/>
                Deteksi Hotspot: <b>${nf(st.count)}</b><br/>
                Luas Wilayah: ${nf(st.area, 1)} km²<br/>
                Kepadatan: <b>${nf(st.density, 2)}</b> / 100 km²<br/>
                Rata-rata FRP: ${nf(st.avgFrp, 2)} MW
              </div>`)
            .openOn(map);
        }
      },
    });
  },
}).addTo(map);

// Cluster, Points, Heat, Buffer, Measure
const clusterGroup = typeof L.markerClusterGroup === 'function'
  ? L.markerClusterGroup({
      chunkedLoading: true,
      chunkInterval: 100,
      maxClusterRadius: 48,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
    })
  : L.layerGroup();

const pointsLayer = L.layerGroup();
let heatLayer = null;
const bufferLayer = L.layerGroup().addTo(map);
const measureLayer = L.layerGroup().addTo(map);

// ── State Aplikasi ────────────────────────────────────────────────────
let visible = [...ALL];
let tableFiltered = [...ALL];
let markers = new Map();
let fireVizMode = typeof L.markerClusterGroup === 'function' ? 'cluster' : 'points';
let opacity = 0.8;
let sortKey = 'tglUtc';
let sortAsc = false;
let currentPage = 1;
let selectedId = null;

let bufferMode = false;
let measureMode = false;
let measureType = 'distance';
let mPts = [];
let mShape = null;
let srchMarker = null;

let tblCollapsed = false;
let panelOpen = window.innerWidth > 768;

// Timeline state
let tlDays = [];
let tlIndex = 0;
let tlTimer = null;
let tlPlaying = false;

// ── Helper UI & Styling ───────────────────────────────────────────────
function setStatus(msg) {
  if ($('c-status')) $('c-status').textContent = msg;
}

function radiusOf(frp) {
  return Math.max(4, Math.min(13, 3.2 + Math.sqrt(Math.max(0, frp)) * 1.05));
}

function getChoroColor(val, maxVal) {
  if (!val || maxVal <= 0) return '#e2e8f0';
  const ratio = val / maxVal;
  if (ratio > 0.75) return '#b91c1c';
  if (ratio > 0.50) return '#ea580c';
  if (ratio > 0.25) return '#f59e0b';
  if (ratio > 0.05) return '#fde047';
  return '#fef9c3';
}

let choroLookup = {};
let choroMax = 1;

function updateChoroData(data) {
  const st = computeStats(data, BATAS.features);
  const metric = $('choro-metric').value;
  choroLookup = {};
  choroMax = 0;
  st.kabList.forEach(k => {
    const val = metric === 'density' ? k.density : k.count;
    choroLookup[k.name] = val;
    if (val > choroMax) choroMax = val;
  });
  if (choroMax === 0) choroMax = 1;
  batasLayer.setStyle(getBatasStyle);
}

function getBatasStyle(feature) {
  const choroOn = $('chk-choropleth')?.checked;
  if (choroOn && feature) {
    const val = choroLookup[feature.properties.NAMA] || 0;
    return {
      color: '#1e293b',
      weight: 1.3,
      opacity: batasOpacity,
      fillColor: getChoroColor(val, choroMax),
      fillOpacity: Math.min(0.85, batasOpacity * 0.9),
    };
  }
  return {
    color: '#2563eb',
    weight: 1.5,
    opacity: batasOpacity,
    fillColor: '#2563eb',
    fillOpacity: 0.04 * batasOpacity,
  };
}

// ── Bangun Marker & Layer Visualisasi ─────────────────────────────────
function renderFireLayers(data) {
  clusterGroup.clearLayers();
  pointsLayer.clearLayers();
  if (heatLayer) {
    map.removeLayer(heatLayer);
    heatLayer = null;
  }
  markers = new Map();

  const firesChecked = $('chk-fires').checked;
  const heatChecked = $('chk-heat').checked || fireVizMode === 'heat';

  if (firesChecked && fireVizMode !== 'heat') {
    const targetLayer = fireVizMode === 'cluster' ? clusterGroup : pointsLayer;
    const markerList = [];

    for (let i = 0; i < data.length; i++) {
      const r = data[i];
      const isSelected = r.id === selectedId;
      const m = L.circleMarker([r.lat, r.lng], {
        renderer: canvasRenderer,
        radius: radiusOf(r.frp),
        fillColor: CONF_COLOR[r.conf] || '#f97316',
        color: isSelected ? '#facc15' : '#ffffff',
        weight: isSelected ? 3 : 1,
        opacity: 1,
        fillOpacity: opacity,
      });

      m.bindTooltip(
        `<b>${escHtml(r.kab)}</b><br>${escHtml(fmtTgl(r.tglUtc))} · ${escHtml(r.wib.time)} WIB<br>FRP: <b>${r.frp} MW</b> · ${escHtml(r.conf)}`,
        { sticky: true, className: 'fire-tt' }
      );
      m.on('click', e => {
        L.DomEvent.stopPropagation(e);
        selectFire(r, m);
      });
      markers.set(r.id, m);
      markerList.push(m);
    }

    if (fireVizMode === 'cluster' && typeof clusterGroup.addLayers === 'function') {
      clusterGroup.addLayers(markerList);
      if (!map.hasLayer(clusterGroup)) map.addLayer(clusterGroup);
      if (map.hasLayer(pointsLayer)) map.removeLayer(pointsLayer);
    } else {
      markerList.forEach(m => m.addTo(pointsLayer));
      if (!map.hasLayer(pointsLayer)) map.addLayer(pointsLayer);
      if (map.hasLayer(clusterGroup)) map.removeLayer(clusterGroup);
    }
  } else {
    map.removeLayer(clusterGroup);
    map.removeLayer(pointsLayer);
  }

  if (heatChecked && typeof L.heatLayer === 'function' && data.length > 0) {
    const heatPts = data.map(r => [r.lat, r.lng, Math.min(1, 0.25 + r.frp / 40)]);
    heatLayer = L.heatLayer(heatPts, {
      radius: 18,
      blur: 22,
      maxZoom: 12,
      gradient: { 0.2: '#3b82f6', 0.45: '#facc15', 0.7: '#f97316', 1.0: '#dc2626' },
    }).addTo(map);
  }

  updateChoroData(data);
  updateLegend();
}

function setFireViz(mode) {
  if (mode === 'cluster' && typeof L.markerClusterGroup !== 'function') {
    showToast('Plugin MarkerCluster tidak tersedia, menggunakan mode Titik.', 'warn');
    mode = 'points';
  }
  if (mode === 'heat' && typeof L.heatLayer !== 'function') {
    showToast('Plugin Heatmap tidak tersedia.', 'warn');
    return;
  }
  fireVizMode = mode;
  document.querySelectorAll('.viz-btn').forEach(b => b.classList.toggle('active', b.dataset.viz === mode));
  renderFireLayers(getTimelineSlice());
}

// ── Legenda Dinamis ───────────────────────────────────────────────────
function updateLegend() {
  const body = $('legend-body');
  if (!body) return;
  let html = '';

  if ($('chk-fires').checked && fireVizMode !== 'heat') {
    html += `
      <div class="legend-row"><span class="ldot" style="background:#dc2626"></span> Tinggi (High)</div>
      <div class="legend-row"><span class="ldot" style="background:#f97316"></span> Nominal</div>
      <div class="legend-row"><span class="ldot" style="background:#eab308"></span> Rendah (Low)</div>
      <div class="legend-sub">Ukuran titik proporsional terhadap FRP (MW).</div>
    `;
  }

  if ($('chk-heat').checked || fireVizMode === 'heat') {
    html += `
      <div class="legend-sub" style="margin-top:4px;font-weight:700">Intensitas Heatmap</div>
      <div class="choro-scale">
        <span style="background:#3b82f6"></span>
        <span style="background:#facc15"></span>
        <span style="background:#f97316"></span>
        <span style="background:#dc2626"></span>
      </div>
      <div class="choro-labels"><span>Rendah</span><span>Tinggi</span></div>
    `;
  }

  if ($('chk-choropleth').checked) {
    const metric = $('choro-metric').value;
    const unit = metric === 'density' ? '/100 km²' : 'titik';
    html += `
      <div class="legend-sub" style="margin-top:4px;font-weight:700">Choropleth (${escHtml(unit)})</div>
      <div class="choro-scale">
        <span style="background:#fef9c3"></span>
        <span style="background:#fde047"></span>
        <span style="background:#f59e0b"></span>
        <span style="background:#ea580c"></span>
        <span style="background:#b91c1c"></span>
      </div>
      <div class="choro-labels"><span>0</span><span>${nf(choroMax, metric === 'density' ? 1 : 0)} ${escHtml(unit)}</span></div>
    `;
  }

  if ($('chk-batas').checked) {
    html += `<div class="legend-row" style="margin-top:3px"><span class="lsq"></span> Batas Kab/Kota (11)</div>`;
  }

  body.innerHTML = html || '<div class="legend-sub">Tidak ada layer aktif.</div>';
}

function toggleLegend() {
  $('map-legend').classList.toggle('collapsed');
}

// ── Detail Hotspot & Popup ────────────────────────────────────────────
function selectFire(r, marker) {
  selectedId = r.id;
  markers.forEach(m => m.setStyle({ color: '#ffffff', weight: 1 }));
  if (marker) {
    marker.setStyle({ color: '#facc15', weight: 3 });
    if (typeof marker.bringToFront === 'function') marker.bringToFront();
  }

  // Popup di peta
  const shiftNote = r.wib.shifted ? ' <span style="color:#f97316;font-weight:700">(+1 hari WIB)</span>' : '';
  const popupHtml = `
    <div style="font-family:Inter,sans-serif;font-size:12px;line-height:1.55;min-width:210px">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px">Titik Panas #${r.id} <span class="sev-pill p-${escHtml(r.conf)}">${escHtml(r.conf)}</span></div>
      <div><b>Wilayah:</b> ${escHtml(r.kab)}</div>
      <div><b>Waktu UTC:</b> ${escHtml(fmtTgl(r.tglUtc))}, ${escHtml(fmtJamUtc(r.jamUtc))}</div>
      <div><b>Waktu WIB:</b> ${escHtml(r.wib.full)}${shiftNote}</div>
      <div><b>Satelit:</b> ${escHtml(SAT_NAME[r.sat] || r.sat)}</div>
      <div><b>FRP:</b> ${r.frp} MW</div>
      <div><b>Sumber:</b> ${escHtml(JENIS_NAME[r.jenis] || r.jenis)}</div>
      <div><b>Koordinat:</b> ${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}</div>
    </div>`;

  L.popup({ maxWidth: 280 }).setLatLng([r.lat, r.lng]).setContent(popupHtml).openOn(map);

  // Highlight di tabel
  document.querySelectorAll('#tbl-rows tr').forEach(x => x.classList.remove('selected'));
  const row = document.querySelector(`#tbl-rows tr[data-id="${r.id}"]`);
  if (row) {
    row.classList.add('selected');
    row.scrollIntoView({ block: 'nearest' });
  }

  // Panel Detail
  switchTab('feature');
  const fc = $('feat-content');
  fc.innerHTML = `
    <div class="feat-card">
      <div class="feat-title">
        Titik Panas #${r.id}
        <span class="sev-pill p-${escHtml(r.conf)}">${escHtml(r.conf)}</span>
      </div>
      <ul class="feat-attrs">
        <li><span class="ak">Kab/Kota</span><span class="av">${escHtml(r.kab)}</span></li>
        <li><span class="ak">Tanggal (UTC)</span><span class="av">${escHtml(fmtTgl(r.tglUtc))}</span></li>
        <li><span class="ak">Jam (UTC)</span><span class="av">${escHtml(fmtJamUtc(r.jamUtc))}</span></li>
        <li><span class="ak">Waktu (WIB)</span><span class="av">${escHtml(r.wib.full)}${r.wib.shifted ? ' (+1 hari)' : ''}</span></li>
        <li><span class="ak">Satelit</span><span class="av">${escHtml(SAT_NAME[r.sat] || r.sat)}</span></li>
        <li><span class="ak">Keyakinan</span><span class="av">${escHtml(r.conf)}</span></li>
        <li><span class="ak">FRP</span><span class="av">${r.frp} MW</span></li>
        <li><span class="ak">Jenis Sumber</span><span class="av">${escHtml(JENIS_NAME[r.jenis] || r.jenis)}</span></li>
        <li><span class="ak">Lintang</span><span class="av">${r.lat.toFixed(5)}</span></li>
        <li><span class="ak">Bujur</span><span class="av">${r.lng.toFixed(5)}</span></li>
      </ul>
      <div class="filter-actions">
        <button class="btn-pri" id="feat-zoom-btn">Zoom ke Titik</button>
        <button class="btn-sec" id="feat-buf-btn">Analisis Buffer di Titik Ini</button>
      </div>
    </div>`;

  $('feat-zoom-btn').addEventListener('click', () => map.setView([r.lat, r.lng], 13, { animate: true }));
  $('feat-buf-btn').addEventListener('click', () => addBuffer(r.lat, r.lng));
  setStatus(`Dipilih: titik #${r.id} (${r.kab})`);
}

function clearSelection() {
  selectedId = null;
  markers.forEach(m => m.setStyle({ color: '#ffffff', weight: 1 }));
  document.querySelectorAll('#tbl-rows tr').forEach(r => r.classList.remove('selected'));
  if ($('feat-content')) {
    $('feat-content').innerHTML = `
      <div class="feat-empty">
        <div class="eicon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        </div>
        Klik salah satu titik panas pada peta atau baris pada tabel atribut untuk melihat detail informasi lengkap.
      </div>`;
  }
}

function clearSel() {
  clearSelection();
  map.closePopup();
  setStatus('Pilihan dibersihkan');
}

// ── Tabel Atribut (Pencarian, Sorting, Pagination) ────────────────────
function applyTableSearch() {
  const q = ($('tbl-search')?.value || '').trim().toLowerCase();
  if (!q) {
    tableFiltered = [...visible];
  } else {
    tableFiltered = visible.filter(r =>
      String(r.id).includes(q) ||
      r.kab.toLowerCase().includes(q) ||
      r.tglUtc.includes(q) ||
      r.wib.date.includes(q) ||
      r.conf.toLowerCase().includes(q) ||
      (SAT_NAME[r.sat] || '').toLowerCase().includes(q)
    );
  }
  sortTableData(false);
  currentPage = 1;
  renderTablePage();
}

function sortTableData(toggleDir = true) {
  tableFiltered.sort((a, b) => {
    let va = a[sortKey];
    let vb = b[sortKey];
    if (sortKey === 'wib') {
      va = a.wib.compact;
      vb = b.wib.compact;
    }
    if (va < vb) return sortAsc ? -1 : 1;
    if (va > vb) return sortAsc ? 1 : -1;
    return 0;
  });
}

function sortBy(key) {
  if (sortKey === key) sortAsc = !sortAsc;
  else { sortKey = key; sortAsc = true; }
  sortTableData();
  currentPage = 1;
  renderTablePage();
}

function renderTablePage() {
  const tbody = $('tbl-rows');
  if (!tbody) return;
  tbody.innerHTML = '';

  const total = tableFiltered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  if (total === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--text-muted)">Tidak ada data yang sesuai dengan filter atau pencarian.</td></tr>`;
    $('tbl-note').textContent = '0 rekaman';
    $('pg-info').textContent = 'Hal 1 / 1';
    $('pg-prev').disabled = true;
    $('pg-next').disabled = true;
    return;
  }

  const start = (currentPage - 1) * PAGE_SIZE;
  const end = Math.min(total, start + PAGE_SIZE);
  const slice = tableFiltered.slice(start, end);

  const frag = document.createDocumentFragment();
  slice.forEach(r => {
    const tr = document.createElement('tr');
    tr.dataset.id = r.id;
    if (r.id === selectedId) tr.classList.add('selected');
    tr.innerHTML = `
      <td>${r.id}</td>
      <td>${escHtml(r.kab)}</td>
      <td>${escHtml(r.tglUtc)}</td>
      <td>${escHtml(fmtJamUtc(r.jamUtc))}</td>
      <td>${escHtml(r.wib.compact)} WIB${r.wib.shifted ? ' <b style="color:#f97316">+1h</b>' : ''}</td>
      <td>${escHtml(SAT_NAME[r.sat] || r.sat)}</td>
      <td><span class="sev-pill p-${escHtml(r.conf)}">${escHtml(r.conf)}</span></td>
      <td>${r.frp}</td>
      <td>${escHtml(JENIS_NAME[r.jenis] || r.jenis)}</td>`;
    tr.addEventListener('click', () => {
      if (fireVizMode === 'heat') setFireViz('points');
      map.setView([r.lat, r.lng], 12, { animate: true });
      selectFire(r, markers.get(r.id));
    });
    frag.appendChild(tr);
  });
  tbody.appendChild(frag);

  $('tbl-note').textContent = `Menampilkan ${nf(start + 1)}–${nf(end)} dari ${nf(total)} rekaman`;
  if ($('tbl-rec')) {
    $('tbl-rec').textContent = total !== visible.length
      ? `(${nf(total)} dari ${nf(visible.length)} rekaman)`
      : `(${nf(visible.length)} rekaman)`;
  }
  $('pg-info').textContent = `Hal ${nf(currentPage)} / ${nf(totalPages)}`;
  $('pg-prev').disabled = currentPage <= 1;
  $('pg-next').disabled = currentPage >= totalPages;
}

function changePage(delta) {
  currentPage += delta;
  renderTablePage();
}

function toggleTable() {
  tblCollapsed = !tblCollapsed;
  $('table-panel').classList.toggle('collapsed', tblCollapsed);
  $('tbl-toggle').textContent = tblCollapsed ? '▲' : '▼';
  $('workspace').classList.toggle('table-hidden', tblCollapsed);
  setTimeout(() => map.invalidateSize(), 220);
}

// ── Filter & Sinkronisasi ─────────────────────────────────────────────
function updateConfidenceCounts(baseData) {
  const counts = { Tinggi: 0, Nominal: 0, Rendah: 0 };
  baseData.forEach(r => { if (counts[r.conf] !== undefined) counts[r.conf]++; });
  if ($('cnt-Tinggi')) $('cnt-Tinggi').textContent = nf(counts.Tinggi);
  if ($('cnt-Nominal')) $('cnt-Nominal').textContent = nf(counts.Nominal);
  if ($('cnt-Rendah')) $('cnt-Rendah').textContent = nf(counts.Rendah);
}

function getSelectedKabs() {
  return Array.from(document.querySelectorAll('.kab-chk:checked')).map(el => el.value);
}

function updateKabFilterBadge() {
  const sel = getSelectedKabs();
  if ($('kab-sel-count')) {
    $('kab-sel-count').textContent = sel.length ? `(${sel.length} dipilih)` : '(Semua)';
  }
  if ($('btn-kab-clear')) {
    $('btn-kab-clear').style.display = sel.length ? 'inline' : 'none';
  }
}

function setSelectedKabs(kabs) {
  const set = new Set(kabs);
  document.querySelectorAll('.kab-chk').forEach(el => { el.checked = set.has(el.value); });
  updateKabFilterBadge();
}

function toggleKabFilter(kabName) {
  const cur = new Set(getSelectedKabs());
  const added = !cur.has(kabName);
  if (added) cur.add(kabName);
  else cur.delete(kabName);
  setSelectedKabs(cur);
  applyFilters(true);
  showToast(added ? `Filter wilayah ditambah: ${kabName}` : `Filter wilayah dihapus: ${kabName}`, 'info');
}

function clearKabFilter(shouldZoom = false) {
  setSelectedKabs([]);
  applyFilters(shouldZoom);
}

function applyFilters(shouldZoom = false) {
  const confs = [...document.querySelectorAll('.conf-chk:checked')].map(e => e.value);
  let dFrom = $('d-from').value || '2024-01-01';
  let dTo = $('d-to').value || '2024-12-31';
  if (dFrom > dTo) {
    const tmp = dFrom;
    dFrom = dTo;
    dTo = tmp;
    $('d-from').value = dFrom;
    $('d-to').value = dTo;
    showToast('Rentang tanggal ditukar otomatis karena tanggal awal > tanggal akhir.', 'info');
  }

  const selectedKabs = getSelectedKabs();
  const kabSet = selectedKabs.length ? new Set(selectedKabs) : null;
  const sat = $('sat-sel').value;
  const jenis = $('jenis-sel').value;
  const frpMin = Math.max(0, parseFloat($('frp-min').value) || 0);
  const frpMaxRaw = $('frp-max').value.trim();
  const frpMax = frpMaxRaw !== '' ? Math.max(0, parseFloat(frpMaxRaw)) : Infinity;

  visible = ALL.filter(r =>
    confs.includes(r.conf) &&
    r.tglUtc >= dFrom &&
    r.tglUtc <= dTo &&
    (!kabSet || kabSet.has(r.kab)) &&
    (sat === '' || r.sat === sat) &&
    (jenis === '' || String(r.jenis) === jenis) &&
    r.frp >= frpMin &&
    r.frp <= frpMax
  );

  // Bersihkan detail hotspot terpilih jika tidak lagi sesuai filter
  if (selectedId !== null && !visible.some(r => r.id === selectedId)) {
    clearSelection();
    map.closePopup();
  }

  // Update timeline data if open
  buildTimelineDays();

  renderFireLayers(getTimelineSlice());
  applyTableSearch();
  updateStatsDashboard(visible, ALL.length, BATAS.features);

  $('fire-count').textContent = nf(visible.length);
  $('nav-count').textContent = nf(visible.length);
  $('tbl-rec').textContent = `(${nf(visible.length)} rekaman)`;
  $('filter-result').textContent = `Menampilkan ${nf(visible.length)} dari ${nf(ALL.length)} titik panas`;

  if (shouldZoom) {
    if (selectedKabs.length === 1 && kabBounds[selectedKabs[0]]) {
      map.fitBounds(kabBounds[selectedKabs[0]], { padding: [36, 36], animate: true });
    } else if (selectedKabs.length > 1) {
      let combined = null;
      selectedKabs.forEach(k => {
        if (kabBounds[k]) {
          combined = combined ? combined.extend(kabBounds[k]) : L.latLngBounds(kabBounds[k]);
        }
      });
      if (combined) map.fitBounds(combined, { padding: [36, 36], animate: true });
    } else if (visible.length > 0) {
      const lats = visible.map(r => r.lat);
      const lngs = visible.map(r => r.lng);
      map.fitBounds(
        [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]],
        { padding: [48, 48], maxZoom: 11, animate: true }
      );
    } else {
      showToast('Tidak ada titik panas yang cocok dengan kombinasi filter.', 'warn');
    }
  }
}

function resetFilters() {
  document.querySelectorAll('.conf-chk').forEach(e => { e.checked = true; });
  $('month-sel').value = '';
  $('d-from').value = '2024-01-01';
  $('d-to').value = '2024-12-31';
  setSelectedKabs([]);
  $('sat-sel').value = '';
  $('jenis-sel').value = '';
  $('frp-min').value = '0';
  $('frp-max').value = '';
  if ($('tbl-search')) $('tbl-search').value = '';
  tlReset(false);
  applyFilters(false);
  resetView();
  showToast('Seluruh filter telah direset.', 'info');
}

function zoomToKab(kabName) {
  if (!kabBounds[kabName]) return;
  map.fitBounds(kabBounds[kabName], { padding: [36, 36], animate: true });
  setStatus(`Zoom ke ${kabName}`);
  if (window.innerWidth <= 768) togglePanel(false);
}

// ── Timeline Animasi ──────────────────────────────────────────────────
function buildTimelineDays() {
  const daySet = new Set(visible.map(r => r.tglUtc));
  tlDays = Array.from(daySet).sort();
  const slider = $('tl-slider');
  if (slider) {
    slider.min = 0;
    slider.max = Math.max(0, tlDays.length - 1);
    if (tlIndex >= tlDays.length) tlIndex = Math.max(0, tlDays.length - 1);
    slider.value = tlIndex;
  }
  updateTimelineReadout();
}

function getTimelineSlice() {
  const bar = $('timeline-bar');
  if (!bar || bar.style.display === 'none' || !tlDays.length) return visible;
  const curDate = tlDays[tlIndex];
  const mode = $('tl-mode').value;
  return mode === 'daily'
    ? visible.filter(r => r.tglUtc === curDate)
    : visible.filter(r => r.tglUtc <= curDate);
}

function updateTimelineReadout() {
  if (!tlDays.length) {
    $('tl-date').textContent = 'Tidak ada data';
    $('tl-count').textContent = '0 titik';
    return;
  }
  const slice = getTimelineSlice();
  $('tl-date').textContent = fmtTgl(tlDays[tlIndex]);
  $('tl-count').textContent = `${nf(slice.length)} titik`;
}

function toggleTimelineBar(forceState) {
  const bar = $('timeline-bar');
  const open = typeof forceState === 'boolean' ? forceState : bar.style.display === 'none';
  bar.style.display = open ? 'flex' : 'none';
  $('btn-timeline-toggle').classList.toggle('active', open);
  if (open) {
    buildTimelineDays();
    tlIndex = 0;
    $('tl-slider').value = 0;
    renderFireLayers(getTimelineSlice());
    updateTimelineReadout();
  } else {
    tlStop();
    renderFireLayers(visible);
  }
}

function tlTogglePlay() {
  if (tlPlaying) tlStop();
  else tlPlay();
}

function tlPlay() {
  if (!tlDays.length) return;
  if (tlIndex >= tlDays.length - 1) tlIndex = 0;
  tlPlaying = true;
  $('tl-icon-play').style.display = 'none';
  $('tl-icon-pause').style.display = 'block';
  const speed = Number($('tl-speed').value) || 200;
  tlTimer = setInterval(() => {
    tlIndex++;
    if (tlIndex >= tlDays.length) {
      tlStop();
      return;
    }
    $('tl-slider').value = tlIndex;
    renderFireLayers(getTimelineSlice());
    updateTimelineReadout();
  }, speed);
}

function tlStop() {
  tlPlaying = false;
  if (tlTimer) { clearInterval(tlTimer); tlTimer = null; }
  if ($('tl-icon-play')) $('tl-icon-play').style.display = 'block';
  if ($('tl-icon-pause')) $('tl-icon-pause').style.display = 'none';
}

function tlReset(rerender = true) {
  tlStop();
  tlIndex = 0;
  if ($('tl-slider')) $('tl-slider').value = 0;
  if (rerender) {
    renderFireLayers(getTimelineSlice());
    updateTimelineReadout();
  }
}

// ── Alat Peta: Buffer & Pengukuran Jarak/Luas ─────────────────────────
function toggleBuffer() {
  bufferMode = !bufferMode;
  if (bufferMode && measureMode) toggleMeasure();
  $('btn-buffer').classList.toggle('active', bufferMode);
  $('buffer-panel').classList.toggle('open', bufferMode);
  map.getContainer().style.cursor = bufferMode ? 'crosshair' : '';
  setStatus(bufferMode ? 'Mode buffer aktif — klik peta untuk menempatkan' : 'Siap');
}

function addBuffer(lat, lng) {
  const rawKm = parseFloat($('buf-radius').value);
  const km = Number.isFinite(rawKm) && rawKm > 0 ? Math.min(200, rawKm) : 10;
  $('buf-radius').value = km;
  const circle = L.circle([lat, lng], {
    radius: km * 1000,
    color: '#2563eb',
    fillColor: '#2563eb',
    fillOpacity: 0.12,
    weight: 1.8,
    dashArray: '6,4',
  }).addTo(bufferLayer);

  const center = L.latLng(lat, lng);
  const inside = visible.filter(r => center.distanceTo([r.lat, r.lng]) <= km * 1000);
  circle.bindPopup(`<b>Buffer Radius ${km} km</b><br>Deteksi hotspot di dalam zona: <b>${nf(inside.length)}</b>`).openPopup();
  setStatus(`Buffer ${km} km: ${nf(inside.length)} hotspot di dalamnya`);
}

function toggleMeasure() {
  measureMode = !measureMode;
  if (measureMode && bufferMode) toggleBuffer();
  $('btn-measure').classList.toggle('active', measureMode);
  $('measure-panel').classList.toggle('open', measureMode);
  map.getContainer().style.cursor = measureMode ? 'crosshair' : '';
  if (!measureMode) resetMeasureShape();
  setStatus(measureMode ? 'Mode ukur aktif — klik peta untuk menambah titik' : 'Siap');
}

function setMeasureMode(mode) {
  measureType = mode;
  document.querySelectorAll('.m-mode').forEach(b => b.classList.toggle('active', b.dataset.mmode === mode));
  resetMeasureShape();
}

function resetMeasureShape() {
  mPts = [];
  if (mShape) { measureLayer.removeLayer(mShape); mShape = null; }
  $('measure-readout').textContent = measureType === 'area' ? '0 km²' : '0 km';
}

function finishMeasure() {
  if (mPts.length < 2) { resetMeasureShape(); return; }
  if (measureType === 'area' && mPts.length >= 3) {
    const km2 = geodesicAreaKm2(mPts);
    const ha = km2 * 100;
    mShape.bindPopup(`<b>Luas Area:</b> ${nf(km2, 2)} km² (${nf(ha, 1)} ha)`).openPopup();
  } else {
    let dist = 0;
    for (let i = 1; i < mPts.length; i++) dist += mPts[i - 1].distanceTo(mPts[i]);
    mShape.bindPopup(`<b>Total Jarak:</b> ${nf(dist / 1000, 2)} km`).openPopup();
  }
  mPts = [];
}

map.on('click', e => {
  if (bufferMode) {
    addBuffer(e.latlng.lat, e.latlng.lng);
    return;
  }
  if (measureMode) {
    mPts.push(e.latlng);
    if (mShape) measureLayer.removeLayer(mShape);
    if (measureType === 'area' && mPts.length >= 3) {
      mShape = L.polygon(mPts, { color: '#f97316', fillColor: '#f97316', fillOpacity: 0.18, weight: 2 }).addTo(measureLayer);
      const km2 = geodesicAreaKm2(mPts);
      $('measure-readout').textContent = `${nf(km2, 2)} km²`;
    } else {
      mShape = L.polyline(mPts, { color: '#2563eb', weight: 2.5, dashArray: '5,4' }).addTo(measureLayer);
      let dist = 0;
      for (let i = 1; i < mPts.length; i++) dist += mPts[i - 1].distanceTo(mPts[i]);
      $('measure-readout').textContent = `${nf(dist / 1000, 2)} km`;
    }
  }
});

function clearExtras() {
  bufferLayer.clearLayers();
  measureLayer.clearLayers();
  resetMeasureShape();
  if (srchMarker) { map.removeLayer(srchMarker); srchMarker = null; }
  if (bufferMode) toggleBuffer();
  if (measureMode) toggleMeasure();
  setStatus('Semua gambar & pengukuran dihapus');
}

// ── Pencarian Kab/Kota & Lokasi Nominatim ─────────────────────────────
function renderLocalSearch(q) {
  const box = $('search-results');
  const ql = q.toLowerCase();
  const kabMatches = KABKOTA.filter(k => k.toLowerCase().includes(ql));
  box.innerHTML = '';

  kabMatches.forEach(k => {
    const div = document.createElement('div');
    div.className = 'sr-item';
    div.innerHTML = `<span>${escHtml(k)}</span><span class="sr-tag">Kab/Kota</span>`;
    div.addEventListener('click', () => {
      zoomToKab(k);
      setSelectedKabs([k]);
      applyFilters(true);
      box.style.display = 'none';
      $('search-input').value = k;
    });
    box.appendChild(div);
  });

  if (kabMatches.length > 0) box.style.display = 'block';
  else box.style.display = 'none';
}

async function doSearch() {
  const q = $('search-input').value.trim();
  if (!q) return;
  const ql = q.toLowerCase();
  const exactKab = KABKOTA.find(k => k.toLowerCase() === ql);
  if (exactKab) {
    zoomToKab(exactKab);
    $('search-results').style.display = 'none';
    return;
  }

  setStatus('Mencari lokasi…');
  const box = $('search-results');
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q + ', Jambi, Indonesia')}&format=json&limit=5&countrycodes=id`,
      { headers: { 'Accept-Language': 'id' } }
    );
    const data = await res.json();
    renderLocalSearch(q);
    if (!data.length && !box.children.length) {
      box.innerHTML = '<div class="sr-item" style="color:var(--text-muted)">Lokasi tidak ditemukan</div>';
      box.style.display = 'block';
      setStatus('Lokasi tidak ditemukan');
      return;
    }
    data.forEach(item => {
      const d = document.createElement('div');
      d.className = 'sr-item';
      d.textContent = item.display_name;
      d.addEventListener('click', () => {
        const bb = item.boundingbox;
        map.fitBounds([[+bb[0], +bb[2]], [+bb[1], +bb[3]]]);
        if (srchMarker) map.removeLayer(srchMarker);
        srchMarker = L.marker([+item.lat, +item.lon]).addTo(map).bindPopup(escHtml(item.display_name)).openPopup();
        box.style.display = 'none';
        $('search-input').value = item.display_name.split(',')[0];
        setStatus('Ditemukan: ' + item.display_name.split(',')[0]);
      });
      box.appendChild(d);
    });
    box.style.display = 'block';
  } catch {
    showToast('Pencarian online gagal — periksa koneksi internet.', 'warn');
  }
}

// ── Navigasi Tampilan, Sidebar, Tema, Fullscreen ──────────────────────
function switchMainView(view) {
  const isStats = view === 'stats';
  $('nav-map').classList.toggle('active', !isStats);
  $('nav-stats').classList.toggle('active', isStats);
  $('map-container').style.display = isStats ? 'none' : 'flex';
  $('stats-view').style.display = isStats ? 'block' : 'none';
  $('table-panel').style.display = isStats ? 'none' : 'flex';
  $('workspace').classList.toggle('stats-open', isStats);

  if (isStats) {
    renderCharts(computeStats(visible, BATAS.features));
  } else {
    setTimeout(() => map.invalidateSize(), 120);
  }
}

function togglePanel(force) {
  panelOpen = typeof force === 'boolean' ? force : !panelOpen;
  $('left-panel').classList.toggle('collapsed', !panelOpen);
  if ($('sidebar-backdrop')) {
    $('sidebar-backdrop').classList.toggle('open', panelOpen && window.innerWidth <= 768);
  }
  setTimeout(() => map.invalidateSize(), 230);
}

function switchTab(name) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === `tab-${name}`));
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('jhe_theme', theme);
  const dark = theme === 'dark';
  $('theme-icon-sun').style.display = dark ? 'none' : 'block';
  $('theme-icon-moon').style.display = dark ? 'block' : 'none';
  if ($('stats-view').style.display !== 'none') {
    renderCharts(computeStats(visible, BATAS.features));
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => showToast('Browser menolak mode layar penuh.', 'warn'));
  } else {
    document.exitFullscreen();
  }
}

function resetView() {
  map.fitBounds(batasLayer.getBounds(), { padding: [20, 20], animate: true });
  setStatus('Tampilan awal Provinsi Jambi');
}

function locateMe() {
  map.locate({ setView: true, maxZoom: 12 });
  setStatus('Mencari posisi Anda…');
}
map.on('locationfound', e => setStatus(`Lokasi: ${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)}`));
map.on('locationerror', e => showToast('Gagal menemukan lokasi: ' + e.message, 'warn'));

// ── Metadata Modal ────────────────────────────────────────────────────
function openMeta() {
  $('meta-modal').classList.add('open');
  $('meta-modal').querySelector('.meta-x').focus();
}
function closeMeta() {
  $('meta-modal').classList.remove('open');
}

// ── Event Listeners ───────────────────────────────────────────────────
function bindEvents() {
  $('btn-toggle-panel').addEventListener('click', () => togglePanel());
  $('btn-theme').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    setTheme(cur);
  });

  // Nav pills
  $('nav-map').addEventListener('click', () => switchMainView('map'));
  $('nav-stats').addEventListener('click', () => switchMainView('stats'));

  // Export dropdown
  $('btn-export-menu').addEventListener('click', e => {
    e.stopPropagation();
    const menu = $('export-menu');
    const isOpen = menu.classList.toggle('open');
    $('btn-export-menu').setAttribute('aria-expanded', String(isOpen));
  });
  document.addEventListener('click', e => {
    if (!$('export-dropdown').contains(e.target)) {
      $('export-menu').classList.remove('open');
      $('btn-export-menu').setAttribute('aria-expanded', 'false');
    }
    if (!$('search-wrap').contains(e.target)) {
      $('search-results').style.display = 'none';
    }
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  // Basemaps
  document.querySelectorAll('.bm-card').forEach(el => {
    el.addEventListener('click', () => {
      const bm = el.dataset.bm;
      if (bm === activeBm) return;
      map.removeLayer(BASEMAPS[activeBm]);
      BASEMAPS[bm].addTo(map).bringToBack();
      activeBm = bm;
      $('map').classList.toggle('bm-is-dark', bm === 'dark' || bm === 'sat');
      document.querySelectorAll('.bm-card').forEach(c => c.classList.remove('active'));
      el.classList.add('active');
    });
  });

  // Layer toggles & opacity
  $('chk-fires').addEventListener('change', () => renderFireLayers(getTimelineSlice()));
  $('chk-heat').addEventListener('change', () => renderFireLayers(getTimelineSlice()));
  $('chk-choropleth').addEventListener('change', e => {
    $('choro-mode-wrap').style.display = e.target.checked ? 'block' : 'none';
    batasLayer.setStyle(getBatasStyle);
    updateLegend();
  });
  $('choro-metric').addEventListener('change', () => {
    updateChoroData(getTimelineSlice());
    updateLegend();
  });
  $('chk-batas').addEventListener('change', e => {
    if (e.target.checked) batasLayer.addTo(map).bringToBack();
    else map.removeLayer(batasLayer);
    updateLegend();
  });
  $('chk-labels').addEventListener('change', e => {
    if (e.target.checked) batasLabels.addTo(map);
    else map.removeLayer(batasLabels);
  });
  $('chk-buffers').addEventListener('change', e => {
    if (e.target.checked) bufferLayer.addTo(map);
    else map.removeLayer(bufferLayer);
  });

  $('opacity-sl').addEventListener('input', e => {
    opacity = e.target.value / 100;
    $('opacity-val').textContent = e.target.value + '%';
    markers.forEach(m => m.setStyle({ fillOpacity: opacity }));
  });
  $('batas-opacity-sl').addEventListener('input', e => {
    batasOpacity = e.target.value / 100;
    $('batas-opacity-val').textContent = e.target.value + '%';
    batasLayer.setStyle(getBatasStyle);
  });

  // Filters
  document.querySelectorAll('.conf-chk').forEach(el => el.addEventListener('change', () => applyFilters(false)));
  ['sat-sel', 'jenis-sel'].forEach(id => $(id).addEventListener('change', () => applyFilters(false)));
  if ($('kab-list')) {
    $('kab-list').addEventListener('change', () => {
      updateKabFilterBadge();
      applyFilters(true);
    });
  }
  if ($('btn-kab-clear')) {
    $('btn-kab-clear').addEventListener('click', () => {
      clearKabFilter(false);
      showToast('Filter wilayah dihapus', 'info');
    });
  }

  $('month-sel').addEventListener('change', e => {
    const m = e.target.value;
    if (!m) {
      $('d-from').value = '2024-01-01';
      $('d-to').value = '2024-12-31';
    } else {
      const lastDay = new Date(2024, Number(m), 0).getDate();
      $('d-from').value = `2024-${m}-01`;
      $('d-to').value = `2024-${m}-${String(lastDay).padStart(2, '0')}`;
    }
    applyFilters(false);
  });

  let deb;
  ['d-from', 'd-to', 'frp-min', 'frp-max'].forEach(id => {
    $(id).addEventListener('input', () => {
      clearTimeout(deb);
      deb = setTimeout(() => applyFilters(false), 350);
    });
  });

  // Table search
  let tblDeb;
  $('tbl-search').addEventListener('input', () => {
    clearTimeout(tblDeb);
    tblDeb = setTimeout(applyTableSearch, 200);
  });

  // Search input
  $('search-input').addEventListener('input', e => renderLocalSearch(e.target.value.trim()));
  $('search-input').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });

  // Timeline controls
  $('tl-slider').addEventListener('input', e => {
    tlIndex = Number(e.target.value);
    renderFireLayers(getTimelineSlice());
    updateTimelineReadout();
  });
  $('tl-mode').addEventListener('change', () => {
    renderFireLayers(getTimelineSlice());
    updateTimelineReadout();
  });
  $('tl-speed').addEventListener('change', () => {
    if (tlPlaying) { tlStop(); tlPlay(); }
  });

  // Map coords
  map.on('mousemove', e => {
    $('c-lat').textContent = e.latlng.lat.toFixed(5);
    $('c-lng').textContent = e.latlng.lng.toFixed(5);
  });
  map.on('zoomend', () => { $('c-zoom').textContent = map.getZoom(); });

  // Keyboard shortcuts
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMeta(); });
}

// ── Bootstrapping ─────────────────────────────────────────────────────
function init() {
  const savedTheme = localStorage.getItem('jhe_theme') || 'light';
  setTheme(savedTheme);

  if (!panelOpen) $('left-panel').classList.add('collapsed');

  // Populate Kab/Kota checklist
  if ($('kab-list')) {
    $('kab-list').innerHTML = [...KABKOTA].sort().map(k => `
      <label class="kab-chk-item">
        <input type="checkbox" class="kab-chk" value="${escHtml(k)}">
        <span>${escHtml(k)}</span>
      </label>`).join('');
  }

  updateConfidenceCounts(ALL);
  bindEvents();

  map.fitBounds(batasLayer.getBounds(), { padding: [20, 20] });
  applyFilters(false);

  map.attributionControl.addAttribution(
    'Hotspot: <a href="https://earthdata.nasa.gov/firms" target="_blank" rel="noopener">NASA FIRMS</a> (VIIRS) · ' +
    'Batas: <a href="https://www.geoboundaries.org" target="_blank" rel="noopener">geoBoundaries</a> · ' +
    '<a href="#" id="attr-meta-link">Metadata</a>'
  );
  setTimeout(() => {
    const link = $('attr-meta-link');
    if (link) link.addEventListener('click', e => { e.preventDefault(); openMeta(); });
  }, 50);

  // Hide loading overlay
  setTimeout(() => {
    if ($('loading-overlay')) $('loading-overlay').classList.add('hidden');
  }, 220);
}

init();
