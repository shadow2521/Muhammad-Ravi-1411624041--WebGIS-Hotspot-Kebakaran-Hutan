/* =========================================================
   Jambi Hotspot Explorer 2024 — Dynamic Statistics & Charts
   ========================================================= */
'use strict';

const STATS_CHARTS = {};
let trendMode = 'monthly';
let lastStatsData = [];

function computeStats(data, batasFeatures) {
  const total = data.length;
  const conf = { Tinggi: 0, Nominal: 0, Rendah: 0 };
  const sat = { S: 0, N: 0 };
  const jenis = { 0: 0, 2: 0, 3: 0 };
  const monthly = Array(12).fill(0);
  const dailyMap = new Map();
  const kabMap = {};
  const kabFrpSum = {};
  const frpBins = [0, 0, 0, 0, 0, 0]; // <1, 1-5, 5-10, 10-25, 25-50, >50

  let frpSum = 0;
  let frpMin = total ? Infinity : 0;
  let frpMax = total ? -Infinity : 0;

  const kabArea = {};
  if (batasFeatures) {
    batasFeatures.forEach(f => {
      const n = f.properties.NAMA;
      kabArea[n] = f.properties.LUAS_KM2 || 0;
      kabMap[n] = 0;
      kabFrpSum[n] = 0;
    });
  }

  for (let i = 0; i < total; i++) {
    const r = data[i];
    if (conf[r.conf] !== undefined) conf[r.conf]++;
    if (sat[r.sat] !== undefined) sat[r.sat]++;
    jenis[r.jenis] = (jenis[r.jenis] || 0) + 1;

    const mIdx = Number(r.tglUtc.slice(5, 7)) - 1;
    if (mIdx >= 0 && mIdx < 12) monthly[mIdx]++;

    dailyMap.set(r.tglUtc, (dailyMap.get(r.tglUtc) || 0) + 1);

    kabMap[r.kab] = (kabMap[r.kab] || 0) + 1;
    kabFrpSum[r.kab] = (kabFrpSum[r.kab] || 0) + r.frp;

    frpSum += r.frp;
    if (r.frp < frpMin) frpMin = r.frp;
    if (r.frp > frpMax) frpMax = r.frp;

    if (r.frp < 1) frpBins[0]++;
    else if (r.frp < 5) frpBins[1]++;
    else if (r.frp < 10) frpBins[2]++;
    else if (r.frp < 25) frpBins[3]++;
    else if (r.frp < 50) frpBins[4]++;
    else frpBins[5]++;
  }

  const kabList = Object.entries(kabMap)
    .map(([name, count]) => {
      const area = kabArea[name] || 0;
      const density = area > 0 ? (count / area) * 100 : 0;
      const avgFrp = count > 0 ? kabFrpSum[name] / count : 0;
      return { name, count, area, density, avgFrp };
    })
    .sort((a, b) => b.count - a.count);

  const topKab = kabList[0] || { name: '—', count: 0 };
  let topMonIdx = 0;
  for (let i = 1; i < 12; i++) {
    if (monthly[i] > monthly[topMonIdx]) topMonIdx = i;
  }

  const dailySorted = Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  return {
    total,
    conf,
    sat,
    jenis,
    monthly,
    dailySorted,
    kabList,
    topKab,
    topMon: { name: BULAN_FULL[topMonIdx], count: monthly[topMonIdx] },
    frpAvg: total ? frpSum / total : 0,
    frpMin,
    frpMax,
    frpSum,
    frpBins,
  };
}

