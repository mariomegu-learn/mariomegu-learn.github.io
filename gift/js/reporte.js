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
const geoCache = loadGeoCache();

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

function bindControls() {
    const refreshBtn = document.getElementById('refreshBtn');
    const toggleAutoBtn = document.getElementById('toggleAutoBtn');
    const searchInput = document.getElementById('searchInput');
    const srcFilter = document.getElementById('srcFilter');
    const onlyNamed = document.getElementById('onlyNamed');
    const exportCsvBtn = document.getElementById('exportCsvBtn');

    refreshBtn.addEventListener('click', function() { fetchData(true); });

    toggleAutoBtn.addEventListener('click', function() {
        autoRefresh = !autoRefresh;
        toggleAutoBtn.setAttribute('aria-pressed', String(autoRefresh));
        toggleAutoBtn.querySelector('.material-symbols-outlined').textContent = autoRefresh ? 'pause' : 'play_arrow';
        toggleAutoBtn.querySelector('span:last-child').textContent = autoRefresh ? 'Pausar auto' : 'Reanudar auto';
        updateLivePill(autoRefresh ? 'ok' : 'paused');
        if (autoRefresh) startAutoRefresh();
        else clearInterval(refreshTimer);
    });

    searchInput.addEventListener('input', renderTable);
    srcFilter.addEventListener('change', renderTable);
    onlyNamed.addEventListener('change', renderTable);
    exportCsvBtn.addEventListener('click', exportCsv);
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
        status.textContent = 'En vivo · cada 15 s';
    } else if (state === 'paused') {
        dot.classList.add('is-paused');
        status.textContent = 'Actualización en pausa';
    } else {
        dot.classList.add('is-error');
        status.textContent = 'Sin conexión con el endpoint';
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
                throw new Error('El endpoint aún no devuelve { ok: true, rows: [...] }. Verifica doGet en Apps Script y GET en Cloudflare Worker.');
            }
            errorBanner.hidden = true;
            // Ordena del más reciente al más antiguo
            allRows = data.rows.slice().reverse();
            updateLivePill(autoRefresh ? 'ok' : 'paused');
            document.getElementById('lastUpdated').textContent =
                'Última actualización: ' + new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

            populateSrcFilter();
            renderKpis();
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

function renderKpis() {
    const namedCount = allRows.filter(function(r) { return String(r.name || '').trim().length > 0; }).length;
    const uniqueDevices = new Set(allRows.map(function(r) { return r.deviceId; }).filter(Boolean)).size;
    const uniqueIps = new Set(allRows.map(function(r) { return r.ip; }).filter(Boolean)).size;
    const uniqueCountries = new Set(allRows.map(function(r) { return r.country; }).filter(Boolean)).size;

    document.getElementById('kpiTotal').textContent = String(allRows.length);
    document.getElementById('kpiNamed').textContent = String(namedCount);
    document.getElementById('kpiDevices').textContent = String(uniqueDevices || allRows.length);
    document.getElementById('kpiGeo').textContent = uniqueIps + ' / ' + uniqueCountries;
}

function formatDate(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleString('es', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
}

function renderTable() {
    const tbody = document.getElementById('rowsBody');
    const rows = getFilteredRows();
    document.getElementById('tableCount').textContent = rows.length + ' de ' + allRows.length + ' registros';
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

        addCell(formatDate(r.date), '');
        addCell(r.src || 'directo', '', true);
        addCell(r.name || 'Sin nombre', '');

        const statusTd = document.createElement('td');
        const badge = document.createElement('span');
        const hasName = Boolean(String(r.name || '').trim());
        badge.className = 'badge ' + (hasName ? 'badge--ok' : 'badge--warn');
        badge.textContent = hasName ? 'Identificado' : (r.event || 'Solo visita');
        statusTd.appendChild(badge);
        tr.appendChild(statusTd);

        addCell(r.os || '—', r.model ? 'Modelo: ' + r.model : (r.screen || ''));
        addCell(r.browser || '—', r.language || '');
        addCell(
            [r.city, r.country].filter(Boolean).join(', ') || 'Sin ciudad',
            r.lat && r.lon
                ? 'GPS: ' + r.lat + ', ' + r.lon + (r.accuracy ? ' (±' + r.accuracy + ' m)' : '')
                : (r.locationStatus === 'Denegado' ? 'GPS: Denegado · ' + (r.ip || '') : (r.ip || '')),
            false
        );
        addCell(r.isp || '—', r.asn || '');
        addCell(r.deviceId ? String(r.deviceId).slice(0, 11) : '—', r.connection || '', true);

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

    const gpsRows = allRows.filter(function(r) {
        return r.lat !== '' && r.lon !== '' && r.lat != null && r.lon != null && !isNaN(parseFloat(r.lat)) && !isNaN(parseFloat(r.lon));
    });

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
        summary.textContent = 'Aún no hay ubicaciones ni IPs registradas para mostrar en el mapa.';
        return;
    }

    function drawPoints(ipResults) {
        markersLayer.clearLayers();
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

            L.circleMarker(latLng, {
                radius: Math.min(14, 6 + item.info.count * 1.5),
                color: '#ffffff',
                weight: 2,
                fillColor: item.info.names.size ? '#34d399' : '#4f9dff',
                fillOpacity: 0.9
            }).bindPopup(popup).addTo(markersLayer);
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

            L.circleMarker(latLng, {
                radius: 9,
                color: '#ffffff',
                weight: 2,
                fillColor: '#ff6b6b',
                fillOpacity: 0.95
            }).bindPopup(popup).addTo(markersLayer);
        });

        const boundsKey = bounds.map(function(b) { return b[0].toFixed(4) + ',' + b[1].toFixed(4); }).join('|');
        if (bounds.length && boundsKey !== lastBoundsKey) {
            lastBoundsKey = boundsKey;
            if (bounds.length === 1) {
                geoMap.setView(bounds[0], 14);
            } else {
                geoMap.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
            }
        }
        summary.textContent = plotted + ' IPs y ' + gpsRows.length + ' ubicaciones GPS exactas en el mapa (rojo = GPS exacto, verde = con nombre, azul = solo IP).';
    }

    // Dibuja de inmediato los puntos GPS (y las IPs que ya estén en caché) sin esperar la red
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
