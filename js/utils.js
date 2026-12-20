/* =========================================================
   Jambi Hotspot Explorer 2024 — Utility & Security Helpers
   ========================================================= */
'use strict';

const BULAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_FULL = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const CONF_COLOR = { Tinggi: '#dc2626', Nominal: '#f97316', Rendah: '#eab308' };
const SAT_NAME = { S: 'S-NPP', N: 'NOAA-20' };
const JENIS_NAME = {
  0: '0 – Dugaan kebakaran vegetasi',
  1: '1 – Gunung api aktif',
  2: '2 – Sumber panas darat statis lain',
  3: '3 – Deteksi di atas perairan',
};

const $ = id => document.getElementById(id);

function escHtml(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function nf(n, maxFrac = 0) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('id-ID', { maximumFractionDigits: maxFrac });
}

function fmtTgl(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return `${Number(d)} ${BULAN_SHORT[Number(m) - 1] || m} ${y}`;
}

/**
 * Konversi tanggal & jam UTC ke WIB (UTC+7) secara akurat,
 * termasuk perpindahan hari, bulan, dan tahun (termasuk tahun kabisat 2024).
 */
function utcToWib(isoDate, hhmm) {
  if (!isoDate || !hhmm) return { date: isoDate || '—', time: '—', full: '—', shifted: false };
  const [y, m, d] = isoDate.split('-').map(Number);
  const hh = Number(String(hhmm).padStart(4, '0').slice(0, 2));
  const mm = Number(String(hhmm).padStart(4, '0').slice(2, 4));
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  const wibDate = new Date(utcMs + 7 * 3600 * 1000);

  const wy = wibDate.getUTCFullYear();
  const wm = String(wibDate.getUTCMonth() + 1).padStart(2, '0');
  const wd = String(wibDate.getUTCDate()).padStart(2, '0');
  const wh = String(wibDate.getUTCHours()).padStart(2, '0');
  const wmin = String(wibDate.getUTCMinutes()).padStart(2, '0');
  const wibIso = `${wy}-${wm}-${wd}`;
  const wibTime = `${wh}:${wmin}`;
  return {
    date: wibIso,
    time: wibTime,
    full: `${fmtTgl(wibIso)}, ${wibTime} WIB`,
    compact: `${wibIso} ${wibTime}`,
    shifted: wibIso !== isoDate,
  };
}

function fmtJamUtc(hhmm) {
  const s = String(hhmm || '').padStart(4, '0');
  return `${s.slice(0, 2)}:${s.slice(2, 4)} UTC`;
}

function showToast(msg, type = 'info', duration = 3500) {
  const container = $('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, duration);
}

/**
 * Hitung luas poligon geodesik (spherical excess) dalam km^2.
 */
function geodesicAreaKm2(latlngs) {
  if (!latlngs || latlngs.length < 3) return 0;
  const R = 6378137;
  const rad = Math.PI / 180;
  let area = 0;
  const len = latlngs.length;
  for (let i = 0; i < len; i++) {
    const p1 = latlngs[i];
    const p2 = latlngs[(i + 1) % len];
    area += (p2.lng - p1.lng) * rad * (2 + Math.sin(p1.lat * rad) + Math.sin(p2.lat * rad));
  }
  area = Math.abs(area * R * R / 2.0);
  return area / 1e6;
}
