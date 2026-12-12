const REPORT_CONFIG = {
    dataUrl: 'https://quishing-track.mariomegu-learn.workers.dev/',
    refreshMs: 15000
};

let allRows = [];
let autoRefresh = true;
let refreshTimer = null;
let geoMap = null;
let markersLayer = null;
let lastBoundsKey = '';
let lastBoundsList = [];
let prevRowCount = -1;
let toastTimer = null;
const geoCache = loadGeoCache();
const markerByKey = {};

document.addEventListener('DOMContentLoaded', function() {
    initMap();
    bindControls();
    fetchData();
    startAutoRefresh();
});

function loadGeoCache() {
    try {
        return JSON.parse(localStorage.getItem('quishing_geo_cache_v1') || '{}');
    } catch (err) {
        return {};
    }
}

function saveGeoCache() {
    try {
        localStorage.setItem('quishing_geo_cache_v1', JSON.stringify(geoCache));
    } catch (err) { /* sin almacenamiento */ }
}

function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() { toast.hidden = true; }, 3200);
}

function bindControls() {
    const refreshBtn = document.getElementById('refreshBtn');
    const toggleAutoBtn = document.getElementById('toggleAutoBtn');
    const copySummaryBtn = document.getElementById('copySummaryBtn');
    const fitMapBtn = document.getElementById('fitMapBtn');
    const searchInput = document.getElementById('searchInput');
    const srcFilter = document.getElementById('srcFilter');
    const onlyNamed = document.getElementById('onlyNamed');
    const exportCsvBtn = document.getElementById('exportCsvBtn');
    const detailModal = document.getElementById('detailModal');
    const closeDetailBtn = document.getElementById('closeDetailBtn');

    refreshBtn.addEventListener('click', function() { fetchData(true); });

    toggleAutoBtn.addEventListener('click', function() {
        autoRefresh = !autoRefresh;
        toggleAutoBtn.setAttribute('aria-pressed', String(autoRefresh));
        toggleAutoBtn.querySelector('.material-symbols-outlined').textContent = autoRefresh ? 'pause' : 'play_arrow';
        toggleAutoBtn.querySelector('span:last-child').textContent = autoRefresh ? 'Pausar' : 'Reanudar';
        updateLivePill(autoRefresh ? 'ok' : 'paused');
        if (autoRefresh) startAutoRefresh();
        else clearInterval(refreshTimer);
    });

    if (copySummaryBtn) {
        copySummaryBtn.addEventListener('click', copyExecutiveSummary);
    }
    if (fitMapBtn) {
        fitMapBtn.addEventListener('click', function() {
            if (!geoMap || !lastBoundsList.length) return;
            if (lastBoundsList.length === 1) geoMap.setView(lastBoundsList[0], 14);
            else geoMap.fitBounds(lastBoundsList, { padding: [36, 36], maxZoom: 15 });
        });
    }

    searchInput.addEventListener('input', renderTable);
    srcFilter.addEventListener('change', function() {
        renderAnalytics();
        renderTable();
    });
    onlyNamed.addEventListener('change', renderTable);
    exportCsvBtn.addEventListener('click', exportCsv);

    if (closeDetailBtn && detailModal) {
        closeDetailBtn.addEventListener('click', function() { detailModal.close(); });
        detailModal.addEventListener('click', function(e) {
            if (e.target === detailModal) detailModal.close();
        });
    }
}

function startAutoRefresh() {
    clearInterval(refreshTimer);
    refreshTimer = setInterval(function() {
        if (autoRefresh && !document.hidden) fetchData(false);
    }, REPORT_CONFIG.refreshMs);
}

function updateLivePill(state) {
    const dot = document.getElementById('liveDot');
    const status = document.getElementById('liveStatus');
    dot.className = 'pill__dot';
    if (state === 'ok') {
        status.textContent = 'En vivo · 15 s';
    } else if (state === 'paused') {
        dot.classList.add('is-paused');
        status.textContent = 'En pausa';
    } else {
        dot.classList.add('is-error');
        status.textContent = 'Sin conexión';
    }
}

