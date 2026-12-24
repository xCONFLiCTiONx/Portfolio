/* xStormWatcher — Static Client-Side Live Radar & Tornado Core Tracker (Zero API Keys) */
(() => {
  'use strict';

  const SE = window.StormEngine;

  const IEM_LOOP_OFFSETS = [
    { suffix: '-m50m', label: '-50m' },
    { suffix: '-m45m', label: '-45m' },
    { suffix: '-m40m', label: '-40m' },
    { suffix: '-m35m', label: '-35m' },
    { suffix: '-m30m', label: '-30m' },
    { suffix: '-m25m', label: '-25m' },
    { suffix: '-m20m', label: '-20m' },
    { suffix: '-m15m', label: '-15m' },
    { suffix: '-m10m', label: '-10m' },
    { suffix: '-m05m', label: '-5m' },
    { suffix: '', label: 'LIVE' },
  ];

  const PRODUCT_LABELS = {
    conus_loop: 'Reflectivity Loop',
    mrms_cref: 'MRMS Multi-Radar',
    site_bvel: 'Base Velocity (Couplets)',
    site_srv: 'Storm-Rel Velocity',
    site_bdhc: 'Debris / Hail (Dual-Pol)',
    site_bref: 'HD Single-Site Refl',
    mrms_tops: 'MRMS Echo Tops',
    mrms_ptype: 'Precip Type',
  };

  const STATE = {
    raw: {
      alerts: [],
      raw_cells: [],
      lsr_reports: [],
      spc_watches: [],
      spc_mcds: [],
      spc_outlooks: { cat: [], torn: [] },
      local_weather: {},
      surface_obs: [],
    },
    feeds: {
      nws_alerts: { ok: false, tried: false },
      nexrad_cells: { ok: false, tried: false },
      lsr_reports: { ok: false, tried: false },
      spc_watches: { ok: false, tried: false },
      spc_mcds: { ok: false, tried: false },
      spc_outlooks: { ok: false, tried: false },
      surface_obs: { ok: false, tried: false },
    },
    drillScenario: null,
    drillPayload: null,
    snapshot: null,
    selectedLocId: null,
    selectedCoreId: null,
    basemap: 'esri_sat',
    radarProduct: 'conus_loop',
    radarSite: 'KSGF',
    radarOpacity: 0.78,
    frameIdx: IEM_LOOP_OFFSETS.length - 1,
    playing: false,
    playTimer: null,
    pickMapMode: false,
    centeredOnce: false,
    urgentDismissedTier: -1,
    overlays: {
      warnings: true,
      tornadoes: true,
      temps: true,
      severeCores: false,
      cells: false,
      watches: false,
      lsr: false,
      outlookTorn: false,
      rings: false,
      radars: false,
    },
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // --- Full-Bleed Map ---
  const map = L.map('map', {
    center: [37.5, -95.5],
    zoom: 5,
    zoomControl: false,
    attributionControl: false,
    preferCanvas: true,
  });

  map.createPane('radarPane');
  map.getPane('radarPane').style.zIndex = 250;
  map.getPane('radarPane').style.pointerEvents = 'none';

  map.createPane('labelsOverlay');
  map.getPane('labelsOverlay').style.zIndex = 350;
  map.getPane('labelsOverlay').style.pointerEvents = 'none';

  const layers = {
    basemapBase: L.layerGroup().addTo(map),
    basemapLabels: L.layerGroup().addTo(map),
    radar: L.layerGroup().addTo(map),
    outlookTorn: L.layerGroup(),
    watches: L.layerGroup(),
    warnings: L.layerGroup().addTo(map),
    rings: L.layerGroup(),
    radars: L.layerGroup(),
    cells: L.layerGroup(),
    severeCores: L.layerGroup(),
    tornadoes: L.layerGroup().addTo(map),
    lsr: L.layerGroup(),
    temps: L.layerGroup().addTo(map),
    locations: L.layerGroup().addTo(map),
  };

  let conusFrames = [];
  let conusCacheBust = 0;
  let activeSingleLayer = null;

  function showToast(title, body, tier = 1) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = `toast t${tier}`;
    el.innerHTML = `<div class="toast-t">${esc(title)}</div><div>${esc(body)}</div>`;
    box.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  // --- Sheet Controls ---
  function openSheet(id) {
    ['layers-sheet', 'info-sheet'].forEach((sid) => {
      if (sid !== id) $(sid).classList.add('hidden');
    });
    const el = $(id);
    const opening = el.classList.contains('hidden');
    el.classList.toggle('hidden', !opening);
    $('backdrop').classList.toggle('hidden', !opening || window.innerWidth > 768);
    $('btn-layers').classList.toggle('active', !$('layers-sheet').classList.contains('hidden'));
    $('btn-panel').classList.toggle('active', !$('info-sheet').classList.contains('hidden'));
  }

  function closeAllSheets() {
    $('layers-sheet').classList.add('hidden');
    $('info-sheet').classList.add('hidden');
    $('backdrop').classList.add('hidden');
    $('btn-layers').classList.remove('active');
    $('btn-panel').classList.remove('active');
  }

  // --- Zero-API-Key Basemaps ---
  function setBasemap(style) {
    STATE.basemap = style;
    layers.basemapBase.clearLayers();
    layers.basemapLabels.clearLayers();
    if (style === 'esri_dark') {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(layers.basemapBase);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', { pane: 'labelsOverlay', opacity: 0.5, maxZoom: 18 }).addTo(layers.basemapLabels);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { pane: 'labelsOverlay', opacity: 0.92, maxZoom: 16 }).addTo(layers.basemapLabels);
    } else if (style === 'osm_dark') {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, className: 'osm-dark-tiles' }).addTo(layers.basemapBase);
    } else if (style === 'esri_sat') {
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18 }).addTo(layers.basemapBase);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', { pane: 'labelsOverlay', opacity: 0.65, maxZoom: 18 }).addTo(layers.basemapLabels);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { pane: 'labelsOverlay', opacity: 0.92, maxZoom: 18 }).addTo(layers.basemapLabels);
    } else {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18 }).addTo(layers.basemapBase);
    }
  }

  // --- Radar Layer Management (Instant LIVE frame first!) ---
  function updateLegend() {
    const p = STATE.radarProduct;
    const t = $('legend-title'), b = $('legend-bar');
    if (p === 'site_bvel' || p === 'site_srv') {
      t.textContent = 'VEL';
      b.style.background = 'linear-gradient(90deg, #00ff00, #009900, #334155, #dc2626, #ff00cc)';
    } else if (p === 'site_bdhc') {
      t.textContent = 'DEBRIS';
      b.style.background = 'linear-gradient(90deg, #38bdf8, #22c55e, #facc15, #ef4444, #d946ef)';
    } else if (p === 'mrms_tops') {
      t.textContent = 'TOPS';
      b.style.background = 'linear-gradient(90deg, #0ea5e9, #22c55e, #eab308, #ef4444, #d946ef)';
    } else {
      t.textContent = 'dBZ';
      b.style.background = 'linear-gradient(90deg, #00e5ff, #22c55e, #facc15, #f97316, #ef4444, #d946ef)';
    }
  }

  function ensureConusFrame(idx) {
    if (conusFrames[idx]) return conusFrames[idx];
    const item = IEM_LOOP_OFFSETS[idx];
    const tl = L.tileLayer(
      `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913${item.suffix}/{z}/{x}/{y}.png?_=${conusCacheBust}`,
      { pane: 'radarPane', opacity: idx === STATE.frameIdx ? STATE.radarOpacity : 0, maxNativeZoom: 10, maxZoom: 18 }
    ).addTo(layers.radar);
    conusFrames[idx] = tl;
    return tl;
  }

  function preloadHistoryFrames() {
    if (STATE.radarProduct !== 'conus_loop') return;
    for (let i = IEM_LOOP_OFFSETS.length - 2; i >= 0; i--) {
      if (!conusFrames[i]) ensureConusFrame(i);
    }
  }

  function rebuildRadarLayer() {
    layers.radar.clearLayers();
    conusFrames = [];
    activeSingleLayer = null;

    const prod = STATE.radarProduct;
    const siteFull = (STATE.radarSite || 'KSGF').toUpperCase();
    const siteLower = siteFull.toLowerCase();
    const site3 = siteFull.length === 4 ? siteFull.slice(1) : siteFull;
    const cb = Math.floor(Date.now() / 120000);

    const isLoop = prod === 'conus_loop';
    $('playback-wrap').classList.toggle('hidden', !isLoop);
    $('single-product-label').classList.toggle('hidden', isLoop);
    $('single-product-label').textContent = prod.startsWith('site_')
      ? `${siteFull} · ${PRODUCT_LABELS[prod]}`
      : PRODUCT_LABELS[prod];
    $('site-picker-wrap').classList.toggle('hidden', !prod.startsWith('site_'));
    updateLegend();

    if (isLoop) {
      conusCacheBust = cb;
      conusFrames = new Array(IEM_LOOP_OFFSETS.length).fill(null);
      const liveLayer = ensureConusFrame(STATE.frameIdx);
      liveLayer.once('load', () => setTimeout(preloadHistoryFrames, 600));
      $('frame-slider').value = String(STATE.frameIdx);
      $('frame-label').textContent = IEM_LOOP_OFFSETS[STATE.frameIdx].label;
      return;
    }

    stopPlayback();
    const directWms = (ws, lyr) => L.tileLayer.wms(
      `https://opengeo.ncep.noaa.gov/geoserver/${ws}/${lyr}/ows`,
      { pane: 'radarPane', layers: lyr, format: 'image/png', transparent: true, version: '1.1.1', opacity: STATE.radarOpacity, _cb: cb }
    ).addTo(layers.radar);

    if (prod === 'mrms_cref') activeSingleLayer = directWms('conus', 'conus_cref_qcd');
    else if (prod === 'mrms_tops') activeSingleLayer = directWms('conus', 'conus_neet_v18');
    else if (prod === 'mrms_ptype') activeSingleLayer = directWms('conus', 'conus_pcpn_typ');
    else if (prod === 'site_bref') activeSingleLayer = directWms(siteLower, `${siteLower}_sr_bref`);
    else if (prod === 'site_bvel') activeSingleLayer = directWms(siteLower, `${siteLower}_sr_bvel`);
    else if (prod === 'site_bdhc') activeSingleLayer = directWms(siteLower, `${siteLower}_bdhc`);
    else if (prod === 'site_srv') {
      activeSingleLayer = L.tileLayer(
        `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::${site3}-N0S-0/{z}/{x}/{y}.png?_=${cb}`,
        { pane: 'radarPane', opacity: STATE.radarOpacity, maxNativeZoom: 11, maxZoom: 18 }
      ).addTo(layers.radar);
    }
  }

  function showLoopFrame(idx) {
    STATE.frameIdx = idx;
    ensureConusFrame(idx);
    conusFrames.forEach((tl, i) => { if (tl) tl.setOpacity(i === idx ? STATE.radarOpacity : 0); });
    $('frame-slider').value = String(idx);
    $('frame-label').textContent = IEM_LOOP_OFFSETS[idx].label;
  }

  function stopPlayback() {
    STATE.playing = false;
    if (STATE.playTimer) { clearInterval(STATE.playTimer); STATE.playTimer = null; }
    $('btn-play').textContent = '▶';
  }

  function togglePlayback() {
    if (STATE.radarProduct !== 'conus_loop') return;
    if (STATE.playing) return stopPlayback();
    preloadHistoryFrames();
    STATE.playing = true;
    $('btn-play').textContent = '⏸';
    STATE.playTimer = setInterval(() => showLoopFrame((STATE.frameIdx + 1) % IEM_LOOP_OFFSETS.length), 650);
  }

  function syncOverlayVisibility() {
    Object.entries(STATE.overlays).forEach(([key, on]) => {
      const grp = layers[key];
      if (!grp) return;
      if (on && !map.hasLayer(grp)) grp.addTo(map);
      if (!on && map.hasLayer(grp)) map.removeLayer(grp);
    });
  }

  // --- Map Overlays ---
  function warningStyle(cat) {
    if (cat === 'tornado_emergency') return { color: '#ff00cc', weight: 3.5, fillColor: '#ff00cc', fillOpacity: 0.24 };
    if (cat === 'tornado_warning') return { color: '#ff1744', weight: 2.8, fillColor: '#ff1744', fillOpacity: 0.18 };
    if (cat === 'severe_warning') return { color: '#f59e0b', weight: 1.8, fillColor: '#f59e0b', fillOpacity: 0.08 };
    if (cat === 'flash_flood_warning') return { color: '#22c55e', weight: 1.6, fillColor: '#22c55e', fillOpacity: 0.08 };
    return { color: '#38bdf8', weight: 1.2, fillOpacity: 0.04 };
  }

  function renderCoreOnLayer(core, targetLayer, showEtaPills) {
    const col = (core.intensity && core.intensity.color) || '#ef4444';
    const isTor = core.kind === 'tornado_core' || core.tvs === 'TVS';

    if (core.forecast_cone && core.forecast_cone.length > 3) {
      L.polygon(core.forecast_cone, { color: col, weight: 1.2, dashArray: '4,4', fillColor: col, fillOpacity: 0.13, interactive: false }).addTo(targetLayer);
    }
    if (core.forecast_track && core.forecast_track.length) {
      const pts = [[core.lat, core.lon], ...core.forecast_track.map((p) => [p.lat, p.lon])];
      L.polyline(pts, { color: col, weight: isTor ? 2.4 : 1.6, opacity: 0.85, interactive: false }).addTo(targetLayer);
      core.forecast_track.forEach((p) => {
        L.circleMarker([p.lat, p.lon], { radius: 3, color: '#fff', weight: 1, fillColor: col, fillOpacity: 1, interactive: false }).addTo(targetLayer);
        if (showEtaPills && (p.minutes === 15 || p.minutes === 30 || p.minutes === 60)) {
          L.marker([p.lat, p.lon], {
            interactive: false,
            icon: L.divIcon({ className: '', html: `<div class="eta-pill">+${p.minutes}m</div>`, iconSize: [34, 16], iconAnchor: [-4, 8] }),
          }).addTo(targetLayer);
        }
      });
    }
    if (isTor) {
      L.circle([core.lat, core.lon], { radius: (core.core_radius_mi || 2) * 1609.344, color: col, weight: 1.5, fillColor: col, fillOpacity: 0.18, interactive: false }).addTo(targetLayer);
    }

    const popupHtml =
      `<strong>${esc(core.title)}</strong><br/>` +
      `<span style="color:${col};font-weight:800">${esc(core.intensity.label)}</span><br/>` +
      `Basis: ${esc(core.source_basis)}<br/>` +
      `Motion: <b>${esc(core.to_compass)} @ ${core.speed_mph || '?'} mph</b> · Core ±${core.core_radius_mi} mi` +
      (core.beam_height_ft ? `<br/>Radar Beam: ${core.beam_height_ft.toLocaleString()} ft MSL` : '');

    if (isTor) {
      const icon = L.divIcon({ className: '', html: `<div class="tor-marker" style="background:${col}">🌪</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
      L.marker([core.lat, core.lon], { icon, zIndexOffset: 800 })
        .on('click', () => { STATE.selectedCoreId = core.core_id; renderMapOverlays(STATE.snapshot); })
        .bindPopup(popupHtml).addTo(targetLayer);
    } else {
      L.circleMarker([core.lat, core.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: col, fillOpacity: 0.9 })
        .on('click', () => { STATE.selectedCoreId = core.core_id; renderMapOverlays(STATE.snapshot); })
        .bindPopup(popupHtml).addTo(targetLayer);
    }
  }

  function tempBandClass(t) {
    if (t <= 32) return 't-frz';
    if (t <= 45) return 't-cold';
    if (t <= 60) return 't-cool';
    if (t <= 74) return 't-mild';
    if (t <= 86) return 't-warm';
    return 't-hot';
  }

  function distAndDirMi(lat1, lon1, lat2, lon2) {
    const R = 3958.7613;
    const toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    const dist = Math.round(2 * R * Math.asin(Math.sqrt(a)));
    const y = Math.sin(dLon) * Math.cos(toRad(lat2));
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
    const brg = ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return { dist, dir: dirs[Math.round(brg / 45) % 8] };
  }

  function renderTemperatureLayer(data) {
    layers.temps.clearLayers();
    if (!data || !STATE.overlays.temps) return;

    const placedPts = [];
    const zoom = map.getZoom();
    const minPx = zoom <= 5 ? 108 : (zoom <= 7 ? 94 : 84);
    const bounds = map.getBounds().pad(0.15);

    const locs = data.locations || [];
    const homeLoc = locs.find((l) => l.id === STATE.selectedLocId) || locs[0];
    const homeWx = homeLoc ? (data.local_weather || {})[homeLoc.id] : null;
    const homeTempF = homeWx && homeWx.current && homeWx.current.temp_f != null ? homeWx.current.temp_f : null;

    function canPlace(lat, lon) {
      const pt = map.latLngToContainerPoint([lat, lon]);
      for (const p of placedPts) {
        if (Math.hypot(pt.x - p.x, pt.y - p.y) < minPx) return false;
      }
      placedPts.push(pt);
      return true;
    }

    function fmtSnowPill(depthIn, expIn) {
      const hasDepth = depthIn != null && depthIn >= 0.1;
      const hasExp = expIn != null && expIn >= 0.1;
      if (!hasDepth && !hasExp) return '';
      const parts = [];
      if (hasDepth) parts.push(`${depthIn}"`);
      if (hasExp) parts.push(`+${expIn}"`);
      return `<span class="tp-snow">❄${parts.join(' ')}</span>`;
    }

    function fmtSnowPopup(isSnowing, depthIn, expIn) {
      const lines = [];
      if (isSnowing) lines.push('<br/><span style="color:#38bdf8">❄ <b>Currently Snowing</b></span>');
      if (depthIn != null) lines.push(`<br/>Snow Depth Now: <b>${depthIn > 0 ? depthIn + ' in' : '0 in'}</b>`);
      if (expIn != null) lines.push(`<br/>Expected Snow (48h): <b>${expIn > 0 ? expIn + ' in' : '0 in'}</b>`);
      return lines.join('');
    }

    locs.forEach((loc) => {
      const lwx = (data.local_weather || {})[loc.id];
      const cur = lwx && lwx.current;
      let tempF = cur && cur.temp_f != null ? cur.temp_f : null;
      let dewF = cur && cur.dewpoint_f != null ? cur.dewpoint_f : null;
      let wxTxt = cur && cur.text ? cur.text : '';
      let windTxt = cur && cur.wind_mph != null ? `${cur.wind_mph} mph ${cur.wind_dir_compass || ''}` : '';
      let nearestSt = null;
      if (data.surface_obs && data.surface_obs.length) {
        let bestD = 50;
        data.surface_obs.forEach((s) => {
          const dd = distAndDirMi(loc.lat, loc.lon, s.lat, s.lon).dist;
          if (dd < bestD) { bestD = dd; nearestSt = s; }
        });
      }
      if (tempF == null && nearestSt) {
        tempF = nearestSt.temp_f;
        dewF = nearestSt.dewpoint_f;
        wxTxt = nearestSt.wx || '';
        windTxt = nearestSt.wind_mph != null ? `${nearestSt.wind_mph} mph ${nearestSt.wind_dir_compass || ''}` : '';
      }
      if (tempF == null) return;
      const pt = map.latLngToContainerPoint([loc.lat, loc.lon]);
      placedPts.push(pt);
      const shortName = loc.name.replace(/\s*\(.*?\)\s*/g, '').trim() || loc.name;
      const isSnowing = /snow|blizzard/i.test(wxTxt) || Boolean(nearestSt && nearestSt.is_snowing);
      const isWin = isSnowing || /sleet|freezing|ice/i.test(wxTxt);
      const depthIn = nearestSt ? nearestSt.snow_depth_in : null;
      const expIn = nearestSt ? nearestSt.snow_expected_in : null;
      const snowTag = fmtSnowPill(depthIn, expIn);
      const html = `<div class="temp-pill home ${tempBandClass(tempF)}${isSnowing ? ' is-snowing' : ''}"><span class="tp-val">${Math.round(tempF)}°${isWin ? '❄' : ''}</span><span class="tp-city">${esc(shortName)}</span>${snowTag}</div>`;
      L.marker([loc.lat, loc.lon], {
        zIndexOffset: 920,
        icon: L.divIcon({ className: '', html, iconSize: [0, 0], iconAnchor: [0, 26] }),
      }).bindPopup(
        `<strong>${esc(loc.name)}</strong><br/>` +
        `Temp: <b>${tempF}°F</b>` + (dewF != null ? ` · Dewpoint: <b>${dewF}°F</b>` : '') +
        (windTxt ? `<br/>Wind: ${esc(windTxt)}` : '') +
        (wxTxt ? `<br/>Conditions: ${esc(wxTxt)}` : '') +
        fmtSnowPopup(isSnowing, depthIn, expIn)
      ).addTo(layers.temps);
    });

    const candidates = (data.surface_obs || [])
      .filter((s) => bounds.contains([s.lat, s.lon]))
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        if (!homeLoc) return 0;
        return distAndDirMi(homeLoc.lat, homeLoc.lon, a.lat, a.lon).dist - distAndDirMi(homeLoc.lat, homeLoc.lon, b.lat, b.lon).dist;
      });

    candidates.forEach((s) => {
      if (!canPlace(s.lat, s.lon)) return;
      const isSnowing = Boolean(s.is_snowing);
      const badge = s.is_thunder ? '⚡' : ((isSnowing || s.is_wintry) ? '❄' : '');
      const showCity = zoom >= 5;
      const snowTag = fmtSnowPill(s.snow_depth_in, s.snow_expected_in);
      const html = `<div class="temp-pill ${tempBandClass(s.temp_f)}${isSnowing ? ' is-snowing' : ''}"><span class="tp-val">${Math.round(s.temp_f)}°${badge}</span>${showCity ? `<span class="tp-city">${esc(s.city)}</span>` : ''}${snowTag}</div>`;
      let relLine = '';
      if (homeLoc) {
        const rel = distAndDirMi(homeLoc.lat, homeLoc.lon, s.lat, s.lon);
        const delta = homeTempF != null ? Math.round(s.temp_f - homeTempF) : null;
        const deltaStr = delta != null ? ` · <b>${delta >= 0 ? '+' : ''}${delta}°F</b> vs Home` : '';
        relLine = `<br/>${rel.dist} mi ${rel.dir} of Home${deltaStr}`;
      }
      const popup =
        `<strong>${esc(s.city)}${s.state ? ', ' + esc(s.state) : ''}</strong> <span style="color:#94a3b8">(${esc(s.id)})</span><br/>` +
        `Temp: <b>${s.temp_f}°F</b>` + (s.dewpoint_f != null ? ` · Dewpoint: <b>${s.dewpoint_f}°F</b>` : '') +
        (s.wind_mph != null ? `<br/>Wind: ${s.wind_mph}${s.gust_mph ? 'G' + s.gust_mph : ''} mph ${esc(s.wind_dir_compass)}` : '') +
        (s.wx ? `<br/>Weather: <b>${esc(s.wx)}</b>` : '') +
        fmtSnowPopup(isSnowing, s.snow_depth_in, s.snow_expected_in) +
        relLine;

      L.marker([s.lat, s.lon], {
        zIndexOffset: 760,
        icon: L.divIcon({ className: '', html, iconSize: [0, 0], iconAnchor: [0, 0] }),
      }).bindPopup(popup).addTo(layers.temps);
    });
  }

  function renderMapOverlays(data) {
    if (!data) return;

    layers.locations.clearLayers();
    layers.rings.clearLayers();
    (data.locations || []).forEach((loc) => {
      const isSel = loc.id === STATE.selectedLocId;
      const icon = L.divIcon({ className: '', html: `<div class="rv-marker" style="background:${isSel ? '#10b981' : '#38bdf8'}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
      L.marker([loc.lat, loc.lon], { icon, zIndexOffset: 900 })
        .bindPopup(`<strong>${esc(loc.name)}</strong><br/>Shelter: ${esc(loc.shelter_type.toUpperCase())} · Radar: ${esc(loc.primary_radar)}`)
        .addTo(layers.locations);
      if (isSel) {
        [5, 15, 30, 60].forEach((mi) => {
          L.circle([loc.lat, loc.lon], { radius: mi * 1609.344, color: mi <= 15 ? 'rgba(245,158,11,0.55)' : 'rgba(148,163,184,0.28)', weight: 1.1, dashArray: '4,6', fill: false, interactive: false }).addTo(layers.rings);
        });
      }
    });

    layers.warnings.clearLayers();
    (data.alerts || []).forEach((al) => {
      if (!al.geometry || !['tornado_emergency', 'tornado_warning', 'severe_warning', 'flash_flood_warning'].includes(al.category)) return;
      const tags = [
        al.tornado_detection ? `Tornado: <b>${esc(al.tornado_detection)}</b>` : '',
        al.tornado_damage_threat ? `Threat: <b style="color:#ff00cc">${esc(al.tornado_damage_threat)}</b>` : '',
        al.max_wind_mph ? `Wind: <b>${al.max_wind_mph} mph</b>` : '',
        al.max_hail_in ? `Hail: <b>${al.max_hail_in}"</b>` : '',
      ].filter(Boolean).join(' · ');
      L.geoJSON(al.geometry, { style: () => warningStyle(al.category) })
        .bindPopup(`<strong>${esc(al.event)}</strong><br/>${esc(al.area_desc)}<br/>${tags}`)
        .addTo(layers.warnings);
    });

    layers.tornadoes.clearLayers();
    layers.severeCores.clearLayers();
    (data.likely_cores || []).forEach((core) => {
      const isTor = core.kind === 'tornado_core' || core.tvs === 'TVS';
      const showEtas = core.core_id === STATE.selectedCoreId || (isTor && map.getZoom() >= 8);
      if (isTor) renderCoreOnLayer(core, layers.tornadoes, showEtas);
      else renderCoreOnLayer(core, layers.severeCores, core.core_id === STATE.selectedCoreId);
    });

    layers.cells.clearLayers();
    (data.cells || []).forEach((c) => {
      const col = c.has_tvs ? '#ff00cc' : c.meso_rank >= 5 ? '#ef4444' : c.meso_rank >= 3 ? '#f59e0b' : '#38bdf8';
      L.circleMarker([c.lat, c.lon], { radius: c.has_tvs ? 7 : 4.5, color: '#fff', weight: 1, fillColor: col, fillOpacity: 0.85 })
        .bindPopup(`<strong>Cell ${esc(c.cell_key)}</strong><br/>TVS: ${esc(c.tvs)} · Meso: ${esc(c.meso)} · ${c.max_dbz} dBZ · Hail ${c.hail_in}"<br/>Moving ${esc(c.to_compass)} @ ${c.speed_mph} mph · Beam ${c.beam_height_ft.toLocaleString()} ft`)
        .addTo(layers.cells);
    });

    layers.watches.clearLayers();
    (data.spc_watches || []).forEach((w) => {
      if (!w.geometry) return;
      const col = w.type === 'TOR' ? '#fb7185' : '#fbbf24';
      L.geoJSON(w.geometry, { style: () => ({ color: col, weight: 1.8, dashArray: '6,5', fillColor: col, fillOpacity: 0.05 }) }).bindPopup(`<strong>${esc(w.label)}</strong>`).addTo(layers.watches);
    });
    (data.spc_mcds || []).forEach((m) => {
      if (!m.geometry) return;
      L.geoJSON(m.geometry, { style: () => ({ color: '#a855f7', weight: 1.5, dashArray: '4,4', fillOpacity: 0.04 }) }).bindPopup(`<strong>SPC MD #${esc(m.number)}</strong><br/>${esc(m.concerning)}`).addTo(layers.watches);
    });

    layers.outlookTorn.clearLayers();
    ((data.spc_outlooks || {}).torn || []).forEach((f) => {
      if (!f.geometry) return;
      L.geoJSON(f.geometry, { style: () => ({ color: f.is_significant ? '#fff' : (f.stroke || '#f43f5e'), weight: 1.6, dashArray: f.is_significant ? '4,4' : null, fillColor: f.fill || '#f43f5e', fillOpacity: 0.14 }) })
        .bindPopup(`<strong>SPC Day 1 Tornado Risk:</strong> ${esc(f.label2 || f.label)}`).addTo(layers.outlookTorn);
    });

    layers.lsr.clearLayers();
    (data.lsr_reports || []).forEach((r) => {
      const col = r.category === 'tornado' ? '#ff00cc' : r.category === 'hail' ? '#38bdf8' : '#f59e0b';
      L.circleMarker([r.lat, r.lon], { radius: r.category === 'tornado' ? 7 : 4.5, color: '#fff', weight: 1.2, fillColor: col, fillOpacity: 0.9 })
        .bindPopup(`<strong>${esc(r.type_name)}</strong> (${r.age_min != null ? Math.round(r.age_min) + 'm ago' : ''})<br/>${esc(r.city)}, ${esc(r.state)}<br/>${esc(r.remark)}`).addTo(layers.lsr);
    });

    layers.radars.clearLayers();
    (data.regional_radars || []).forEach((r) => {
      L.marker([r.lat, r.lon], { icon: L.divIcon({ className: '', html: `<div class="radar-chip">${esc(r.id)}</div>`, iconSize: [38, 16], iconAnchor: [19, 8] }) })
        .bindPopup(`<strong>${esc(r.id)} — ${esc(r.name)}</strong><br/><button onclick="window._switchRadar('${esc(r.id)}')" style="margin-top:6px;padding:5px 9px;background:#38bdf8;color:#000;border:none;border-radius:7px;font-weight:800;cursor:pointer">View Velocity Here</button>`).addTo(layers.radars);
    });

    renderTemperatureLayer(data);
    syncOverlayVisibility();
  }

  // --- Recompute & Render UI ---
  function recomputeAndRender() {
    const locs = SE.Store.getLocations();
    const settings = SE.Store.getSettings();
    const alerts = STATE.drillPayload ? STATE.drillPayload.alerts : STATE.raw.alerts;
    const rawCells = STATE.drillPayload ? STATE.drillPayload.raw_cells : STATE.raw.raw_cells;
    const lsrs = STATE.drillPayload ? STATE.drillPayload.lsr_reports : STATE.raw.lsr_reports;
    const watches = STATE.drillPayload ? STATE.drillPayload.spc_watches : STATE.raw.spc_watches;

    const fused = SE.fuseStormTracks(alerts, rawCells, lsrs);
    const assessments = locs.map((loc) => SE.evaluateLocation(loc, alerts, fused.likely_cores, fused.cells, watches, STATE.raw.spc_mcds, STATE.raw.spc_outlooks, lsrs));
    const prim = locs.find((l) => l.id === STATE.selectedLocId) || locs.find((l) => l.is_primary) || locs[0];
    const centerLat = prim ? prim.lat : 37.5;
    const centerLon = prim ? prim.lon : -95.5;

    const degradedFeeds = ['nws_alerts', 'nexrad_cells'].filter((k) => STATE.feeds[k].tried && !STATE.feeds[k].ok);
    const snap = {
      locations: locs,
      settings,
      assessments,
      likely_cores: fused.likely_cores,
      cells: fused.cells,
      alerts,
      spc_watches: watches,
      spc_mcds: STATE.raw.spc_mcds,
      spc_outlooks: STATE.raw.spc_outlooks,
      lsr_reports: lsrs,
      local_weather: STATE.raw.local_weather,
      surface_obs: STATE.raw.surface_obs,
      nearest_radars: SE.nearestRadars(centerLat, centerLon, 6),
      regional_radars: SE.REGIONAL_RADARS,
      updated_at: new Date().toISOString(),
      health: {
        degraded: degradedFeeds.length > 0,
        degraded_feeds: degradedFeeds,
        tracked_cells: fused.cells.length,
        active_alerts: alerts.length,
        feeds: STATE.feeds,
      },
    };
    STATE.snapshot = snap;
    renderUI(snap);
  }

  function renderUI(data) {
    const locs = data.locations || [];
    if (!STATE.selectedLocId || !locs.some((l) => l.id === STATE.selectedLocId)) {
      const prim = locs.find((l) => l.is_primary) || locs[0];
      STATE.selectedLocId = prim ? prim.id : null;
      if (prim && !STATE.centeredOnce) {
        STATE.radarSite = prim.primary_radar || 'KSGF';
        map.setView([prim.lat, prim.lon], 8);
        STATE.centeredOnce = true;
      }
    }

    $('center-lbl').textContent = locs.length ? 'Pin' : 'GPS';
    $('location-select').innerHTML = locs.length
      ? locs.map((l) => `<option value="${esc(l.id)}" ${l.id === STATE.selectedLocId ? 'selected' : ''}>${l.shelter_type === 'rv' ? '🚐 ' : '🏠 '}${esc(l.name)}</option>`).join('')
      : '<option value="">No saved location — Add in Locations</option>';

    const radars = [...(data.nearest_radars || [])];
    (data.regional_radars || []).forEach((r) => { if (!radars.some((x) => x.id === r.id)) radars.push(r); });
    $('radar-site').innerHTML = radars.map((r) =>
      `<option value="${esc(r.id)}" ${r.id === STATE.radarSite ? 'selected' : ''}>${esc(r.id)} — ${esc(r.name)}${r.distance_mi != null ? ` (${r.distance_mi} mi)` : ''}</option>`
    ).join('');

    $('drill-pill').classList.toggle('hidden', !STATE.drillScenario);
    if (STATE.drillScenario) $('drill-text').textContent = STATE.drillScenario;

    const h = data.health;
    $('degraded-pill').classList.toggle('hidden', !h.degraded);
    if (h.degraded) $('degraded-text').textContent = h.degraded_feeds.join(', ');

    const updated = new Date(data.updated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('radar-live-meta').textContent = `Updated ${updated} · ${h.tracked_cells} cells · ${h.active_alerts} NWS alerts`;

    const ass = (data.assessments || []).find((a) => a.location_id === STATE.selectedLocId) || (data.assessments || [])[0];
    const wx = (data.local_weather || {})[STATE.selectedLocId];

    if (ass) {
      $('status-pill').className = `glass status-pill tier-${ass.tier}`;
      $('pill-loc').textContent = ass.location_name.replace(/\s*\(.*?\)\s*/g, '').trim() || ass.location_name;
      $('pill-temp').textContent = wx && wx.current && wx.current.temp_f != null ? `${Math.round(wx.current.temp_f)}°F` : '';
      $('pill-sub').textContent = ass.tier === 0
        ? (wx && wx.current && wx.current.text ? `${wx.current.text} · All Clear` : 'All Clear · Live Radar')
        : (ass.primary_eta_min != null ? `ETA ~${Math.round(ass.primary_eta_min)} min · ${ass.status_label}` : ass.status_label);
      $('pill-badge').textContent = ass.tier === 0 ? 'CLEAR' : ass.badge;

      // Urgent floating card for Tier 2-4
      const showUrgent = ass.tier >= 2 && STATE.urgentDismissedTier !== ass.tier;
      $('urgent-card').classList.toggle('hidden', !showUrgent);
      if (showUrgent) {
        $('urgent-card').className = `glass urgent-card tier-${ass.tier}`;
        $('urgent-badge').textContent = ass.badge;
        $('urgent-eta').textContent = ass.primary_eta_min != null ? `ETA ~${Math.round(ass.primary_eta_min)}m` : '';
        $('urgent-title').textContent = ass.status_label;
        $('urgent-advice').textContent = ass.shelter_advice;
      }

      const threatCount = ass.active_threats.length + ass.inside_warning_count;
      $('rail-badge').textContent = String(threatCount);
      $('rail-badge').classList.toggle('hidden', threatCount === 0);

      $('rv-hero').className = `rv-hero tier-${ass.tier}`;
      $('rv-badge').textContent = ass.badge;
      $('rv-profile').textContent = ass.shelter_label;
      $('rv-title').textContent = ass.status_label;
      $('rv-advice').textContent = ass.shelter_advice;
      document.querySelectorAll('.t-seg').forEach((el) => {
        const t = Number(el.dataset.t);
        el.className = `t-seg ${t === ass.tier ? `on-${t}` : ''}`;
      });

      const rWrap = $('reasons-wrap');
      rWrap.classList.toggle('hidden', !ass.reasons.length);
      rWrap.innerHTML = ass.reasons.map((r) => `<div class="row-card" style="border-left-color:${ass.tier >= 3 ? '#ef4444' : '#38bdf8'}"><div class="row-title">${esc(r)}</div></div>`).join('');

      $('filtered-count').textContent = String(ass.suppressed_noise_count || 0);
      $('passing-list').innerHTML = ass.passing_storms.length
        ? ass.passing_storms.map((p) => `<div class="row-card" style="border-left-color:#475569" data-zoom="${p.lat},${p.lon}"><div class="row-top"><span class="row-title">${esc(p.title)}</span><span class="muted-inline">${p.distance_mi} mi ${esc(p.bearing_compass)}</span></div><div class="row-sub">${esc(p.verdict)}</div></div>`).join('')
        : '<div class="empty-msg">Weak rotation &amp; distant storms are automatically quieted.</div>';

      const spc = ass.spc_outlook || {};
      $('spc-card').innerHTML = `<div class="section-lbl" style="margin:0">SPC Outlook for Your Area</div><div class="row-sub" style="margin:0"><b>Categorical:</b> ${esc(spc.categorical || 'General / None')}<br/><b>Tornado Risk:</b> ${esc(spc.tornado || 'None')} ${spc.significant_tornado ? '<b style="color:#ff00cc">[EF2-EF5 HATCHED]</b>' : ''}<br/><b>Active Watches:</b> ${ass.active_watches.length ? esc(ass.active_watches.join(', ')) : 'None'}</div>`;
    } else {
      $('urgent-card').classList.add('hidden');
      $('spc-card').innerHTML = `<div class="section-lbl" style="margin:0">SPC Outlook</div><div class="row-sub" style="margin:0">Save a location in the Locations tab to see your local SPC tornado outlook &amp; watches.</div>`;
    }

    const torRegional = (data.likely_cores || []).filter((c) => c.kind === 'tornado_core' || c.tvs === 'TVS');
    $('threat-count-lbl').textContent = ass && ass.active_threats.length ? `${ass.active_threats.length} approaching` : `${torRegional.length} nationwide tornadoes`;
    if (ass && ass.active_threats.length) {
      $('threats-list').innerHTML = ass.active_threats.map((t) => `<div class="row-card" style="border-left-color:${esc(t.intensity.color)}" data-zoom="${t.lat},${t.lon}" data-core="${esc(t.core_id)}"><div class="row-top"><span class="row-title">${esc(t.title)}</span><span class="row-tag" style="background:${esc(t.intensity.color)};color:#fff">${esc(t.intensity.short)}</span></div><div class="row-verdict">${esc(t.verdict)}</div><div class="row-sub">${t.distance_mi} mi ${esc(t.bearing_compass)} · ${esc(t.to_compass)} @ ${t.speed_mph || '?'} mph · CPA ${t.cpa_mi} mi</div></div>`).join('');
    } else if (torRegional.length) {
      $('threats-list').innerHTML = torRegional.slice(0, 8).map((c) => `<div class="row-card" style="border-left-color:${esc(c.intensity.color)}" data-zoom="${c.lat},${c.lon}" data-core="${esc(c.core_id)}"><div class="row-top"><span class="row-title">${esc(c.title)}</span><span class="row-tag" style="background:${esc(c.intensity.color)};color:#fff">${esc(c.intensity.short)}</span></div><div class="row-sub">${esc(c.source_basis)} · Moving ${esc(c.to_compass)} @ ${c.speed_mph || '?'} mph<br/>${esc(c.area_desc || '')}</div></div>`).join('');
    } else {
      $('threats-list').innerHTML = '<div class="empty-msg">No active tornado cores tracked right now.</div>';
    }

    const okCnt = Object.values(STATE.feeds).filter((x) => x.ok).length;
    $('feed-footer').textContent = `Direct NOAA/IEM feeds ${okCnt}/${Object.keys(STATE.feeds).length} healthy · Updated ${updated}`;

    const prio = (data.alerts || []).filter((a) => a.is_severe_priority);
    $('nws-count').textContent = String(prio.length);
    $('nws-list').innerHTML = prio.length
      ? prio.slice(0, 30).map((a) => {
          const z = a.motion ? `${a.motion.lat},${a.motion.lon}` : (a.centroid ? `${a.centroid.lat},${a.centroid.lon}` : '');
          const col = a.category.includes('tornado') ? '#ef4444' : a.category === 'severe_warning' ? '#f59e0b' : '#38bdf8';
          return `<div class="row-card" style="border-left-color:${col}" ${z ? `data-zoom="${z}"` : ''}><div class="row-top"><span class="row-title">${esc(a.event)}</span><span class="muted-inline">${esc(a.tornado_damage_threat || a.tornado_detection || '')}</span></div><div class="row-sub">${esc(a.area_desc)}</div></div>`;
        }).join('')
      : '<div class="empty-msg">No active severe warnings.</div>';

    const lsrs = data.lsr_reports || [];
    $('lsr-count').textContent = String(lsrs.length);
    $('lsr-list').innerHTML = lsrs.length
      ? lsrs.slice(0, 25).map((r) => `<div class="row-card" style="border-left-color:${r.category === 'tornado' ? '#ff00cc' : '#38bdf8'}" data-zoom="${r.lat},${r.lon}"><div class="row-top"><span class="row-title">${esc(r.type_name)}${r.magnitude ? ` (${esc(r.magnitude)} ${esc(r.unit)})` : ''}</span><span class="muted-inline">${r.age_min != null ? Math.round(r.age_min) + 'm ago' : ''}</span></div><div class="row-sub">${esc(r.city)}, ${esc(r.state)} · ${esc(r.remark || r.source)}</div></div>`).join('')
      : '<div class="empty-msg">No recent spotter reports.</div>';

    if (wx && wx.current) {
      const c = wx.current;
      $('wx-station').textContent = `${c.station_id} · ${wx.city}, ${wx.state}`;
      $('wx-grid').innerHTML = `<div class="wx-box"><div class="wx-k">Temp</div><div class="wx-v">${c.temp_f ?? '—'}°F</div></div><div class="wx-box"><div class="wx-k">Dewpoint</div><div class="wx-v">${c.dewpoint_f ?? '—'}°F</div></div><div class="wx-box"><div class="wx-k">Wind</div><div class="wx-v">${c.wind_mph ?? 0}${c.gust_mph ? '/' + c.gust_mph : ''} mph ${esc(c.wind_dir_compass)}</div></div><div class="wx-box"><div class="wx-k">Pressure</div><div class="wx-v">${c.pressure_inhg ?? '—'} inHg</div></div>`;
    } else {
      $('wx-grid').innerHTML = '<div class="empty-msg" style="grid-column:1/-1">Save a location to load live NWS station conditions.</div>';
    }
    $('wx-forecast').innerHTML = (wx && wx.forecast_periods || []).map((p) => `<div class="row-card" style="border-left-color:#38bdf8"><div class="row-top"><span class="row-title">${esc(p.name)}</span><strong>${p.temp}°${esc(p.unit)}</strong></div><div class="row-sub">${esc(p.short)} · ${esc(p.wind)}</div></div>`).join('') || '<div class="empty-msg">No local forecast loaded yet.</div>';

    $('radar-list').innerHTML = (data.nearest_radars || []).map((r) => `<div class="row-card" style="border-left-color:#38bdf8" onclick="window._switchRadar('${esc(r.id)}')"><div class="row-top"><span class="row-title">${esc(r.id)} — ${esc(r.name)}</span><span class="muted-inline">${r.distance_mi} mi</span></div><div class="row-sub">0.5° Beam: <b>${r.beam_height_ft.toLocaleString()} ft MSL</b> · Tap for Velocity</div></div>`).join('');

    $('locations-list').innerHTML = locs.map((l) => `<div class="row-card" style="border-left-color:${l.is_primary ? '#10b981' : '#38bdf8'}"><div class="row-top"><span class="row-title">${esc(l.name)}</span><div style="display:flex;gap:5px"><button class="chip-btn" onclick="window._editLoc('${esc(l.id)}')">Edit</button><button class="del-btn" onclick="window._delLoc('${esc(l.id)}')">✕</button></div></div><div class="row-sub">${esc(l.shelter_type.toUpperCase())} · ${esc(l.primary_radar)} · ${l.lat.toFixed(4)}, ${l.lon.toFixed(4)}</div></div>`).join('') || '<div class="empty-msg">No saved locations yet — tap Use GPS or search a ZIP below.</div>';

    $('set-coverage').value = data.settings.coverage_mode || 'us';
    $('set-quiet-broad').checked = Boolean(data.settings.quiet_broad_rotation ?? true);

    document.querySelectorAll('[data-zoom]').forEach((el) => {
      el.addEventListener('click', () => {
        const [lat, lon] = el.dataset.zoom.split(',').map(Number);
        if (el.dataset.core) STATE.selectedCoreId = el.dataset.core;
        if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
          map.setView([lat, lon], 9, { animate: true });
          renderMapOverlays(STATE.snapshot);
          if (window.innerWidth <= 768) closeAllSheets();
        }
      });
    });

    renderMapOverlays(data);
  }

  // --- Direct Live Polling (Progressive: Warnings & Storm Cells appear immediately!) ---
  async function refreshAllFeeds() {
    const locs = SE.Store.getLocations();
    const settings = SE.Store.getSettings();
    const prim = locs.find((l) => l.is_primary) || locs[0];
    const maxDist = settings.coverage_mode === 'regional' && prim ? 400 : 0;
    const clat = prim ? prim.lat : null, clon = prim ? prim.lon : null;

    const run = async (key, fn, onOk, immediate = false) => {
      STATE.feeds[key].tried = true;
      try {
        const res = await fn();
        onOk(res);
        STATE.feeds[key].ok = true;
        if (immediate) recomputeAndRender();
      } catch {
        STATE.feeds[key].ok = false;
      }
    };

    await Promise.all([
      run('nws_alerts', () => SE.fetchNwsAlerts(), (r) => { STATE.raw.alerts = r; }, true),
      run('nexrad_cells', () => SE.fetchNexradCells(clat, clon, maxDist), (r) => { STATE.raw.raw_cells = r; }, true),
      run('lsr_reports', () => SE.fetchLsrReports(clat, clon, maxDist), (r) => { STATE.raw.lsr_reports = r; }),
      run('spc_watches', () => SE.fetchSpcWatches(), (r) => { STATE.raw.spc_watches = r; }),
      run('spc_mcds', () => SE.fetchSpcMcds(), (r) => { STATE.raw.spc_mcds = r; }),
      run('spc_outlooks', () => SE.fetchSpcOutlooks(), (r) => { STATE.raw.spc_outlooks = r; }),
      run('surface_obs', () => SE.fetchSurfaceObservations(), (r) => { STATE.raw.surface_obs = r; }, true),
    ]);

    for (const loc of locs.slice(0, 3)) {
      try { STATE.raw.local_weather[loc.id] = await SE.fetchLocalWeather(loc.lat, loc.lon); } catch { /* ignore */ }
    }
    recomputeAndRender();
  }

  // --- Global Callbacks ---
  window._switchRadar = (rid) => {
    STATE.radarSite = rid;
    STATE.radarProduct = 'site_bvel';
    $('radar-site').value = rid;
    document.querySelectorAll('#radar-chips .choice-chip').forEach((b) => b.classList.toggle('active', b.dataset.prod === 'site_bvel'));
    rebuildRadarLayer();
    showToast(`${rid} Base Velocity`, 'Switched to single-site Doppler velocity (look for bright red/green couplets).', 1);
  };

  window._editLoc = (id) => {
    const loc = SE.Store.getLocations().find((l) => l.id === id);
    if (!loc) return;
    $('loc-id').value = loc.id;
    $('loc-name').value = loc.name;
    $('loc-lat').value = loc.lat;
    $('loc-lon').value = loc.lon;
    $('loc-shelter').value = loc.shelter_type;
    $('loc-radar').value = loc.primary_radar || '';
    $('loc-primary').checked = Boolean(loc.is_primary);
  };

  window._delLoc = (id) => {
    SE.Store.deleteLocation(id);
    recomputeAndRender();
  };

  // --- Event Wiring ---
  $('status-pill').addEventListener('click', () => openSheet('info-sheet'));
  $('btn-layers').addEventListener('click', () => openSheet('layers-sheet'));
  $('btn-panel').addEventListener('click', () => openSheet('info-sheet'));
  $('backdrop').addEventListener('click', closeAllSheets);
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeAllSheets));
  $('btn-dismiss-urgent').addEventListener('click', () => {
    const ass = (STATE.snapshot?.assessments || []).find((a) => a.location_id === STATE.selectedLocId);
    if (ass) STATE.urgentDismissedTier = ass.tier;
    $('urgent-card').classList.add('hidden');
  });

  function getBrowserPos(opts) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('Geolocation unsupported'));
      navigator.geolocation.getCurrentPosition(resolve, reject, opts);
    });
  }

  /**
   * Ask the OS / Browser directly via navigator.geolocation (the only sanctioned web API
   * that queries Windows Location Services / macOS CoreLocation / Android GPS).
   * Tries high-accuracy first, then standard OS location; never falls back to third-party IP APIs.
   */
  async function smartLocate(autoSaveIfEmpty = false, silent = false) {
    let pos = null;
    try {
      pos = await getBrowserPos({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    } catch {
      try {
        pos = await getBrowserPos({ enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
      } catch (err) {
        if (!silent) showToast('Location Unavailable', `${err.message}. Use ZIP/city search or Pick on Map in Locations.`, 2);
        return;
      }
    }

    const lat = Number(pos.coords.latitude.toFixed(5));
    const lon = Number(pos.coords.longitude.toFixed(5));
    const accuracyM = pos.coords.accuracy;

    await SE.loadRadarSites();
    const nr = SE.nearestRadars(lat, lon, 1)[0];
    let niceName = '';
    try {
      const wx = await SE.fetchLocalWeather(lat, lon);
      if (wx && wx.city) niceName = `${wx.city}${wx.state ? ', ' + wx.state : ''}`;
    } catch { /* ignore */ }
    niceName = niceName || 'My Location';

    if (autoSaveIfEmpty && SE.Store.getLocations().length === 0) {
      const saved = SE.Store.upsertLocation({
        name: niceName,
        lat,
        lon,
        shelter_type: 'rv',
        primary_radar: nr ? nr.id : 'KSGF',
        is_primary: true,
      });
      STATE.selectedLocId = saved.id;
      STATE.radarSite = saved.primary_radar;
      STATE.centeredOnce = true;
      map.setView([lat, lon], 9, { animate: true });
      rebuildRadarLayer();
      refreshAllFeeds();
      const accLabel = accuracyM != null ? ` (±${accuracyM >= 1000 ? (accuracyM / 1000).toFixed(1) + ' km' : Math.round(accuracyM) + ' m'})` : '';
      showToast(`${niceName} (${saved.primary_radar})`, `Located via browser/OS${accLabel}.`, 1);
    } else {
      $('loc-lat').value = lat;
      $('loc-lon').value = lon;
      $('loc-name').value = niceName;
      if (nr) $('loc-radar').value = nr.id;
      map.setView([lat, lon], 10, { animate: true });
      showToast('Location Filled', `${niceName}. Tap Save Location to save.`, 1);
    }
  }

  $('btn-center').addEventListener('click', () => {
    const loc = SE.Store.getLocations().find((l) => l.id === STATE.selectedLocId);
    if (loc) map.setView([loc.lat, loc.lon], 9, { animate: true });
    else smartLocate(true, false);
  });

  $('btn-gps').addEventListener('click', () => smartLocate(false, false));

  $('btn-sync').addEventListener('click', () => {
    rebuildRadarLayer();
    refreshAllFeeds();
    showToast('Refreshing', 'Syncing live NOAA/NWS & NEXRAD data...', 1);
  });

  document.querySelectorAll('#radar-chips .choice-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#radar-chips .choice-chip').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.radarProduct = btn.dataset.prod;
      rebuildRadarLayer();
    });
  });

  $('radar-site').addEventListener('change', (e) => { STATE.radarSite = e.target.value; rebuildRadarLayer(); });

  document.querySelectorAll('#basemap-chips .choice-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#basemap-chips .choice-chip').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setBasemap(btn.dataset.map);
    });
  });

  document.querySelectorAll('.ov-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.ov;
      STATE.overlays[k] = !STATE.overlays[k];
      btn.classList.toggle('active', STATE.overlays[k]);
      syncOverlayVisibility();
    });
  });

  $('radar-opacity').addEventListener('input', (e) => {
    STATE.radarOpacity = parseFloat(e.target.value);
    $('opacity-val').textContent = `${Math.round(STATE.radarOpacity * 100)}%`;
    if (STATE.radarProduct === 'conus_loop') showLoopFrame(STATE.frameIdx);
    else if (activeSingleLayer) activeSingleLayer.setOpacity(STATE.radarOpacity);
  });

  $('btn-play').addEventListener('click', togglePlayback);
  $('frame-slider').addEventListener('input', (e) => { stopPlayback(); showLoopFrame(parseInt(e.target.value, 10)); });

  document.querySelectorAll('.seg-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-tab').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-view').forEach((v) => v.classList.remove('active'));
      btn.classList.add('active');
      $(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  $('location-select').addEventListener('change', (e) => {
    STATE.selectedLocId = e.target.value;
    const loc = SE.Store.getLocations().find((l) => l.id === STATE.selectedLocId);
    if (loc) {
      STATE.radarSite = loc.primary_radar || STATE.radarSite;
      map.setView([loc.lat, loc.lon], 8, { animate: true });
      rebuildRadarLayer();
    }
    recomputeAndRender();
  });

  $('btn-geo-search').addEventListener('click', async () => {
    const q = $('geo-query').value.trim();
    if (q.length < 2) return;
    $('geo-results').innerHTML = '<div class="empty-msg">Searching...</div>';
    try {
      const hits = await SE.searchGeocode(q);
      $('geo-results').innerHTML = hits.map((h) => `<div class="row-card geo-hit" data-lat="${h.lat}" data-lon="${h.lon}" data-rad="${esc(h.primary_radar)}" data-name="${esc(h.display_name.split(',')[0])}"><div class="row-title">${esc(h.display_name)}</div><div class="row-sub">Nearest Radar: ${esc(h.primary_radar)}</div></div>`).join('') || '<div class="empty-msg">No US matches found.</div>';
      document.querySelectorAll('.geo-hit').forEach((el) => el.addEventListener('click', () => {
        $('loc-name').value = el.dataset.name;
        $('loc-lat').value = el.dataset.lat;
        $('loc-lon').value = el.dataset.lon;
        $('loc-radar').value = el.dataset.rad;
        $('geo-results').innerHTML = '';
        map.setView([parseFloat(el.dataset.lat), parseFloat(el.dataset.lon)], 10);
      }));
    } catch {
      $('geo-results').innerHTML = '<div class="empty-msg">Geocoder unavailable right now.</div>';
    }
  });

  $('btn-pick-map').addEventListener('click', () => {
    STATE.pickMapMode = true;
    closeAllSheets();
    showToast('Pick on Map', 'Tap anywhere on the map to fill coordinates.', 1);
  });

  map.on('click', (e) => {
    if (!STATE.pickMapMode) return;
    STATE.pickMapMode = false;
    $('loc-lat').value = e.latlng.lat.toFixed(5);
    $('loc-lon').value = e.latlng.lng.toFixed(5);
    const nr = SE.nearestRadars(e.latlng.lat, e.latlng.lng, 1)[0];
    if (nr) $('loc-radar').value = nr.id;
    openSheet('info-sheet');
    document.querySelector('.seg-tab[data-tab="setup"]').click();
  });

  $('location-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const saved = SE.Store.upsertLocation({
      id: $('loc-id').value || undefined,
      name: $('loc-name').value.trim(),
      lat: parseFloat($('loc-lat').value),
      lon: parseFloat($('loc-lon').value),
      shelter_type: $('loc-shelter').value,
      primary_radar: $('loc-radar').value.trim().toUpperCase(),
      is_primary: $('loc-primary').checked,
    });
    STATE.selectedLocId = saved.id;
    STATE.radarSite = saved.primary_radar;
    $('loc-id').value = '';
    $('location-form').reset();
    map.setView([saved.lat, saved.lon], 9, { animate: true });
    rebuildRadarLayer();
    refreshAllFeeds();
    showToast('Location Saved', `${saved.name} (${saved.primary_radar} radar)`, 1);
  });

  $('settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    SE.Store.saveSettings({
      coverage_mode: $('set-coverage').value,
      quiet_broad_rotation: $('set-quiet-broad').checked,
    });
    refreshAllFeeds();
    showToast('Coverage Saved', 'Live feeds updated.', 1);
  });

  function setDrill(scenario) {
    if (!scenario || scenario === 'clear') {
      STATE.drillScenario = null;
      STATE.drillPayload = null;
      STATE.urgentDismissedTier = -1;
      recomputeAndRender();
      return showToast('Live Mode', 'Returned to live NOAA/NEXRAD data.', 1);
    }
    const locs = SE.Store.getLocations();
    const prim = locs.find((l) => l.id === STATE.selectedLocId) || locs[0];
    const lat = prim ? prim.lat : map.getCenter().lat;
    const lon = prim ? prim.lon : map.getCenter().lng;
    STATE.drillScenario = scenario;
    STATE.drillPayload = SE.buildDrill(scenario, lat, lon);
    STATE.urgentDismissedTier = -1;
    recomputeAndRender();
    map.setView([lat, lon], 8, { animate: true });
    showToast('Drill Active', `Simulated scenario: ${scenario}`, 3);
  }

  document.querySelectorAll('[data-drill]').forEach((b) => b.addEventListener('click', () => setDrill(b.dataset.drill)));
  $('btn-exit-drill').addEventListener('click', () => setDrill('clear'));

  // Re-declutter Location Outlook pills when panning/zooming
  map.on('moveend zoomend', () => {
    if (STATE.snapshot && STATE.overlays.temps) renderTemperatureLayer(STATE.snapshot);
  });

  // --- Bootstrap ---
  setBasemap('esri_sat');
  rebuildRadarLayer();
  SE.loadRadarSites().then(() => {
    recomputeAndRender();
    if (SE.Store.getLocations().length === 0) {
      smartLocate(true, true);
    }
  });
  refreshAllFeeds();
  setInterval(refreshAllFeeds, 60000);
  setInterval(() => { if (STATE.radarProduct === 'conus_loop') rebuildRadarLayer(); }, 180000);
})();