function updateStatsDashboard(data, totalAll, batasFeatures) {
  lastStatsData = data;
  const st = computeStats(data, batasFeatures);

  // Sidebar Mini KPIs & Rekap
  if ($('rk-total')) $('rk-total').textContent = nf(st.total);
  if ($('rk-frp-avg')) $('rk-frp-avg').textContent = nf(st.frpAvg, 2);
  if ($('rk-top-kab')) $('rk-top-kab').textContent = st.topKab.count > 0 ? st.topKab.name : '—';
  if ($('rk-top-mon')) $('rk-top-mon').textContent = st.topMon.count > 0 ? st.topMon.name : '—';

  // Sidebar Monthly Mini-bars
  const maxB = Math.max(1, ...st.monthly);
  if ($('rk-month')) {
    $('rk-month').innerHTML = st.monthly.map((n, i) => `
      <div class="mon-col${n === maxB && n > 0 ? ' peak' : ''}" data-month="${String(i + 1).padStart(2, '0')}" title="${escHtml(BULAN_FULL[i])}: ${nf(n)} deteksi">
        <i style="height:${(n / maxB) * 100}%"></i><em>${BULAN_SHORT[i][0]}</em>
      </div>`).join('');
    $('rk-month').querySelectorAll('.mon-col').forEach(el => {
      el.addEventListener('click', () => {
        if ($('month-sel')) {
          $('month-sel').value = el.dataset.month;
          $('month-sel').dispatchEvent(new Event('change'));
        }
      });
    });
  }

  // Sidebar Kab/Kota bars
  const selectedKabs = typeof getSelectedKabs === 'function' ? getSelectedKabs() : [];
  const kabSet = selectedKabs.length ? new Set(selectedKabs) : null;
  const visibleKabList = kabSet ? st.kabList.filter(k => kabSet.has(k.name)) : st.kabList;
  const maxK = Math.max(1, visibleKabList[0] ? visibleKabList[0].count : 1);
  if ($('rk-kab')) {
    $('rk-kab').innerHTML = visibleKabList.map(k => `
      <div class="rk-row" data-kab="${escHtml(k.name)}">
        <div class="rk-top"><b>${escHtml(k.name)}</b><span>${nf(k.count)}</span></div>
        <div class="rk-bar"><i style="width:${(k.count / maxK) * 100}%"></i></div>
      </div>`).join('');
    $('rk-kab').querySelectorAll('.rk-row').forEach(el => {
      el.addEventListener('click', () => {
        const k = el.dataset.kab;
        if (typeof zoomToKab === 'function') zoomToKab(k);
      });
    });
  }

  // Full Dashboard KPIs
  if ($('stats-subtitle')) {
    $('stats-subtitle').textContent = `Dihitung dinamis dari ${nf(st.total)} deteksi hotspot (total dataset: ${nf(totalAll)}).`;
  }
  if ($('st-total')) $('st-total').textContent = nf(st.total);
  if ($('st-total-sub')) $('st-total-sub').textContent = `${nf((st.total / Math.max(1, totalAll)) * 100, 1)}% dari total dataset 2024`;
  if ($('st-conf-h')) $('st-conf-h').textContent = nf(st.conf.Tinggi);
  if ($('st-conf-n')) $('st-conf-n').textContent = nf(st.conf.Nominal);
  if ($('st-conf-l')) $('st-conf-l').textContent = nf(st.conf.Rendah);
  if ($('st-top-kab')) $('st-top-kab').textContent = st.topKab.count > 0 ? st.topKab.name : '—';
  if ($('st-top-kab-sub')) $('st-top-kab-sub').textContent = `${nf(st.topKab.count)} deteksi (${nf(st.topKab.density, 1)} / 100 km²)`;
  if ($('st-top-mon')) $('st-top-mon').textContent = st.topMon.count > 0 ? st.topMon.name : '—';
  if ($('st-top-mon-sub')) $('st-top-mon-sub').textContent = `${nf(st.topMon.count)} deteksi pada bulan puncak`;
  if ($('st-frp-avg')) $('st-frp-avg').textContent = `${nf(st.frpAvg, 2)} MW`;
  if ($('st-frp-minmax')) {
    $('st-frp-minmax').textContent = `Min: ${nf(st.frpMin, 2)} · Maks: ${nf(st.frpMax, 2)} · Total: ${nf(st.frpSum, 1)} MW`;
  }

  // Density Table
  if ($('density-rows')) {
    const sortedByDensity = [...visibleKabList].sort((a, b) => b.density - a.density);
    $('density-rows').innerHTML = sortedByDensity.map(k => `
      <tr>
        <td><b>${escHtml(k.name)}</b></td>
        <td>${nf(k.area, 1)}</td>
        <td>${nf(k.count)}</td>
        <td><b>${nf(k.density, 2)}</b></td>
        <td>${nf(k.avgFrp, 2)}</td>
      </tr>`).join('');
  }

  // Render Charts only if stats-view is visible (saves CPU on low-spec devices)
  if ($('stats-view') && $('stats-view').style.display !== 'none') {
    renderCharts(st);
  }
}

function setTrendMode(mode) {
  trendMode = mode;
  document.querySelectorAll('.ct-btn').forEach(b => b.classList.toggle('active', b.dataset.trend === mode));
  if (typeof BATAS !== 'undefined') {
    renderCharts(computeStats(lastStatsData, BATAS.features));
  }
}

function getThemeColors() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    text: dark ? '#cbd5e1' : '#334155',
    grid: dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)',
  };
}

function makeBaseOpts(tc) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { color: tc.text, font: { family: 'Inter', size: 11 } } } },
    scales: {
      x: { ticks: { color: tc.text, font: { size: 11 } }, grid: { color: tc.grid } },
      y: { ticks: { color: tc.text, font: { size: 11 } }, grid: { color: tc.grid }, beginAtZero: true },
    },
  };
}