function fetchData(manual) {
    const refreshBtn = document.getElementById('refreshBtn');
    const errorBanner = document.getElementById('errorBanner');
    if (manual) refreshBtn.disabled = true;

    fetch(REPORT_CONFIG.dataUrl, { method: 'GET', cache: 'no-store' })
        .then(function(res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        })
        .then(function(data) {
            if (!data || !Array.isArray(data.rows)) {
                throw new Error('Respuesta inválida del endpoint.');
            }
            errorBanner.hidden = true;
            const incoming = data.rows.slice().reverse();
            if (prevRowCount !== -1 && incoming.length > prevRowCount) {
                const newest = incoming[0];
                showToast('Nuevo escaneo: ' + (newest.name || newest.src || 'visitante'));
            }
            prevRowCount = incoming.length;
            allRows = incoming;

            updateLivePill(autoRefresh ? 'ok' : 'paused');
            document.getElementById('lastUpdated').textContent =
                'Actualizado ' + new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

            populateSrcFilter();
            renderKpis();
            renderFunnel();
            renderAnalytics();
            renderActivityFeed();
            renderTable();
            updateMap();
        })
        .catch(function(err) {
            updateLivePill('error');
            errorBanner.hidden = false;
            errorBanner.textContent = 'No se pudieron leer los datos en vivo (' + err.message + ').';
        })
        .finally(function() {
            refreshBtn.disabled = false;
        });
}

function populateSrcFilter() {
    const select = document.getElementById('srcFilter');
    const current = select.value;
    const sources = Array.from(new Set(allRows.map(function(r) { return r.src || 'directo'; }))).sort();

    select.textContent = '';
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'Todos los QR (src)';
    select.appendChild(allOpt);

    sources.forEach(function(src) {
        const opt = document.createElement('option');
        opt.value = src;
        opt.textContent = src;
        select.appendChild(opt);
    });
    select.value = sources.includes(current) ? current : '';
}

function getFilteredRows() {
    const query = document.getElementById('searchInput').value.trim().toLowerCase();
    const src = document.getElementById('srcFilter').value;
    const onlyNamed = document.getElementById('onlyNamed').checked;

    return allRows.filter(function(r) {
        if (src && (r.src || 'directo') !== src) return false;
        if (onlyNamed && !String(r.name || '').trim()) return false;
        if (!query) return true;
        const haystack = [
            r.src, r.name, r.event, r.os, r.model, r.browser,
            r.city, r.country, r.ip, r.isp, r.deviceId
        ].join(' ').toLowerCase();
        return haystack.indexOf(query) !== -1;
    });
}

function hasGps(r) {
    return r.lat !== '' && r.lon !== '' && r.lat != null && r.lon != null && !isNaN(parseFloat(r.lat)) && !isNaN(parseFloat(r.lon));
}

