/* =========================================================
   RotaViva GPS — Core Navigation, GPS, Routing & Alerts
   ========================================================= */

(() => {
  'use strict';

  // Posição inicial padrão (Av. Paulista, São Paulo) enquanto o GPS real carrega
  const DEFAULT_POS = { lat: -23.561414, lng: -46.655881 };
  const STORAGE_KEY_ALERTS = 'rotaviva_alerts_v1';
  const STORAGE_KEY_PREFS = 'rotaviva_prefs_v1';

  const MAP_STYLES = {
    dark: {
      label: 'Noturno (Waze)',
      uiTheme: 'dark',
      layers: [
        {
          url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        },
      ],
    },
    light: {
      label: 'Padrão (Dia)',
      uiTheme: 'light',
      layers: [
        {
          url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        },
      ],
    },
    satellite: {
      label: 'Satélite',
      uiTheme: 'dark',
      layers: [
        {
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          attribution: '&copy; Esri, Maxar, Earthstar Geographics',
          maxZoom: 19,
        },
      ],
    },
    hybrid: {
      label: 'Híbrido (Satélite + Ruas)',
      uiTheme: 'dark',
      layers: [
        {
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          attribution: '&copy; Esri',
          maxZoom: 19,
        },
        {
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
          attribution: '',
          maxZoom: 19,
          opacity: 0.9,
        },
        {
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          attribution: '',
          maxZoom: 19,
          opacity: 0.95,
        },
      ],
    },
    terrain: {
      label: 'Relevo / Topográfico',
      uiTheme: 'light',
      layers: [
        {
          url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
          attribution: '&copy; OpenStreetMap &copy; OpenTopoMap',
          maxZoom: 17,
          subdomains: 'abc',
        },
      ],
    },
    sport: {
      label: 'Treino / Ciclovias (Strava)',
      uiTheme: 'light',
      layers: [
        {
          url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
          attribution: '&copy; OpenStreetMap &copy; CyclOSM',
          maxZoom: 19,
          subdomains: 'abc',
        },
      ],
    },
  };

  const ALERT_TYPES = {
    traffic: { emoji: '🚗', label: 'Trânsito intenso', voice: 'Trânsito intenso à frente' },
    police: { emoji: '🚓', label: 'Polícia / Radar', voice: 'Atenção, polícia ou radar à frente' },
    accident: { emoji: '💥', label: 'Acidente', voice: 'Cuidado, acidente reportado à frente' },
    hazard: { emoji: '⚠️', label: 'Perigo na pista', voice: 'Perigo na pista à frente' },
    roadwork: { emoji: '🚧', label: 'Obra na via', voice: 'Obra na via à frente' },
    fuel: { emoji: '⛽', label: 'Combustível barato', voice: 'Posto com combustível reportado próximo' },
  };

  // Estado global da aplicação
  const state = {
    map: null,
    tileLayers: [],
    mapStyle: 'dark',
    theme: 'dark',
    view3D: false,
    showTrail: true,
    showAlerts: true,
    trailCoords: [],
    trailLayer: null,
    voiceEnabled: true,
    followUser: true,
    gpsWatchId: null,
    hasRealGps: false,
    userPos: { ...DEFAULT_POS },
    heading: 0,
    speedKmh: 0,
    lastGpsFix: null,
    userMarker: null,
    accuracyCircle: null,
    destMarker: null,
    destination: null,
    routes: [],
    selectedRouteIndex: 0,
    routeLayers: [],
    navigating: false,
    simulating: false,
    simTimer: null,
    simPath: [],
    simIndex: 0,
    currentStepIndex: 0,
    lastSpokenStep: -1,
    alerts: [],
    alertMarkers: new Map(),
    warnedAlertIds: new Set(),
    searchDebounce: null,
  };

  // Elementos do DOM
  const el = {
    body: document.body,
    topBar: document.getElementById('top-bar'),
    gpsDot: document.getElementById('gps-status-dot'),
    gpsText: document.getElementById('gps-status-text'),
    btnLayers: document.getElementById('btn-layers'),
    btnLayersFab: document.getElementById('btn-layers-fab'),
    btnVoice: document.getElementById('btn-voice'),
    iconVoiceOn: document.getElementById('icon-voice-on'),
    iconVoiceOff: document.getElementById('icon-voice-off'),
    btnTheme: document.getElementById('btn-theme'),
    iconSun: document.getElementById('icon-sun'),
    iconMoon: document.getElementById('icon-moon'),
    navBanner: document.getElementById('nav-banner'),
    navIcon: document.getElementById('nav-maneuver-icon'),
    navStepDist: document.getElementById('nav-step-distance'),
    navStepText: document.getElementById('nav-step-instruction'),
    btnStepsToggle: document.getElementById('btn-steps-toggle'),
    proximityToast: document.getElementById('proximity-toast'),
    proximityIcon: document.getElementById('proximity-icon'),
    proximityTitle: document.getElementById('proximity-title'),
    proximityDesc: document.getElementById('proximity-desc'),
    speedometer: document.getElementById('speedometer'),
    speedValue: document.getElementById('speed-value'),
    btnRecenter: document.getElementById('btn-recenter'),
    btnReport: document.getElementById('btn-report'),
    bottomSheet: document.getElementById('bottom-sheet'),
    panelSearch: document.getElementById('panel-search'),
    searchForm: document.getElementById('search-form'),
    searchInput: document.getElementById('search-input'),
    btnClearSearch: document.getElementById('btn-clear-search'),
    searchResults: document.getElementById('search-results'),
    quickChips: document.getElementById('quick-chips'),
    panelPreview: document.getElementById('panel-route-preview'),
    previewDestName: document.getElementById('preview-dest-name'),
    previewRouteMeta: document.getElementById('preview-route-meta'),
    routeAlternatives: document.getElementById('route-alternatives'),
    btnClosePreview: document.getElementById('btn-close-preview'),
    btnStartNav: document.getElementById('btn-start-nav'),
    btnSimulateNav: document.getElementById('btn-simulate-nav'),
    panelNavActive: document.getElementById('panel-nav-active'),
    navRemainingTime: document.getElementById('nav-remaining-time'),
    navRemainingDist: document.getElementById('nav-remaining-dist'),
    navArrivalClock: document.getElementById('nav-arrival-clock'),
    simBadge: document.getElementById('sim-badge'),
    btnStopNav: document.getElementById('btn-stop-nav'),
    stepsModal: document.getElementById('steps-modal'),
    stepsList: document.getElementById('steps-list'),
    btnCloseSteps: document.getElementById('btn-close-steps'),
    layersModal: document.getElementById('layers-modal'),
    btnCloseLayers: document.getElementById('btn-close-layers'),
    mapStyleGrid: document.getElementById('map-style-grid'),
    toggle3D: document.getElementById('toggle-3d'),
    toggleTrail: document.getElementById('toggle-trail'),
    toggleAlerts: document.getElementById('toggle-alerts'),
    btnClearTrail: document.getElementById('btn-clear-trail'),
    reportModal: document.getElementById('report-modal'),
    btnCloseReport: document.getElementById('btn-close-report'),
    toast: document.getElementById('toast'),
  };

  // =========================================================
  // Inicialização
  // =========================================================
  function init() {
    loadPrefs();
    initMap();
    initUserMarker();
    loadAlerts();
    applyViewPrefs();
    bindEvents();
    observeBottomSheet();
    startGPS();
  }

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_PREFS) || '{}');
      if (saved.mapStyle && MAP_STYLES[saved.mapStyle]) state.mapStyle = saved.mapStyle;
      if (typeof saved.view3D === 'boolean') state.view3D = saved.view3D;
      if (typeof saved.showTrail === 'boolean') state.showTrail = saved.showTrail;
      if (typeof saved.showAlerts === 'boolean') state.showAlerts = saved.showAlerts;
    } catch {
      // usa padrões
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_KEY_PREFS,
        JSON.stringify({
          mapStyle: state.mapStyle,
          view3D: state.view3D,
          showTrail: state.showTrail,
          showAlerts: state.showAlerts,
        })
      );
    } catch {
      // ignora erro de quota
    }
  }

  function observeBottomSheet() {
    const updateOffset = () => {
      if (!el.bottomSheet) return;
      const h = el.bottomSheet.offsetHeight || 220;
      document.documentElement.style.setProperty('--float-bottom', `${h + 14}px`);
    };
    updateOffset();
    if ('ResizeObserver' in window && el.bottomSheet) {
      new ResizeObserver(updateOffset).observe(el.bottomSheet);
    }
    window.addEventListener('resize', updateOffset);
  }

  function initMap() {
    state.map = L.map('map', {
      center: [DEFAULT_POS.lat, DEFAULT_POS.lng],
      zoom: 15,
      zoomControl: false,
      attributionControl: true,
    });

    setMapStyle(state.mapStyle, { silent: true });

    // Desativa auto-follow quando o usuário arrasta o mapa manualmente
    state.map.on('dragstart', () => {
      state.followUser = false;
      el.btnRecenter.classList.remove('following');
    });

    // Toque no mapa para definir destino (quando não estiver navegando)
    state.map.on('click', (e) => {
      if (state.navigating) return;
      const { lat, lng } = e.latlng;
      selectDestination({
        lat,
        lng,
        name: `Ponto no mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
      });
      reverseGeocode(lat, lng).then((address) => {
        if (address && state.destination && state.destination.lat === lat && state.destination.lng === lng) {
          state.destination.name = address;
          el.previewDestName.textContent = address;
        }
      });
    });
  }

  function setMapStyle(styleKey, { silent = false } = {}) {
    const cfg = MAP_STYLES[styleKey] || MAP_STYLES.dark;
    state.mapStyle = styleKey;
    state.theme = cfg.uiTheme;

    el.body.classList.toggle('theme-dark', cfg.uiTheme === 'dark');
    el.body.classList.toggle('theme-light', cfg.uiTheme === 'light');
    el.body.classList.toggle('map-style-dark', styleKey === 'dark');
    el.iconSun.classList.toggle('hidden', cfg.uiTheme === 'light');
    el.iconMoon.classList.toggle('hidden', cfg.uiTheme === 'dark');

    // Remove camadas anteriores
    state.tileLayers.forEach((layer) => state.map.removeLayer(layer));
    state.tileLayers = [];

    // Adiciona novas camadas do estilo selecionado
    cfg.layers.forEach((layerCfg) => {
      const opts = {
        attribution: layerCfg.attribution || '',
        maxZoom: layerCfg.maxZoom || 19,
      };
      if (layerCfg.subdomains) opts.subdomains = layerCfg.subdomains;
      if (typeof layerCfg.opacity === 'number') opts.opacity = layerCfg.opacity;
      const tile = L.tileLayer(layerCfg.url, opts).addTo(state.map);
      state.tileLayers.push(tile);
    });

    // Atualiza seleção visual no modal de camadas
    if (el.mapStyleGrid) {
      el.mapStyleGrid.querySelectorAll('.layer-card').forEach((card) => {
        card.classList.toggle('active', card.dataset.style === styleKey);
      });
    }

    savePrefs();
    if (!silent) {
      showToast(`🗺️ Mapa: ${cfg.label}`);
    }
  }

  function applyViewPrefs() {
    el.body.classList.toggle('view-3d', state.view3D);
    if (el.toggle3D) el.toggle3D.checked = state.view3D;
    if (el.toggleTrail) el.toggleTrail.checked = state.showTrail;
    if (el.toggleAlerts) el.toggleAlerts.checked = state.showAlerts;

    // Atualiza visibilidade do rastro
    if (state.trailLayer) {
      if (state.showTrail) {
        if (!state.map.hasLayer(state.trailLayer)) state.trailLayer.addTo(state.map);
      } else if (state.map.hasLayer(state.trailLayer)) {
        state.map.removeLayer(state.trailLayer);
      }
    }

    // Atualiza visibilidade dos alertas
    state.alertMarkers.forEach((marker) => {
      if (state.showAlerts) {
        if (!state.map.hasLayer(marker)) marker.addTo(state.map);
      } else if (state.map.hasLayer(marker)) {
        state.map.removeLayer(marker);
      }
    });
  }

  function appendTrailPoint(lat, lng) {
    const last = state.trailCoords[state.trailCoords.length - 1];
    if (last && haversine(last[0], last[1], lat, lng) < 8) return;

    state.trailCoords.push([lat, lng]);
    if (state.trailCoords.length > 1500) {
      state.trailCoords.shift();
    }

    if (!state.trailLayer) {
      state.trailLayer = L.polyline(state.trailCoords, {
        color: '#fc4c02', // Laranja Strava
        weight: 4.5,
        opacity: 0.9,
        lineJoin: 'round',
        lineCap: 'round',
      });
      if (state.showTrail) state.trailLayer.addTo(state.map);
    } else {
      state.trailLayer.setLatLngs(state.trailCoords);
    }
  }

  function clearTrail() {
    state.trailCoords = [];
    if (state.trailLayer) {
      state.trailLayer.setLatLngs([]);
    }
    showToast('🧹 Rastro de trajeto limpo.');
  }

  function initUserMarker() {
    const icon = L.divIcon({
      className: '',
      html: `
        <div class="user-gps-marker">
          <div class="user-gps-pulse"></div>
          <svg class="user-gps-arrow" id="user-arrow-svg" viewBox="0 0 36 36">
            <path d="M18 3 L31 31 L18 24 L5 31 Z" fill="#38bdf8" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>
          </svg>
        </div>
      `,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });

    state.userMarker = L.marker([state.userPos.lat, state.userPos.lng], {
      icon,
      zIndexOffset: 1000,
    }).addTo(state.map);

    state.accuracyCircle = L.circle([state.userPos.lat, state.userPos.lng], {
      radius: 25,
      color: '#38bdf8',
      fillColor: '#38bdf8',
      fillOpacity: 0.12,
      weight: 1,
    }).addTo(state.map);

    el.btnRecenter.classList.add('following');
  }

  // =========================================================
  // GPS Real (Geolocation API)
  // =========================================================
  function startGPS() {
    if (!('geolocation' in navigator)) {
      setGpsStatus('error', 'GPS indisponível');
      showToast('Seu navegador não suporta GPS. Use o modo Simular!');
      return;
    }

    setGpsStatus('searching', 'Buscando GPS...');

    state.gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        const now = Date.now();
        const isFirstFix = !state.hasRealGps;
        state.hasRealGps = true;

        // Se estiver simulando, não sobrescreve a posição da simulação
        if (state.simulating) return;

        let computedSpeedKmh = 0;
        let computedHeading = state.heading;

        if (typeof speed === 'number' && !Number.isNaN(speed) && speed >= 0) {
          computedSpeedKmh = speed < 1.1 ? 0 : Math.round(speed * 3.6);
        } else if (state.lastGpsFix) {
          const dt = (now - state.lastGpsFix.time) / 1000;
          if (dt >= 1.5) {
            const dMeters = haversine(state.lastGpsFix.lat, state.lastGpsFix.lng, latitude, longitude);
            const minMove = Math.max(10, (accuracy || 15) * 0.8);
            if (dMeters > minMove) {
              computedSpeedKmh = Math.min(180, Math.round((dMeters / dt) * 3.6));
              computedHeading = computeBearing(state.lastGpsFix.lat, state.lastGpsFix.lng, latitude, longitude);
            }
          }
        }

        if (typeof heading === 'number' && !Number.isNaN(heading)) {
          computedHeading = heading;
        }

        state.lastGpsFix = { lat: latitude, lng: longitude, time: now };
        updateUserPosition(latitude, longitude, computedHeading, computedSpeedKmh, accuracy);
        setGpsStatus('ok', `GPS ±${Math.round(accuracy || 10)}m`);

        if (isFirstFix) {
          state.map.setView([latitude, longitude], 16, { animate: true });
          seedInitialAlertsIfEmpty(latitude, longitude);
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('error', 'GPS sem permissão');
          showToast('Permita o GPS ou teste com "Simular" em qualquer rota.');
        } else {
          setGpsStatus('error', 'Sinal GPS fraco');
        }
        seedInitialAlertsIfEmpty(state.userPos.lat, state.userPos.lng);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 12000,
      }
    );
  }

  function setGpsStatus(status, text) {
    el.gpsDot.classList.remove('gps-ok', 'gps-error');
    if (status === 'ok') el.gpsDot.classList.add('gps-ok');
    if (status === 'error') el.gpsDot.classList.add('gps-error');
    el.gpsText.textContent = text;
  }

  function updateUserPosition(lat, lng, heading, speedKmh, accuracy = 15) {
    state.userPos = { lat, lng };
    state.heading = heading;
    state.speedKmh = speedKmh;

    state.userMarker.setLatLng([lat, lng]);
    state.accuracyCircle.setLatLng([lat, lng]);
    state.accuracyCircle.setRadius(Math.min(Math.max(accuracy, 10), 120));

    const arrowSvg = document.getElementById('user-arrow-svg');
    if (arrowSvg) {
      arrowSvg.style.transform = `rotate(${Math.round(heading)}deg)`;
    }

    el.speedValue.textContent = String(speedKmh);
    el.speedometer.classList.toggle('speed-high', speedKmh >= 80);

    if (state.hasRealGps || state.simulating) {
      appendTrailPoint(lat, lng);
    }

    if (state.followUser) {
      state.map.panTo([lat, lng], { animate: true, duration: 0.4 });
    }

    if (state.navigating && !state.simulating) {
      updateNavigationProgress(lat, lng);
    }

    checkNearbyAlerts(lat, lng);
  }

  // =========================================================
  // Busca de endereços & Geocodificação (Nominatim OSM)
  // =========================================================
  async function searchPlaces(query) {
    const trimmed = query.trim();
    if (!trimmed) {
      el.searchResults.classList.add('hidden');
      return;
    }

    el.searchResults.classList.remove('hidden');
    el.searchResults.innerHTML = '<div class="search-empty">Buscando locais próximos...</div>';

    // Viewbox aproximado de ~30km em torno do usuário para priorizar resultados locais
    const dLat = 0.25;
    const dLng = 0.25;
    const { lat, lng } = state.userPos;
    const viewbox = `${lng - dLng},${lat + dLat},${lng + dLng},${lat - dLat}`;

    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&addressdetails=1&accept-language=pt-BR&viewbox=${encodeURIComponent(viewbox)}&q=${encodeURIComponent(trimmed)}`;

    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('Erro na busca');
      const items = await res.json();

      if (!items.length) {
        el.searchResults.innerHTML = '<div class="search-empty">Nenhum local encontrado. Tente outro endereço ou toque no mapa.</div>';
        return;
      }

      el.searchResults.innerHTML = '';
      items.forEach((item) => {
        const parts = item.display_name.split(',');
        const title = parts[0].trim();
        const sub = parts.slice(1, 4).join(',').trim();
        const distMeters = haversine(lat, lng, parseFloat(item.lat), parseFloat(item.lon));

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-item';
        btn.innerHTML = `
          <span class="search-item-pin">📍</span>
          <span class="search-item-text">
            <span class="search-item-title">${escapeHtml(title)}</span>
            <span class="search-item-sub">${escapeHtml(sub)} • ${formatDistance(distMeters)}</span>
          </span>
        `;
        btn.addEventListener('click', () => {
          el.searchResults.classList.add('hidden');
          el.searchInput.blur();
          selectDestination({
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon),
            name: title,
          });
        });
        el.searchResults.appendChild(btn);
      });
    } catch {
      el.searchResults.innerHTML = '<div class="search-empty">Não foi possível buscar agora. Toque no mapa para escolher um destino.</div>';
    }
  }

  async function reverseGeocode(lat, lng) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&accept-language=pt-BR&lat=${lat}&lon=${lng}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.address) {
        const road = data.address.road || data.address.pedestrian || data.address.suburb;
        const number = data.address.house_number ? `, ${data.address.house_number}` : '';
        if (road) return `${road}${number}`;
      }
      return data.display_name ? data.display_name.split(',')[0] : null;
    } catch {
      return null;
    }
  }

  // =========================================================
  // Cálculo de Rotas (OSRM Public API)
  // =========================================================
  async function selectDestination(dest) {
    state.destination = dest;

    if (state.destMarker) {
      state.map.removeLayer(state.destMarker);
    }

    const destIcon = L.divIcon({
      className: '',
      html: `<div style="font-size:28px;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.5));transform:translate(-4px,-22px);">🏁</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    state.destMarker = L.marker([dest.lat, dest.lng], { icon: destIcon }).addTo(state.map);

    el.previewDestName.textContent = dest.name;
    el.previewRouteMeta.textContent = 'Calculando melhor rota...';
    el.routeAlternatives.classList.add('hidden');
    showPanel('preview');

    const { lat, lng } = state.userPos;
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${lng},${lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson&steps=true&alternatives=true`;

    try {
      const res = await fetch(osrmUrl);
      if (!res.ok) throw new Error('OSRM error');
      const data = await res.json();

      if (!data.routes || !data.routes.length) {
        throw new Error('Sem rotas');
      }

      state.routes = data.routes;
      state.selectedRouteIndex = 0;
      renderRoutes();
    } catch {
      // Fallback caso o servidor público OSRM esteja indisponível
      const dist = haversine(lat, lng, dest.lat, dest.lng);
      const duration = Math.max(60, Math.round(dist / 11)); // ~40 km/h médio
      state.routes = [
        {
          distance: dist,
          duration,
          geometry: {
            type: 'LineString',
            coordinates: [
              [lng, lat],
              [dest.lng, dest.lat],
            ],
          },
          legs: [
            {
              steps: [
                {
                  distance: dist,
                  duration,
                  name: dest.name,
                  maneuver: { type: 'depart', modifier: 'straight', location: [lng, lat] },
                },
                {
                  distance: 0,
                  duration: 0,
                  name: dest.name,
                  maneuver: { type: 'arrive', location: [dest.lng, dest.lat] },
                },
              ],
            },
          ],
        },
      ];
      state.selectedRouteIndex = 0;
      renderRoutes();
      showToast('Rota direta exibida (servidor de rotas ocupado).');
    }
  }

  function clearRouteLayers() {
    state.routeLayers.forEach((layer) => state.map.removeLayer(layer));
    state.routeLayers = [];
  }

  function renderRoutes() {
    clearRouteLayers();

    // Desenha alternativas primeiro e a rota ativa por cima
    state.routes.forEach((route, idx) => {
      if (idx === state.selectedRouteIndex) return;
      const latlngs = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
      const poly = L.polyline(latlngs, {
        color: '#64748b',
        weight: 6,
        opacity: 0.55,
        dashArray: '8 8',
      })
        .on('click', () => {
          state.selectedRouteIndex = idx;
          renderRoutes();
        })
        .addTo(state.map);
      state.routeLayers.push(poly);
    });

    const activeRoute = state.routes[state.selectedRouteIndex];
    const activeCoords = activeRoute.geometry.coordinates.map(([lon, lat]) => [lat, lon]);

    // Borda externa para destaque visual estilo Waze
    const outline = L.polyline(activeCoords, {
      color: '#0369a1',
      weight: 10,
      opacity: 0.75,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(state.map);

    const mainLine = L.polyline(activeCoords, {
      color: '#38bdf8',
      weight: 6,
      opacity: 1,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(state.map);

    state.routeLayers.push(outline, mainLine);

    if (!state.navigating) {
      state.followUser = false;
      el.btnRecenter.classList.remove('following');
      state.map.fitBounds(mainLine.getBounds(), {
        paddingTopLeft: [36, 90],
        paddingBottomRight: [36, 260],
      });
    }

    // Atualiza resumo da prévia
    el.previewRouteMeta.textContent = `${formatDuration(activeRoute.duration)} • ${formatDistance(activeRoute.distance)} • Chegada às ${formatArrivalTime(activeRoute.duration)}`;

    // Alternativas
    if (state.routes.length > 1) {
      el.routeAlternatives.classList.remove('hidden');
      el.routeAlternatives.innerHTML = '';
      state.routes.forEach((r, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `alt-route-btn ${idx === state.selectedRouteIndex ? 'active' : ''}`;
        btn.innerHTML = `
          <div class="alt-route-time">Rota ${idx + 1}: ${formatDuration(r.duration)}</div>
          <div class="alt-route-dist">${formatDistance(r.distance)}</div>
        `;
        btn.addEventListener('click', () => {
          state.selectedRouteIndex = idx;
          renderRoutes();
        });
        el.routeAlternatives.appendChild(btn);
      });
    } else {
      el.routeAlternatives.classList.add('hidden');
    }
  }

  // =========================================================
  // Navegação Turn-by-Turn & Simulação
  // =========================================================
  function startNavigation({ simulate = false } = {}) {
    const route = state.routes[state.selectedRouteIndex];
    if (!route) return;

    state.navigating = true;
    state.simulating = simulate;
    state.currentStepIndex = 0;
    state.lastSpokenStep = -1;
    state.followUser = true;
    state.warnedAlertIds.clear();

    el.body.classList.add('nav-mode');
    el.topBar.classList.add('hidden');
    el.navBanner.classList.remove('hidden');
    el.btnLayersFab.classList.remove('hidden');
    el.simBadge.classList.toggle('hidden', !simulate);
    el.btnRecenter.classList.add('following');
    showPanel('nav');

    renderRoutes();
    renderStepsModal();

    const steps = getActiveSteps();
    updateNavBanner(steps[0], steps[0] ? steps[0].distance : route.distance);
    updateEtaUI(route.duration, route.distance);

    state.map.setView([state.userPos.lat, state.userPos.lng], 17, { animate: true });

    const firstInstruction = steps[0] ? formatManeuverText(steps[0]) : 'Siga a rota indicada';
    speak(`Iniciando navegação para ${state.destination.name}. ${firstInstruction}.`);
    state.lastSpokenStep = 0;

    if (simulate) {
      startSimulation(route);
    }
  }

  function stopNavigation() {
    if (state.simTimer) {
      clearInterval(state.simTimer);
      state.simTimer = null;
    }

    state.navigating = false;
    state.simulating = false;
    el.body.classList.remove('nav-mode');
    el.topBar.classList.remove('hidden');
    el.navBanner.classList.add('hidden');
    el.btnLayersFab.classList.add('hidden');
    el.proximityToast.classList.add('hidden');

    if (state.routes.length) {
      showPanel('preview');
      renderRoutes();
    } else {
      showPanel('search');
    }
    el.speedValue.textContent = '0';
  }

  function cancelRoute() {
    stopNavigation();
    clearRouteLayers();
    if (state.destMarker) {
      state.map.removeLayer(state.destMarker);
      state.destMarker = null;
    }
    state.routes = [];
    state.destination = null;
    showPanel('search');
    recenterOnUser();
  }

  function startSimulation(route) {
    // Interpola pontos ao longo da geometria para movimento suave
    const rawCoords = route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    const densePath = interpolatePath(rawCoords, 18); // ~18m por passo
    state.simPath = densePath;
    state.simIndex = 0;

    if (state.simTimer) clearInterval(state.simTimer);

    state.simTimer = setInterval(() => {
      if (!state.navigating || !state.simulating) return;

      const idx = state.simIndex;
      if (idx >= state.simPath.length - 1) {
        const last = state.simPath[state.simPath.length - 1];
        updateUserPosition(last.lat, last.lng, state.heading, 0, 10);
        updateNavBanner({ maneuver: { type: 'arrive' }, name: state.destination.name }, 0);
        updateEtaUI(0, 0);
        speak('Você chegou ao seu destino!');
        showToast('🏁 Você chegou ao destino!');
        clearInterval(state.simTimer);
        state.simTimer = null;
        setTimeout(() => {
          if (state.simulating) stopNavigation();
        }, 3500);
        return;
      }

      const curr = state.simPath[idx];
      const next = state.simPath[idx + 1];
      const bearing = computeBearing(curr.lat, curr.lng, next.lat, next.lng);
      // Velocidade simulada realista (entre 42 e 64 km/h)
      const simSpeed = Math.round(48 + Math.sin(idx * 0.25) * 12);

      updateUserPosition(curr.lat, curr.lng, bearing, simSpeed, 12);
      updateNavigationProgress(curr.lat, curr.lng);

      state.simIndex += 1;
    }, 320);
  }

  function updateNavigationProgress(lat, lng) {
    const route = state.routes[state.selectedRouteIndex];
    if (!route) return;
    const steps = getActiveSteps();
    if (!steps.length) return;

    // Avança etapa quando chegar perto da próxima manobra
    let stepIdx = state.currentStepIndex;
    while (stepIdx < steps.length - 1) {
      const nextStep = steps[stepIdx + 1];
      const [mLng, mLat] = nextStep.maneuver.location;
      const distToNext = haversine(lat, lng, mLat, mLng);
      if (distToNext < 35) {
        stepIdx += 1;
      } else {
        break;
      }
    }

    if (stepIdx !== state.currentStepIndex) {
      state.currentStepIndex = stepIdx;
      renderStepsModal();
    }

    const activeStep = steps[stepIdx];
    const nextStep = steps[stepIdx + 1];

    let distToManeuver = activeStep.distance;
    if (nextStep) {
      const [mLng, mLat] = nextStep.maneuver.location;
      distToManeuver = haversine(lat, lng, mLat, mLng);
    } else if (state.destination) {
      distToManeuver = haversine(lat, lng, state.destination.lat, state.destination.lng);
    }

    updateNavBanner(nextStep || activeStep, distToManeuver);

    if (stepIdx !== state.lastSpokenStep) {
      state.lastSpokenStep = stepIdx;
      const toSpeak = nextStep
        ? `Em ${formatDistanceSpeech(distToManeuver)}, ${formatManeuverText(nextStep)}`
        : formatManeuverText(activeStep);
      speak(toSpeak);
    }

    // Estima distância e tempo restantes
    let remainingDist = distToManeuver;
    let remainingTime = 0;
    for (let i = stepIdx + 1; i < steps.length; i += 1) {
      remainingDist += steps[i].distance;
      remainingTime += steps[i].duration;
    }
    const currentStepRatio = activeStep.distance > 0 ? Math.min(1, distToManeuver / activeStep.distance) : 0;
    remainingTime += (activeStep.duration || 0) * currentStepRatio;

    updateEtaUI(remainingTime, remainingDist);

    // Detecta chegada no modo GPS real
    if (!state.simulating && state.destination) {
      const distToDest = haversine(lat, lng, state.destination.lat, state.destination.lng);
      if (distToDest < 25) {
        speak('Você chegou ao seu destino!');
        showToast('🏁 Você chegou ao destino!');
        stopNavigation();
      }
    }
  }

  function getActiveSteps() {
    const route = state.routes[state.selectedRouteIndex];
    if (!route || !route.legs || !route.legs[0]) return [];
    return route.legs[0].steps || [];
  }

  function updateNavBanner(step, distanceMeters) {
    if (!step) return;
    el.navIcon.textContent = getManeuverIcon(step.maneuver);
    el.navStepDist.textContent = formatDistance(distanceMeters);
    el.navStepText.textContent = formatManeuverText(step);
  }

  function updateEtaUI(durationSeconds, distanceMeters) {
    el.navRemainingTime.textContent = formatDuration(durationSeconds);
    el.navRemainingDist.textContent = formatDistance(distanceMeters);
    el.navArrivalClock.textContent = formatArrivalTime(durationSeconds);
  }

  function renderStepsModal() {
    const steps = getActiveSteps();
    el.stepsList.innerHTML = '';
    steps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = `step-row ${idx === state.currentStepIndex ? 'current' : ''}`;
      li.innerHTML = `
        <span class="step-icon">${getManeuverIcon(step.maneuver)}</span>
        <span class="step-text">${escapeHtml(formatManeuverText(step))}</span>
        <span class="step-dist">${formatDistance(step.distance)}</span>
      `;
      el.stepsList.appendChild(li);
    });
  }

  // =========================================================
  // Alertas Comunitários Estilo Waze (Persistidos em localStorage)
  // =========================================================
  function loadAlerts() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_ALERTS) || '[]');
      if (Array.isArray(saved)) {
        state.alerts = saved;
      }
    } catch {
      state.alerts = [];
    }
    state.alerts.forEach(addAlertMarker);
    // Se ainda não houver alertas, cria alguns de exemplo perto da posição inicial
    if (!state.alerts.length) {
      seedInitialAlertsIfEmpty(DEFAULT_POS.lat, DEFAULT_POS.lng);
    }
  }

  function saveAlerts() {
    try {
      localStorage.setItem(STORAGE_KEY_ALERTS, JSON.stringify(state.alerts));
    } catch {
      // ignora erro de quota
    }
  }

  function seedInitialAlertsIfEmpty(lat, lng) {
    if (state.alerts.length > 0) return;
    const now = Date.now();
    const samples = [
      { type: 'police', dLat: 0.0032, dLng: 0.0028, votes: 4 },
      { type: 'traffic', dLat: -0.0024, dLng: 0.0041, votes: 7 },
      { type: 'hazard', dLat: 0.0018, dLng: -0.0036, votes: 2 },
    ];
    samples.forEach((s, i) => {
      const alertObj = {
        id: `seed-${now}-${i}`,
        type: s.type,
        lat: lat + s.dLat,
        lng: lng + s.dLng,
        createdAt: now - (i + 1) * 420000,
        votes: s.votes,
      };
      state.alerts.push(alertObj);
      addAlertMarker(alertObj);
    });
    saveAlerts();
  }

  function reportAlert(type) {
    const info = ALERT_TYPES[type];
    if (!info) return;

    const pos = state.hasRealGps || state.navigating ? state.userPos : state.map.getCenter();
    const alertObj = {
      id: `alert-${Date.now()}`,
      type,
      lat: pos.lat,
      lng: pos.lng,
      createdAt: Date.now(),
      votes: 1,
    };

    state.alerts.push(alertObj);
    saveAlerts();
    addAlertMarker(alertObj);
    el.reportModal.classList.add('hidden');
    showToast(`${info.emoji} Alerta "${info.label}" enviado!`);
    speak(`Alerta de ${info.label} registrado.`);
  }

  function addAlertMarker(alertObj) {
    const info = ALERT_TYPES[alertObj.type] || ALERT_TYPES.hazard;
    const icon = L.divIcon({
      className: '',
      html: `<div class="alert-pin type-${alertObj.type}">${info.emoji}</div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    const marker = L.marker([alertObj.lat, alertObj.lng], { icon });
    if (state.showAlerts) {
      marker.addTo(state.map);
    }

    const buildPopupContent = () => {
      const minsAgo = Math.max(1, Math.round((Date.now() - alertObj.createdAt) / 60000));
      const wrap = document.createElement('div');
      wrap.className = 'alert-popup';
      wrap.innerHTML = `
        <div class="alert-popup-title">${info.emoji} ${info.label}</div>
        <div class="alert-popup-meta">Reportado há ${minsAgo} min • 👍 ${alertObj.votes}</div>
        <div class="alert-popup-actions">
          <button type="button" class="popup-btn confirm">👍 Ainda está lá</button>
          <button type="button" class="popup-btn dismiss">👎 Não está</button>
        </div>
      `;
      wrap.querySelector('.confirm').addEventListener('click', () => {
        alertObj.votes += 1;
        saveAlerts();
        marker.setPopupContent(buildPopupContent());
        showToast('Obrigado por confirmar!');
      });
      wrap.querySelector('.dismiss').addEventListener('click', () => {
        removeAlert(alertObj.id);
        showToast('Alerta removido do mapa.');
      });
      return wrap;
    };

    marker.bindPopup(buildPopupContent);
    state.alertMarkers.set(alertObj.id, marker);
  }

  function removeAlert(id) {
    const marker = state.alertMarkers.get(id);
    if (marker) {
      state.map.removeLayer(marker);
      state.alertMarkers.delete(id);
    }
    state.alerts = state.alerts.filter((a) => a.id !== id);
    saveAlerts();
  }

  function checkNearbyAlerts(lat, lng) {
    if (!state.navigating) return;

    for (const alertObj of state.alerts) {
      if (state.warnedAlertIds.has(alertObj.id)) continue;
      const dist = haversine(lat, lng, alertObj.lat, alertObj.lng);
      if (dist <= 350) {
        state.warnedAlertIds.add(alertObj.id);
        const info = ALERT_TYPES[alertObj.type] || ALERT_TYPES.hazard;
        el.proximityIcon.textContent = info.emoji;
        el.proximityTitle.textContent = info.label;
        el.proximityDesc.textContent = `A cerca de ${formatDistance(dist)} de você`;
        el.proximityToast.classList.remove('hidden');
        speak(info.voice);

        setTimeout(() => {
          el.proximityToast.classList.add('hidden');
        }, 5500);
        break;
      }
    }
  }

  // =========================================================
  // Voz (Web Speech API - pt-BR)
  // =========================================================
  function speak(text) {
    if (!state.voiceEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'pt-BR';
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignora em navegadores sem síntese
    }
  }

  // =========================================================
  // Eventos da Interface
  // =========================================================
  function bindEvents() {
    // Alternar voz
    el.btnVoice.addEventListener('click', () => {
      state.voiceEnabled = !state.voiceEnabled;
      el.btnVoice.classList.toggle('muted', !state.voiceEnabled);
      el.iconVoiceOn.classList.toggle('hidden', !state.voiceEnabled);
      el.iconVoiceOff.classList.toggle('hidden', state.voiceEnabled);
      showToast(state.voiceEnabled ? '🔊 Voz de navegação ativada' : '🔇 Voz silenciada');
      if (!state.voiceEnabled && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    });

    // Alternar tema dia/noite rápido
    el.btnTheme.addEventListener('click', () => {
      setMapStyle(state.mapStyle === 'dark' ? 'light' : 'dark');
    });

    // Modal de camadas / estilos de visualização
    const openLayersModal = () => el.layersModal.classList.remove('hidden');
    el.btnLayers.addEventListener('click', openLayersModal);
    el.btnLayersFab.addEventListener('click', openLayersModal);
    el.btnCloseLayers.addEventListener('click', () => el.layersModal.classList.add('hidden'));
    el.layersModal.addEventListener('click', (e) => {
      if (e.target === el.layersModal) el.layersModal.classList.add('hidden');
    });

    el.mapStyleGrid.querySelectorAll('.layer-card').forEach((card) => {
      card.addEventListener('click', () => {
        setMapStyle(card.dataset.style);
      });
    });

    el.toggle3D.addEventListener('change', () => {
      state.view3D = el.toggle3D.checked;
      applyViewPrefs();
      savePrefs();
      showToast(state.view3D ? '📐 Visão 3D ativada' : '🗺️ Visão 2D padrão');
    });

    el.toggleTrail.addEventListener('change', () => {
      state.showTrail = el.toggleTrail.checked;
      applyViewPrefs();
      savePrefs();
    });

    el.toggleAlerts.addEventListener('change', () => {
      state.showAlerts = el.toggleAlerts.checked;
      applyViewPrefs();
      savePrefs();
    });

    el.btnClearTrail.addEventListener('click', clearTrail);

    // Centralizar no GPS
    el.btnRecenter.addEventListener('click', recenterOnUser);

    // Abrir modal de reportar alerta
    el.btnReport.addEventListener('click', () => {
      el.reportModal.classList.remove('hidden');
    });
    el.btnCloseReport.addEventListener('click', () => {
      el.reportModal.classList.add('hidden');
    });
    el.reportModal.addEventListener('click', (e) => {
      if (e.target === el.reportModal) el.reportModal.classList.add('hidden');
    });
    el.reportModal.querySelectorAll('.report-option').forEach((btn) => {
      btn.addEventListener('click', () => reportAlert(btn.dataset.type));
    });

    // Busca
    el.searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      searchPlaces(el.searchInput.value);
    });

    el.searchInput.addEventListener('input', () => {
      const val = el.searchInput.value;
      el.btnClearSearch.classList.toggle('hidden', !val.length);
      clearTimeout(state.searchDebounce);
      if (!val.trim()) {
        el.searchResults.classList.add('hidden');
        return;
      }
      state.searchDebounce = setTimeout(() => searchPlaces(val), 450);
    });

    el.btnClearSearch.addEventListener('click', () => {
      el.searchInput.value = '';
      el.btnClearSearch.classList.add('hidden');
      el.searchResults.classList.add('hidden');
      el.searchInput.focus();
    });

    // Chips rápidos
    el.quickChips.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const q = chip.dataset.query;
        el.searchInput.value = q;
        el.btnClearSearch.classList.remove('hidden');
        searchPlaces(q);
      });
    });

    // Prévia & Navegação
    el.btnClosePreview.addEventListener('click', cancelRoute);
    el.btnStartNav.addEventListener('click', () => startNavigation({ simulate: false }));
    el.btnSimulateNav.addEventListener('click', () => startNavigation({ simulate: true }));
    el.btnStopNav.addEventListener('click', stopNavigation);

    // Modal de etapas
    el.btnStepsToggle.addEventListener('click', () => {
      renderStepsModal();
      el.stepsModal.classList.remove('hidden');
    });
    el.btnCloseSteps.addEventListener('click', () => {
      el.stepsModal.classList.add('hidden');
    });
    el.stepsModal.addEventListener('click', (e) => {
      if (e.target === el.stepsModal) el.stepsModal.classList.add('hidden');
    });
  }

  function recenterOnUser() {
    state.followUser = true;
    el.btnRecenter.classList.add('following');
    state.map.setView([state.userPos.lat, state.userPos.lng], state.navigating ? 17 : 16, { animate: true });
  }

  function showPanel(mode) {
    el.panelSearch.classList.toggle('hidden', mode !== 'search');
    el.panelPreview.classList.toggle('hidden', mode !== 'preview');
    el.panelNavActive.classList.toggle('hidden', mode !== 'nav');
  }

  let toastTimeout = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.toast.classList.add('hidden'), 3200);
  }

  // =========================================================
  // Utilitários de Geografia, Formatação e Manobras em PT-BR
  // =========================================================
  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function computeBearing(lat1, lon1, lat2, lon2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const toDeg = (r) => (r * 180) / Math.PI;
    const dLon = toRad(lon2 - lon1);
    const y = Math.sin(dLon) * Math.cos(toRad(lat2));
    const x =
      Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
      Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function interpolatePath(coords, stepMeters) {
    if (coords.length < 2) return coords;
    const out = [];
    for (let i = 0; i < coords.length - 1; i += 1) {
      const a = coords[i];
      const b = coords[i + 1];
      const dist = haversine(a.lat, a.lng, b.lat, b.lng);
      const count = Math.max(1, Math.round(dist / stepMeters));
      for (let j = 0; j < count; j += 1) {
        const t = j / count;
        out.push({
          lat: a.lat + (b.lat - a.lat) * t,
          lng: a.lng + (b.lng - a.lng) * t,
        });
      }
    }
    out.push(coords[coords.length - 1]);
    return out;
  }

  function formatDistance(meters) {
    if (meters < 1000) {
      const rounded = Math.max(10, Math.round(meters / 10) * 10);
      return `${rounded} m`;
    }
    return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
  }

  function formatDistanceSpeech(meters) {
    if (meters < 1000) {
      return `${Math.max(20, Math.round(meters / 10) * 10)} metros`;
    }
    return `${(meters / 1000).toFixed(1).replace('.', ' vírgula ')} quilômetros`;
  }

  function formatDuration(seconds) {
    const mins = Math.max(1, Math.round(seconds / 60));
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  function formatArrivalTime(seconds) {
    const arrival = new Date(Date.now() + seconds * 1000);
    return arrival.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function getManeuverIcon(maneuver = {}) {
    const { type, modifier } = maneuver;
    if (type === 'arrive') return '🏁';
    if (type === 'roundabout' || type === 'rotary') return '🔄';
    if (modifier === 'left' || modifier === 'sharp left') return '⬅️';
    if (modifier === 'right' || modifier === 'sharp right') return '➡️';
    if (modifier === 'slight left') return '↖️';
    if (modifier === 'slight right') return '↗️';
    if (modifier === 'uturn') return '↩️';
    return '⬆️';
  }

  function formatManeuverText(step) {
    const m = step.maneuver || {};
    const street = step.name ? ` na ${step.name}` : '';
    const mod = m.modifier || '';

    if (m.type === 'arrive') return 'Você chegou ao seu destino';
    if (m.type === 'depart') return `Siga em frente${street}`;
    if (m.type === 'roundabout' || m.type === 'rotary') {
      const exit = m.exit ? `pegue a ${m.exit}ª saída` : 'entre na rotatória';
      return `Na rotatória, ${exit}${street}`;
    }
    if (mod === 'uturn') return `Faça o retorno${street}`;
    if (mod === 'right' || mod === 'sharp right') return `Vire à direita${street}`;
    if (mod === 'left' || mod === 'sharp left') return `Vire à esquerda${street}`;
    if (mod === 'slight right') return `Mantenha-se à direita${street}`;
    if (mod === 'slight left') return `Mantenha-se à esquerda${street}`;
    return `Continue em frente${street}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  init();
})();