function renderCharts(st) {
  if (typeof Chart === 'undefined') {
    showToast('Chart.js gagal dimuat dari CDN. Grafik tidak dapat ditampilkan.', 'warn');
    return;
  }
  const tc = getThemeColors();

  const upsert = (id, cfg) => {
    const canvas = $(id);
    if (!canvas) return;
    if (STATS_CHARTS[id]) STATS_CHARTS[id].destroy();
    STATS_CHARTS[id] = new Chart(canvas.getContext('2d'), cfg);
  };

  // 1. Trend (Monthly / Daily)
  const trendLabels = trendMode === 'monthly'
    ? BULAN_SHORT
    : st.dailySorted.map(d => d[0].slice(5));
  const trendVals = trendMode === 'monthly'
    ? st.monthly
    : st.dailySorted.map(d => d[1]);

  upsert('chart-trend', {
    type: trendMode === 'monthly' ? 'bar' : 'line',
    data: {
      labels: trendLabels,
      datasets: [{
        label: 'Jumlah Hotspot (UTC)',
        data: trendVals,
        backgroundColor: trendMode === 'monthly' ? 'rgba(249, 115, 22, 0.8)' : 'rgba(220, 38, 38, 0.18)',
        borderColor: '#dc2626',
        borderWidth: trendMode === 'monthly' ? 0 : 2,
        borderRadius: 4,
        fill: trendMode === 'daily',
        tension: 0.25,
        pointRadius: trendMode === 'daily' ? 1.5 : 0,
      }],
    },
    options: makeBaseOpts(tc),
  });

  // 2. Kab/Kota comparison
  const selectedKabs = typeof getSelectedKabs === 'function' ? getSelectedKabs() : [];
  const kabSet = selectedKabs.length ? new Set(selectedKabs) : null;
  const chartKabList = kabSet ? st.kabList.filter(k => kabSet.has(k.name)) : st.kabList;
  const resetBtn = $('btn-reset-kab-filter');
  const kabNote = $('chart-kab-note');
  if (resetBtn) {
    resetBtn.style.display = selectedKabs.length ? 'inline-block' : 'none';
    resetBtn.textContent = selectedKabs.length === 1
      ? `✕ Batal Filter: ${selectedKabs[0]}`
      : `✕ Batal Filter (${selectedKabs.length} wilayah)`;
    resetBtn.onclick = () => {
      if (typeof clearKabFilter === 'function') {
        clearKabFilter(false);
        showToast('Filter wilayah dihapus', 'info');
      }
    };
  }
  if (kabNote) {
    kabNote.textContent = selectedKabs.length
      ? 'Klik batang untuk hapus, atau pilih beberapa di tab Filter'
      : 'Klik batang untuk filter wilayah (multi-pilih di tab Filter)';
  }

  upsert('chart-kab', {
    type: 'bar',
    data: {
      labels: chartKabList.map(k => k.name),
      datasets: [{
        label: 'Deteksi Hotspot',
        data: chartKabList.map(k => k.count),
        backgroundColor: '#2563eb',
        borderRadius: 4,
      }],
    },
    options: {
      ...makeBaseOpts(tc),
      indexAxis: 'y',
      scales: {
        x: { ticks: { color: tc.text, font: { size: 11 } }, grid: { color: tc.grid }, beginAtZero: true },
        y: { ticks: { color: tc.text, font: { size: 10.5 } }, grid: { color: tc.grid } },
      },
      onHover: (evt, elems) => {
        if (evt.native && evt.native.target) {
          evt.native.target.style.cursor = elems.length ? 'pointer' : 'default';
        }
      },
      onClick: (evt, elems) => {
        if (elems.length && typeof toggleKabFilter === 'function') {
          const idx = elems[0].index;
          const kabName = chartKabList[idx].name;
          setTimeout(() => toggleKabFilter(kabName), 0);
        }
      },
    },
  });

  // 3. Confidence
  upsert('chart-conf', {
    type: 'doughnut',
    data: {
      labels: ['Tinggi', 'Nominal', 'Rendah'],
      datasets: [{
        data: [st.conf.Tinggi, st.conf.Nominal, st.conf.Rendah],
        backgroundColor: ['#dc2626', '#f97316', '#eab308'],
        borderWidth: 0,
      }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: tc.text } } } },
  });

  // 4. Satellite
  upsert('chart-sat', {
    type: 'doughnut',
    data: {
      labels: ['S-NPP', 'NOAA-20'],
      datasets: [{
        data: [st.sat.S, st.sat.N],
        backgroundColor: ['#0284c7', '#0f172a'],
        borderWidth: 0,
      }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: tc.text } } } },
  });

  // 5. Jenis Sumber Panas
  upsert('chart-jenis', {
    type: 'bar',
    data: {
      labels: ['0: Vegetasi', '2: Statis Darat', '3: Perairan'],
      datasets: [{
        label: 'Jumlah',
        data: [st.jenis[0] || 0, st.jenis[2] || 0, st.jenis[3] || 0],
        backgroundColor: ['#16a34a', '#64748b', '#0ea5e9'],
        borderRadius: 4,
      }],
    },
    options: { ...makeBaseOpts(tc), plugins: { legend: { display: false } } },
  });

  // 6. FRP Histogram
  upsert('chart-frp', {
    type: 'bar',
    data: {
      labels: ['<1 MW', '1–5', '5–10', '10–25', '25–50', '>50 MW'],
      datasets: [{
        label: 'Titik Panas',
        data: st.frpBins,
        backgroundColor: '#f97316',
        borderRadius: 4,
      }],
    },
    options: { ...makeBaseOpts(tc), plugins: { legend: { display: false } } },
  });
}