function renderKpis() {
    const total = allRows.length;
    const namedCount = allRows.filter(function(r) { return String(r.name || '').trim().length > 0; }).length;
    const uniqueSrc = new Set(allRows.map(function(r) { return r.src || 'directo'; })).size;
    const uniqueDevices = new Set(allRows.map(function(r) { return r.deviceId; }).filter(Boolean)).size;
    const uniqueIps = new Set(allRows.map(function(r) { return r.ip; }).filter(Boolean)).size;
    const uniqueCountries = new Set(allRows.map(function(r) { return r.country; }).filter(Boolean)).size;
    const gpsCount = allRows.filter(hasGps).length;
    const pct = total ? Math.round((namedCount / total) * 100) : 0;

    document.getElementById('kpiTotal').textContent = String(total);
    document.getElementById('kpiTotalSub').textContent = uniqueSrc + (uniqueSrc === 1 ? ' ubicación QR' : ' ubicaciones QR');
    document.getElementById('kpiNamed').textContent = String(namedCount);
    document.getElementById('kpiNamedSub').textContent = pct + '% dejaron su nombre';
    document.getElementById('kpiDevices').textContent = String(uniqueDevices || total);
    document.getElementById('kpiDevicesSub').textContent = uniqueDevices ? 'Huellas distintas' : 'Sin huella aún';
    document.getElementById('kpiGeo').textContent = uniqueIps + ' / ' + uniqueCountries;
    document.getElementById('kpiGeoSub').textContent = gpsCount + ' con GPS exacto';

    const riskPill = document.getElementById('riskPill');
    if (riskPill) {
        const gpsPct = total ? Math.round((gpsCount / total) * 100) : 0;
        const level = !total ? '—' : (gpsPct >= 25 || pct >= 60 ? 'Alto' : (pct >= 25 ? 'Medio' : 'Bajo'));
        riskPill.textContent = 'Exposición: ' + level;
    }
}

function renderFunnel() {
    const box = document.getElementById('funnelBox');
    if (!box) return;
    const total = allRows.length;
    const named = allRows.filter(function(r) { return String(r.name || '').trim().length > 0; }).length;
    const gps = allRows.filter(hasGps).length;

    const steps = [
        { label: '1. Escaneó el QR', count: total, cls: 'funnel__fill--1' },
        { label: '2. Entregó su nombre', count: named, cls: 'funnel__fill--2' },
        { label: '3. Autorizó GPS exacto', count: gps, cls: 'funnel__fill--3' }
    ];

    const pct = total ? Math.round((named / total) * 100) : 0;
    const arc = document.getElementById('gaugeArc');
    const gaugePct = document.getElementById('gaugePct');
    if (arc && gaugePct) {
        const circ = 163.36;
        arc.style.strokeDashoffset = String(circ - (circ * pct) / 100);
        gaugePct.textContent = pct + '%';
    }

    box.textContent = '';
    steps.forEach(function(step) {
        const pct = total ? Math.round((step.count / total) * 100) : 0;
        const wrap = document.createElement('div');
        wrap.className = 'funnel__step';

        const top = document.createElement('div');
        top.className = 'funnel__top';
        const name = document.createElement('span');
        name.className = 'funnel__name';
        name.textContent = step.label;
        const val = document.createElement('span');
        val.className = 'funnel__val';
        val.textContent = step.count + ' (' + pct + '%)';
        top.append(name, val);

        const track = document.createElement('div');
        track.className = 'funnel__track';
        const fill = document.createElement('div');
        fill.className = 'funnel__fill ' + step.cls;
        fill.style.width = pct + '%';
        track.appendChild(fill);

        wrap.append(top, track);
        box.appendChild(wrap);
    });
}

function renderBars(containerId, counts, altColor, interactiveSrc) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const entries = Object.keys(counts).map(function(k) { return [k, counts[k]]; });
    entries.sort(function(a, b) { return b[1] - a[1]; });
    const top = entries.slice(0, 5);
    const total = allRows.length || 1;
    const activeSrc = document.getElementById('srcFilter').value;

    el.textContent = '';
    if (!top.length) {
        const p = document.createElement('p');
        p.className = 'bars__empty';
        p.textContent = 'Sin datos aún';
        el.appendChild(p);
        return;
    }

    top.forEach(function(item) {
        const pct = Math.round((item[1] / total) * 100);
        const row = interactiveSrc ? document.createElement('button') : document.createElement('div');
        if (interactiveSrc) {
            row.type = 'button';
            row.className = 'bar-row bar-row--btn' + (activeSrc === item[0] ? ' is-selected' : '');
            row.addEventListener('click', function() {
                const select = document.getElementById('srcFilter');
                select.value = select.value === item[0] ? '' : item[0];
                renderAnalytics();
                renderTable();
                showToast(select.value ? 'Filtrado por QR: ' + select.value : 'Filtro QR limpiado');
            });
        } else {
            row.className = 'bar-row';
        }

        const topDiv = document.createElement('div');
        topDiv.className = 'bar-row__top';
        const label = document.createElement('span');
        label.className = 'bar-row__label';
        label.textContent = item[0];
        const val = document.createElement('span');
        val.className = 'bar-row__val';
        val.textContent = item[1] + ' (' + pct + '%)';
        topDiv.append(label, val);

        const track = document.createElement('div');
        track.className = 'bar-track';
        const fill = document.createElement('div');
        fill.className = 'bar-fill' + (altColor ? ' bar-fill--alt' : '');
        fill.style.width = pct + '%';
        track.appendChild(fill);

        row.append(topDiv, track);
        el.appendChild(row);
    });
}

