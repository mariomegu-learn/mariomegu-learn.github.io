/* Funciones de presentación de la página principal (solo index.html). No cambia la lógica del diagrama: lee lo que
 * app.js dibuja y le suma clases y elementos propios.
 * 1. Pulsos de luz solo en los flujos de las soluciones; la infraestructura queda quieta.
 * 2. Luz que sigue al cursor sobre las tarjetas (variables --mx y --my).
 * 3. Modo presentación: pantalla completa, con el panel de opciones a la vista.
 * 4. Efectos reducidos (botón OCULTO: ver LITE_BUTTON_ENABLED).
 * 5. Clic en una tarjeta para trazar sus conexiones.
 * 6. Recorrido guiado por cada solución (OCULTO por ahora: ver TOUR_ENABLED).
 * 7. Tema claro u oscuro (también con ?tema=claro en la dirección).
 * 8. Botón para ocultar y mostrar el panel lateral (solo escritorio). */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const body = document.body;
  const solView = $('.solution-view');
  const viewport = $('#viewport');

  // Escriben en el DOM solo si el valor cambia, para no disparar el observador sin motivo
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const setHidden = (el, value) => { if (el.hidden !== value) el.hidden = value; };
  const setClass = (el, cls, on) => { if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on); };

  const presenting = () => body.classList.contains('presenting');
  const desktop = () => body.classList.contains('mode-desktop');
  const archStage = () => (solView.hidden ? null : $('.arch-stage', solView));
  const activeStage = () => archStage() || (viewport.hidden ? null : $('#stage'));
  const relayout = () => dispatchEvent(new Event('resize')); // app.js vuelve a ajustar el diagrama

  /* ---------- 1. Pulsos ---------- */
  const SOURCES = 'svg.links, svg.arch-links';
  const SPEED = 190; // unidades del lienzo por segundo
  const TAIL = 26; // largo de cada pulso
  // Tipos de línea que pertenecen a una solución. En Inicio solo cuentan los flujos de las necesidades seleccionadas
  const HOME_FLOWS = '.sflow'; // los flujos que dibuja js/flows.js
  const ARCH_FLOWS = '.mail, .data, .agent, .api, .tele, .scan, .span, .mgmt, .on';
  let lite = false;

  function isSolutionFlow(p, svg) {
    if (!p.matches(svg.classList.contains('links') ? HOME_FLOWS : ARCH_FLOWS)) return false;
    // Un requisito formado solo por negaciones (p. ej. "!KSMG") es el recorrido sin la solución
    const req = (p.dataset.p || '').trim().split(/\s+/).filter(Boolean);
    return p.classList.contains('on') || !req.length || !req.every((t) => t.startsWith('!'));
  }

  const isShown = (el) => {
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };

  // Los pulsos se dibujan en un canvas aparte: animarlos dentro del SVG obligaba a redibujar
  // en cada cuadro todas las líneas con sus brillos
  const layers = new Map(); // svg de origen → { canvas, lines }

  function sample(path) {
    const length = path.getTotalLength();
    if (length < TAIL * 2) return null;
    const step = 4;
    const points = [];
    for (let at = 0; at < length; at += step) points.push(path.getPointAtLength(at));
    points.push(path.getPointAtLength(length));
    return { length, step, points };
  }

  function paint(svg) {
    let layer = layers.get(svg);
    if (!layer || !layer.canvas.isConnected) {
      const canvas = document.createElement('canvas');
      canvas.className = 'fx-links fx-ui';
      canvas.setAttribute('aria-hidden', 'true');
      svg.after(canvas);
      layer = { canvas, lines: [] };
      layers.set(svg, layer);
    }
    const { canvas } = layer;
    const [, , width, height] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      delete canvas.dataset.sig;
    }
    const byShape = new Map(); // Inicio dibuja algunos flujos dos veces: un solo pulso por trazo
    if (!lite && !reduced.matches) {
      $$('path.link, path.a-line', svg)
        .filter((p) => isSolutionFlow(p, svg) && isShown(p) && +getComputedStyle(p).opacity >= .6)
        .forEach((p) => byShape.set(p.getAttribute('d'), p));
    }
    // Solo se vuelve a muestrear si algo cambió, para no reiniciar los pulsos
    const signature = JSON.stringify([...byShape].map(([d, p]) => [d, getComputedStyle(p).stroke]));
    if (canvas.dataset.sig === signature) return;
    canvas.dataset.sig = signature;
    layer.lines = [...byShape.values()]
      .map((p) => { const line = sample(p); return line && { ...line, color: getComputedStyle(p).stroke }; })
      .filter(Boolean);
    canvas.dataset.count = layer.lines.length;
    canvas.getContext('2d').clearRect(0, 0, width, height);
    animate();
  }

  function drawPulse(ctx, line, head) {
    const first = Math.max(0, Math.floor((head - TAIL) / line.step));
    const last = Math.min(line.points.length - 1, Math.ceil(head / line.step));
    if (last <= first) return;
    ctx.beginPath();
    ctx.moveTo(line.points[first].x, line.points[first].y);
    for (let i = first + 1; i <= last; i++) ctx.lineTo(line.points[i].x, line.points[i].y);
    // Halo, color de la línea y un centro claro: da brillo sin usar filtros
    // Sobre fondo claro el centro blanco se vería como un hueco: el pulso va del color de la línea
    const glow = document.documentElement.classList.contains('fx-light')
      ? [[line.color, 11, .26], [line.color, 6, 1]]
      : [[line.color, 10, .28], [line.color, 4, 1], ['#fff', 1.8, .75]];
    for (const [color, size, alpha] of glow) {
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.globalAlpha = alpha;
      ctx.stroke();
    }
  }

  let frame = 0;
  let drawnAt = 0;
  function tick(now) {
    frame = 0;
    let pending = false;
    const due = now - drawnAt >= 32; // 30 cuadros por segundo bastan para los pulsos
    layers.forEach((layer, svg) => {
      if (!layer.canvas.isConnected) { layers.delete(svg); return; }
      if (!layer.lines.length || !layer.canvas.getClientRects().length) return;
      pending = true;
      if (!due) return;
      const ctx = layer.canvas.getContext('2d');
      ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      layer.lines.forEach((line, i) => {
        const travel = line.length + TAIL;
        const duration = Math.max(1400, (line.length / SPEED) * 1000);
        drawPulse(ctx, line, (((now + i * 370) % duration) / duration) * travel);
      });
    });
    if (due) drawnAt = now;
    if (pending) animate();
  }
  function animate() { if (!frame) frame = requestAnimationFrame(tick); }

  /* ---------- 2. Luz que sigue al cursor ---------- */
  const CARDS = '.box:not(.zone), .need, .atk-card, .m-sol';
  let lit = null;
  const unlight = () => {
    if (!lit) return;
    lit.style.removeProperty('--mx');
    lit.style.removeProperty('--my');
    lit = null;
  };
  addEventListener('pointermove', (e) => {
    const card = !lite && e.pointerType === 'mouse' && e.target.closest ? e.target.closest(CARDS) : null;
    if (card !== lit) unlight();
    if (!card) return;
    const r = card.getBoundingClientRect();
    const scale = r.width / card.offsetWidth || 1; // el lienzo está escalado
    card.style.setProperty('--mx', `${(e.clientX - r.left) / scale}px`);
    card.style.setProperty('--my', `${(e.clientY - r.top) / scale}px`);
    lit = card;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', unlight);

  /* ---------- Foco compartido por el trazado y el recorrido ---------- */
  function clearFocus() {
    $$('.fx-focus').forEach((s) => s.classList.remove('fx-focus'));
    $$('.fx-lit').forEach((e) => e.classList.remove('fx-lit'));
  }

  const visibleLines = (stage) => $$('svg.links path.link, svg.arch-links path.a-line', stage).filter(isShown);
  const traceable = (stage) => $$('.box:not(.zone):not(.k-dmzzone)', stage).filter(isShown);

  // Los extremos de una línea, en coordenadas de pantalla
  function ends(path) {
    const m = path.getScreenCTM();
    if (!m) return [];
    return [0, path.getTotalLength()].map((at) => path.getPointAtLength(at).matrixTransform(m));
  }
  const touches = (box, point, margin) => {
    const r = box.getBoundingClientRect();
    return point.x >= r.left - margin && point.x <= r.right + margin && point.y >= r.top - margin && point.y <= r.bottom + margin;
  };

  function light(stage, elements) {
    clearFocus();
    stage.classList.add('fx-focus');
    elements.forEach((e) => e.classList.add('fx-lit'));
  }

  // Enciende además las tarjetas donde empiezan o terminan las líneas encendidas
  function endpointBoxes(stage, lines) {
    const margin = 10 * (stage.getBoundingClientRect().width / stage.offsetWidth || 1);
    const boxes = traceable(stage);
    const found = new Set();
    lines.forEach((l) => ends(l).forEach((pt) => boxes.forEach((b) => { if (touches(b, pt, margin)) found.add(b); })));
    return [...found];
  }

  /* ---------- 5. Trazar las conexiones de una tarjeta ---------- */
  let traced = null;
  function stopTrace() {
    if (!traced) return;
    traced = null;
    clearFocus();
  }

  function trace(stage, box) {
    const margin = 10 * (stage.getBoundingClientRect().width / stage.offsetWidth || 1);
    const lines = visibleLines(stage).filter((l) => ends(l).some((pt) => touches(box, pt, margin)));
    if (!lines.length) return stopTrace();
    stopTour();
    light(stage, [box, ...lines, ...endpointBoxes(stage, lines)]);
    traced = box;
    refresh();
  }

  let downAt = null;
  addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; }, true);
  addEventListener('click', (e) => {
    const stage = activeStage();
    if (!stage || !stage.contains(e.target)) return;
    // Un arrastre del diagrama no cuenta como clic; etiquetas, botones y el panel conservan su función
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) return;
    if (e.target.closest('button, a, select, input, .k-chip, .needs, .atk-mark, .atk-label')) return;
    const box = e.target.closest('.box:not(.zone):not(.k-dmzzone)');
    if (!box || box === traced) { stopTrace(); refresh(); return; }
    trace(stage, box);
  });

  /* ---------- 6. Recorrido guiado ----------
   * ESTADO: oculto. El código se conserva completo; para volver a mostrar el botón
   * "Recorrido" en el menú basta con poner TOUR_ENABLED en true.
   *
   * QUÉ HACE: en las vistas de Kaspersky, Qualys, Vicarius, Correo y Backup resalta paso a paso
   * las tarjetas y conexiones de la solución, atenúa el resto y muestra un subtítulo con los
   * botones ‹ › (también las flechas del teclado; Esc lo cierra). Solo en escritorio.
   *
   * CÓMO FUNCIONA:
   *  - TOURS: un recorrido por vista. "has" es un data-n que identifica la vista.
   *  - step(título, texto, líneas, tarjetas, apoyo):
   *      líneas   expresión regular sobre data-l de las conexiones (null si el paso solo usa tarjetas)
   *      tarjetas lista de data-n
   *      apoyo    líneas que acompañan, pero no bastan para que el paso aparezca
   *  - stepElements(): devuelve lo visible según la selección actual, o null para omitir el paso.
   *  - startTour(): si no hay nada que mostrar, activa todos los componentes antes de empezar.
   *  - showStep() / stopTour(): encienden y limpian el resaltado (clases fx-focus y fx-lit).
   *
   * PENDIENTE antes de activarlo: los textos de los pasos se redactaron a partir de lo que muestra
   * el diagrama y no se han contrastado con la documentación de los fabricantes.
   * Si cambian los data-l o data-n en app.js, hay que actualizar TOURS.
   */
  const TOUR_ENABLED = false;

  // Cada paso: líneas y tarjetas que lo explican. "with" son líneas de apoyo que no bastan para mostrarlo.
  const step = (title, text, links, nodes = [], extra = null) => ({ title, text, links, nodes, with: extra });
  const TOURS = [
    { has: 'n-ksc', steps: [
      step('Consola de administración', 'Desde la consola se administran la protección y los componentes que dependen de ella.', /^(ksc-bus|inet-osmp)$/, ['n-ksc', 'n-osmp']),
      step('Protección de equipos y cargas', 'Los agentes protegen equipos, servidores, móviles y sistemas embebidos, y reportan a la consola.', /^ag-/),
      step('Correo y Microsoft 365', 'El correo local se filtra en la DMZ y Microsoft 365 se protege de nube a nube.', /^(fw-ksmg|ksmg-mail|ko365-m365)$/, ['n-ksmg', 'n-ko365']),
      step('Contenedores y aplicaciones', 'Protección para contenedores y para los servidores que reciben archivos.', null, ['n-cont', 'a-app']),
      step('Integraciones por API', 'Concientización de usuarios y análisis de archivos sospechosos, integrados con la consola.', /^(ksc-api|inet-integr|osmp-integr)$/, ['n-integr']),
      step('Detección en la red', 'El NDR analiza una copia del tráfico desde un puerto SPAN.', /^core-kata$/, ['n-kata']),
      step('Eventos al SIEM', 'Las fuentes de la red envían sus eventos al SIEM, en sitio o en la nube.', /(siemc?$|^xdr-)/, ['n-kuma', 'n-kuma-cloud']),
      step('Respuesta administrada', 'El servicio MDR recibe la telemetría de la consola y responde.', /-mdr$/, ['n-mdr']),
    ] },
    { has: 'q-plat', steps: [
      step('Plataforma en la nube', 'La consola, los paneles y los reportes viven en la plataforma, junto con los módulos.', null, ['q-plat']),
      step('Cloud Agent', 'El agente reporta por Internet a la plataforma.', /^ag-/, ['q-plat']),
      step('Escáner virtual', 'El escáner recorre la red interna y sale por HTTPS 443.', /^sc-/, ['q-scanner']),
      step('Escaneo del perímetro', 'Los escáneres externos revisan el perímetro y los servicios publicados.', /^ext-/, ['q-ext']),
      step('Cuentas en la nube', 'Los conectores leen las cuentas cloud por API, sin agentes.', /^cconn-/, ['q-cconn', 'q-ccloud']),
      step('Hallazgos de otras herramientas', 'ETM recibe hallazgos de las herramientas que el cliente ya tiene.', /^tools-etm$/, ['q-tools']),
    ] },
    { has: 'v-plat', steps: [
      step('Consola en la nube', 'La administración, las prioridades y los reportes viven en la consola.', null, ['v-plat']),
      step('Agente vRx', 'El agente detecta, prioriza y remedia en los equipos, y reporta a la consola.', /^ag-(?!iso)/, ['v-plat']),
      step('Red sin salida a Internet', 'Los equipos aislados llegan a la consola a través del servidor proxy.', /^(ag-iso|proxy-)/, ['v-proxy']),
      step('Análisis sin agente', 'vRadar revisa dominios e IP públicas, bases de datos y virtualización sin instalar agente.', /^(radar-|rd-)/, []),
      step('Riesgo y reportes', 'vIntelligence reúne hallazgos de otras herramientas y exporta datos a los reportes.', /^(tools-plat|plat-reports)$/, ['v-tools', 'v-reports']),
    ] },
    { has: 'm-plat', steps: [
      step('Correo entrante', 'El correo externo se filtra en el gateway, en la nube o en la DMZ, antes de entregarse.', /^(m-snd|mx-in|in-fw|cg-local|cg-core|og-|core-exch)/, ['m-senders', 'm-dns']),
      step('Entrega en buzones en la nube', 'El gateway en la nube entrega el correo filtrado a Microsoft 365 o Google Workspace.', /^cg-(m365|gws)$/, []),
      step('Integración por API', 'La integración se conecta a los buzones sin cambiar el MX y revisa también el correo interno.', /^api-/, []),
      step('Protección de enlaces', 'Al hacer clic, el enlace se vuelve a revisar.', /^url-/, ['m-users']),
      step('Correo saliente', 'El correo saliente se revisa y la información sensible se cifra.', /^out-/, ['m-dest']),
    ] },
    { has: 'b-core', steps: [
      step('Gestión del backup', 'Los planes se administran desde el servidor local o desde la consola en la nube.', /^(mg-|cc-)/, ['b-ms']),
      step('Copia en sitio', 'Cada equipo protegido entrega sus datos al nodo de almacenamiento o a la carpeta de red.', /^dat-(sn|repo)$/, [], /^dat-a/),
      step('Copia fuera del sitio', 'Las copias viajan por Internet al almacenamiento en la nube.', /^dat-(c\d|home|br|iaas)/, ['b-cloud'], /^dat-a/),
      step('Microsoft 365 y Google Workspace', 'Buzones y archivos se copian a la nube del fabricante.', /^dat-(m365|gws)$/, ['b-m365', 'b-gws']),
      step('Seguridad de los destinos', 'Cada destino tiene su protocolo, y las copias pueden cifrarse y delegarse por roles.', null, ['b-sec']),
    ] },
  ];

  // Una tarjeta citada en un paso cuenta si la selección actual la usa
  const inUse = (box) => isShown(box) && (box.hasAttribute('data-p') || !!$$('.k-chip', box).some(isShown));
  function stepElements(stage, s) {
    const lines = visibleLines(stage);
    const main = s.links ? lines.filter((l) => s.links.test(l.dataset.l || '')) : [];
    const nodes = s.nodes.map((id) => $(`[data-n="${id}"]`, stage)).filter((b) => b && inUse(b));
    // Con líneas esperadas, las tarjetas solas no bastan: el paso se omite si no hay flujo activo
    if (s.links ? !main.length : !nodes.length) return null;
    const support = s.with ? lines.filter((l) => s.with.test(l.dataset.l || '')) : [];
    const all = [...main, ...support];
    return [...all, ...nodes, ...endpointBoxes(stage, all)];
  }

  const tourFor = (stage) => stage && TOURS.find((t) => $(`[data-n="${t.has}"]`, stage));
  let tour = null; // { stage, steps, i }

  function stopTour() {
    if (!tour) return;
    tour = null;
    clearFocus();
  }

  function startTour() {
    if (!TOUR_ENABLED) return;
    const stage = archStage();
    const def = tourFor(stage);
    if (!def) return;
    stopTrace();
    // Sin componentes activos no hay nada que contar: se activan todos
    if (!def.steps.some((s) => stepElements(stage, s))) $('.arch-panel [data-act="all"]', solView)?.click();
    // Se espera a que app.js y las transiciones terminen de mostrar lo activo
    setTimeout(() => {
      if (archStage() !== stage) return;
      const steps = def.steps.filter((s) => stepElements(stage, s));
      if (!steps.length) return;
      tour = { stage, steps, i: 0 };
      showStep(0);
    }, 350);
  }

  function showStep(i) {
    if (!tour) return;
    tour.i = Math.max(0, Math.min(tour.steps.length - 1, i));
    const elements = stepElements(tour.stage, tour.steps[tour.i]);
    if (elements) light(tour.stage, elements);
    refresh();
  }

  /* ---------- Barra de herramientas y subtítulo ---------- */
  const ui = (tag, cls, text = '') => {
    const el = document.createElement(tag);
    el.className = `fx-ui ${cls}`;
    el.textContent = text;
    return el;
  };
  const button = (cls, text, label, onClick) => {
    const b = ui('button', cls, text);
    b.type = 'button';
    if (label) { b.setAttribute('aria-label', label); b.title = label; }
    b.addEventListener('click', onClick);
    return b;
  };

  // La barra ‹ › es del recorrido. Al presentar, las flechas del teclado también avanzan el flujo de PAM
  const pamButton = (label) => $(`.atk-ctrl button[aria-label="${label}"]`, solView);
  const pamKeys = () => presenting() && !solView.hidden && !!pamButton('Paso siguiente');
  function move(delta) {
    if (tour) showStep(tour.i + delta);
    else if (pamKeys()) { pamButton(delta > 0 ? 'Paso siguiente' : 'Paso anterior')?.click(); refresh(); }
  }

  const prev = button('fx-prev', '‹', 'Paso anterior', () => move(-1));
  const next = button('fx-next', '›', 'Paso siguiente', () => move(1));
  const count = ui('small', 'fx-count');

  const tourButton = button('fx-tour', 'Recorrido', '', () => {
    if (tour) { stopTour(); refresh(); } else startTour();
  });
  const LITE_BUTTON_ENABLED = false;
  const liteButton = button('fx-lite', 'Efectos', '', () => setLite(!lite));
  const presentButton = button('fx-present', 'Presentar', '', () => setPresenting(!presenting()));
  const tools = ui('div', 'fx-tools');
  const themeButton = button('fx-theme', '', '', () => setTheme(!isLight(), true));
  liteButton.hidden = !LITE_BUTTON_ENABLED;
  /* ---------- 8. Panel lateral ---------- */
  // El mismo botón oculta y muestra el panel de la vista: necesidades en Inicio, opciones en las soluciones.
  // La elección se mantiene al cambiar de vista. En tableta sigue el cajón del botón "Necesidades"
  const panelButton = button('fx-panel', '', '', () => setPanel(!body.classList.contains('panel-hidden')));
  const PANEL_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="3.5" width="16" height="13" rx="2.5"/><path d="M13 3.5v13"/></svg>';
  panelButton.innerHTML = PANEL_ICON;
  const panelLabel = ui('span', '');
  panelButton.append(panelLabel);
  function labelPanel(hidden) {
    setText(panelLabel, hidden ? 'Mostrar panel' : 'Ocultar panel');
    panelButton.setAttribute('aria-expanded', String(!hidden));
    panelButton.title = hidden ? 'Mostrar panel' : 'Ocultar panel';
  }
  function setPanel(hidden) {
    setClass(body, 'panel-hidden', hidden);
    labelPanel(hidden);
    relayout(); // app.js vuelve a ajustar el diagrama al espacio disponible
    refresh();
  }
  labelPanel(false);
  tools.append(panelButton, tourButton, themeButton, liteButton, presentButton);
  $('.topnav').append(tools);

  const caption = ui('div', 'fx-caption');
  const captionTitle = ui('b', '');
  const captionText = ui('span', '');
  const words = ui('div', 'fx-words');
  words.setAttribute('role', 'status');
  words.append(count, captionTitle, captionText);
  caption.append(prev, words, next);
  /* Crédito de los íconos. ESTADO: oculto; para mostrarlo, poner ICON_CREDIT_ENABLED en true.
   * ATENCIÓN: el uso gratuito de Icons8 exige un enlace visible a su sitio. Mientras esté oculto,
   * hace falta una licencia que no pida atribución o cambiar esos íconos por otros. */
  const ICON_CREDIT_ENABLED = false;
  const credit = ui('a', 'fx-credit', 'Íconos de Icons8');
  credit.href = 'https://icons8.com/';
  credit.target = '_blank';
  credit.rel = 'noopener';
  credit.hidden = !ICON_CREDIT_ENABLED;
  body.append(caption, credit);

  function syncUI() {
    const stage = archStage();
    if (tour && tour.stage !== stage) tour = null;
    let title = '';
    let text = '';
    if (tour) {
      setText(count, `Paso ${tour.i + 1} de ${tour.steps.length}`);
      prev.disabled = tour.i === 0;
      next.disabled = tour.i === tour.steps.length - 1;
      ({ title, text } = tour.steps[tour.i]);
    }
    setText(captionTitle, title);
    setText(captionText, text);
    setHidden(caption, !title);
    setHidden(tourButton, !TOUR_ENABLED || !tourFor(stage));
    setText(tourButton, tour ? 'Terminar' : 'Recorrido');
    tourButton.setAttribute('aria-pressed', String(!!tour));

    // El subtítulo reserva su espacio debajo del diagrama
    const reserve = `${desktop() && title ? 100 : 0}px`;
    if (body.style.getPropertyValue('--fx-reserve') !== reserve) {
      body.style.setProperty('--fx-reserve', reserve);
      requestAnimationFrame(relayout);
      setTimeout(relayout, 120); // en una pestaña oculta no corren los cuadros de animación
    }
  }

  let timer = 0;
  function refresh() {
    clearTimeout(timer);
    // Espera a que terminen las transiciones de opacidad antes de leer los estilos
    timer = setTimeout(() => { syncUI(); $$(SOURCES).forEach(paint); }, 320);
    syncUI();
  }

  /* ---------- 7. Tema claro u oscuro ---------- */
  const THEME_KEY = 'gms-v4-tema';
  const root = document.documentElement;
  const isLight = () => root.classList.contains('fx-light');
  function setTheme(light, remember) {
    setClass(root, 'fx-light', light);
    // El logo cambia a la versión positiva sobre fondo claro
    $('.nav-brand img')?.setAttribute('src', light ? 'assets/logo-gms.png' : 'assets/logo-gms-blanco.png');
    $('meta[name="theme-color"]')?.setAttribute('content', light ? '#EEF2FF' : '#142361');
    const label = light ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro';
    setText(themeButton, light ? '☾' : '☀');
    themeButton.setAttribute('aria-label', label);
    themeButton.title = label;
    if (remember) { try { localStorage.setItem(THEME_KEY, light ? 'claro' : 'oscuro'); } catch (_) {} }
    refresh(); // los pulsos vuelven a leer los colores
  }
  function savedTheme() {
    const asked = new URLSearchParams(location.search).get('tema');
    if (asked) return asked;
    try { return localStorage.getItem(THEME_KEY); } catch (_) { return null; }
  }

  /* ---------- 4. Efectos reducidos ----------
   * ESTADO: los efectos arrancan siempre activos y el botón "Efectos" está oculto. El código se
   * conserva; para volver a mostrar el botón basta con poner LITE_BUTTON_ENABLED en true.
   *
   * QUÉ HACE: setLite(true) añade la clase fx-lite, que detiene la aurora, los pulsos, el globo y
   * la luz del cursor, y quita desenfoques (estilos en css/tema.css).
   *
   * EXCEPCIÓN: si el sistema operativo pide "reducir movimiento" (accesibilidad), la página
   * arranca con los efectos reducidos aunque el botón esté oculto.
   */
  function setLite(value) {
    lite = value;
    setClass(body, 'fx-lite', value);
    setText(liteButton, value ? 'Efectos: no' : 'Efectos');
    liteButton.setAttribute('aria-pressed', String(!value));
    liteButton.title = value ? 'Activar efectos y movimiento' : 'Reducir efectos y detener el movimiento';
    if (value) unlight();
    refresh();
  }

  /* ---------- 3. Modo presentación ---------- */
  let ownFullscreen = false;
  function setPresenting(on) {
    if (on === presenting()) return;
    setClass(body, 'presenting', on);
    setText(presentButton, on ? 'Salir' : 'Presentar');
    presentButton.setAttribute('aria-pressed', String(on));
    if (on && !document.fullscreenElement) {
      // Si el navegador no permite pantalla completa, la presentación sigue en la ventana
      document.documentElement.requestFullscreen?.().then(() => { ownFullscreen = true; }, () => {});
    } else if (!on && ownFullscreen && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (!on) ownFullscreen = false;
    relayout();
    refresh();
  }

  addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && ownFullscreen) { ownFullscreen = false; setPresenting(false); }
    else relayout();
  });

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (tour || traced) { stopTour(); stopTrace(); refresh(); } else if (presenting()) setPresenting(false);
      return;
    }
    if (e.target.closest?.('input, select, textarea')) return;
    if ((tour || pamKeys()) && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      move(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  // La presentación es solo para escritorio
  addEventListener('resize', () => { if (presenting() && !desktop()) setPresenting(false); });
  // Cambiar la selección de componentes deja sin efecto el trazado y el recorrido
  addEventListener('click', (e) => {
    if (e.target.closest?.('.k-item, .k-bulk button, .k-views button, .need, .needs-clear, .atk-card') && (tour || traced)) {
      stopTour();
      stopTrace();
    }
  }, true);

  new MutationObserver((records) => {
    const own = (n) => n.nodeType === 1 && !!n.closest('.fx-ui');
    if (records.some((r) => !own(r.target) && !(r.addedNodes.length && [...r.addedNodes].every(own)))) {
      clearTimeout(timer);
      timer = setTimeout(() => { syncUI(); $$(SOURCES).forEach(paint); }, 320);
    }
  }).observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  addEventListener('hashchange', () => { stopTour(); stopTrace(); refresh(); });
  // Si una línea termina su transición más tarde, se vuelve a leer su estado
  addEventListener('transitionend', (e) => { if (e.target.matches?.('path.link, path.a-line')) refresh(); });
  reduced.addEventListener('change', () => setLite(reduced.matches));

  setTheme(savedTheme() === 'claro', false);
  // Con "reducir movimiento" en el sistema, la vista arranca con los efectos reducidos
  setLite(reduced.matches);
})();
