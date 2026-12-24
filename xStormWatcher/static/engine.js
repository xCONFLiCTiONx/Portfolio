/* xStormWatcher — 100% Client-Side NOAA / NEXRAD / SPC Storm Intelligence Engine (Zero API Keys) */
(() => {
  'use strict';

  const EARTH_RADIUS_MI = 3958.7613;
  const EARTH_RADIUS_KM = 6371.0088;
  const KNOTS_TO_MPH = 1.15077945;
  const COMPASS_16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

  const REGIONAL_RADARS = [
    { id: 'KSGF', iem: 'SGF', name: 'Springfield, MO', lat: 37.235, lon: -93.400, elev_ft: 1278 },
    { id: 'KLZK', iem: 'LZK', name: 'Little Rock, AR', lat: 34.836, lon: -92.262, elev_ft: 568 },
    { id: 'KSRX', iem: 'SRX', name: 'Fort Smith / Western AR', lat: 35.290, lon: -94.362, elev_ft: 640 },
    { id: 'KNQA', iem: 'NQA', name: 'Memphis / Millington, TN', lat: 35.345, lon: -89.873, elev_ft: 282 },
    { id: 'KINX', iem: 'INX', name: 'Tulsa, OK', lat: 36.175, lon: -95.564, elev_ft: 668 },
    { id: 'KLSX', iem: 'LSX', name: 'St. Louis, MO', lat: 38.699, lon: -90.683, elev_ft: 608 },
    { id: 'KPAH', iem: 'PAH', name: 'Paducah, KY', lat: 37.068, lon: -88.772, elev_ft: 392 },
    { id: 'KEAX', iem: 'EAX', name: 'Kansas City / Pleasant Hill, MO', lat: 38.810, lon: -94.264, elev_ft: 995 },
    { id: 'KSHV', iem: 'SHV', name: 'Shreveport, LA', lat: 32.451, lon: -93.841, elev_ft: 273 },
    { id: 'KTLX', iem: 'TLX', name: 'Oklahoma City / Norman, OK', lat: 35.333, lon: -97.278, elev_ft: 1213 },
    { id: 'KICT', iem: 'ICT', name: 'Wichita, KS', lat: 37.655, lon: -97.443, elev_ft: 1335 },
    { id: 'KGWX', iem: 'GWX', name: 'Columbus AFB, MS', lat: 33.897, lon: -88.329, elev_ft: 476 },
    { id: 'KJAN', iem: 'JAN', name: 'Jackson, MS', lat: 32.318, lon: -90.080, elev_ft: 300 },
    { id: 'KFWS', iem: 'FWS', name: 'Dallas / Fort Worth, TX', lat: 32.573, lon: -97.303, elev_ft: 683 },
    { id: 'KOHX', iem: 'OHX', name: 'Nashville, TN', lat: 36.247, lon: -86.563, elev_ft: 579 },
    { id: 'KHTX', iem: 'HTX', name: 'Huntsville, AL', lat: 34.931, lon: -86.084, elev_ft: 1760 },
  ];

  const SHELTER_PROFILES = {
    rv: { label: 'RV / Mobile Home', wind_threshold_mph: 58 },
    house: { label: 'Standard Site-Built House', wind_threshold_mph: 75 },
    sturdy_brick: { label: 'Reinforced Brick / Concrete', wind_threshold_mph: 85 },
    underground: { label: 'Underground Shelter / Safe Room', wind_threshold_mph: 150 },
  };

  const TIER_META = {
    0: { name: 'ALL CLEAR', badge: 'ALL CLEAR', color: '#10b981', bg: '#064e3b' },
    1: { name: 'MONITOR / HEADS UP', badge: 'HEADS UP', color: '#38bdf8', bg: '#0c4a6e' },
    2: { name: 'LEAVE RV -> STURDY BUILDING', badge: 'PREPARE / MOVE', color: '#f59e0b', bg: '#78350f' },
    3: { name: 'TAKE SHELTER NOW', badge: 'SHELTER NOW', color: '#ef4444', bg: '#7f1d1d' },
    4: { name: 'VIOLENT TORNADO — UPGRADE SHELTER', badge: 'EXTREME / EF3-EF5 RISK', color: '#f43f5e', bg: '#4c0519' },
  };

  const rad = (d) => (d * Math.PI) / 180;
  const deg = (r) => (r * 180) / Math.PI;
  const roundTo = (v, n) => { const f = Math.pow(10, n); return Math.round(v * f) / f; };

  function degToCompass(d) {
    if (d == null || Number.isNaN(d)) return '—';
    const norm = ((d % 360) + 360) % 360;
    return COMPASS_16[Math.floor((norm + 11.25) / 22.5) % 16];
  }

  function haversineMi(lat1, lon1, lat2, lon2) {
    const rlat1 = rad(lat1), rlat2 = rad(lat2);
    const dlat = rad(lat2 - lat1), dlon = rad(lon2 - lon1);
    const a = Math.sin(dlat / 2) ** 2 + Math.cos(rlat1) * Math.cos(rlat2) * Math.sin(dlon / 2) ** 2;
    return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(Math.max(0, a))));
  }

  function initialBearingDeg(lat1, lon1, lat2, lon2) {
    const rlat1 = rad(lat1), rlat2 = rad(lat2), dlon = rad(lon2 - lon1);
    const y = Math.sin(dlon) * Math.cos(rlat2);
    const x = Math.cos(rlat1) * Math.sin(rlat2) - Math.sin(rlat1) * Math.cos(rlat2) * Math.cos(dlon);
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }

  function destinationPoint(lat, lon, bearingDeg, distanceMi) {
    if (!distanceMi) return [lat, lon];
    const ang = distanceMi / EARTH_RADIUS_MI;
    const brng = rad(bearingDeg);
    const rlat1 = rad(lat), rlon1 = rad(lon);
    const rlat2 = Math.asin(Math.max(-1, Math.min(1, Math.sin(rlat1) * Math.cos(ang) + Math.cos(rlat1) * Math.sin(ang) * Math.cos(brng))));
    const rlon2 = rlon1 + Math.atan2(Math.sin(brng) * Math.sin(ang) * Math.cos(rlat1), Math.cos(ang) - Math.sin(rlat1) * Math.sin(rlat2));
    const lon2 = ((deg(rlon2) + 540) % 360) - 180;
    return [deg(rlat2), lon2];
  }

  function radarBeamHeightFt(rangeMi, tiltDeg = 0.5, radarElevFt = 1000) {
    const rKm = rangeMi * 1.609344;
    const reKm = EARTH_RADIUS_KM * (4 / 3);
    const el = rad(tiltDeg);
    const hKm = Math.sqrt(rKm * rKm + reKm * reKm + 2 * rKm * reKm * Math.sin(el)) - reKm;
    return Math.round(hKm * 3280.84 + radarElevFt);
  }

  function computeCpaAndEta(stormLat, stormLon, motionToDeg, speedMph, targetLat, targetLon, maxHorizonMin = 120) {
    const distNow = haversineMi(targetLat, targetLon, stormLat, stormLon);
    const bearingFromTarget = initialBearingDeg(targetLat, targetLon, stormLat, stormLon);
    const bearingStormToTarget = initialBearingDeg(stormLat, stormLon, targetLat, targetLon);

    if (motionToDeg == null || speedMph == null || speedMph < 2) {
      return {
        distance_mi: roundTo(distNow, 2),
        bearing_from_target_deg: roundTo(bearingFromTarget, 1),
        bearing_from_target_compass: degToCompass(bearingFromTarget),
        cpa_mi: roundTo(distNow, 2),
        eta_min: null,
        approaching: distNow <= 10,
        passing_side: 'STATIONARY',
        angle_off_deg: null,
      };
    }

    const cosLat = Math.cos(rad(targetLat));
    const sx = (stormLon - targetLon) * 69.172 * cosLat;
    const sy = (stormLat - targetLat) * 69.055;
    const r = rad(motionToDeg);
    const vx = (speedMph / 60) * Math.sin(r);
    const vy = (speedMph / 60) * Math.cos(r);
    const v2 = vx * vx + vy * vy;
    const tCpa = v2 > 1e-9 ? -(sx * vx + sy * vy) / v2 : 0;
    const angleOff = Math.abs(((motionToDeg - bearingStormToTarget + 540) % 360) - 180);

    if (tCpa <= 0) {
      return {
        distance_mi: roundTo(distNow, 2),
        bearing_from_target_deg: roundTo(bearingFromTarget, 1),
        bearing_from_target_compass: degToCompass(bearingFromTarget),
        cpa_mi: roundTo(distNow, 2),
        eta_min: 0,
        approaching: false,
        passing_side: 'MOVING AWAY',
        angle_off_deg: roundTo(angleOff, 1),
      };
    }

    const tc = Math.min(tCpa, maxHorizonMin);
    const cx = sx + vx * tc;
    const cy = sy + vy * tc;
    const cpaMi = Math.hypot(cx, cy);
    const cpaBearing = (deg(Math.atan2(cx, cy)) + 360) % 360;
    return {
      distance_mi: roundTo(distNow, 2),
      bearing_from_target_deg: roundTo(bearingFromTarget, 1),
      bearing_from_target_compass: degToCompass(bearingFromTarget),
      cpa_mi: roundTo(cpaMi, 2),
      eta_min: roundTo(tCpa, 1),
      approaching: true,
      passing_side: cpaMi >= 1 ? degToCompass(cpaBearing) : 'DIRECT OVERHEAD',
      angle_off_deg: roundTo(angleOff, 1),
    };
  }

  function buildForecastCone(lat, lon, motionToDeg, speedMph, baseRadiusMi = 2, spreadDeg = 14) {
    if (motionToDeg == null || speedMph == null || speedMph < 3) return { track: [], cone: [] };
    const track = [], leftEdge = [], rightEdge = [];
    const sl = destinationPoint(lat, lon, (motionToDeg - 90 + 360) % 360, baseRadiusMi);
    const sr = destinationPoint(lat, lon, (motionToDeg + 90) % 360, baseRadiusMi);
    leftEdge.push([roundTo(sl[0], 5), roundTo(sl[1], 5)]);
    rightEdge.push([roundTo(sr[0], 5), roundTo(sr[1], 5)]);

    for (const mins of [15, 30, 45, 60]) {
      const dist = speedMph * (mins / 60);
      const [clat, clon] = destinationPoint(lat, lon, motionToDeg, dist);
      const radius = baseRadiusMi + dist * Math.tan(rad(spreadDeg));
      track.push({ minutes: mins, lat: roundTo(clat, 5), lon: roundTo(clon, 5), radius_mi: roundTo(radius, 2) });
      const lp = destinationPoint(clat, clon, (motionToDeg - 90 + 360) % 360, radius);
      const rp = destinationPoint(clat, clon, (motionToDeg + 90) % 360, radius);
      leftEdge.push([roundTo(lp[0], 5), roundTo(lp[1], 5)]);
      rightEdge.push([roundTo(rp[0], 5), roundTo(rp[1], 5)]);
    }
    const last = track[track.length - 1];
    const cap = [-60, -30, 0, 30, 60].map((a) => {
      const p = destinationPoint(last.lat, last.lon, (motionToDeg + a + 360) % 360, last.radius_mi);
      return [roundTo(p[0], 5), roundTo(p[1], 5)];
    });
    return { track, cone: [...leftEdge, ...cap, ...rightEdge.reverse(), leftEdge[0]] };
  }

  function pointInRing(lat, lon, ring) {
    let inside = false;
    const n = ring ? ring.length : 0;
    if (n < 3) return false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function pointInGeoJson(lat, lon, geom) {
    if (!geom || !geom.coordinates) return false;
    if (geom.type === 'Polygon') {
      if (!geom.coordinates.length || !pointInRing(lat, lon, geom.coordinates[0])) return false;
      return !geom.coordinates.slice(1).some((h) => pointInRing(lat, lon, h));
    }
    if (geom.type === 'MultiPolygon') {
      return geom.coordinates.some((poly) => poly && poly.length && pointInRing(lat, lon, poly[0]) && !poly.slice(1).some((h) => pointInRing(lat, lon, h)));
    }
    return false;
  }

  function polygonCentroid(geom) {
    if (!geom || !geom.coordinates) return null;
    const ring = geom.type === 'Polygon' ? geom.coordinates[0] : (geom.type === 'MultiPolygon' && geom.coordinates[0] ? geom.coordinates[0][0] : null);
    if (!ring || !ring.length) return null;
    const n = (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ? ring.length - 1 : ring.length;
    let sumLat = 0, sumLon = 0;
    for (let i = 0; i < n; i++) { sumLon += ring[i][0]; sumLat += ring[i][1]; }
    return { lat: roundTo(sumLat / n, 5), lon: roundTo(sumLon / n, 5) };
  }

  function minDistanceToGeometryMi(lat, lon, geom) {
    if (!geom || !geom.coordinates) return null;
    if (pointInGeoJson(lat, lon, geom)) return 0;
    const rings = geom.type === 'Polygon' ? [geom.coordinates[0]] : (geom.type === 'MultiPolygon' ? geom.coordinates.map((p) => p[0]).filter(Boolean) : []);
    let best = null;
    for (const ring of rings) {
      for (const pt of ring) {
        const d = haversineMi(lat, lon, pt[1], pt[0]);
        if (best == null || d < best) best = d;
      }
    }
    return best != null ? roundTo(best, 2) : null;
  }

  // --- Collectors (Direct browser fetch, zero API keys, full CORS) ---
  async function fetchJson(url, timeoutMs = 12000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/geo+json, application/json;q=0.9, */*;q=0.8' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  }

  let ALL_RADARS = null;
  async function loadRadarSites() {
    if (ALL_RADARS) return ALL_RADARS;
    try {
      const data = await fetchJson('https://mesonet.agron.iastate.edu/geojson/network/NEXRAD.geojson', 10000);
      const map = {};
      for (const f of data.features || []) {
        const c = (f.geometry || {}).coordinates || [];
        const p = f.properties || {};
        const sid = String(p.sid || f.id || '').toUpperCase();
        if (c.length >= 2 && sid) {
          map[sid] = {
            id: sid.length === 3 ? `K${sid}` : sid,
            iem: sid,
            name: p.sname || sid,
            lat: Number(c[1]),
            lon: Number(c[0]),
            elev_ft: Math.round((Number(p.elevation) || 300) * 3.28084),
          };
        }
      }
      if (Object.keys(map).length) { ALL_RADARS = map; return map; }
    } catch { /* fallback */ }
    const fb = {};
    REGIONAL_RADARS.forEach((r) => { fb[r.iem] = r; });
    return fb;
  }

  function nearestRadars(lat, lon, limit = 6) {
    const src = ALL_RADARS ? Object.values(ALL_RADARS) : REGIONAL_RADARS;
    return src.map((r) => {
      const d = haversineMi(lat, lon, r.lat, r.lon);
      return { ...r, distance_mi: roundTo(d, 1), beam_height_ft: radarBeamHeightFt(d, 0.5, r.elev_ft || 800) };
    }).sort((a, b) => a.distance_mi - b.distance_mi).slice(0, limit);
  }

  const MOTION_RE = /([\dT:\-+Z]+)\.\.\.([a-zA-Z]+)\.\.\.(\d{1,3})DEG\.\.\.(\d{1,3})KT\.\.\.(.+)/i;
  const SEVERE_EVENTS = new Set([
    'Tornado Emergency', 'Tornado Warning', 'Severe Thunderstorm Warning', 'Flash Flood Warning',
    'Extreme Wind Warning', 'Tornado Watch', 'Severe Thunderstorm Watch', 'Special Weather Statement',
    'Flood Warning', 'Winter Storm Warning', 'Ice Storm Warning', 'Blizzard Warning', 'High Wind Warning',
  ]);
  const CAT_ORDER = {
    tornado_emergency: 0, tornado_warning: 1, severe_warning: 2, flash_flood_warning: 3,
    tornado_watch: 4, severe_watch: 5, special_weather: 6, other_warning: 7, other_watch: 8, advisory: 9,
  };

  function parseEventMotion(motionList) {
    if (!Array.isArray(motionList) || !motionList.length) return null;
    const nowMs = Date.now();
    for (const raw of motionList) {
      const m = MOTION_RE.exec(String(raw).trim());
      if (!m) continue;
      const obsMs = Date.parse(m[1]);
      const fromDeg = Number(m[3]) % 360;
      const toDeg = (fromDeg + 180) % 360;
      const kt = Number(m[4]);
      const mph = roundTo(kt * KNOTS_TO_MPH, 1);
      const pairs = [...m[5].matchAll(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/g)].map((x) => [Number(x[1]), Number(x[2])]);
      if (!pairs.length) continue;
      const lat0 = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
      const lon0 = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
      const ageMin = Number.isFinite(obsMs) ? Math.max(0, Math.min(45, (nowMs - obsMs) / 60000)) : 0;
      const [extLat, extLon] = destinationPoint(lat0, lon0, toDeg, mph * (ageMin / 60));
      return {
        observed_at: Number.isFinite(obsMs) ? new Date(obsMs).toISOString() : null,
        age_min: roundTo(ageMin, 1),
        from_deg: roundTo(fromDeg, 1),
        to_deg: roundTo(toDeg, 1),
        to_compass: degToCompass(toDeg),
        speed_kt: roundTo(kt, 1),
        speed_mph: mph,
        lat: roundTo(extLat, 5),
        lon: roundTo(extLon, 5),
      };
    }
    return null;
  }

  function firstParam(params, key) {
    const v = params && params[key];
    if (Array.isArray(v) && v.length) return String(v[0]).trim();
    if (typeof v === 'string') return v.trim();
    return '';
  }

  async function fetchNwsAlerts() {
    const data = await fetchJson('https://api.weather.gov/alerts/active?status=actual&message_type=alert,update', 14000);
    const alerts = [];
    for (const feat of data.features || []) {
      const p = feat.properties || {};
      const event = String(p.event || '').trim();
      if (!event) continue;
      const geom = feat.geometry || null;
      const params = p.parameters || {};
      const desc = String(p.description || '');
      const headline = String(p.headline || event);
      const td = firstParam(params, 'tornadoDetection').toUpperCase() || null;
      const tdmg = firstParam(params, 'tornadoDamageThreat').toUpperCase() || null;
      const sdmg = firstParam(params, 'thunderstormDamageThreat').toUpperCase() || null;
      const wRaw = firstParam(params, 'maxWindGust');
      const wMatch = (wRaw && /(\d{2,3})\s*MPH/i.exec(wRaw)) || /(\d{2,3})\s*mph\s+(?:wind|gust)/i.exec(desc);
      const windMph = wMatch ? Number(wMatch[1]) : null;
      const hRaw = firstParam(params, 'maxHailSize');
      const hailIn = hRaw && !Number.isNaN(parseFloat(hRaw)) ? parseFloat(hRaw) : null;
      const du = desc.toUpperCase();
      const isEmergency = du.includes('TORNADO EMERGENCY') || headline.toUpperCase().includes('TORNADO EMERGENCY') || tdmg === 'CATASTROPHIC';
      const isPds = du.includes('PARTICULARLY DANGEROUS SITUATION') || tdmg === 'CONSIDERABLE' || tdmg === 'CATASTROPHIC' || sdmg === 'DESTRUCTIVE';
      const isConfirmed = (event === 'Tornado Warning' || event === 'Tornado Emergency') && (td === 'OBSERVED' || du.includes('CONFIRMED TORNADO') || du.includes('CONFIRMED LARGE AND EXTREMELY DANGEROUS TORNADO') || isEmergency);
      const evLow = event.toLowerCase();
      let category = 'advisory';
      if ((evLow.includes('tornado') && evLow.includes('warning')) || isEmergency) category = isEmergency ? 'tornado_emergency' : 'tornado_warning';
      else if (evLow.includes('tornado') && evLow.includes('watch')) category = 'tornado_watch';
      else if (evLow.includes('severe thunderstorm warning')) category = 'severe_warning';
      else if (evLow.includes('severe thunderstorm watch')) category = 'severe_watch';
      else if (evLow.includes('flash flood warning')) category = 'flash_flood_warning';
      else if (evLow.includes('special weather statement')) category = 'special_weather';
      else if (evLow.includes('warning')) category = 'other_warning';
      else if (evLow.includes('watch')) category = 'other_watch';

      alerts.push({
        id: String(p.id || feat.id || ''),
        event, category, headline,
        area_desc: String(p.areaDesc || ''),
        sent: p.sent || null,
        expires: p.expires || null,
        tornado_detection: td,
        tornado_damage_threat: tdmg,
        tstorm_damage_threat: sdmg,
        max_wind_mph: windMph,
        max_hail_in: hailIn,
        is_emergency: isEmergency,
        is_pds: isPds,
        is_confirmed_tornado: isConfirmed,
        motion: parseEventMotion(params.eventMotionDescription),
        centroid: polygonCentroid(geom),
        geometry: geom,
        is_severe_priority: SEVERE_EVENTS.has(event) || ['tornado_emergency', 'tornado_warning', 'severe_warning', 'flash_flood_warning', 'tornado_watch', 'severe_watch'].includes(category),
      });
    }
    alerts.sort((a, b) => (CAT_ORDER[a.category] ?? 99) - (CAT_ORDER[b.category] ?? 99));
    return alerts;
  }

  function parseMesoRank(v) {
    if (v == null) return 0;
    const s = String(v).trim().toUpperCase();
    if (!s || s === 'NONE') return 0;
    if (s === 'MD') return 5;
    if (s === '3D') return 3;
    const n = parseInt(s, 10);
    return Number.isNaN(n) ? 1 : Math.max(0, Math.min(10, n));
  }

  async function fetchNexradCells(centerLat, centerLon, maxDistMi = 0) {
    const sites = await loadRadarSites();
    const data = await fetchJson('https://mesonet.agron.iastate.edu/geojson/nexrad_attr.geojson', 14000);
    const cells = [];
    for (const f of data.features || []) {
      const c = (f.geometry || {}).coordinates || [];
      if (c.length < 2) continue;
      const lon = Number(c[0]), lat = Number(c[1]);
      if (centerLat != null && centerLon != null && maxDistMi > 0 && haversineMi(centerLat, centerLon, lat, lon) > maxDistMi) continue;
      const p = f.properties || {};
      const nexrad = String(p.nexrad || '').toUpperCase();
      const stormId = String(p.storm_id || '').toUpperCase();
      const tvs = String(p.tvs || 'NONE').toUpperCase();
      const meso = String(p.meso || 'NONE').toUpperCase();
      const mesoRank = parseMesoRank(meso);
      const fromDeg = p.drct != null && p.sknt != null && Number(p.sknt) > 0 ? Number(p.drct) % 360 : null;
      const toDeg = fromDeg != null ? (fromDeg + 180) % 360 : null;
      const speedKt = Number(p.sknt || 0);
      const speedMph = roundTo(speedKt * KNOTS_TO_MPH, 1);
      const rInfo = sites[nexrad];
      const rangeNm = Number(p.range || 0);
      const rangeMi = rangeNm > 0 ? roundTo(rangeNm * 1.15078, 1) : (rInfo ? roundTo(haversineMi(rInfo.lat, rInfo.lon, lat, lon), 1) : 60);
      const beamFt = radarBeamHeightFt(rangeMi, 0.5, rInfo ? rInfo.elev_ft : 800);
      const maxDbz = Number(p.max_dbz || 0);
      const vil = Number(p.vil || 0);
      let rotScore = tvs === 'TVS' ? 92 : (tvs === 'ETVS' ? 78 : (mesoRank > 0 ? Math.min(85, 18 + mesoRank * 9) : 0));
      if (maxDbz >= 60) rotScore += 5;
      if (vil >= 50) rotScore += 4;
      cells.push({
        cell_key: `K${nexrad}-${stormId}`,
        radar_id: nexrad.length === 3 ? `K${nexrad}` : nexrad,
        nexrad, storm_id: stormId,
        lat: roundTo(lat, 5), lon: roundTo(lon, 5),
        tvs, has_tvs: tvs === 'TVS' || tvs === 'ETVS',
        meso, meso_rank: mesoRank, rotation_score: Math.min(100, rotScore),
        max_dbz: maxDbz, vil, top_kft: Number(p.top || 0),
        hail_in: Number(p.max_size || 0), posh: Number(p.posh || 0),
        from_deg: fromDeg != null ? roundTo(fromDeg, 1) : null,
        to_deg: toDeg != null ? roundTo(toDeg, 1) : null,
        to_compass: degToCompass(toDeg),
        speed_kt: roundTo(speedKt, 1), speed_mph: speedMph,
        radar_range_mi: rangeMi, beam_height_ft: beamFt,
      });
    }
    return cells;
  }

  async function fetchLsrReports(centerLat, centerLon, maxDistMi = 0) {
    const typeMap = {
      T: ['Tornado', 'tornado'], C: ['Funnel Cloud', 'funnel'], W: ['Waterspout', 'funnel'],
      D: ['Tstm Wind Damage', 'wind'], G: ['Tstm Wind Gust', 'wind'], H: ['Hail', 'hail'],
      F: ['Flash Flood', 'flood'], E: ['Flood', 'flood'],
    };
    const data = await fetchJson('https://mesonet.agron.iastate.edu/geojson/lsr.geojson?hours=6', 12000);
    const nowMs = Date.now();
    const out = [];
    for (const f of data.features || []) {
      const c = (f.geometry || {}).coordinates || [];
      if (c.length < 2) continue;
      const lon = Number(c[0]), lat = Number(c[1]);
      if (centerLat != null && centerLon != null && maxDistMi > 0 && haversineMi(centerLat, centerLon, lat, lon) > maxDistMi) continue;
      const p = f.properties || {};
      const tc = String(p.type || '').toUpperCase();
      const mapped = typeMap[tc];
      if (!mapped) continue;
      const tMs = p.valid ? Date.parse(p.valid) : NaN;
      const ageMin = Number.isFinite(tMs) ? roundTo(Math.max(0, (nowMs - tMs) / 60000), 1) : null;
      out.push({
        type_code: tc, type_name: mapped[0], category: mapped[1],
        magnitude: p.magnitude, unit: p.unit || '',
        city: p.city || '', state: p.state || '',
        source: p.source || '', remark: p.remark || '',
        age_min: ageMin, lat: roundTo(lat, 5), lon: roundTo(lon, 5),
      });
    }
    const prio = { tornado: 0, funnel: 1, wind: 2, hail: 3, flood: 4 };
    out.sort((a, b) => (prio[a.category] ?? 9) - (prio[b.category] ?? 9) || (a.age_min ?? 9999) - (b.age_min ?? 9999));
    return out.slice(0, 250);
  }

  async function fetchSpcWatches() {
    const data = await fetchJson('https://mesonet.agron.iastate.edu/json/spcwatch.py', 12000);
    return (data.features || []).map((f) => {
      const p = f.properties || {};
      const wt = String(p.type || '').toUpperCase();
      const isPds = Boolean(p.is_pds) || String(p.label || '').toUpperCase().includes('PDS');
      return {
        number: p.number, type: wt, is_pds: isPds,
        label: `${isPds ? 'PDS ' : ''}${wt === 'TOR' ? 'Tornado Watch' : 'Severe Thunderstorm Watch'} #${p.number}`,
        geometry: f.geometry || null,
      };
    });
  }

  async function fetchSpcMcds() {
    const data = await fetchJson('https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer/0/query?where=1%3D1&outFields=*&f=geojson', 12000);
    return (data.features || []).map((f) => {
      const p = f.properties || {};
      return {
        number: p.md_num || p.name || '',
        concerning: p.concerning || 'Severe Weather Mesoscale Discussion',
        geometry: f.geometry || null,
      };
    });
  }

  async function fetchSpcOutlooks() {
    const urls = {
      cat: 'https://www.spc.noaa.gov/products/outlook/day1otlk_cat.nolyr.geojson',
      torn: 'https://www.spc.noaa.gov/products/outlook/day1otlk_torn.nolyr.geojson',
    };
    const out = { cat: [], torn: [] };
    await Promise.all(Object.entries(urls).map(async ([k, u]) => {
      try {
        const gj = await fetchJson(u, 12000);
        out[k] = (gj.features || []).map((f) => {
          const p = f.properties || {};
          const label = String(p.LABEL || p.LABEL2 || '');
          return {
            label, label2: String(p.LABEL2 || label),
            fill: p.fill || '', stroke: p.stroke || '',
            is_significant: label.toUpperCase().includes('SIGN') || label.toUpperCase().startsWith('CIG'),
            geometry: f.geometry || null,
          };
        });
      } catch { out[k] = []; }
    }));
    return out;
  }

  async function fetchLocalWeather(lat, lon) {
    const pts = await fetchJson(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, 10000);
    const p = pts.properties || {};
    const rel = (p.relativeLocation && p.relativeLocation.properties) || {};
    const res = { city: rel.city || '', state: rel.state || '', current: null, forecast_periods: [] };
    if (p.observationStations) {
      try {
        const st = await fetchJson(p.observationStations, 8000);
        const f0 = (st.features || [])[0];
        if (f0) {
          const sid = f0.properties.stationIdentifier;
          const obs = await fetchJson(`https://api.weather.gov/stations/${sid}/observations/latest`, 8000);
          const op = obs.properties || {};
          const tc = op.temperature && op.temperature.value;
          const dc = op.dewpoint && op.dewpoint.value;
          const wk = op.windSpeed && op.windSpeed.value;
          const gk = op.windGust && op.windGust.value;
          const wd = op.windDirection && op.windDirection.value;
          const pa = op.barometricPressure && op.barometricPressure.value;
          res.current = {
            station_id: sid,
            text: op.textDescription || '',
            temp_f: tc != null ? roundTo(tc * 9 / 5 + 32, 1) : null,
            dewpoint_f: dc != null ? roundTo(dc * 9 / 5 + 32, 1) : null,
            wind_mph: wk != null ? roundTo(wk * 0.621371, 1) : null,
            gust_mph: gk != null ? roundTo(gk * 0.621371, 1) : null,
            wind_dir_compass: degToCompass(wd),
            pressure_inhg: pa != null ? roundTo(pa * 0.0002953, 2) : null,
          };
        }
      } catch { /* ignore */ }
    }
    if (p.forecast) {
      try {
        const fc = await fetchJson(p.forecast, 8000);
        res.forecast_periods = ((fc.properties && fc.properties.periods) || []).slice(0, 6).map((per) => ({
          name: per.name, temp: per.temperature, unit: per.temperatureUnit,
          wind: `${per.windSpeed || ''} ${per.windDirection || ''}`.trim(),
          short: per.shortForecast,
        }));
      } catch { /* ignore */ }
    }
    return res;
  }

  async function searchGeocode(query) {
    const q = query.trim();
    if (q.length < 2) return [];
    const url = /^\d{5}$/.test(q)
      ? `https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(q)}&country=US&format=json&limit=5`
      : `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&countrycodes=us&format=json&limit=5`;
    const arr = await fetchJson(url, 8000);
    return (arr || []).map((r) => {
      const lat = Number(r.lat), lon = Number(r.lon);
      const nr = nearestRadars(lat, lon, 1)[0];
      return { display_name: r.display_name || '', lat: roundTo(lat, 5), lon: roundTo(lon, 5), primary_radar: nr ? nr.id : 'KSGF' };
    });
  }

  // --- Storm Fusion & Threat Assessment ---
  function classifyIntensity(opts) {
    const dmg = String(opts.damageThreat || '').toUpperCase();
    if (opts.isEmergency || (opts.isTornadoWarning && dmg === 'CATASTROPHIC')) {
      return { code: 'violent_emergency', label: 'VIOLENT TORNADO EMERGENCY (EF4-EF5 Potential)', short: 'EF4-EF5 Risk', severity_rank: 5, color: '#ff00cc' };
    }
    if ((opts.isTornadoWarning && (opts.isPds || dmg === 'CONSIDERABLE')) || (opts.confirmed && (opts.hasTvs || opts.mesoRank >= 6))) {
      return { code: 'strong_considerable', label: 'STRONG / CONSIDERABLE TORNADO (EF2-EF3+ Potential)', short: 'EF2-EF3+ Risk', severity_rank: 4, color: '#ff1744' };
    }
    if (opts.confirmed || opts.isTornadoWarning) {
      return { code: 'tornado_standard', label: opts.confirmed ? 'CONFIRMED TORNADO' : 'RADAR-INDICATED TORNADO (EF0-EF2 Typical)', short: opts.confirmed ? 'Confirmed TOR' : 'EF0-EF2 Risk', severity_rank: 3, color: '#ff3d00' };
    }
    if (opts.hasTvs || opts.mesoRank >= 5) {
      return { code: 'tight_rotation', label: 'TIGHT RADAR ROTATION / TVS', short: 'Tight Rotation', severity_rank: opts.hasTvs ? 3 : 2, color: '#ff6d00' };
    }
    if (opts.isSevereWarning || (opts.windMph && opts.windMph >= 60) || (opts.hailIn && opts.hailIn >= 1)) {
      const dest = (opts.windMph || 0) >= 80 || dmg === 'DESTRUCTIVE';
      return { code: dest ? 'destructive_wind' : 'severe_storm', label: dest ? `DESTRUCTIVE SEVERE STORM (${opts.windMph || 80}+ mph)` : 'SEVERE STORM CORE (Wind/Hail)', short: dest ? `${opts.windMph || 80}+ mph Wind` : 'Severe Core', severity_rank: dest ? 3 : 2, color: dest ? '#ff8f00' : '#ffab00' };
    }
    if (opts.mesoRank >= 3) {
      return { code: 'moderate_rotation', label: `MODERATE MESOCYCLONE (Meso ${opts.mesoRank})`, short: `Meso ${opts.mesoRank}`, severity_rank: 1, color: '#ffd600' };
    }
    return { code: 'broad_rotation', label: 'WEAK / BROAD ROTATION', short: 'Weak/Broad', severity_rank: 0, color: '#29b6f6' };
  }

  function deduplicateCells(rawCells) {
    const ordered = [...rawCells].sort((a, b) =>
      ((b.tvs === 'TVS' ? 2 : b.tvs === 'ETVS' ? 1 : 0) - (a.tvs === 'TVS' ? 2 : a.tvs === 'ETVS' ? 1 : 0)) ||
      (b.meso_rank - a.meso_rank) || (b.max_dbz - a.max_dbz) || (a.beam_height_ft - b.beam_height_ft)
    );
    const clusters = [];
    for (const c of ordered) {
      const m = clusters.find((cl) => haversineMi(cl.lat, cl.lon, c.lat, c.lon) <= 8.5);
      if (!m) {
        clusters.push({ ...c, radars_tracking: [c.radar_id], radar_count: 1 });
      } else {
        if (!m.radars_tracking.includes(c.radar_id)) { m.radars_tracking.push(c.radar_id); m.radar_count = m.radars_tracking.length; }
        if (c.beam_height_ft + 1500 < m.beam_height_ft && c.max_dbz >= m.max_dbz - 8) {
          m.lat = c.lat; m.lon = c.lon; m.beam_height_ft = c.beam_height_ft; m.radar_id = c.radar_id;
        }
        if (c.tvs === 'TVS' || (c.tvs === 'ETVS' && m.tvs === 'NONE')) { m.tvs = c.tvs; m.has_tvs = true; }
        if (c.meso_rank > m.meso_rank) { m.meso_rank = c.meso_rank; m.meso = c.meso; }
        m.rotation_score = Math.max(m.rotation_score, c.rotation_score);
        m.max_dbz = Math.max(m.max_dbz, c.max_dbz);
        m.hail_in = Math.max(m.hail_in, c.hail_in);
      }
    }
    return clusters;
  }

  function fuseStormTracks(alerts, rawCells, lsrs) {
    const cells = deduplicateCells(rawCells).map((c) => {
      const cone = buildForecastCone(c.lat, c.lon, c.to_deg, c.speed_mph, 2, 14);
      return { ...c, forecast_track: cone.track, forecast_cone: cone.cone, intensity: classifyIntensity({ hasTvs: c.has_tvs, mesoRank: c.meso_rank, hailIn: c.hail_in }) };
    });
    const likelyCores = [];
    const usedKeys = new Set();
    const recentTorLsrs = lsrs.filter((r) => (r.category === 'tornado' || r.category === 'funnel') && r.age_min != null && r.age_min <= 25);

    for (const al of alerts) {
      if (!['tornado_emergency', 'tornado_warning', 'severe_warning'].includes(al.category)) continue;
      const isTor = al.category === 'tornado_emergency' || al.category === 'tornado_warning';
      let bestCell = null, bestScore = -1;
      for (const c of cells) {
        const inPoly = al.geometry && pointInGeoJson(c.lat, c.lon, al.geometry);
        const dMot = al.motion ? haversineMi(al.motion.lat, al.motion.lon, c.lat, c.lon) : 999;
        if (!inPoly && dMot > 15) continue;
        const sc = c.rotation_score + (inPoly ? 40 : 0) + Math.max(0, 20 - dMot);
        if (sc > bestScore) { bestScore = sc; bestCell = c; }
      }
      const matchedLsr = recentTorLsrs.find((r) => (al.geometry && pointInGeoJson(r.lat, r.lon, al.geometry)) || (al.motion && haversineMi(al.motion.lat, al.motion.lon, r.lat, r.lon) <= 10));
      const toDeg = al.motion ? al.motion.to_deg : (bestCell ? bestCell.to_deg : null);
      const speedMph = al.motion ? al.motion.speed_mph : (bestCell ? bestCell.speed_mph : null);

      let lat, lon, sourceBasis, coreRadius = 3;
      if (matchedLsr && matchedLsr.category === 'tornado' && (matchedLsr.age_min || 0) <= 15) {
        const age = matchedLsr.age_min || 0;
        [lat, lon] = (toDeg != null && speedMph) ? destinationPoint(matchedLsr.lat, matchedLsr.lon, toDeg, speedMph * (age / 60)) : [matchedLsr.lat, matchedLsr.lon];
        sourceBasis = `Confirmed Spotter Tornado (${Math.round(age)}m ago)`;
        coreRadius = roundTo(1.2 + age * 0.14, 1);
      } else if (bestCell && (bestCell.has_tvs || bestCell.meso_rank >= 4)) {
        lat = bestCell.lat; lon = bestCell.lon;
        sourceBasis = `NEXRAD ${bestCell.radar_id} ${bestCell.has_tvs ? 'TVS' : 'Meso ' + bestCell.meso}`;
        coreRadius = bestCell.has_tvs ? 1.8 : 2.4;
        usedKeys.add(bestCell.cell_key);
      } else if (al.motion) {
        lat = al.motion.lat; lon = al.motion.lon;
        sourceBasis = `NWS Storm Core Vector (${Math.round(al.motion.age_min || 0)}m old)`;
        coreRadius = roundTo(1.8 + (al.motion.age_min || 0) * 0.14, 1);
        if (bestCell) usedKeys.add(bestCell.cell_key);
      } else if (bestCell) {
        lat = bestCell.lat; lon = bestCell.lon;
        sourceBasis = `NEXRAD ${bestCell.radar_id} Centroid`;
        usedKeys.add(bestCell.cell_key);
      } else if (al.centroid) {
        lat = al.centroid.lat; lon = al.centroid.lon;
        sourceBasis = 'NWS Warning Polygon Center';
        coreRadius = 4.5;
      } else continue;

      const intensity = classifyIntensity({
        isEmergency: al.is_emergency, isPds: al.is_pds, damageThreat: al.tornado_damage_threat || al.tstorm_damage_threat,
        confirmed: al.is_confirmed_tornado || Boolean(matchedLsr && matchedLsr.category === 'tornado'),
        hasTvs: Boolean(bestCell && bestCell.has_tvs), mesoRank: bestCell ? bestCell.meso_rank : 0,
        windMph: al.max_wind_mph, hailIn: al.max_hail_in || (bestCell && bestCell.hail_in),
        isTornadoWarning: isTor, isSevereWarning: al.category === 'severe_warning',
      });
      const cone = buildForecastCone(lat, lon, toDeg, speedMph, coreRadius, isTor ? 13 : 16);
      likelyCores.push({
        core_id: al.id ? `warn-${al.id.slice(-16)}` : `warn-${likelyCores.length}`,
        kind: isTor ? 'tornado_core' : 'severe_core',
        title: al.event, category: al.category,
        lat: roundTo(lat, 5), lon: roundTo(lon, 5),
        core_radius_mi: coreRadius, source_basis: sourceBasis,
        to_deg: toDeg, to_compass: degToCompass(toDeg), speed_mph: speedMph,
        is_confirmed: al.is_confirmed_tornado, tvs: bestCell ? bestCell.tvs : 'NONE',
        meso_rank: bestCell ? bestCell.meso_rank : 0,
        beam_height_ft: bestCell ? bestCell.beam_height_ft : null,
        intensity, forecast_track: cone.track, forecast_cone: cone.cone, area_desc: al.area_desc,
      });
    }

    for (const c of cells) {
      if (usedKeys.has(c.cell_key) || (!c.has_tvs && c.meso_rank < 4)) continue;
      likelyCores.push({
        core_id: `cell-${c.cell_key}`, kind: 'unwarned_rotation',
        title: `Unwarned ${c.has_tvs ? 'TVS' : 'Mesocyclone'} (${c.cell_key})`,
        category: 'unwarned_rotation', lat: c.lat, lon: c.lon,
        core_radius_mi: c.has_tvs ? 2.2 : 3.0,
        source_basis: `NEXRAD ${c.radar_id} ${c.has_tvs ? 'TVS' : 'Meso ' + c.meso}`,
        to_deg: c.to_deg, to_compass: c.to_compass, speed_mph: c.speed_mph,
        is_confirmed: false, tvs: c.tvs, meso_rank: c.meso_rank, beam_height_ft: c.beam_height_ft,
        intensity: c.intensity, forecast_track: c.forecast_track, forecast_cone: c.forecast_cone, area_desc: '',
      });
    }

    likelyCores.sort((a, b) => (b.intensity.severity_rank - a.intensity.severity_rank) || (b.meso_rank - a.meso_rank));
    return { cells, likely_cores: likelyCores };
  }

  function shelterAdvice(tier, shelterType, etaMin, isWindOnly) {
    const isRv = shelterType === 'rv';
    const etaStr = etaMin && etaMin > 0 ? ` (~${Math.round(etaMin)} min ETA)` : '';
    if (tier === 0) return 'No immediate severe storm threat to this location. Normal activity.';
    if (tier === 1) return isRv ? 'Stay weather-aware. Keep keys/shoes ready and monitor live tracks. No need to leave yet.' : 'Monitor incoming weather and active watches.';
    if (tier === 2) {
      if (isRv) return isWindOnly
        ? `RV WIND/HAIL HAZARD${etaStr}: Straight-line winds 60+ mph or large hail can damage an RV. Move inside a sturdy site-built building before arrival.`
        : `LEAVE RV FOR STURDY BUILDING${etaStr}: Approaching rotation/EF0-EF1 threat. Move to a sturdy site-built interior room away from windows.`;
      return `Severe storm approaching${etaStr}. Move indoors away from windows and monitor for intensification.`;
    }
    if (tier === 3) {
      if (isRv) return `LEAVE RV IMMEDIATELY${etaStr}: Do NOT ride this out in an RV. Get inside a sturdy site-built building or storm shelter NOW.`;
      return `TAKE SHELTER NOW${etaStr}: Move to the lowest interior room away from windows and protect your head/neck.`;
    }
    if (shelterType === 'underground') return 'EXTREME TORNADO THREAT: Get into your underground shelter / FEMA safe room immediately.';
    if (etaMin != null && etaMin >= 20) return `VIOLENT TORNADO POTENTIAL (~${Math.round(etaMin)} min away — EF3-EF5 / PDS / Emergency): You STILL HAVE TIME — move NOW to an underground storm shelter/basement/safe room, OR relocate perpendicular out of the path cone while roads are clear.`;
    return 'EXTREME IMMINENT TORNADO THREAT (< 20 min / OVERHEAD): Do NOT try to outrun in a vehicle! Get into the lowest, most reinforced underground or concrete interior shelter IMMEDIATELY.';
  }

  function evaluateLocation(loc, alerts, cores, cells, watches, mcds, outlooks, lsrs) {
    const lat = Number(loc.lat), lon = Number(loc.lon), st = loc.shelter_type || 'rv';
    let tier = 0, isWindOnly = true, primaryEta = null, suppressed = 0;
    const reasons = [], threats = [], passing = [], insideWarnings = [], activeWatches = [];

    for (const w of watches) {
      if (pointInGeoJson(lat, lon, w.geometry)) {
        activeWatches.push(w.label);
        tier = Math.max(tier, 1);
        reasons.push(`Inside ${w.label}`);
      }
    }
    for (const m of mcds) {
      if (pointInGeoJson(lat, lon, m.geometry)) { tier = Math.max(tier, 1); reasons.push(`Inside SPC MD #${m.number}`); }
    }
    let spcCat = null, spcTorn = null, spcSig = false;
    for (const f of (outlooks.cat || [])) if (pointInGeoJson(lat, lon, f.geometry)) spcCat = f.label2 || f.label;
    for (const f of (outlooks.torn || [])) if (pointInGeoJson(lat, lon, f.geometry)) { if (f.is_significant) spcSig = true; else spcTorn = f.label2 || f.label; }

    for (const al of alerts) {
      if (!['tornado_emergency', 'tornado_warning', 'severe_warning', 'flash_flood_warning', 'tornado_watch', 'severe_watch'].includes(al.category)) continue;
      if (!al.geometry || !pointInGeoJson(lat, lon, al.geometry)) continue;
      insideWarnings.push(al);
      const cpa = al.motion ? computeCpaAndEta(al.motion.lat, al.motion.lon, al.motion.to_deg, al.motion.speed_mph, lat, lon) : null;
      const passed = Boolean(cpa && !cpa.approaching && cpa.distance_mi > 4);
      if (al.category === 'tornado_emergency') {
        tier = Math.max(tier, 4); isWindOnly = false;
        if (cpa && cpa.eta_min != null) primaryEta = primaryEta == null ? cpa.eta_min : Math.min(primaryEta, cpa.eta_min);
        reasons.unshift(`INSIDE TORNADO EMERGENCY (${al.headline})`);
      } else if (al.category === 'tornado_warning') {
        isWindOnly = false;
        const nt = (al.is_pds || al.tornado_damage_threat === 'CONSIDERABLE' || al.tornado_damage_threat === 'CATASTROPHIC') ? (passed ? 3 : 4) : (passed ? 2 : 3);
        tier = Math.max(tier, nt);
        if (cpa && cpa.approaching && cpa.eta_min != null) primaryEta = primaryEta == null ? cpa.eta_min : Math.min(primaryEta, cpa.eta_min);
        reasons.unshift(`INSIDE TORNADO WARNING (${al.tornado_detection || 'RADAR INDICATED'})`);
      } else if (al.category === 'severe_warning' && !passed) {
        const w = al.max_wind_mph || 60;
        tier = Math.max(tier, w >= 80 ? (st === 'rv' ? 3 : 2) : (st === 'rv' ? 2 : 1));
        reasons.push(`INSIDE Severe T-Storm Warning (${w} mph gusts)`);
      } else if (al.category === 'flash_flood_warning') {
        tier = Math.max(tier, st === 'rv' ? 2 : 1);
        reasons.push('INSIDE Flash Flood Warning');
      } else {
        tier = Math.max(tier, 1);
      }
    }

    for (const core of cores) {
      const cpa = computeCpaAndEta(core.lat, core.lon, core.to_deg, core.speed_mph, lat, lon);
      if (cpa.distance_mi > 90) continue;
      const hitBand = Math.max((core.core_radius_mi || 2) + 2.5, 4.5 + cpa.distance_mi * 0.08);
      const nearBand = hitBand + 5;
      const entry = {
        core_id: core.core_id, title: core.title, intensity: core.intensity,
        lat: core.lat, lon: core.lon, distance_mi: cpa.distance_mi,
        bearing_compass: cpa.bearing_from_target_compass, cpa_mi: cpa.cpa_mi,
        eta_min: cpa.eta_min, to_compass: core.to_compass, speed_mph: core.speed_mph, verdict: 'MONITOR',
      };
      if (!cpa.approaching) { entry.verdict = `MOVING AWAY (${cpa.distance_mi} mi)`; passing.push(entry); suppressed++; continue; }
      if (cpa.cpa_mi > nearBand) { entry.verdict = `PASSING ${cpa.passing_side} (~${cpa.cpa_mi} mi miss)`; passing.push(entry); suppressed++; continue; }

      const direct = cpa.cpa_mi <= hitBand;
      let ct = 1;
      if (core.intensity.severity_rank >= 4) {
        isWindOnly = false;
        if (direct && (cpa.eta_min == null || cpa.eta_min <= 65)) { ct = 4; entry.verdict = `DIRECT VIOLENT TRACK — CPA ${cpa.cpa_mi} mi in ~${Math.round(cpa.eta_min || 0)}m`; reasons.unshift(`${core.intensity.short}: ${cpa.distance_mi} mi ${cpa.bearing_from_target_compass} -> ETA ~${Math.round(cpa.eta_min || 0)}m`); }
        else { ct = st === 'rv' ? 2 : 1; entry.verdict = `NEARBY VIOLENT CORE — CPA ${cpa.cpa_mi} mi ${cpa.passing_side}`; }
      } else if (core.intensity.severity_rank === 3) {
        if (core.kind !== 'severe_core') isWindOnly = false;
        if (direct && (cpa.eta_min == null || cpa.eta_min <= 22)) { ct = 3; entry.verdict = `DIRECT TRACK — SHELTER NOW (ETA ~${Math.round(cpa.eta_min || 0)}m)`; }
        else if (direct && cpa.eta_min != null && cpa.eta_min <= 45) { ct = 2; entry.verdict = `APPROACHING — PREPARE/MOVE (ETA ~${Math.round(cpa.eta_min)}m)`; }
      } else if (core.intensity.severity_rank === 2) {
        if (direct && (cpa.eta_min == null || cpa.eta_min <= 30)) { ct = st === 'rv' ? 2 : 1; entry.verdict = `APPROACHING SEVERE CORE (ETA ~${Math.round(cpa.eta_min || 0)}m)`; }
      } else { suppressed++; passing.push(entry); continue; }
      if (ct >= 2 && cpa.eta_min != null) primaryEta = primaryEta == null ? cpa.eta_min : Math.min(primaryEta, cpa.eta_min);
      tier = Math.max(tier, ct);
      threats.push(entry);
    }

    for (const c of cells) if (c.meso_rank >= 1 && c.meso_rank <= 3 && !c.has_tvs && haversineMi(lat, lon, c.lat, c.lon) <= 60) suppressed++;
    const meta = TIER_META[tier];
    return {
      location_id: loc.id, location_name: loc.name, lat, lon, shelter_type: st,
      shelter_label: (SHELTER_PROFILES[st] && SHELTER_PROFILES[st].label) || st,
      primary_radar: loc.primary_radar || 'KSGF',
      tier, status_label: meta.name, badge: meta.badge, color: meta.color, bg: meta.bg,
      primary_eta_min: primaryEta != null ? roundTo(primaryEta, 1) : null,
      shelter_advice: shelterAdvice(tier, st, primaryEta, isWindOnly),
      reasons: [...new Set(reasons)].slice(0, 8),
      active_threats: threats.slice(0, 10),
      passing_storms: passing.slice(0, 8),
      inside_warning_count: insideWarnings.length,
      active_watches: activeWatches,
      spc_outlook: { categorical: spcCat, tornado: spcTorn, significant_tornado: spcSig },
      suppressed_noise_count: suppressed,
    };
  }

  function buildDrill(scenario, clat, clon) {
    const polyAround = (lat0, lon0, bTo, lenMi, wMi) => {
      const p1 = destinationPoint(lat0, lon0, (bTo - 90 + 360) % 360, wMi * 0.45);
      const p2 = destinationPoint(lat0, lon0, (bTo + 90) % 360, wMi * 0.45);
      const tip = destinationPoint(lat0, lon0, bTo, lenMi);
      const p3 = destinationPoint(tip[0], tip[1], (bTo + 90) % 360, wMi);
      const p4 = destinationPoint(tip[0], tip[1], (bTo - 90 + 360) % 360, wMi);
      return { type: 'Polygon', coordinates: [[[p1[1], p1[0]], [p2[1], p2[0]], [p3[1], p3[0]], [p4[1], p4[0]], [p1[1], p1[0]]]] };
    };
    if (scenario === 'ef1_laundromat') {
      const [slat, slon] = destinationPoint(clat, clon, 240, 14);
      return {
        alerts: [{ id: 'drill-ef1', event: 'Tornado Warning', category: 'tornado_warning', headline: '[DRILL] Tornado Warning Approaching', area_desc: 'Simulated Drill Area', tornado_detection: 'RADAR INDICATED', tornado_damage_threat: null, max_wind_mph: 70, max_hail_in: 1, is_emergency: false, is_pds: false, is_confirmed_tornado: false, motion: { lat: slat, lon: slon, to_deg: 60, speed_mph: 38, age_min: 1 }, centroid: { lat: slat, lon: slon }, geometry: polyAround(slat, slon, 60, 26, 6), is_severe_priority: true }],
        raw_cells: [{ cell_key: 'KDRL-D1', radar_id: 'KDRL', lat: slat, lon: slon, tvs: 'NONE', has_tvs: false, meso: '5', meso_rank: 5, rotation_score: 68, max_dbz: 63, hail_in: 1, to_deg: 60, to_compass: 'ENE', speed_mph: 38, beam_height_ft: 6500 }],
        lsr_reports: [], spc_watches: [],
      };
    }
    if (scenario === 'ef5_emergency') {
      const [slat, slon] = destinationPoint(clat, clon, 225, 26);
      return {
        alerts: [{ id: 'drill-ef5', event: 'Tornado Warning', category: 'tornado_emergency', headline: '[DRILL] TORNADO EMERGENCY — Violent Wedge Moving NE @ 45 mph', area_desc: 'Simulated Drill Area', tornado_detection: 'OBSERVED', tornado_damage_threat: 'CATASTROPHIC', max_wind_mph: 150, max_hail_in: 2.75, is_emergency: true, is_pds: true, is_confirmed_tornado: true, motion: { lat: slat, lon: slon, to_deg: 45, speed_mph: 45, age_min: 1 }, centroid: { lat: slat, lon: slon }, geometry: polyAround(slat, slon, 45, 38, 7.5), is_severe_priority: true }],
        raw_cells: [{ cell_key: 'KDRL-X9', radar_id: 'KDRL', lat: slat, lon: slon, tvs: 'TVS', has_tvs: true, meso: '9', meso_rank: 9, rotation_score: 99, max_dbz: 71, hail_in: 2.75, to_deg: 45, to_compass: 'NE', speed_mph: 45, beam_height_ft: 7200 }],
        lsr_reports: [{ type_name: 'Tornado', category: 'tornado', city: 'Upstream (DRILL)', state: 'US', remark: 'Simulated violent wedge tornado', age_min: 2, lat: slat, lon: slon }],
        spc_watches: [],
      };
    }
    const [slat, slon] = destinationPoint(clat, clon, 200, 15);
    return {
      alerts: [{ id: 'drill-pass', event: 'Tornado Warning', category: 'tornado_warning', headline: '[DRILL] Tornado Warning 15 mi South — Moving East', area_desc: 'South Corridor (DRILL)', tornado_detection: 'RADAR INDICATED', tornado_damage_threat: null, max_wind_mph: 65, max_hail_in: 1, is_emergency: false, is_pds: false, is_confirmed_tornado: false, motion: { lat: slat, lon: slon, to_deg: 90, speed_mph: 35, age_min: 1 }, centroid: { lat: slat, lon: slon }, geometry: polyAround(slat, slon, 90, 25, 5), is_severe_priority: true }],
      raw_cells: [], lsr_reports: [], spc_watches: [],
    };
  }

  // --- Browser LocalStorage Persistence ---
  const LS_LOCS = 'xstormwatcher_locations_v1';
  const LS_SETTINGS = 'xstormwatcher_settings_v1';

  const Store = {
    getLocations() {
      try { return JSON.parse(localStorage.getItem(LS_LOCS) || '[]'); } catch { return []; }
    },
    saveLocations(locs) {
      localStorage.setItem(LS_LOCS, JSON.stringify(locs));
    },
    upsertLocation(loc) {
      const locs = this.getLocations();
      const id = loc.id || `loc-${Date.now()}`;
      const makePrimary = Boolean(loc.is_primary) || locs.length === 0;
      const clean = {
        id,
        name: String(loc.name || 'My Location').trim().slice(0, 80),
        lat: Number(loc.lat),
        lon: Number(loc.lon),
        shelter_type: loc.shelter_type || 'rv',
        primary_radar: (loc.primary_radar || (nearestRadars(Number(loc.lat), Number(loc.lon), 1)[0]?.id) || 'KSGF').toUpperCase().slice(0, 4),
        is_primary: makePrimary,
        enabled: true,
      };
      const updated = locs.map((l) => (makePrimary ? { ...l, is_primary: false } : l));
      const idx = updated.findIndex((l) => l.id === id);
      if (idx >= 0) updated[idx] = clean; else updated.push(clean);
      if (!updated.some((l) => l.is_primary) && updated.length) updated[0].is_primary = true;
      this.saveLocations(updated);
      return clean;
    },
    deleteLocation(id) {
      let locs = this.getLocations().filter((l) => l.id !== id);
      if (locs.length && !locs.some((l) => l.is_primary)) locs[0].is_primary = true;
      this.saveLocations(locs);
    },
    getSettings() {
      try {
        return Object.assign({ coverage_mode: 'us', quiet_broad_rotation: true }, JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}'));
      } catch {
        return { coverage_mode: 'us', quiet_broad_rotation: true };
      }
    },
    saveSettings(patch) {
      const next = Object.assign(this.getSettings(), patch);
      localStorage.setItem(LS_SETTINGS, JSON.stringify(next));
      return next;
    },
  };

  // --- Client-Side Location Outlook (Open-Meteo batch: temp, dewpoint, wind, snowing, snow depth & 48h forecast) ---
  const SURFACE_STATIONS = [
    { id: 'KDFW', city: 'Dallas', state: 'TX', priority: 1, lat: 32.8998, lon: -97.0403 },
    { id: 'KIAH', city: 'Houston', state: 'TX', priority: 1, lat: 29.9902, lon: -95.3368 },
    { id: 'KELP', city: 'El Paso', state: 'TX', priority: 1, lat: 31.8072, lon: -106.3776 },
    { id: 'KOKC', city: 'Oklahoma City', state: 'OK', priority: 1, lat: 35.3931, lon: -97.6007 },
    { id: 'KMCI', city: 'Kansas City', state: 'MO', priority: 1, lat: 39.2976, lon: -94.7139 },
    { id: 'KSTL', city: 'St. Louis', state: 'MO', priority: 1, lat: 38.7487, lon: -90.3700 },
    { id: 'KMEM', city: 'Memphis', state: 'TN', priority: 1, lat: 35.0424, lon: -89.9767 },
    { id: 'KMSY', city: 'New Orleans', state: 'LA', priority: 1, lat: 29.9934, lon: -90.2580 },
    { id: 'KATL', city: 'Atlanta', state: 'GA', priority: 1, lat: 33.6407, lon: -84.4277 },
    { id: 'KMIA', city: 'Miami', state: 'FL', priority: 1, lat: 25.7959, lon: -80.2870 },
    { id: 'KCLT', city: 'Charlotte', state: 'NC', priority: 1, lat: 35.2140, lon: -80.9431 },
    { id: 'KDCA', city: 'Washington', state: 'DC', priority: 1, lat: 38.8512, lon: -77.0402 },
    { id: 'KJFK', city: 'New York', state: 'NY', priority: 1, lat: 40.6413, lon: -73.7781 },
    { id: 'KBOS', city: 'Boston', state: 'MA', priority: 1, lat: 42.3656, lon: -71.0096 },
    { id: 'KORD', city: 'Chicago', state: 'IL', priority: 1, lat: 41.9742, lon: -87.9073 },
    { id: 'KDTW', city: 'Detroit', state: 'MI', priority: 1, lat: 42.2162, lon: -83.3554 },
    { id: 'KMSP', city: 'Minneapolis', state: 'MN', priority: 1, lat: 44.8848, lon: -93.2223 },
    { id: 'KOMA', city: 'Omaha', state: 'NE', priority: 1, lat: 41.3032, lon: -95.8941 },
    { id: 'KFAR', city: 'Fargo', state: 'ND', priority: 1, lat: 46.9207, lon: -96.8158 },
    { id: 'KDEN', city: 'Denver', state: 'CO', priority: 1, lat: 39.8561, lon: -104.6737 },
    { id: 'KBIL', city: 'Billings', state: 'MT', priority: 1, lat: 45.8077, lon: -108.5429 },
    { id: 'KABQ', city: 'Albuquerque', state: 'NM', priority: 1, lat: 35.0402, lon: -106.6092 },
    { id: 'KPHX', city: 'Phoenix', state: 'AZ', priority: 1, lat: 33.4342, lon: -112.0116 },
    { id: 'KSLC', city: 'Salt Lake City', state: 'UT', priority: 1, lat: 40.7899, lon: -111.9791 },
    { id: 'KLAX', city: 'Los Angeles', state: 'CA', priority: 1, lat: 33.9416, lon: -118.4085 },
    { id: 'KSFO', city: 'San Francisco', state: 'CA', priority: 1, lat: 37.6213, lon: -122.3790 },
    { id: 'KSEA', city: 'Seattle', state: 'WA', priority: 1, lat: 47.4502, lon: -122.3088 },
    { id: 'KBOI', city: 'Boise', state: 'ID', priority: 1, lat: 43.5644, lon: -116.2228 },
    { id: 'KBPK', city: 'Mountain Home', state: 'AR', priority: 2, lat: 36.3689, lon: -92.4704 },
    { id: 'KHRO', city: 'Harrison', state: 'AR', priority: 2, lat: 36.2615, lon: -93.1547 },
    { id: 'KFYV', city: 'Fayetteville', state: 'AR', priority: 2, lat: 36.0051, lon: -94.1701 },
    { id: 'KFSM', city: 'Fort Smith', state: 'AR', priority: 2, lat: 35.3366, lon: -94.3674 },
    { id: 'KLIT', city: 'Little Rock', state: 'AR', priority: 2, lat: 34.7294, lon: -92.2243 },
    { id: 'KJBR', city: 'Jonesboro', state: 'AR', priority: 2, lat: 35.8317, lon: -90.6464 },
    { id: 'KSGF', city: 'Springfield', state: 'MO', priority: 2, lat: 37.2457, lon: -93.3886 },
    { id: 'KJLN', city: 'Joplin', state: 'MO', priority: 2, lat: 37.1518, lon: -94.4983 },
    { id: 'KCOU', city: 'Columbia', state: 'MO', priority: 2, lat: 38.8181, lon: -92.2196 },
    { id: 'KTUL', city: 'Tulsa', state: 'OK', priority: 2, lat: 36.1984, lon: -95.8881 },
    { id: 'KICT', city: 'Wichita', state: 'KS', priority: 2, lat: 37.6499, lon: -97.4331 },
    { id: 'KAMA', city: 'Amarillo', state: 'TX', priority: 2, lat: 35.2194, lon: -101.7059 },
    { id: 'KSHV', city: 'Shreveport', state: 'LA', priority: 2, lat: 32.4466, lon: -93.8256 },
    { id: 'KJAN', city: 'Jackson', state: 'MS', priority: 2, lat: 32.3112, lon: -90.0759 },
    { id: 'KBHM', city: 'Birmingham', state: 'AL', priority: 2, lat: 33.5629, lon: -86.7535 },
    { id: 'KBNA', city: 'Nashville', state: 'TN', priority: 2, lat: 36.1245, lon: -86.6782 },
    { id: 'KSDF', city: 'Louisville', state: 'KY', priority: 2, lat: 38.1741, lon: -85.7365 },
    { id: 'KIND', city: 'Indianapolis', state: 'IN', priority: 2, lat: 39.7173, lon: -86.2944 },
    { id: 'KDSM', city: 'Des Moines', state: 'IA', priority: 2, lat: 41.5340, lon: -93.6631 },
    { id: 'KBUF', city: 'Buffalo', state: 'NY', priority: 2, lat: 42.9405, lon: -78.7322 },
  ];

  function decodeWmoCode(code) {
    const c = Number(code);
    if (c >= 95) return { wx: 'T-Storm', is_wintry: false, is_thunder: true, is_snowing: false };
    if ([71, 73, 75, 77, 85, 86].includes(c)) return { wx: 'Snow', is_wintry: true, is_thunder: false, is_snowing: true };
    if ([56, 57, 66, 67].includes(c)) return { wx: 'Freezing Rain', is_wintry: true, is_thunder: false, is_snowing: false };
    if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(c)) return { wx: 'Rain', is_wintry: false, is_thunder: false, is_snowing: false };
    if ([45, 48].includes(c)) return { wx: 'Fog', is_wintry: false, is_thunder: false, is_snowing: false };
    return { wx: '', is_wintry: false, is_thunder: false, is_snowing: false };
  }

  let _surfCache = [];
  let _surfCacheTs = 0;

  async function fetchSurfaceObservations() {
    const now = Date.now();
    if (_surfCache.length && (now - _surfCacheTs) < 600000) return _surfCache;
    const lats = SURFACE_STATIONS.map((s) => s.lat.toFixed(4)).join(',');
    const lons = SURFACE_STATIONS.map((s) => s.lon.toFixed(4)).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,dew_point_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,snow_depth,snowfall&daily=snowfall_sum&forecast_days=2&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Open-Meteo HTTP ${resp.status}`);
    const data = await resp.json();
    const items = Array.isArray(data) ? data : (data ? [data] : []);
    const obs = [];
    for (let i = 0; i < Math.min(SURFACE_STATIONS.length, items.length); i++) {
      const st = SURFACE_STATIONS[i];
      const cur = (items[i] && items[i].current) || {};
      const daily = (items[i] && items[i].daily) || {};
      if (cur.temperature_2m == null) continue;
      const wmo = decodeWmoCode(cur.weather_code);
      const depthIn = cur.snow_depth != null ? Math.round(Number(cur.snow_depth) * 39.3701 * 10) / 10 : 0;
      const dailyCm = (daily.snowfall_sum || []).slice(0, 2).reduce((a, b) => a + (Number(b) || 0), 0);
      const expIn = Math.round((dailyCm / 2.54) * 10) / 10;
      const isSnowing = wmo.is_snowing || (cur.snowfall != null && Number(cur.snowfall) > 0);
      const wdir = cur.wind_direction_10m != null ? Number(cur.wind_direction_10m) : null;
      obs.push({
        id: st.id,
        city: st.city,
        state: st.state,
        priority: st.priority,
        lat: st.lat,
        lon: st.lon,
        temp_f: Math.round(Number(cur.temperature_2m) * 10) / 10,
        dewpoint_f: cur.dew_point_2m != null ? Math.round(Number(cur.dew_point_2m) * 10) / 10 : null,
        wind_mph: cur.wind_speed_10m != null ? Math.round(Number(cur.wind_speed_10m) * 10) / 10 : null,
        gust_mph: cur.wind_gusts_10m != null ? Math.round(Number(cur.wind_gusts_10m) * 10) / 10 : null,
        wind_dir_compass: wdir != null ? degToCompass(wdir) : '—',
        wx: wmo.wx,
        is_wintry: wmo.is_wintry || isSnowing,
        is_thunder: wmo.is_thunder,
        is_snowing: isSnowing,
        snow_depth_in: depthIn,
        snow_expected_in: expIn,
      });
    }
    if (obs.length) {
      _surfCache = obs;
      _surfCacheTs = now;
    }
    return obs;
  }

  window.StormEngine = {
    REGIONAL_RADARS, SHELTER_PROFILES, TIER_META,
    loadRadarSites, nearestRadars,
    fetchNwsAlerts, fetchNexradCells, fetchLsrReports, fetchSpcWatches, fetchSpcMcds, fetchSpcOutlooks, fetchLocalWeather, fetchSurfaceObservations, searchGeocode,
    fuseStormTracks, evaluateLocation, buildDrill, Store,
  };
})();