function renderDeviceSplit() {
    const container = document.getElementById('deviceSplit');
    const label = document.getElementById('deviceSplitLabel');
    if (!container || !label) return;

    let mobile = 0;
    let desktop = 0;
    allRows.forEach(function(r) {
        const os = String(r.os || '');
        if (/Android|iPhone|iPad/i.test(os)) mobile++;
        else desktop++;
    });

    const total = mobile + desktop;
    const mPct = total ? Math.round((mobile / total) * 100) : 0;
    const dPct = total ? 100 - mPct : 0;
    label.textContent = 'Móvil ' + mPct + '% · PC ' + dPct + '%';

    container.textContent = '';
    const bar = document.createElement('div');
    bar.className = 'split-meter__bar';
    const segM = document.createElement('div');
    segM.className = 'split-meter__seg split-meter__seg--mobile';
    segM.style.width = mPct + '%';
    const segD = document.createElement('div');
    segD.className = 'split-meter__seg split-meter__seg--desktop';
    segD.style.width = dPct + '%';
    bar.append(segM, segD);

    const legend = document.createElement('div');
    legend.className = 'split-meter__legend';
    const lM = document.createElement('span');
    lM.textContent = 'Móvil: ' + mobile;
    const lD = document.createElement('span');
    lD.textContent = 'Escritorio: ' + desktop;
    legend.append(lM, lD);

    container.append(bar, legend);
}

function renderAnalytics() {
    const srcCounts = {};
    const osCounts = {};

    allRows.forEach(function(r) {
        const src = r.src || 'directo';
        srcCounts[src] = (srcCounts[src] || 0) + 1;

        const osRaw = String(r.os || 'Desconocido');
        const osFamily = osRaw.split(' ')[0];
        osCounts[osFamily] = (osCounts[osFamily] || 0) + 1;
    });

    renderBars('srcBars', srcCounts, false, true);
    renderDeviceSplit();
    renderBars('osBars', osCounts, true, false);
}

function renderActivityFeed() {
    const feed = document.getElementById('activityFeed');
    if (!feed) return;
    feed.textContent = '';

    const latest = allRows.slice(0, 5);
    if (!latest.length) {
        const li = document.createElement('li');
        li.className = 'feed__empty';
        li.textContent = 'Esperando eventos…';
        feed.appendChild(li);
        return;
    }

    latest.forEach(function(r) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'feed__item';

        const main = document.createElement('div');
        main.className = 'feed__main';

        const dot = document.createElement('span');
        const gps = hasGps(r);
        const named = Boolean(String(r.name || '').trim());
        dot.className = 'feed__dot ' + (gps ? 'feed__dot--gps' : (named ? 'feed__dot--ok' : 'feed__dot--warn'));

        const textWrap = document.createElement('div');
        const title = document.createElement('div');
        title.className = 'feed__title';
        title.textContent = (r.name || 'Visitante') + ' · ' + (r.src || 'directo');
        const meta = document.createElement('div');
        meta.className = 'feed__meta';
        meta.textContent = [r.os, r.city || r.country, gps ? 'GPS exacto' : (r.ip || '')].filter(Boolean).join(' · ');
        textWrap.append(title, meta);

        main.append(dot, textWrap);

        const time = document.createElement('span');
        time.className = 'feed__time';
        time.textContent = formatTimeShort(r.date);

        btn.append(main, time);
        btn.addEventListener('click', function() { focusOnRow(r); });
        li.appendChild(btn);
        feed.appendChild(li);
    });
}

function focusOnRow(r) {
    if (!geoMap) return;
    const mapEl = document.getElementById('geoMap');
    if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

    if (hasGps(r)) {
        const key = 'gps:' + r.lat + ',' + r.lon;
        geoMap.flyTo([parseFloat(r.lat), parseFloat(r.lon)], 15, { duration: 0.8 });
        if (markerByKey[key]) markerByKey[key].openPopup();
        return;
    }
    if (r.ip && geoCache[r.ip]) {
        const pos = geoCache[r.ip];
        const key = 'ip:' + r.ip;
        geoMap.flyTo([pos.lat, pos.lon], 12, { duration: 0.8 });
        if (markerByKey[key]) markerByKey[key].openPopup();
        return;
    }
    openDetail(r);
}

function formatDate(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleString('es', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
}

function formatTimeShort(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
}

function openDetail(r) {
    const modal = document.getElementById('detailModal');
    const grid = document.getElementById('detailGrid');
    const title = document.getElementById('detailTitle');
    if (!modal || !grid) return;

    title.textContent = (r.name ? r.name : 'Visitante sin nombre') + ' · ' + (r.src || 'directo');
    grid.textContent = '';

    const fields = [
        ['Fecha y hora', formatDate(r.date)],
        ['QR (src)', r.src || 'directo'],
        ['Nombre', r.name || '—'],
        ['Evento', r.event || '—'],
        ['Huella (ID)', r.deviceId || '—'],
        ['Sistema operativo', r.os || '—'],
        ['Modelo', r.model || '—'],
        ['Navegador', r.browser || '—'],
        ['Zona horaria', r.timezone || '—'],
        ['Idioma', r.language || '—'],
        ['Pantalla', r.screen || '—'],
        ['Viewport', r.viewport || '—'],
        ['Táctil', r.touch || '—'],
        ['Conexión', r.connection || '—'],
        ['Tema', r.theme || '—'],
        ['Batería', r.battery || '—'],
        ['Núcleos CPU', r.cpuCores || '—'],
        ['RAM (GB)', r.ramGb || '—'],
        ['GPU', r.gpu || '—'],
        ['IP pública', r.ip || '—'],
        ['Ciudad / País', [r.city, r.region, r.country].filter(Boolean).join(', ') || '—'],
        ['Operador (ISP)', r.isp || '—'],
        ['ASN', r.asn || '—'],
        ['Ubicación GPS', r.locationStatus || '—'],
        ['Coordenadas', hasGps(r) ? r.lat + ', ' + r.lon + (r.accuracy ? ' (±' + r.accuracy + ' m)' : '') : '—'],
        ['Referrer', r.referrer || '—'],
        ['User-Agent', r.userAgent || '—']
    ];

    fields.forEach(function(item) {
        const box = document.createElement('div');
        box.className = 'detail-item';
        const dt = document.createElement('dt');
        dt.textContent = item[0];
        const dd = document.createElement('dd');
        dd.textContent = String(item[1]);
        box.append(dt, dd);
        grid.appendChild(box);
    });

    if (typeof modal.showModal === 'function') modal.showModal();
}

function renderTable() {
    const tbody = document.getElementById('rowsBody');
    const rows = getFilteredRows();
    document.getElementById('tableCount').textContent = String(rows.length);
    tbody.textContent = '';

    if (!rows.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 9;
        td.className = 'table__empty';
        td.textContent = allRows.length ? 'Ningún registro coincide con el filtro.' : 'Aún no hay registros en la hoja.';
        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
    }

    rows.forEach(function(r) {
        const tr = document.createElement('tr');

        function addCell(primary, secondary, isMono) {
            const td = document.createElement('td');
            if (isMono) td.className = 'mono';
            td.textContent = primary || '—';
            if (secondary) {
                const sub = document.createElement('span');
                sub.className = 'muted';
                sub.textContent = secondary;
                td.appendChild(sub);
            }
            tr.appendChild(td);
        }

        // Participante con avatar de iniciales + huella corta
        const personTd = document.createElement('td');
        const personWrap = document.createElement('div');
        personWrap.className = 'person-cell';
        const avatar = document.createElement('span');
        const cleanName = String(r.name || '').trim();
        avatar.className = 'avatar' + (cleanName ? '' : ' avatar--anon');
        avatar.setAttribute('aria-hidden', 'true');
        if (cleanName) {
            const parts = cleanName.split(/\s+/);
            avatar.textContent = ((parts[0][0] || '') + (parts[1] ? parts[1][0] : '')).toUpperCase();
        } else {
            avatar.textContent = '?';
        }
        const personInfo = document.createElement('div');
        const personName = document.createElement('strong');
        personName.textContent = cleanName || 'Sin nombre';
        const personId = document.createElement('span');
        personId.className = 'muted mono';
        personId.textContent = r.deviceId ? String(r.deviceId).slice(0, 11) : '—';
        personInfo.append(personName, personId);
        personWrap.append(avatar, personInfo);
        personTd.appendChild(personWrap);
        tr.appendChild(personTd);

        addCell(r.src || 'directo', '', true);

        const statusTd = document.createElement('td');
        const badge = document.createElement('span');
        const gps = hasGps(r);
        const hasName = Boolean(cleanName);
        if (gps) {
            badge.className = 'badge badge--danger';
            badge.textContent = 'GPS exacto';
        } else if (hasName) {
            badge.className = 'badge badge--ok';
            badge.textContent = 'Identificado';
        } else {
            badge.className = 'badge badge--warn';
            badge.textContent = r.event || 'Solo visita';
        }
        statusTd.appendChild(badge);
        tr.appendChild(statusTd);

        addCell(r.os || '—', r.model ? 'Modelo: ' + r.model : (r.screen || ''));
        addCell(r.browser || '—', r.language || '');
        addCell(
            [r.city, r.country].filter(Boolean).join(', ') || 'Sin ciudad',
            gps
                ? 'GPS: ' + r.lat + ', ' + r.lon + (r.accuracy ? ' (±' + r.accuracy + ' m)' : '')
                : (r.locationStatus === 'Denegado' ? 'GPS: Denegado · ' + (r.ip || '') : (r.ip || '')),
            false
        );
        addCell(r.isp || '—', r.asn || '');
        addCell(formatDate(r.date), '');

        const actionTd = document.createElement('td');
        const actions = document.createElement('div');
        actions.className = 'actions-cell';

        if (gps || r.ip) {
            const locBtn = document.createElement('button');
            locBtn.type = 'button';
            locBtn.className = 'icon-btn';
            locBtn.title = 'Ubicar en el mapa';
            locBtn.setAttribute('aria-label', 'Ubicar en el mapa');
            const locIcon = document.createElement('span');
            locIcon.className = 'material-symbols-outlined';
            locIcon.setAttribute('aria-hidden', 'true');
            locIcon.textContent = 'gps_fixed';
            locBtn.appendChild(locIcon);
            locBtn.addEventListener('click', function() { focusOnRow(r); });
            actions.appendChild(locBtn);
        }

        const infoBtn = document.createElement('button');
        infoBtn.type = 'button';
        infoBtn.className = 'icon-btn';
        infoBtn.title = 'Ver detalle completo';
        infoBtn.setAttribute('aria-label', 'Ver detalle completo');
        const icon = document.createElement('span');
        icon.className = 'material-symbols-outlined';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = 'info';
        infoBtn.appendChild(icon);
        infoBtn.addEventListener('click', function() { openDetail(r); });
        actions.appendChild(infoBtn);

        actionTd.appendChild(actions);
        tr.appendChild(actionTd);

        tbody.appendChild(tr);
    });
}

function initMap() {
    if (!window.L) return;
    geoMap = L.map('geoMap', { scrollWheelZoom: false }).setView([4.6, -74.08], 3);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(geoMap);
    markersLayer = L.layerGroup().addTo(geoMap);
}

function lookupIp(ip) {
    if (!ip) return Promise.resolve(null);
    if (geoCache[ip]) return Promise.resolve(geoCache[ip]);
    return fetch('https://ipwho.is/' + encodeURIComponent(ip))
        .then(function(res) { return res.json(); })
        .then(function(data) {
            if (!data || data.success === false || typeof data.latitude !== 'number') return null;
            const entry = {
                lat: data.latitude,
                lon: data.longitude,
                city: data.city || '',
                country: data.country_code || data.country || ''
            };
            geoCache[ip] = entry;
            saveGeoCache();
            return entry;
        })
        .catch(function() { return null; });
}

function updateMap() {
    if (!geoMap || !markersLayer) return;
    geoMap.invalidateSize();

    const gpsRows = allRows.filter(hasGps);
    const byIp = {};
    allRows.forEach(function(r) {
        if (!r.ip) return;
        if (!byIp[r.ip]) {
            byIp[r.ip] = {
                ip: r.ip,
                city: r.city || '',
                country: r.country || '',
                isp: r.isp || '',
                count: 0,
                names: new Set(),
                sources: new Set()
            };
        }
        byIp[r.ip].count++;
        if (r.name) byIp[r.ip].names.add(r.name);
        if (r.src) byIp[r.ip].sources.add(r.src);
    });

    const ips = Object.keys(byIp);
    const summary = document.getElementById('mapSummary');
    if (!ips.length && !gpsRows.length) {
        markersLayer.clearLayers();
        lastBoundsList = [];
        summary.textContent = 'Aún no hay ubicaciones ni IPs registradas para mostrar en el mapa.';
        return;
    }

    function drawPoints(ipResults) {
        markersLayer.clearLayers();
        Object.keys(markerByKey).forEach(function(k) { delete markerByKey[k]; });
        const bounds = [];
        let plotted = 0;

        ipResults.forEach(function(item) {
            if (!item.pos) return;
            plotted++;
            const latLng = [item.pos.lat, item.pos.lon];
            bounds.push(latLng);

            const popup = document.createElement('div');
            const title = document.createElement('strong');
            title.textContent = (item.info.city || item.pos.city || 'Ubicación') + ', ' + (item.info.country || item.pos.country || '');
            popup.appendChild(title);

            const lines = [
                'IP: ' + item.info.ip,
                'Escaneos: ' + item.info.count,
                item.info.isp ? 'ISP: ' + item.info.isp : '',
                item.info.sources.size ? 'QR: ' + Array.from(item.info.sources).join(', ') : '',
                item.info.names.size ? 'Nombres: ' + Array.from(item.info.names).join(', ') : ''
            ].filter(Boolean);

            lines.forEach(function(txt) {
                const div = document.createElement('div');
                div.textContent = txt;
                popup.appendChild(div);
            });

            const marker = L.circleMarker(latLng, {
                radius: Math.min(14, 6 + item.info.count * 1.5),
                color: '#ffffff',
                weight: 2,
                fillColor: item.info.names.size ? '#34d399' : '#38bdf8',
                fillOpacity: 0.9
            }).bindPopup(popup).addTo(markersLayer);
            markerByKey['ip:' + item.info.ip] = marker;
        });

        gpsRows.forEach(function(r) {
            const latLng = [parseFloat(r.lat), parseFloat(r.lon)];
            bounds.push(latLng);

            const popup = document.createElement('div');
            const title = document.createElement('strong');
            title.textContent = 'GPS exacto' + (r.name ? ' · ' + r.name : '');
            popup.appendChild(title);

            const lines = [
                'Coordenadas: ' + r.lat + ', ' + r.lon,
                r.accuracy ? 'Precisión: ±' + r.accuracy + ' m' : '',
                r.src ? 'QR: ' + r.src : '',
                r.ip ? 'IP: ' + r.ip : ''
            ].filter(Boolean);

            lines.forEach(function(txt) {
                const div = document.createElement('div');
                div.textContent = txt;
                popup.appendChild(div);
            });

            const marker = L.circleMarker(latLng, {
                radius: 9,
                color: '#ffffff',
                weight: 2,
                fillColor: '#fb7185',
                fillOpacity: 0.95
            }).bindPopup(popup).addTo(markersLayer);
            markerByKey['gps:' + r.lat + ',' + r.lon] = marker;
        });

        lastBoundsList = bounds;
        const boundsKey = bounds.map(function(b) { return b[0].toFixed(4) + ',' + b[1].toFixed(4); }).join('|');
        if (bounds.length && boundsKey !== lastBoundsKey) {
            lastBoundsKey = boundsKey;
            if (bounds.length === 1) {
                geoMap.setView(bounds[0], 14);
            } else {
                geoMap.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
            }
        }
        summary.textContent = plotted + ' IPs y ' + gpsRows.length + ' ubicaciones GPS exactas ubicadas.';
    }

    const cachedIpResults = ips.slice(0, 25).map(function(ip) {
        return { info: byIp[ip], pos: geoCache[ip] || null };
    });
    drawPoints(cachedIpResults);

    const pendingIps = ips.slice(0, 25).filter(function(ip) { return !geoCache[ip]; });
    if (!pendingIps.length) return;

    Promise.all(ips.slice(0, 25).map(function(ip) {
        return lookupIp(ip).then(function(pos) { return { info: byIp[ip], pos: pos }; });
    })).then(drawPoints);
}

function copyExecutiveSummary() {
    const total = allRows.length;
    const named = allRows.filter(function(r) { return String(r.name || '').trim().length > 0; }).length;
    const gps = allRows.filter(hasGps).length;
    const devices = new Set(allRows.map(function(r) { return r.deviceId; }).filter(Boolean)).size;
    const text = 'Resumen Quishing · Escaneos: ' + total +
        ' | Identificados: ' + named +
        ' | GPS exacto: ' + gps +
        ' | Dispositivos únicos: ' + (devices || total);

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function() {
            showToast('Resumen copiado al portapapeles');
        }).catch(function() {
            showToast(text);
        });
    } else {
        showToast(text);
    }
}

function exportCsv() {
    const rows = getFilteredRows();
    if (!rows.length) return;
    const headers = ['Fecha', 'Huella', 'QR (src)', 'Nombre', 'Evento', 'SO', 'Modelo', 'Navegador', 'Zona horaria', 'Idioma', 'Pantalla', 'Conexión', 'IP', 'País', 'Ciudad', 'Región', 'ISP', 'ASN', 'Ubicación GPS', 'Latitud', 'Longitud', 'Precisión (m)'];
    const lines = [headers.join(',')];

    function esc(v) {
        return '"' + String(v || '').replace(/"/g, '""') + '"';
    }

    rows.forEach(function(r) {
        lines.push([
            r.date, r.deviceId, r.src, r.name, r.event, r.os, r.model, r.browser,
            r.timezone, r.language, r.screen, r.connection, r.ip, r.country, r.city,
            r.region, r.isp, r.asn, r.locationStatus, r.lat, r.lon, r.accuracy
        ].map(esc).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quishing-reporte-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
