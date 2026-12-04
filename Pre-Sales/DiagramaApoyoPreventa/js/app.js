/* Autor: Mario Raúl Mendoza Guzmán (@mariomegu) · GMS
 * Diagrama AS-IS + necesidades del cliente sobre la red */
(() => {
  'use strict';
  /*
   * Lienzo: alto fijo; el ancho se adapta a la forma de la pantalla para no dejar márgenes.
   * El diagrama ocupa x 0‑1600; el panel de necesidades se estira con el ancho que sobre.
   */
  const H = 1124;
  const MIN_W = 1980;   // panel de necesidades de al menos ~360 px
  const MAX_W = 2700;   // más allá, pantallas muy panorámicas dejan margen lateral
  const BUS_Y = 800; // bus de la LAN que reparte del core a las VLAN
  const SVC_Y = 607; // bus de servicios bajo el core, al que se une la fila superior de componentes en sitio

  /*
   * NECESIDADES DEL CLIENTE
   * Para agregar una categoría o caso de uso, añade un objeto a esta lista:
   *   id       identificador único
   *   name     nombre que ve el cliente
   *   desc     una línea: qué resuelve
   *   short    texto corto de la etiqueta que cuelga de cada bloque
   *   tab      (opcional) nombre de su pestaña en el menú superior; por defecto, name
   *   icon     nombre del icono a color de Icons8 (img.icons8.com/color/96/<icon>.png),
   *            o ruta con otro estilo, p. ej. 'fluency/96/secure-mail'
   *   color    red | amber | violet | blue | teal (un color por solución)
   *   targets  data-id de los bloques donde actúa:
   *            home, suc, vpn, mpls, internet, nube, saas, fw, dmz, core,
   *            v10, v20, v30, v40, v50, v60
   *   components (opcional) elementos que aparecen en el diagrama al activar la necesidad:
   *            kind 'box'  → componente en sitio; ocupa el espacio `slot` (1 a 8) de la franja
   *                          "Componentes en sitio" del centro de datos: 1‑4 fila superior (se une al
   *                          core por el bus de servicios), 5‑8 fila inferior (se une al bus de la LAN)
   *            kind 'saas' → consola en la nube; aparece en la tarjeta "Consolas cloud de seguridad"
   *            option      → letra de la alternativa (A, B…) cuando hay opciones excluyentes
   *            tag         → etiqueta de rol cuando no son alternativas (p. ej. 'Consola', 'Requerido')
   *            chip        → texto del componente en la tarjeta de la necesidad
   *            highlight   → bloques adicionales que forman parte del camino (no se atenúan)
   */
  const NEEDS = [
    {
      id: 'antimalware', name: 'Protección antimalware', tab: 'Kaspersky', short: 'Antimalware', abbr: 'AV', icon: 'logo:kaspersky-badge', color: 'red',
      desc: 'Prevenir y detener malware y ransomware en portátiles, PCs y servidores, estén donde estén.',
      targets: ['home', 'suc', 'v10', 'v20', 'v30', 'v40', 'v50'],
      components: [
        { id: 'av-onprem', kind: 'box', option: 'A', icon: 'administrative-tools', slot: 3,
          title: 'Consola EDR/XDR', sub: 'On‑premise, servidor de administración', chip: 'Opción A: consola on‑premise' },
        { id: 'av-cloud', kind: 'saas', option: 'B', icon: 'cloud-checked',
          short: 'Consola EDR/XDR', title: 'Consola EDR/XDR', sub: 'SaaS (cloud), sin servidor local', chip: 'Opción B: consola SaaS (cloud)',
          highlight: ['fw'] },  // los agentes de la LAN salen por el firewall hacia la consola
      ],
    },
    {
      id: 'pam', name: 'Protección de accesos privilegiados', tab: 'Accesos privilegiados (PAM)', short: 'PAM', abbr: 'PAM', icon: 'key-security', color: 'amber',
      desc: 'Controlar, rotar y grabar el uso de cuentas de administrador sobre servidores, infraestructura y nube.',
      targets: ['v50', 'v40', 'v60', 'fw', 'nube', 'dmz'],
      components: [
        { id: 'pam-cloud', kind: 'saas', tag: 'Consola', icon: 'key-security',
          title: 'Consola PAM', sub: 'SaaS (cloud)', chip: 'Consola SaaS (cloud)' },
        { id: 'pam-conn', kind: 'box', tag: 'Requerido', icon: 'networking-manager', slot: 2,
          title: 'Conector PAM', sub: 'Alcanza los dispositivos; sale cifrado a la consola cloud', chip: 'Conector en la red del cliente',
          highlight: ['core', 'fw', 'internet'] },  // camino del conector a la consola SaaS
      ],
    },
    {
      id: 'vuln', name: 'Análisis de vulnerabilidades', short: 'Vulnerabilidades', abbr: 'VUL', icon: 'bug', color: 'violet',
      desc: 'Descubrir los activos, detectar sus vulnerabilidades y priorizarlas según el riesgo, dentro y fuera de la red.',
      targets: ['home', 'suc', 'fw', 'dmz', 'nube', 'v10', 'v20', 'v30', 'v40', 'v50', 'v60'],
      components: [
        { id: 'vuln-cloud', kind: 'saas', tag: 'Consola', icon: 'radar',
          title: 'Consola de vulnerabilidades', sub: 'SaaS (cloud), escanea también el perímetro desde fuera', chip: 'Consola SaaS (cloud)' },
        { id: 'vuln-scan', kind: 'box', tag: 'Requerido', icon: 'search-property', slot: 1,
          title: 'Escáner interno', sub: 'Appliance virtual que escanea las VLAN y reporta a la consola', chip: 'Escáner en la red del cliente',
          highlight: ['core', 'fw', 'internet'] },
        { id: 'vuln-agent', kind: 'note', chip: 'Agentes en equipos remotos' },
      ],
    },
    {
      id: 'mail', name: 'Protección de correo', short: 'Correo', abbr: 'MAIL', icon: 'fluency/96/secure-mail', color: 'blue',
      desc: 'Detener phishing, malware y suplantación antes de que lleguen al buzón, en la nube o en el servidor local.',
      targets: ['saas', 'v40'],
      components: [
        { id: 'mail-cloud', kind: 'saas', option: 'A', icon: 'fluency/96/secure-mail',
          title: 'Protección de correo', sub: 'SaaS (cloud) para Microsoft 365 o Google Workspace',
          chip: 'Opción A: SaaS para M365 / Workspace' },
        { id: 'mail-gw', kind: 'box', option: 'B', icon: 'new-post', slot: 4,
          title: 'Gateway de correo', sub: 'On‑premise, filtra el correo del servidor local',
          chip: 'Opción B: gateway para correo local',
          highlight: ['fw', 'internet'] },  // recibe el correo desde Internet antes del servidor
      ],
    },
    {
      id: 'backup', name: 'Backup y recuperación', short: 'Backup', abbr: 'BKP', icon: 'data-backup', color: 'teal',
      desc: 'Copias inmutables y recuperación rápida de servidores, máquinas virtuales y Microsoft 365, incluso tras un ransomware.',
      targets: ['v40', 'v60', 'saas', 'nube'],
      components: [
        { id: 'bkp-server', kind: 'box', tag: 'Requerido', icon: 'database-restore', slot: 5,
          title: 'Servidor de backup', sub: 'On‑premise, repositorio inmutable para VMs y servidores',
          chip: 'Servidor y repositorio en sitio' },
        { id: 'bkp-cloud', kind: 'saas', tag: 'Copia cloud', icon: 'cloud-backup-restore',
          title: 'Backup cloud', sub: 'SaaS, respaldo de M365 y copia fuera del sitio',
          chip: 'Copia en la nube y backup de M365',
          highlight: ['core', 'fw'] },  // la copia offsite sale por el firewall
      ],
    },
  ];
  const EMPTY_SLOTS = 1; // espacios visibles para las próximas categorías

  /*
   * Espacios de la franja "Componentes en sitio": dos filas de cuatro.
   * Dejan libre el centro (x ≈ 860), por donde baja la línea del core al bus de la LAN.
   */
  const COLS = [
    { left: 64, width: 370 },
    { left: 446, width: 380 },
    { left: 894, width: 320 },
    { left: 1226, width: 310 },
  ];
  const SLOT_TOP = 626, SLOT_H = 70, ROW_GAP = 8;
  const slotPos = (n) => {
    const i = Math.max(1, Math.min(8, n || 1)) - 1;
    const row = Math.floor(i / 4), col = COLS[i % 4];
    return { row, left: col.left, width: col.width, top: SLOT_TOP + row * (SLOT_H + ROW_GAP) };
  };

  const stage = document.getElementById('stage');
  const layer = document.getElementById('linkLayer');
  const badgeLayer = document.getElementById('badgeLayer');
  const svgNS = 'http://www.w3.org/2000/svg';
  // Nombre simple → estilo «color» de Icons8; con ruta (p. ej. 'fluency/96/secure-mail') → ese estilo
  // 'logo:<nombre>' usa un logo oficial guardado en assets/logos (descargado de thesvg.org); lo demás viene de Icons8
  /* Zonas superiores de cada vista (y = 20, alto 280): el contenido empieza 60 px bajo el borde
     para dejar aire bajo el título, termina 24 px antes del borde inferior y las filas se separan 16 px */
  const ZT = 80, ZB = 288, ZG = 12;
  const ZH2 = (ZB - ZT - ZG) / 2, ZT2 = ZT + ZH2 + ZG; // dos filas iguales: 98 px de alto, la segunda empieza en 190
  /* Fila de activos de la red del cliente (8 columnas): 24 px de margen a cada lado de la zona y 16 px entre tarjetas */
  const ROW_X = (i) => 44 + i * 196, ROW_W = 180;
  // index.html define GMS_ICON_BASE para usar copias locales y funcionar sin internet
  const ICON_BASE = window.GMS_ICON_BASE || 'https://img.icons8.com/';
  // Las páginas de versiones/ definen GMS_ASSET_BASE porque están una carpeta más abajo
  const ASSET_BASE = window.GMS_ASSET_BASE || 'assets/';
  const iconUrl = (n) => (n.startsWith('logo:') ? `${ASSET_BASE}logos/${n.slice(5)}.svg`
    : `${ICON_BASE}${n.includes('/') ? n : 'color/96/' + n}.png`);

  /* Iconos Icons8 a color para dispositivos y logos de fabricantes en sus colores originales */
  document.querySelectorAll('img[data-icon]').forEach((i) => { i.src = iconUrl(i.dataset.icon); });
  document.querySelectorAll('img[data-brand]').forEach((i) => { i.src = iconUrl(i.dataset.brand); });

  /*
   * Rutas ortogonales:
   *  v    → vertical entre el borde inferior de A y el superior de B (x del centro de A)
   *  h    → horizontal entre el borde derecho de A y el izquierdo de B (y del centro de B)
   *  vh   → baja desde A hasta y = B.centro + dy y entra por la izquierda de B
   *  hvh  → sale por la derecha de A a la altura dyA, gira en x = midX y entra por la izquierda de B
   *  bus  → baja desde A hasta busY y entra por arriba de B
   */
  const LINKS = [
    { a: 'home', b: 'vpn', r: 'v' },
    { a: 'suc', b: 'mpls', r: 'v' },
    { a: 'vpn', b: 'fw', r: 'vh', dy: 18, flow: true },
    { a: 'mpls', b: 'fw', r: 'vh', dy: -10, flow: true },
    { a: 'internet', b: 'fw', r: 'v', flow: true },
    { a: 'internet', b: 'nube', r: 'hvh', dyA: -30, midX: 1016 },
    { a: 'internet', b: 'saas', r: 'hvh', dyA: 20, midX: 1044 },
    { a: 'internet', b: 'cloudsec', r: 'hvh', dyA: 50, midX: 1026 },
    { a: 'fw', b: 'dmz', r: 'h', arrow: true },
    { a: 'fw', b: 'core', r: 'v', flow: true },
    ...['v10', 'v20', 'v30', 'v40', 'v50', 'v60'].map((v) => ({ a: 'core', b: v, r: 'bus', busY: BUS_Y })),
  ];

  const node = (id) => stage.querySelector(`.box[data-id="${id}"]`);
  const box = (id) => {
    const el = node(id);
    return { el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight,
      get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; },
      get r() { return this.x + this.w; }, get b() { return this.y + this.h; } };
  };

  // Puertos dedicados en el borde inferior del core (separados >= 14 px, sin pisar el tronco central x=860)
  // y carriles horizontales escalonados (reglas diagram-design)
  function coreToSlotPoints(A, B, slot) {
    const s = slot || 1;
    if (s <= 4) {
      const portX = [812, 830, 890, 908][s - 1];
      const laneY = s === 1 || s === 4 ? 602 : 614;
      return [[portX, B.b], [portX, laneY], [A.cx, laneY], [A.cx, A.y]];
    }
    const col = (s - 1) % 4;
    const portX = col < 2 ? 846 : 874;
    const laneY = BUS_Y - 12; // 12 px encima del bus de la LAN
    return [[portX, B.b], [portX, laneY], [A.cx, laneY], [A.cx, A.b]];
  }

  function points(l) {
    const A = box(l.a), B = box(l.b);
    switch (l.r) {
      case 'v':   return [[A.cx, A.b], [A.cx, B.y]];
      case 'h':   return [[A.r, B.cy], [B.x - 2, B.cy]];
      case 'vh': { const y = B.cy + (l.dy || 0); return [[A.cx, A.b], [A.cx, y], [B.x, y]]; }
      case 'uh': { const y = B.cy + (l.dy || 0); return [[A.cx, A.y], [A.cx, y], [B.x, y]]; }
      case 'hvh': { const y1 = A.cy + (l.dyA || 0); return [[A.cx, y1], [l.midX, y1], [l.midX, B.cy], [B.x, B.cy]]; }
      case 'bus': return [[A.cx, A.b], [A.cx, l.busY], [B.cx, l.busY], [B.cx, B.y]];
      case 'core-slot': return coreToSlotPoints(A, B, l.slot);
    }
    return [];
  }

  // Detección de cruces ortogonales para dibujar arcos de puente (reglas diagram-design)
  function findHops(polylines, margin = 14) {
    const hops = polylines.map(() => new Map());
    for (let i = 0; i < polylines.length; i++) {
      const A = polylines[i];
      for (let sa = 0; sa < A.pts.length - 1; sa++) {
        const [ax1, ay1] = A.pts[sa], [ax2, ay2] = A.pts[sa + 1];
        if (ay1 !== ay2 || Math.abs(ax2 - ax1) < margin * 2) continue;
        const minX = Math.min(ax1, ax2) + margin, maxX = Math.max(ax1, ax2) - margin;
        const y = ay1;
        for (let j = 0; j < polylines.length; j++) {
          if (i === j) continue;
          const B = polylines[j];
          if (A.priority > B.priority || (A.priority === B.priority && i < j)) continue;
          for (let sb = 0; sb < B.pts.length - 1; sb++) {
            const [bx1, by1] = B.pts[sb], [bx2, by2] = B.pts[sb + 1];
            if (bx1 !== bx2) continue;
            const minY = Math.min(by1, by2) + 8, maxY = Math.max(by1, by2) - 8;
            if (bx1 > minX && bx1 < maxX && y > minY && y < maxY) {
              const list = hops[i].get(sa) || [];
              if (!list.some((x) => Math.abs(x - bx1) < 16)) list.push(bx1);
              hops[i].set(sa, list);
            }
          }
        }
      }
    }
    return hops;
  }

  // Polilínea con esquinas redondeadas (radio r) y arcos de puente en cruces
  function roundPath(pts, r = 10, hopsMap = null) {
    if (pts.length < 2) return '';
    const hopR = 7;
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    const emitHops = (segIdx, xStart, xEnd, y) => {
      const xs = hopsMap?.get(segIdx);
      if (!xs?.length || y == null) return '';
      const dir = xEnd > xStart ? 1 : -1;
      const sorted = [...xs].sort((a, b) => (a - b) * dir)
        .filter((x) => (dir > 0 ? x - hopR > xStart + 4 && x + hopR < xEnd - 4 : x + hopR < xStart - 4 && x - hopR > xEnd + 4));
      let out = '';
      for (const cx of sorted) {
        out += ` L${cx - dir * hopR} ${y} a${hopR},${hopR} 0 0,${dir > 0 ? 1 : 0} ${dir * hopR * 2},0`;
      }
      return out;
    };
    if (pts.length === 2) {
      if (pts[0][1] === pts[1][1]) d += emitHops(0, pts[0][0], pts[1][0], pts[0][1]);
      return d + ` L${pts[1][0]} ${pts[1][1]}`;
    }
    let prevEndX = pts[0][0];
    for (let i = 1; i < pts.length - 1; i++) {
      const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
      const l1 = Math.hypot(cx - px, cy - py), l2 = Math.hypot(nx - cx, ny - cy);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      const ax = rr ? cx - ((cx - px) / l1) * rr : cx;
      const ay = rr ? cy - ((cy - py) / l1) * rr : cy;
      if (py === cy) d += emitHops(i - 1, prevEndX, ax, cy);
      if (!rr) { d += ` L${cx} ${cy}`; prevEndX = cx; continue; }
      const bx = cx + ((nx - cx) / l2) * rr, by = cy + ((ny - cy) / l2) * rr;
      d += ` L${ax} ${ay} Q${cx} ${cy} ${bx} ${by}`;
      prevEndX = bx;
    }
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    if (prev[1] === last[1]) d += emitHops(pts.length - 2, prevEndX, last[0], last[1]);
    return d + ` L${last[0]} ${last[1]}`;
  }

  function drawLinks(extra = []) {
    layer.innerHTML = '';
    const list = [...LINKS, ...extra].map((l) => ({ l, pts: points(l), priority: l.mgmt ? 0 : 1 }));
    const hops = findHops(list);
    list.forEach(({ l, pts }, idx) => {
      const d = roundPath(pts, 10, hops[idx]);
      const mk = (cls) => {
        const p = document.createElementNS(svgNS, 'path');
        p.setAttribute('d', d);
        p.setAttribute('class', cls);
        p.dataset.a = l.a; p.dataset.b = l.b;
        if (l.arrow && !cls.includes('flow')) p.setAttribute('marker-end', 'url(#arrow)');
        layer.appendChild(p);
      };
      mk(l.mgmt ? 'link mgmt' : 'link');
      if (l.flow || l.mgmt) mk('link flow');
    });
  }

  /* ---------------- Componentes que aparecen con una necesidad ---------------- */
  const cloudGrid = document.getElementById('cloudGrid');
  function renderComponents() {
    stage.querySelectorAll('.extra').forEach((e) => e.remove());
    const extraLinks = [];
    const extraTargets = [];
    let saasExtras = 0;
    for (const n of NEEDS) {
      if (!selected.has(n.id)) continue;
      for (const c of n.components || []) {
        const label = c.tag || (c.option ? `Opción ${c.option}` : '');
        const opt = label ? `<span class="opt c-${n.color}">${label}</span>` : '';
        (c.highlight || []).forEach((h) => extraTargets.push(h));
        if (c.kind === 'box') {
          const el = document.createElement('div');
          el.className = `box device extra c-${n.color}`;
          el.dataset.id = c.id;
          el.dataset.need = n.id;
          const s = slotPos(c.slot);
          Object.assign(el.style, { left: s.left + 'px', top: s.top + 'px', width: s.width + 'px', height: SLOT_H + 'px' });
          el.innerHTML = `<img src="${iconUrl(c.icon)}" alt=""><span class="txt"><b></b><small></small></span>${opt}`;
          el.querySelector('b').textContent = c.title;
          el.querySelector('small').textContent = c.sub;
          el.dataset.slot = String(c.slot || 1);
          stage.appendChild(el);
          // Todas las consolas en sitio se conectan directo al core (puertos dedicados)
          extraLinks.push({ a: c.id, b: 'core', r: 'core-slot', slot: c.slot || 1, mgmt: true });
        } else if (c.kind === 'saas') {
          // Consola en la nube: va a la tarjeta "Consolas cloud de seguridad"
          const el = document.createElement('div');
          el.className = `citem extra c-${n.color}`;
          el.dataset.need = n.id;
          el.title = `${c.title}: ${c.sub}`;
          el.innerHTML = `<span class="logo"><img src="${iconUrl(c.icon)}" alt=""></span><span><b></b></span>`;
          el.querySelector('b').textContent = c.short || n.short;
          cloudGrid.appendChild(el);
          saasExtras++;
        }
      }
    }
    extraTargets.forEach((id) => node(id)?.classList.add('target'));
    // Las consolas, la tarjeta que las contiene y los bloques a los que se conectan
    // forman parte de la solución: no se atenúan
    stage.querySelectorAll('.box.extra').forEach((e) => e.classList.add('target'));
    const cloudCard = node('cloudsec');
    cloudCard.classList.toggle('has', saasExtras > 0);
    if (saasExtras) { cloudCard.classList.add('target'); node('internet').classList.add('target'); }
    extraLinks.forEach((l) => { node(l.a)?.classList.add('target'); node(l.b)?.classList.add('target'); });
    return extraLinks;
  }

  /* ---------------- Panel de necesidades ---------------- */
  const selected = new Set();
  const list = document.getElementById('needsList');
  const clearBtn = document.getElementById('needsClear');
  const needBtns = {};

  for (const n of NEEDS) {
    const b = document.createElement('button');
    b.className = `need c-${n.color}`;
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span class="ico"><img src="${iconUrl(n.icon)}" alt=""></span><b><span class="dot c-${n.color}"></span></b><small></small>`;
    b.querySelector('b').append(n.name);
    b.querySelector('small').textContent = n.desc;
    const comps = n.components || [];
    if (comps.length) {
      const o = document.createElement('span');
      o.className = 'opts';
      // Alternativas excluyentes se unen con "o"; componentes que van juntos se unen con "+"
      const alt = comps.some((c) => c.option);
      comps.forEach((c, i) => {
        if (i) { const j = document.createElement('i'); j.textContent = alt ? 'o' : '+'; o.appendChild(j); }
        const t = document.createElement('span');
        t.textContent = c.chip || (c.option ? `Opción ${c.option}: ${c.sub.split(', ')[0]}` : c.title);
        o.appendChild(t);
      });
      b.appendChild(o);
    }
    b.addEventListener('click', () => {
      selected.has(n.id) ? selected.delete(n.id) : selected.add(n.id);
      renderAll();
    });
    needBtns[n.id] = b;
    list.appendChild(b);
  }
  for (let i = 0; i < EMPTY_SLOTS; i++) {
    const s = document.createElement('div');
    s.className = 'need slot';
    s.textContent = 'Espacio para una nueva categoría o caso de uso';
    list.appendChild(s);
  }
  clearBtn.addEventListener('click', () => {
    if (selected.size === NEEDS.length) selected.clear();
    else NEEDS.forEach((n) => selected.add(n.id));
    renderAll();
  });

  function renderNeeds() {
    for (const [id, b] of Object.entries(needBtns)) {
      b.classList.toggle('on', selected.has(id));
      b.setAttribute('aria-pressed', String(selected.has(id)));
    }
    const allOn = selected.size === NEEDS.length;
    clearBtn.hidden = false;
    clearBtn.textContent = allOn ? 'Desactivar todas' : 'Activar todas';
    stage.classList.toggle('picked', selected.size > 0 && !sim.on);
    stage.querySelectorAll('.box.target').forEach((e) => e.classList.remove('target'));
    drawLinks(renderComponents());

    // Agrupa las etiquetas por bloque y las cuelga del borde inferior
    badgeLayer.innerHTML = '';
    const byBox = {};
    for (const n of NEEDS) if (selected.has(n.id)) n.targets.forEach((t) => (byBox[t] ||= []).push(n));
    for (const [id, needs] of Object.entries(byBox)) {
      const el = node(id);
      if (!el) continue;
      el.classList.add('target');
      const B = box(id);
      const wrap = document.createElement('div');
      wrap.className = 'badges';
      wrap.style.left = B.cx + 'px';
      wrap.style.top = (B.b - 13) + 'px';
      // Nunca más ancho que su propio bloque, para no invadir al vecino
      wrap.style.maxWidth = (B.w - 12) + 'px';
      for (const n of needs) {
        const s = document.createElement('span');
        s.className = `badge c-${n.color}`;
        s.title = n.name;
        s.setAttribute('aria-label', n.name);
        s.innerHTML = `<img src="${iconUrl(n.icon)}" alt=""><span class="t"></span><span class="t-abbr"></span>`;
        s.querySelector('.t').textContent = n.short;
        s.querySelector('.t-abbr').textContent = n.abbr || n.short.slice(0, 3).toUpperCase();
        wrap.appendChild(s);
      }
      badgeLayer.appendChild(wrap);
      // Si las etiquetas no caben en 1 fila dentro del bloque, pasan a abreviaturas (el nombre completo queda en el tooltip).
      const maxRows = 1;
      const rowH = wrap.firstElementChild.offsetHeight;
      if (wrap.offsetHeight > rowH * maxRows + 4 * (maxRows - 1) + 1) wrap.classList.add('compact');
    }

    // Leyenda de colores para las soluciones activas
    let legend = document.getElementById('diagLegend');
    if (!legend && viewport) {
      legend = document.createElement('div');
      legend.id = 'diagLegend';
      legend.className = 'diag-legend';
      legend.setAttribute('aria-label', 'Leyenda de soluciones activas');
      viewport.appendChild(legend);
    }
    if (legend) {
      const activeNeeds = NEEDS.filter((n) => selected.has(n.id));
      legend.hidden = !activeNeeds.length || stage.classList.contains('sim');
      legend.innerHTML = '';
      for (const n of activeNeeds) {
        const item = document.createElement('span');
        item.className = `diag-legend-item c-${n.color}`;
        item.innerHTML = `<i></i><b></b><small></small>`;
        item.querySelector('b').textContent = n.short;
        item.querySelector('small').textContent = `(${n.abbr || n.short.slice(0, 3).toUpperCase()})`;
        legend.appendChild(item);
      }
    }

    // Camino de la solución: se iluminan los enlaces cuyos dos extremos participan
    const isOn = (id) => node(id)?.classList.contains('target');
    layer.querySelectorAll('path').forEach((p) => p.classList.toggle('on', isOn(p.dataset.a) && isOn(p.dataset.b)));
    stage.classList.toggle('has-extras', !!stage.querySelector('.box.extra'));
  }

  /* Resaltado al pasar el cursor desactivado */
  /* =====================================================================
   * DISEÑO RESPONSIVO EN TRES NIVELES
   *  desktop  ≥ 1200 px y horizontal → diagrama completo + panel de necesidades a la derecha
   *  tablet   768‑1199 px o vertical → diagrama a todo el ancho, zoom y desplazamiento,
   *                                     necesidades en un cajón lateral
   *  mobile   < 768 px o tablet vertical → vista de lista por zonas, generada desde los mismos
   *                                     bloques del diagrama y la misma lista NEEDS
   * ===================================================================== */
  const DIAG_W = 1620; // ancho del diagrama sin el panel (tablet)
  const viewport = document.getElementById('viewport');
  const svg = document.getElementById('links');
  const needsPanel = document.getElementById('needs');
  const listView = document.getElementById('listView');
  const backdrop = document.getElementById('backdrop');
  const needsToggle = document.getElementById('needsToggle');
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  let mode = '';
  const getMode = () => {
    const w = innerWidth, ht = innerHeight;
    // Celular, o tablet en vertical: el diagrama horizontal dejaría mucho espacio vacío → lista
    if (w < 768 || (ht > w && w < 1024)) return 'mobile';
    if (w < 1200 || ht > w) return 'tablet';
    return 'desktop';
  };
  function applyMode() {
    const m = getMode();
    if (m === mode) return false;
    mode = m;
    document.body.classList.remove('mode-desktop', 'mode-tablet', 'mode-mobile');
    document.body.classList.add('mode-' + m);
    // El panel de necesidades vive dentro del lienzo en escritorio y como cajón fuera de él en tablet
    if (m === 'desktop') { stage.appendChild(needsPanel); needsPanel.classList.remove('drawer'); }
    else { document.body.appendChild(needsPanel); needsPanel.classList.add('drawer'); }
    setDrawer(false);
    z = 1;
    return true;
  }

  /* ---------------- Ajuste a pantalla, zoom y desplazamiento ---------------- */
  let z = 1, tx = 0, ty = 0, s0 = 1, W = MIN_W;
  function fit() {
    const vw = viewport.clientWidth, vh = viewport.clientHeight;
    if (!vw || !vh) return; // vista oculta
    // Escritorio: el ancho sigue la proporción de la pantalla; tablet: solo el diagrama
    // Con el panel lateral oculto (clase panel-hidden) el lienzo es solo el diagrama
    W = mode === 'desktop' && !document.body.classList.contains('panel-hidden') ? Math.round(Math.min(MAX_W, Math.max(MIN_W, H * vw / vh))) : DIAG_W;
    s0 = Math.min(vw / W, vh / H);
    stage.style.width = W + 'px';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (z === 1) { tx = (vw - W * s0) / 2; ty = (vh - H * s0) / 2; } else if (z < 1) {
      // Alejado: el diagrama queda centrado en el espacio que ocupa a tamaño completo, sin contar el panel
      const area = mode === 'desktop' ? DIAG_W : W;
      tx = (vw - W * s0) / 2 + (area * s0 * (1 - z)) / 2;
      ty = (vh - H * s0) / 2 + (H * s0 * (1 - z)) / 2;
    } else clamp();
    applyTransform();
  }
  // index.html: en escritorio el ajuste a pantalla es el zoom máximo y desde ahí solo se aleja.
  // En tableta se sigue pudiendo acercar, porque el diagrama se ve pequeño
  const ZOOM_OUT = !!window.GMS_ZOOM_OUT;
  const zoomLimits = () => (ZOOM_OUT && mode === 'desktop' ? [.5, 2] : [1, 4]);
  // El panel de necesidades vive dentro del lienzo, pero debe llegar a los bordes del área visible:
  // si la proporción de la pantalla no coincide con la del lienzo, se estira sobre el margen sobrante.
  // Al alejar, además se compensa para que no se encoja
  function layoutPanel() {
    const docked = needsPanel.parentNode === stage && z <= 1;
    // Margen libre alrededor del lienzo ajustado, en pantalla
    const mx = (viewport.clientWidth - W * s0) / 2, my = (viewport.clientHeight - H * s0) / 2;
    const top = docked ? -my / s0 : 0;
    needsPanel.style.top = needsPanel.style.bottom = docked ? `${top}px` : '';
    needsPanel.style.right = docked ? `${-mx / s0}px` : '';
    const hold = docked && z < 1;
    needsPanel.style.transformOrigin = hold ? '0 0' : '';
    needsPanel.style.transform = hold
      ? `translate(${(mx + DIAG_W * s0 - tx) / (s0 * z) - DIAG_W}px, ${-ty / (s0 * z) - top}px) scale(${1 / z})`
      : '';
  }
  function syncZoomButtons() {
    const [lo, hi] = zoomLimits();
    document.querySelectorAll('.zoombar button').forEach((b) => {
      b.disabled = b.dataset.z === 'in' ? z >= hi - .001 : b.dataset.z === 'out' ? z <= lo + .001 : z === 1;
    });
  }
  function applyTransform() {
    stage.style.left = '0px';
    stage.style.top = '0px';
    stage.style.transform = `translate(${tx}px, ${ty}px) scale(${s0 * z})`;
    viewport.classList.toggle('zoomed', z > 1.001);
    layoutPanel();
    if (ZOOM_OUT) syncZoomButtons();
  }
  function clamp() {
    const vw = viewport.clientWidth, vh = viewport.clientHeight, S = s0 * z;
    const sw = W * S, sh = H * S;
    tx = Math.min(Math.max(0, vw - sw), Math.max(Math.min(0, vw - sw), tx));
    ty = Math.min(Math.max(0, vh - sh), Math.max(Math.min(0, vh - sh), ty));
  }
  function zoomAt(f, px, py) {
    const S = s0 * z;
    const [lo, hi] = zoomLimits();
    const nz = Math.min(hi, Math.max(lo, z * f));
    if (Math.abs(nz - 1) < .001) { z = 1; fit(); return; }
    if (nz < 1) { z = nz; fit(); return; }
    const NS = s0 * nz;
    tx = px - (px - tx) * (NS / S);
    ty = py - (py - ty) * (NS / S);
    z = nz;
    clamp();
    applyTransform();
  }
  const resetZoom = () => { z = 1; fit(); };
  const isUI = (t) => t.closest('button, a, select, .needs, .zoombar');
  const ptrs = new Map();
  let pinchD = 0;
  viewport.addEventListener('pointerdown', (e) => {
    if (isUI(e.target)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1 && z > 1) { try { viewport.setPointerCapture?.(e.pointerId); } catch {} }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  viewport.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId), cur = { x: e.clientX, y: e.clientY };
    ptrs.set(e.pointerId, cur);
    const r = viewport.getBoundingClientRect();
    if (ptrs.size === 2 && pinchD) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(d / pinchD, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      pinchD = d;
    } else if (ptrs.size === 1 && z > 1) {
      tx += cur.x - prev.x; ty += cur.y - prev.y;
      clamp(); applyTransform();
    }
  });
  const release = (e) => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinchD = 0;
    try { if (viewport.hasPointerCapture?.(e.pointerId)) viewport.releasePointerCapture(e.pointerId); } catch {}
  };
  viewport.addEventListener('pointerup', release);
  viewport.addEventListener('pointercancel', release);
  viewport.addEventListener('lostpointercapture', release);
  viewport.addEventListener('pointerleave', release);
  viewport.addEventListener('wheel', (e) => {
    if (isUI(e.target)) return; // la lista de necesidades sigue desplazándose con la rueda
    e.preventDefault();
    const r = viewport.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  viewport.addEventListener('dblclick', (e) => { if (!isUI(e.target)) resetZoom(); });
  const zoombar = viewport.querySelector(".zoombar");
  document.querySelector(".topnav").appendChild(zoombar); // el zoom vive en el menú superior
  zoombar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2;
    if (b.dataset.z === 'in') zoomAt(1.3, cx, cy);
    else if (b.dataset.z === 'out') zoomAt(1 / 1.3, cx, cy);
    else resetZoom();
  });

  /* Teclado en el lienzo: flechas para mover cuando hay zoom; +/-/0 para acercar, alejar y ajustar */
  viewport.addEventListener('keydown', (e) => {
    if (e.target !== viewport) return;
    const cx = viewport.clientWidth / 2, cy = viewport.clientHeight / 2;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomAt(1.3, cx, cy); }
    else if (e.key === '-') { e.preventDefault(); zoomAt(1 / 1.3, cx, cy); }
    else if (e.key === '0') { e.preventDefault(); resetZoom(); }
    else if (z > 1 && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const step = 60;
      if (e.key === 'ArrowLeft') tx += step;
      else if (e.key === 'ArrowRight') tx -= step;
      else if (e.key === 'ArrowUp') ty += step;
      else if (e.key === 'ArrowDown') ty -= step;
      clamp();
      applyTransform();
    }
  });

  /* F: pantalla completa */
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) setDrawer(false);
    if (e.key.toLowerCase() !== 'f' || e.target.closest('input, textarea, select')) return;
    try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (_) {}
  });

  /* ---------------- Tablet: cajón de necesidades ---------------- */
  const closeBtn = h('button', 'needs-close', '×');
  closeBtn.setAttribute('aria-label', 'Cerrar necesidades');
  closeBtn.addEventListener('click', () => setDrawer(false));
  needsPanel.querySelector('.needs-head').appendChild(closeBtn);
  function setDrawer(open) {
    const wasOpen = document.body.classList.contains('drawer-open');
    document.body.classList.toggle('drawer-open', open);
    backdrop.hidden = !open;
    needsToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      needsPanel.setAttribute('role', 'dialog');
      needsPanel.setAttribute('aria-modal', 'true');
      closeBtn.focus();
    } else {
      needsPanel.removeAttribute('role');
      needsPanel.removeAttribute('aria-modal');
      if (wasOpen) needsToggle.focus();
    }
  }
  needsPanel.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !document.body.classList.contains('drawer-open')) return;
    const focusables = [...needsPanel.querySelectorAll('button:not([disabled]), a[href], input, select, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  needsToggle.addEventListener('click', () => setDrawer(!document.body.classList.contains('drawer-open')));
  backdrop.addEventListener('click', () => setDrawer(false));
  const updateToggle = () => { needsToggle.textContent = selected.size ? `Necesidades (${selected.size})` : 'Necesidades'; };

  /* ---------------- Celular: vista de lista ---------------- */
  // Zonas en el orden en que fluye el tráfico; '@onsite' = componentes en sitio de las soluciones
  const GROUPS = [
    { title: 'Usuarios fuera de la sede', ids: ['home', 'suc', 'vpn', 'mpls'] },
    { title: 'Internet y nube', ids: ['internet', 'nube', 'saas', 'cloudsec'] },
    { title: 'Perímetro', ids: ['fw', 'dmz'] },
    { title: 'Centro de datos', ids: ['core', '@onsite', 'v10', 'v20', 'v30', 'v40', 'v50', 'v60'] },
  ];
  const PATH_LABEL = { core: 'Core', fw: 'Firewall', internet: 'Internet' };
  // Copia del contenido de cada bloque del diagrama (una sola fuente para las dos vistas)
  const SNAP = {};
  GROUPS.flatMap((g) => g.ids).forEach((id) => {
    const el = node(id);
    if (el) SNAP[id] = { html: el.innerHTML.replace(/\sid="[^"]*"/g, ''), cls: el.className.replace(/\bbox\b/, '').trim() };
  });
  const compLabel = (c) => c.chip || (c.option ? `Opción ${c.option}: ${c.sub.split(', ')[0]}` : c.title);

  function renderList() {
    listView.innerHTML = '';
    listView.classList.toggle('picked', selected.size > 0);

    // Necesidades: botones que se activan y desactivan
    const top = h('section', 'm-top');
    top.append(h('h2', null, 'Necesidades del cliente'), h('p', null, 'Toca una o varias para ver en qué parte de la red actúan.'));
    const chips = h('div', 'm-needs');
    NEEDS.forEach((n) => {
      const b = h('button', `m-need c-${n.color}${selected.has(n.id) ? ' on' : ''}`);
      b.setAttribute('aria-pressed', String(selected.has(n.id)));
      b.innerHTML = `<img src="${iconUrl(n.icon)}" alt=""><span></span>`;
      b.querySelector('span').textContent = n.tab || n.name;
      b.addEventListener('click', () => { selected.has(n.id) ? selected.delete(n.id) : selected.add(n.id); renderAll(); });
      chips.appendChild(b);
    });
    if (selected.size) {
      const c = h('button', 'm-clear', 'Quitar selección');
      c.addEventListener('click', () => { selected.clear(); renderAll(); });
      chips.appendChild(c);
    }
    top.appendChild(chips);

    // Qué incluye cada solución elegida y por dónde se conecta
    const sel = NEEDS.filter((n) => selected.has(n.id));
    sel.forEach((n) => {
      const card = h('article', `m-sol c-${n.color}`);
      const head = h('div', 'm-sol-head');
      head.innerHTML = `<span class="dot c-${n.color}"></span>`;
      head.append(h('b', null, n.name));
      card.append(head);
      const comps = n.components || [];
      if (comps.length) {
        const alt = comps.some((c) => c.option);
        const row = h('div', 'opts');
        comps.forEach((c, i) => { if (i) row.append(h('i', null, alt ? 'o' : '+')); row.append(h('span', null, compLabel(c))); });
        card.append(row);
        comps.filter((c) => c.kind === 'box' && (c.highlight || []).includes('internet')).forEach((c) => {
          const path = [c.title, ...['core', 'fw', 'internet'].map((k) => PATH_LABEL[k]), 'consola cloud'];
          card.append(h('p', 'm-path', 'Ruta: ' + path.join(' → ')));
        });
      }
      top.appendChild(card);
    });
    listView.appendChild(top);
    listView.appendChild(mobileAttack());

    // Bloques que participan: destinos, camino y componentes
    const byBox = {}, hl = new Set();
    sel.forEach((n) => {
      n.targets.forEach((t) => { (byBox[t] ||= []).push(n); hl.add(t); });
      (n.components || []).forEach((c) => {
        (c.highlight || []).forEach((x) => hl.add(x));
        if (c.kind === 'saas') { hl.add('cloudsec'); hl.add('internet'); }
        if (c.kind === 'box') hl.add('core');
      });
    });

    for (const g of GROUPS) {
      listView.appendChild(h('h3', 'm-group', g.title));
      for (const id of g.ids) {
        if (id === '@onsite') {
          sel.forEach((n) => (n.components || []).filter((c) => c.kind === 'box').forEach((c) => {
            const item = h('div', 'm-item target');
            const card = h('div', `mcard device m-extra c-${n.color}`);
            const label = c.tag || (c.option ? `Opción ${c.option}` : '');
            card.innerHTML = `<img src="${iconUrl(c.icon)}" alt=""><span class="txt"><b></b><small></small></span>${label ? `<span class="opt c-${n.color}"></span>` : ''}`;
            card.querySelector('b').textContent = c.title;
            card.querySelector('small').textContent = c.sub;
            if (label) card.querySelector('.opt').textContent = label;
            item.appendChild(card);
            listView.appendChild(item);
          }));
          continue;
        }
        const snap = SNAP[id];
        if (!snap) continue;
        const item = h('div', 'm-item' + (hl.has(id) ? ' target' : ''));
        const card = h('div', `mcard ${snap.cls}`);
        card.innerHTML = snap.html;
        if (id === 'cloudsec') {
          const grid = card.querySelector('.cgrid');
          let count = 0;
          sel.forEach((n) => (n.components || []).filter((c) => c.kind === 'saas').forEach((c) => {
            const label = c.tag || (c.option ? `Opción ${c.option}` : '');
            const it = h('div', `citem c-${n.color}`);
            it.innerHTML = `<span class="logo"><img src="${iconUrl(c.icon)}" alt=""></span><span><b></b><span class="opt c-${n.color}"></span></span>`;
            it.querySelector('b').textContent = c.short || n.short;
            it.querySelector('.opt').textContent = label;
            grid.appendChild(it);
            count++;
          }));
          card.classList.toggle('has', count > 0);
        }
        item.appendChild(card);
        if (byBox[id]) {
          const badges = h('div', 'm-badges');
          byBox[id].forEach((n) => {
            const s = h('span', `badge c-${n.color}`);
            s.innerHTML = `<img src="${iconUrl(n.icon)}" alt="">`;
            s.append(n.short);
            badges.appendChild(s);
          });
          item.appendChild(badges);
        }
        listView.appendChild(item);
      }
    }

    // Estado actual al pie (el logo está en el menú superior)
    const note = needsPanel.querySelector('.note').cloneNode(true);
    note.classList.add('m-note');
    listView.appendChild(note);
  }

  /* =====================================================================
   * SIMULACIÓN DE ATAQUES
   * Cada ataque es una lista de pasos sobre los bloques del diagrama. Cada paso dice qué
   * solución de NEEDS lo previene (o, con recover, ayuda a recuperarse). Al reproducirlo, el
   * ataque avanza hasta el primer paso cubierto por una solución activa y ahí se detiene.
   * Para agregar un escenario, añade un objeto a ATTACKS:
   *   steps[].phase    táctica de MITRE ATT&CK en palabras simples
   *   steps[].at       bloque donde ocurre (data-id); focus = elemento interno (data-id) opcional
   *   steps[].route    bloques por los que viaja desde el paso anterior (sigue los cables reales)
   *   steps[].mitre    técnicas de MITRE ATT&CK
   *   steps[].defenses [{ need, text, recover? }]
   * ===================================================================== */
  const ATTACKS = [
    {
      id: 'ransomware', name: 'Ransomware por correo de phishing', icon: 'ransomware',
      desc: 'Un correo con un adjunto malicioso termina cifrando los servidores y las máquinas virtuales.',
      impact: 'Servidores y máquinas virtuales cifrados y backup básico borrado: la operación se detiene.',
      steps: [
        { phase: 'Acceso inicial', title: 'Llega un correo de phishing', at: 'saas', route: ['internet', 'saas'], mitre: ['T1566.001'],
          text: 'Un adjunto con macros llega al buzón de Microsoft 365 de un usuario de finanzas.',
          defenses: [{ need: 'mail', text: 'La protección de correo detecta el adjunto y lo bloquea antes de que llegue al buzón.' }] },
        { phase: 'Ejecución', title: 'El usuario abre el adjunto', at: 'v10', route: ['saas', 'internet', 'fw', 'core', 'v10'], mitre: ['T1204.002', 'T1059.001'],
          text: 'La macro lanza PowerShell en su PC y descarga el ransomware desde Internet.',
          defenses: [{ need: 'antimalware', text: 'El antimalware detiene la macro y el PowerShell malicioso y aísla el equipo.' }] },
        { phase: 'Robo de credenciales', title: 'Roba una cuenta de administrador', at: 'v40', focus: 'ad', route: ['v10', 'v40'], mitre: ['T1003.001', 'T1078.002'],
          text: 'Extrae de la memoria del PC una credencial de administrador del dominio y entra a Active Directory.',
          defenses: [{ need: 'pam', text: 'Las cuentas de administrador están en la bóveda y rotan tras cada uso: la credencial robada ya no sirve.' }] },
        { phase: 'Movimiento lateral', title: 'Salta a la virtualización', at: 'v60', focus: 'virt', route: ['v40', 'v60'], mitre: ['T1210'],
          text: 'Explota una vulnerabilidad sin parche del hipervisor y toma el control de las máquinas virtuales.',
          defenses: [{ need: 'vuln', text: 'La vulnerabilidad se detectó y se priorizó por riesgo: ya estaba parcheada.' }] },
        { phase: 'Impacto', title: 'Borra las copias y cifra todo', at: 'v60', focus: 'stor', route: [], mitre: ['T1490', 'T1486'],
          text: 'Elimina el backup básico, cifra servidores y máquinas virtuales y pide un rescate.',
          defenses: [{ need: 'backup', recover: true, text: 'Las copias inmutables no se pueden borrar: la operación se restaura desde el backup.' }] },
      ],
    },
  ];
  const STEP_MS = 2600;   // tiempo de cada paso al reproducir
  const VLANS = new Set(['v10', 'v20', 'v30', 'v40', 'v50', 'v60']);
  const NEED = Object.fromEntries(NEEDS.map((n) => [n.id, n]));
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sim = { on: false, atk: ATTACKS[0], idx: -1, pendingStep: -1, playing: false, timer: 0, raf: 0 };
  const atkLayer = document.getElementById('atkLayer');
  const atkMarks = document.getElementById('atkMarks');
  const atkPane = document.getElementById('atkPane');
  const needsPane = document.getElementById('needsPane');
  const simBar = document.getElementById('simBar');
  const panelTitle = document.getElementById('panelTitle');
  const panelLead = document.getElementById('panelLead');

  // Primer paso que una solución activa previene; si ninguno, si hay con qué recuperarse
  function outcome(a = sim.atk) {
    for (let i = 0; i < a.steps.length; i++) {
      const d = a.steps[i].defenses.find((x) => !x.recover && selected.has(x.need));
      if (d) return { stop: i, by: d, end: i };
    }
    const last = a.steps[a.steps.length - 1];
    return { stop: -1, recover: last.defenses.find((x) => x.recover && selected.has(x.need)) || null, end: a.steps.length - 1 };
  }
  // next (pendiente) | hit (comprometido) | blocked (detenido) | void (no ocurre)
  function stepState(i, idx, o) {
    if (o.stop >= 0 && i > o.stop) return 'void';
    if (i > idx) return 'next';
    return i === o.stop ? 'blocked' : 'hit';
  }

  // Recorrido de un paso: sigue las conexiones del diagrama entre los bloques de route
  function routePts(route) {
    if (!route || route.length < 2) return null;
    let pts = [];
    for (let k = 0; k < route.length - 1; k++) {
      const a = route[k], b = route[k + 1];
      let seg;
      if (VLANS.has(a) && VLANS.has(b)) {
        const A = box(a), B = box(b);  // de VLAN a VLAN, por el bus de la LAN
        seg = [[A.cx, A.y], [A.cx, BUS_Y], [B.cx, BUS_Y], [B.cx, B.y]];
      } else {
        const l = LINKS.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
        if (l) { seg = points(l); if (l.a !== a) seg = seg.slice().reverse(); }
        else { const A = box(a), B = box(b); seg = [[A.cx, A.cy], [B.cx, B.cy]]; }
      }
      pts = pts.concat(seg);
    }
    return pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
  }
  // Rectángulo del lugar exacto del paso (bloque, o elemento interno con focus)
  function spot(s) {
    const B = box(s.at);
    const f = s.focus && B.el.querySelector(`[data-id="${s.focus}"]`);
    return f ? { el: f, x: B.x + f.offsetLeft, y: B.y + f.offsetTop, w: f.offsetWidth, h: f.offsetHeight } : { el: null, x: B.x, y: B.y, w: B.w, h: B.h };
  }

  const ICO = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6M4 4v4.6h4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  /* ---------- Reproducción ---------- */
  function stopTimer() { clearTimeout(sim.timer); sim.timer = 0; }
  function go(idx, animate) {
    const o = outcome();
    sim.idx = Math.max(-1, Math.min(o.end, idx));
    if (sim.idx >= o.end) { sim.playing = false; stopTimer(); }
    const hasPath = animate && !REDUCED && sim.idx >= 0 && !!routePts(sim.atk.steps[sim.idx].route);
    sim.pendingStep = hasPath ? sim.idx : -1;
    renderAll();
    if (hasPath) travel(sim.idx);
  }
  function tick() {
    go(sim.idx + 1, true);
    if (sim.playing) sim.timer = setTimeout(tick, STEP_MS);
  }
  function play() {
    if (sim.idx >= outcome().end) sim.idx = -1;   // terminado: vuelve a empezar
    sim.playing = true;
    if (mode === 'tablet') setDrawer(false);
    stopTimer();
    tick();
  }
  function pause() { sim.playing = false; stopTimer(); cancelAnimationFrame(sim.raf); sim.pendingStep = -1; renderAll(); }
  function reset() { sim.playing = false; stopTimer(); cancelAnimationFrame(sim.raf); sim.pendingStep = -1; sim.idx = -1; renderAll(); }
  const togglePlay = () => (sim.playing ? pause() : play());

  // Punto que recorre el camino del paso que acaba de ocurrir
  function travel(i) {
    cancelAnimationFrame(sim.raf);
    const p = atkLayer.querySelector(`path[data-step="${i}"]`);
    if (!p || REDUCED) {
      if (sim.pendingStep === i) { sim.pendingStep = -1; renderSim(); }
      return;
    }
    const L = p.getTotalLength(), t0 = performance.now(), ms = 1100;
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('r', '7');
    dot.setAttribute('class', 'atk-dot');
    atkLayer.appendChild(dot);
    const f = (now) => {
      const q = Math.min(1, (now - t0) / ms), e = q < .5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
      const pt = p.getPointAtLength(e * L);
      dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y);
      if (q < 1) sim.raf = requestAnimationFrame(f);
      else {
        dot.remove();
        if (sim.pendingStep === i) { sim.pendingStep = -1; renderSim(); }
      }
    };
    sim.raf = requestAnimationFrame(f);
  }

  /* ---------- Diagrama ---------- */
  const SIM_CLS = ['atk-on', 'atk-hit', 'atk-block', 'atk-focus'];
  function clearSim() {
    atkLayer.innerHTML = '';
    atkMarks.innerHTML = '';
    stage.querySelectorAll('.atk-on, .atk-hit, .atk-block, .atk-focus').forEach((e) => {
      e.classList.remove(...SIM_CLS);
      if (e.dataset.atkColor) { e.classList.remove(e.dataset.atkColor); delete e.dataset.atkColor; }
    });
  }
  function renderSim() {
    clearSim();
    stage.classList.toggle('sim', sim.on);
    if (!sim.on) return;
    const a = sim.atk, o = outcome();
    const on = (id) => node(id)?.classList.add('atk-on');
    a.steps.forEach((s, i) => {
      const st = stepState(i, sim.idx, o);
      if (st === 'void') return;
      const by = st === 'blocked' ? NEED[o.by.need] : null;
      const arrived = i !== sim.pendingStep;
      // Camino
      const pts = routePts(s.route);
      if (pts) {
        const p = document.createElementNS(svgNS, 'path');
        p.setAttribute('d', roundPath(pts));
        p.setAttribute('class', `atk-path ${st}${by ? ' c-' + by.color : ''}`);
        p.dataset.step = i;
        atkLayer.appendChild(p);
        if (st !== 'next') s.route.filter((id) => arrived || id !== s.at).forEach(on);
      }
      // Lugar del paso y su marca numerada (la tarjeta solo cambia de color al llegar la animación)
      const sp = spot(s);
      if (st !== 'next' && arrived) {
        const el = node(s.at);
        on(s.at);
        el.classList.add(st === 'blocked' ? 'atk-block' : 'atk-hit');
        if (by && !el.classList.contains('c-' + by.color)) { el.classList.add('c-' + by.color); el.dataset.atkColor = 'c-' + by.color; }
        if (sp.el) sp.el.classList.add('atk-focus');
      }
      const m = document.createElement('div');
      m.className = `atk-mark ${st}${i === sim.idx ? ' cur' : ''}${by ? ' c-' + by.color : ''}`;
      m.style.left = sp.x + 'px';
      m.style.top = sp.y + 'px';
      m.innerHTML = `<i>${st === 'blocked' ? ICO.check : i + 1}</i>`;
      m.title = `${i + 1}. ${s.title}`;
      atkMarks.appendChild(m);
      // Etiqueta del paso actual: centrada sobre el borde superior del bloque, sin tapar su contenido
      if (i === sim.idx && arrived) {
        const B = box(s.at);
        const t = h('span', `atk-label ${st}${by ? ' c-' + by.color : ''}`, st === 'blocked' ? 'Protegido' : s.phase);
        t.style.left = B.cx + 'px';
        t.style.top = B.y + 'px';
        atkMarks.appendChild(t);
      }
    });
    // La solución que detiene el ataque (o con la que se recupera) se ilumina con sus componentes
    const hero = sim.idx >= o.end && sim.idx >= 0 && sim.pendingStep !== sim.idx ? (o.by || o.recover) : null;
    if (hero) {
      stage.querySelectorAll(`.extra[data-need="${hero.need}"]`).forEach((e) => e.classList.add('atk-on'));
      if (stage.querySelector(`.citem[data-need="${hero.need}"]`)) { on('cloudsec'); on('internet'); }
    }
  }

  /* ---------- Panel: simular un ataque ---------- */
  function stepItem(s, i, st, o, live) {
    const li = h('li', `atk-step ${st}${live && i === sim.idx ? ' cur' : ''}`);
    const n = h('span', 'n');
    n.innerHTML = st === 'blocked' ? ICO.check : String(i + 1);
    if (st === 'blocked') li.classList.add('c-' + NEED[o.by.need].color);
    const body = h('div', 'body');
    const top = h('div', 'top');
    top.append(h('span', 'ph', s.phase));
    s.mitre.forEach((m) => top.append(h('span', 'mitre', m)));
    body.append(top, h('b', null, s.title), h('p', null, s.text));
    const defs = h('div', 'defs');
    s.defenses.forEach((d) => {
      const nd = NEED[d.need];
      const chip = h('span', `def c-${nd.color}${selected.has(d.need) ? ' on' : ''}`);
      chip.append(h('span', 'lbl', d.recover ? 'Se recupera con' : 'Lo previene'), h('b', null, nd.name));
      chip.title = d.text;
      defs.append(chip);
      const show = (st === 'blocked' && o.by === d) || (d.recover && o.recover === d && st === 'hit');
      if (show) defs.append(h('p', 'def-txt', d.text));
    });
    body.append(defs);
    if (st === 'void') body.append(h('p', 'void-txt', 'No ocurre: el ataque se detuvo antes.'));
    li.append(n, body);
    return li;
  }
  function resultBox(o, done) {
    const a = sim.atk, total = a.steps.length;
    if (!done) {
      const r = h('div', 'atk-result idle');
      r.append(h('b', null, o.stop >= 0 ? `Con estas soluciones, el ataque se detiene en el paso ${o.stop + 1} de ${total}` : 'Con estas soluciones, el ataque llega hasta el final'));
      r.append(h('p', null, 'Reproduce la simulación para verlo en el diagrama.'));
      return r;
    }
    if (o.stop >= 0) {
      const nd = NEED[o.by.need];
      const r = h('div', `atk-result stopped c-${nd.color}`);
      r.append(h('b', null, `Ataque detenido en el paso ${o.stop + 1} de ${total}`));
      const rest = a.steps.slice(o.stop + 1).map((s) => s.phase.toLowerCase());
      r.append(h('p', null, `${nd.name} lo corta en «${a.steps[o.stop].phase}».${rest.length ? ' No llega a: ' + rest.join(', ') + '.' : ''}`));
      return r;
    }
    if (o.recover) {
      const nd = NEED[o.recover.need];
      const r = h('div', `atk-result recovered c-${nd.color}`);
      r.append(h('b', null, 'El ataque llega al final, pero la operación se recupera'));
      r.append(h('p', null, o.recover.text));
      return r;
    }
    const r = h('div', 'atk-result impact');
    r.append(h('b', null, 'El ataque llega hasta el final'));
    r.append(h('p', null, a.impact + ' Activa una o varias soluciones y vuelve a reproducir.'));
    return r;
  }
  function renderAtkPane() {
    const a = sim.atk, o = outcome(), done = sim.idx >= o.end;
    atkPane.innerHTML = '';
    // Escenarios
    const pick = h('div', 'atk-pick');
    ATTACKS.forEach((x) => {
      const b = h('button', 'atk-card' + (x === a ? ' on' : ''));
      b.setAttribute('aria-pressed', String(x === a));
      b.innerHTML = `<span class="ico"><img src="${iconUrl(x.icon)}" alt=""></span>`;
      const t = h('span', 'txt');
      t.append(h('b', null, x.name), h('small', null, x.desc));
      b.append(t);
      b.addEventListener('click', () => { sim.atk = x; reset(); });
      pick.append(b);
    });
    pick.append(h('div', 'atk-card slot', 'Espacio para un nuevo escenario de ataque'));
    // Soluciones activas (las mismas de la pestaña Necesidades)
    const sols = h('div', 'atk-sols');
    sols.append(h('h3', null, 'Soluciones del cliente'));
    const row = h('div', 'atk-chips');
    NEEDS.forEach((n) => {
      const b = h('button', `atk-sol c-${n.color}${selected.has(n.id) ? ' on' : ''}`);
      b.setAttribute('aria-pressed', String(selected.has(n.id)));
      b.innerHTML = '<span class="chk"></span>';
      b.append(n.short);
      b.title = n.name;
      b.addEventListener('click', () => {
        selected.has(n.id) ? selected.delete(n.id) : selected.add(n.id);
        sim.playing = false; stopTimer(); sim.idx = -1;   // cambia el resultado: empieza de nuevo
        renderAll();
      });
      row.append(b);
    });
    sols.append(row);
    // Controles
    const ctrl = h('div', 'atk-ctrl');
    const btn = (cls, ico, label, fn, dis) => {
      const b = h('button', cls);
      b.innerHTML = ico;
      if (cls === 'main') b.append(label); else b.setAttribute('aria-label', label);
      b.title = label;
      b.disabled = !!dis;
      b.addEventListener('click', fn);
      ctrl.append(b);
    };
    btn('main', sim.playing ? ICO.pause : ICO.play, sim.playing ? 'Pausar' : done ? 'Repetir' : sim.idx >= 0 ? 'Continuar' : 'Reproducir ataque', togglePlay);
    btn('ic', ICO.prev, 'Paso anterior', () => { pause(); go(sim.idx - 1); }, sim.idx < 0);
    btn('ic', ICO.next, 'Paso siguiente', () => { pause(); go(sim.idx + 1, true); }, done);
    btn('ic', ICO.reset, 'Reiniciar', reset, sim.idx < 0);
    ctrl.append(h('span', 'prog', sim.idx < 0 ? `${a.steps.length} pasos` : `Paso ${sim.idx + 1} de ${a.steps.length}`));
    // Pasos
    const ol = h('ol', 'atk-steps');
    a.steps.forEach((s, i) => ol.append(stepItem(s, i, stepState(i, sim.idx, o), o, true)));
    atkPane.append(pick, sols, ctrl, ol, resultBox(o, done));
    // Sigue el paso actual en el panel; al terminar, muestra el resultado
    const follow = done && sim.idx >= 0 ? atkPane.querySelector('.atk-result') : ol.querySelector('.cur');
    if (follow && sim.idx >= 0) follow.scrollIntoView({ block: 'nearest', behavior: sim.playing && !REDUCED ? 'smooth' : 'auto' });
  }

  // Tablet: el panel es un cajón; mientras corre el ataque, una barra flotante muestra el paso
  function renderSimBar() {
    const show = sim.on && mode === 'tablet' && !viewport.hidden && sim.idx >= 0;
    simBar.hidden = !show;
    if (!show) return;
    const a = sim.atk, o = outcome(), s = a.steps[sim.idx], st = stepState(sim.idx, sim.idx, o);
    const done = sim.idx >= o.end;
    simBar.innerHTML = '';
    const b = h('button', 'ic');
    b.innerHTML = sim.playing ? ICO.pause : ICO.play;
    b.setAttribute('aria-label', sim.playing ? 'Pausar' : 'Reproducir');
    b.addEventListener('click', togglePlay);
    const t = h('div', 'txt');
    t.append(h('small', null, `Paso ${sim.idx + 1} de ${a.steps.length}: ${s.phase}`));
    t.append(h('b', null, st === 'blocked' ? 'Protegido'
      : done && o.recover ? `${s.title}, pero se recupera con ${NEED[o.recover.need].short}` : s.title));
    const more = h('button', 'more', 'Ver pasos');
    more.addEventListener('click', () => setDrawer(true));
    simBar.append(b, t, more);
  }

  // Pestañas del panel: Necesidades | Simular un ataque
  const ptabs = document.querySelectorAll('.ptabs [data-pane]');
  function setPane(p) {
    sim.on = p === 'atk';
    if (!sim.on) { sim.playing = false; stopTimer(); sim.idx = -1; }
    ptabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pane === p)));
    needsPane.hidden = sim.on;
    atkPane.hidden = !sim.on;
    panelTitle.textContent = sim.on ? 'Simular un ataque' : 'Necesidades del cliente';
    panelLead.textContent = sim.on
      ? 'Mira por dónde entra el ataque y en qué paso lo corta cada solución'
      : 'Selecciona una o varias para ver en qué parte de la red actúan';
    renderAll();
  }
  ptabs.forEach((b) => b.addEventListener('click', () => setPane(b.dataset.pane)));
  // Espacio: reproducir o pausar; flechas: paso anterior o siguiente
  addEventListener('keydown', (e) => {
    if (!sim.on || mode === 'mobile' || viewport.hidden || e.target.closest('button, input, select, textarea, a')) return;
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (e.key === 'ArrowRight') { pause(); go(sim.idx + 1, true); }
    else if (e.key === 'ArrowLeft') { pause(); go(sim.idx - 1); }
  });

  // Celular: el escenario se muestra como lista de pasos con el resultado según las soluciones elegidas
  function mobileAttack() {
    const a = sim.atk, o = outcome();
    const sec = h('section', 'm-atk');
    const head = h('div', 'm-atk-head');
    head.innerHTML = `<img src="${iconUrl(a.icon)}" alt="">`;
    const t = h('div');
    t.append(h('h2', null, 'Simular un ataque'), h('p', null, a.name));
    head.append(t);
    const ol = h('ol', 'atk-steps');
    a.steps.forEach((s, i) => ol.append(stepItem(s, i, stepState(i, o.end, o), o, false)));
    sec.append(head, h('p', 'm-atk-lead', 'Elige arriba las soluciones del cliente: el ataque se detiene en el primer paso que cubren.'), ol, resultBox(o, true));
    return sec;
  }

  function renderAll() {
    updateToggle();
    if (mode === 'mobile') renderList();
    else if (!viewport.hidden) { renderNeeds(); renderSim(); }
    renderAtkPane();
    renderSimBar();
  }

  /* ---------------- Menú superior y pestañas ----------------
   * "Inicio" muestra el diagrama general. Cada necesidad de NEEDS tiene su pestaña con la
   * arquitectura específica de la solución (por ahora, una vista provisional "en diseño").
   * Cada pestaña tiene su propia dirección (#inicio, #antimalware, #pam…), así se puede enlazar.
   * En celular, las pestañas de solución pasan a un menú desplegable.
   */
  const tabsEl = document.getElementById('tabs');
  const tabSelect = document.getElementById('tabSelect');
  const solView = document.getElementById('solutionView');
  const tabBtns = {};
  const addTab = (id, label, icon, cls = '', parent = tabsEl) => {
    const a = document.createElement('a');
    a.className = `tab ${cls}`;
    a.href = `#${id}`;
    a.innerHTML = `<img src="${iconUrl(icon)}" alt=""><span></span>`;
    a.querySelector('span').textContent = label;
    parent.appendChild(a);
    tabBtns[id] = a;
  };
  addTab('inicio', 'Inicio', 'home', 'home', document.getElementById('tabsHome')); // siempre visible
  NEEDS.forEach((n) => addTab(n.id, n.tab || n.name, n.icon));
  document.querySelectorAll('#navExtra a.tab[href^="#"]').forEach((a) => { tabBtns[a.getAttribute('href').slice(1)] = a; });
  tabSelect.append(new Option('Soluciones…', ''));
  NEEDS.forEach((n) => tabSelect.append(new Option(n.tab || n.name, n.id)));
  tabSelect.addEventListener('change', () => { location.hash = '#' + (tabSelect.value || 'inicio'); });

  const INFO_PAGES = {
    'sobre-mi': {
      about: true,
      title: 'MARIO RAÚL MENDOZA GUZMÁN',
      subtitle: 'Ingeniero de Preventa | Especialista en EDR, XDR y TI',
      tag: 'PERFIL',
      desc: [
        'Especialista en Ciberseguridad con más de 15 años asesorando a organizaciones de diversos sectores en la protección de su información y su operación. Desde hace más de 8 años me dedico también a la sensibilización: he impartido más de 100 charlas y talleres para públicos no técnicos sobre temas como phishing, ingeniería social, contraseñas y el uso seguro de la inteligencia artificial.',
        'Actualmente soy Ingeniero Preventa de Ciberseguridad en GMS, donde ayudo a las empresas a diseñar estrategias de defensa alineadas con sus objetivos de negocio, la regulación y su nivel de madurez, en áreas como protección de endpoints (EPP/EDR/XDR), gestión de vulnerabilidades y accesos privilegiados (PAM).',
        'Mi propósito es que líderes, colaboradores y equipos técnicos dejen de ver el riesgo digital como algo lejano y lo conviertan en hábitos concretos de protección. Creo que la ciberseguridad no es solo un asunto técnico: es una cuestión de sostenibilidad, reputación y evolución para toda organización.',
      ],
    },
    'proceso-preventa': {
      title: 'Estrategia y proceso Preventa',
      pdf: `${ASSET_BASE}estrategia-proceso-preventa.pdf`,
    },
    disponibilidad: {
      title: 'Mi disponibilidad',
      icon: 'checklist',
      tag: 'Agenda · Microsoft Bookings',
      desc: 'Reserva directamente un espacio en mi calendario para sesiones de descubrimiento AS‑IS, diseño de arquitectura, demostraciones técnicas o acompañamiento con clientes.',
      items: ['Descubrimiento AS‑IS', 'Revisión de arquitectura', 'Demo técnica / PoC', 'Acompañamiento comercial'],
      link: { label: 'Agendar en Microsoft Bookings', href: 'https://outlook.office.com/bookwithme/user/68e7e56cbb494f5eb12e03416097c4f6@gmsseguridad.com?anonymous&ep=bwmEmailSignature' },
    },
  };

  /* =====================================================================
   * ARQUITECTURA DE CADA SOLUCIÓN (pestañas del menú)
   * Los componentes llevan un nombre estándar, válido para cualquier fabricante; el nombre
   * comercial del fabricante aparece debajo como referencia. Para sumar otro fabricante de PAM
   * basta con añadir un objeto a PAM_VENDORS (aparece un selector cuando hay más de uno).
   * ===================================================================== */
  const PAM_VENDORS = [
    { id: 'delinea', name: 'Delinea', cloud: 'Secret Server Cloud', tenant: '<cliente>.delinea.app',
      platform: 'Delinea Platform Engine', engine: 'Distributed Engine', gateway: 'PRA Gateway', remote: 'Privileged Remote Access' },
  ];
  const PAM_USERS = [
    { id: 'local', label: 'Usuario local', icon: 'administrator-male', sub: 'Administrador dentro de la red del cliente', via: 'Navegador a la consola; sesión por la red interna' },
    { id: 'vpn', label: 'Remoto con VPN', icon: 'vpn', sub: 'Administrador o proveedor fuera de la sede', via: 'Internet, VPN y red del cliente' },
    { id: 'pra', label: 'Remoto sin VPN', icon: 'remote-working', sub: 'Administrador o proveedor fuera de la sede', via: 'Internet, consola en la nube y gateway' },
  ];
  // Pasos del flujo de acceso según el tipo de usuario: qué bloques (nodes), piezas internas
  // (parts) y conexiones (links) se iluminan en cada paso
  function pamSteps(u, v) {
    const who = { local: 'u-local', vpn: 'u-vpn', pra: 'u-pra' }[u];
    return [
      { title: 'Inicia sesión en la consola PAM', nodes: [who, 'cloud'], parts: ['cap-portal'], links: [`${who}-cloud`],
        text: u === 'local' ? 'Abre el portal web de la consola en la nube desde su navegador.' : 'Abre el portal web de la consola desde Internet, esté donde esté.' },
      { title: 'Se autentica con el directorio', nodes: ['cloud', 'fw', 'engine', 'dir'], parts: ['p-platform'], links: ['fw-cloud', 'eng-fw', 'dir-eng'],
        text: 'La consola valida su identidad contra el directorio del cliente a través del conector, por la conexión HTTPS de salida. Puede exigir MFA.' },
      { title: 'Solicita un secreto o una sesión', nodes: ['cloud'], parts: ['cap-vault', 'cap-policy'], links: [],
        text: 'Pide la credencial o una sesión privilegiada. Las políticas deciden si necesita aprobación y todo queda auditado.' },
      u === 'pra'
        ? { title: 'El gateway abre el acceso remoto', nodes: [who, 'cloud', 'fw', 'engine'], parts: ['cap-pra', 'p-gateway'], links: [`${who}-cloud`, 'fw-cloud', 'eng-fw'],
            text: 'La sesión viaja por la consola en la nube y el gateway de acceso remoto. No hay VPN ni puertos de entrada abiertos.' }
        : { title: 'El motor abre la sesión', nodes: [who, 'engine'].concat(u === 'vpn' ? ['fw'] : []), parts: ['p-engine'],
            links: u === 'vpn' ? [`${who}-fw`, 'eng-fw'] : [`${who}-lan`],
            text: (u === 'vpn' ? 'Por el túnel VPN, el' : 'El') + ' motor inyecta la credencial y abre la sesión desde dentro de la red: el usuario nunca ve la contraseña.' },
      { title: 'Llega al servidor destino', nodes: ['engine', 'res'], parts: ['r-win', 'r-lin', 'r-app'], links: ['eng-res-win', 'eng-res-lin', 'eng-res-app'],
        text: 'Se conecta por RDP, SSH o HTTPS. La sesión se graba y, al cerrarla, la contraseña puede rotar.' },
    ];
  }

  const AW = 1180, AH = 960;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const arch = { vendor: PAM_VENDORS[0], user: 'local', idx: -1, playing: false, timer: 0, stage: null, canvas: null };
  const archStop = () => { clearTimeout(arch.timer); arch.timer = 0; arch.playing = false; };

  function pamStageHTML(v) {
    const cap = (p, icon, t) => `<div class="a-cap" data-p="${p}"><img src="${iconUrl(icon)}" alt=""><span>${t}</span></div>`;
    const part = (p, icon, t, ref, d) => `<div class="a-part" data-p="${p}"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b><small>${esc(v.name)}: ${esc(ref)}</small><em>${d}</em></span></div>`;
    const res = (p, icon, t, d) => `<div class="a-part" data-p="${p}"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b><em>${d}</em></span></div>`;
    const user = (u, left) => `<section class="box card a-user" data-n="u-${u.id}" style="left:${left}px;top:270px;width:340px;height:112px">
        <img src="${iconUrl(u.icon)}" alt=""><span><b>${u.label}</b><small>${u.sub}</small><em>${u.via}</em></span></section>`;
    return `
      <svg class="arch-links" viewBox="0 0 ${AW} ${AH}" aria-hidden="true">
        <defs><marker id="aArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arrowhead"/></marker></defs>
        <g class="arch-lines"></g>
      </svg>
      <section class="box card a-cloud" data-n="cloud" style="left:260px;top:24px;width:660px;height:176px">
        <div class="a-head"><img src="${iconUrl('cloud-checked')}" alt=""><span><b>Consola PAM en la nube (SaaS)</b><small>${esc(v.name)}: ${esc(v.cloud)}, ${esc(v.tenant)}</small></span></div>
        <div class="a-caps">
          ${cap('cap-portal', 'domain', 'Portal web')}
          ${cap('cap-vault', 'safe', 'Bóveda de secretos')}
          ${cap('cap-policy', 'policy-document', 'Políticas y auditoría')}
          ${cap('cap-pra', 'remote-desktop', 'Acceso remoto sin VPN')}
        </div>
      </section>
      ${PAM_USERS.map((u, i) => user(u, [20, 420, 820][i])).join('')}
      <div class="box device a-fw" data-n="fw" style="left:410px;top:432px;width:360px;height:58px">
        <img src="${iconUrl('firewall')}" alt=""><span>Firewall del cliente</span>
      </div>
      <span class="a-pill" style="left:790px;top:404px"><img src="${iconUrl('lock')}" alt="">Solo HTTPS 443 de salida</span>
      <section class="box zone a-zone" style="left:20px;top:530px;width:1160px;height:406px">
        <div class="zone-title"><img src="${iconUrl('data-center')}" alt=""><span><b>Red del cliente</b>Centro de datos o nube privada</span></div>
      </section>
      <section class="box card a-node" data-n="dir" style="left:44px;top:612px;width:300px;height:120px">
        <div class="a-head"><img src="${iconUrl('active-directory')}" alt=""><span><b>Directorio</b><small>Active Directory o LDAP</small></span></div>
        <p>Autentica a los usuarios y permite descubrir las cuentas privilegiadas.</p>
      </section>
      <section class="box card a-engine" data-n="engine" style="left:410px;top:590px;width:340px;height:322px">
        <div class="a-head"><img src="${iconUrl('server')}" alt=""><span><b>Servidor de conectores PAM</b><small>Máquina virtual en sitio</small></span></div>
        ${part('p-platform', 'connected', 'Conector de plataforma', v.platform, 'Une la red con la consola por HTTPS de salida')}
        ${part('p-engine', 'engine', 'Motor de descubrimiento y rotación', v.engine, 'Descubre cuentas, rota contraseñas y abre sesiones')}
        ${part('p-gateway', 'router', 'Gateway de acceso remoto', v.gateway, 'Sesiones remotas sin VPN, grabadas')}
      </section>
      <section class="box card a-res" data-n="res" style="left:816px;top:590px;width:340px;height:322px">
        <div class="a-head"><img src="${iconUrl('settings')}" alt=""><span><b>Recursos administrados</b><small>Servidores y sistemas del cliente</small></span></div>
        ${res('r-win', 'windows-10', 'Servidores Windows', 'Acceso por RDP')}
        ${res('r-lin', 'linux', 'Servidores Linux', 'Acceso por SSH')}
        ${res('r-app', 'console', 'Aplicaciones y consolas', 'Por HTTPS, p. ej. una consola de seguridad on‑premise')}
        <p class="a-more">También equipos de red, bases de datos e hipervisores</p>
      </section>`;
  }

  // Conexiones calculadas desde la posición real de cada bloque (en coordenadas del lienzo)
  function drawArchLinks() {
    const st = arch.stage;
    if (!st || solView.hidden) return;
    const g = st.querySelector('.arch-lines');
    const R = (n) => { const e = st.querySelector(`[data-n="${n}"]`); return { x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth, h: e.offsetHeight, get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; }, get r() { return this.x + this.w; }, get b() { return this.y + this.h; } }; };
    const P = (n, p) => { const c = R(n), e = st.querySelector(`[data-n="${n}"] [data-p="${p}"]`); return { x: c.x + e.offsetLeft, y: c.y + e.offsetTop, h: e.offsetHeight, get cy() { return this.y + this.h / 2; } }; };
    const cloud = R('cloud'), fw = R('fw'), eng = R('engine'), dir = R('dir'), res = R('res');
    const uL = R('u-local'), uV = R('u-vpn'), uP = R('u-pra');
    const busY = (uL.y + cloud.b) / 2, trunk = (eng.r + res.x) / 2, egressX = (uV.r + uP.x) / 2;
    const engRow = P('engine', 'p-engine');
    const L = [
      ['u-local-cloud', [[uL.cx, uL.y], [uL.cx, busY], [cloud.x + 120, busY], [cloud.x + 120, cloud.b]], 'end'],
      ['u-vpn-cloud', [[uV.cx, uV.y], [uV.cx, cloud.b]], 'end'],
      ['u-pra-cloud', [[uP.cx, uP.y], [uP.cx, busY], [cloud.r - 60, busY], [cloud.r - 60, cloud.b]], 'end'],
      ['u-vpn-fw', [[uV.cx, uV.b], [uV.cx, fw.y]], 'end', 'vpn'],
      ['u-local-lan', [[uL.cx, uL.b], [uL.cx, 530]], 'end'],
      ['fw-cloud', [[fw.r, fw.cy], [egressX, fw.cy], [egressX, cloud.b]], 'end', 'egress'],
      ['eng-fw', [[eng.cx, eng.y], [eng.cx, fw.b]], 'end', 'egress'],
      ['dir-eng', [[dir.r, dir.cy], [eng.x, dir.cy]], 'both'],
      ...['r-win', 'r-lin', 'r-app'].map((p) => ['eng-res-' + p.slice(2), [[eng.r, engRow.cy], [trunk, engRow.cy], [trunk, P('res', p).cy], [res.x, P('res', p).cy]], 'end']),
    ];
    g.innerHTML = '';
    for (const [id, pts, arrow, kind] of L) {
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', roundPath(pts));
      p.setAttribute('class', `link a-line${kind ? ' ' + kind : ''}`);
      p.dataset.l = id;
      if (arrow === 'end' || arrow === 'both') p.setAttribute('marker-end', 'url(#aArrow)');
      if (arrow === 'both') p.setAttribute('marker-start', 'url(#aArrow)');
      g.appendChild(p);
    }
    paintArch();
  }

  // Ilumina el paso actual del flujo de acceso
  function paintArch() {
    const st = arch.stage;
    const steps = pamSteps(arch.user, arch.vendor);
    const s = arch.idx >= 0 ? steps[arch.idx] : null;
    if (st) {
      st.classList.toggle('flowing', !!s);
      st.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
      st.querySelectorAll('[data-n].me').forEach((e) => e.classList.remove('me'));
      st.querySelector(`[data-n="u-${arch.user}"]`)?.classList.add('me');
      if (s) {
        s.nodes.forEach((n) => st.querySelector(`[data-n="${n}"]`)?.classList.add('on'));
        s.parts.forEach((p) => st.querySelectorAll(`[data-p="${p}"]`).forEach((e) => e.classList.add('on')));
        s.links.forEach((l) => st.querySelector(`[data-l="${l}"]`)?.classList.add('on'));
      }
    }
    const panel = solView.querySelector('.arch-panel');
    if (panel) fillArchPanel(panel);
  }

  function archGo(i) {
    const n = pamSteps(arch.user, arch.vendor).length;
    arch.idx = Math.max(-1, Math.min(n - 1, i));
    if (arch.idx >= n - 1) archStop();
    paintArch();
  }
  function archTick() { archGo(arch.idx + 1); if (arch.playing) arch.timer = setTimeout(archTick, STEP_MS); }
  function archPlay() {
    if (arch.playing) { archStop(); paintArch(); return; }
    if (arch.idx >= pamSteps(arch.user, arch.vendor).length - 1) arch.idx = -1;
    arch.playing = true;
    archTick();
  }

  function fillArchPanel(panel) {
    const steps = pamSteps(arch.user, arch.vendor), n = steps.length, done = arch.idx >= n - 1;
    const flow = panel.querySelector('.ap-flow');
    // La lista se vuelve a crear en cada paso: se recuerda qué botón tenía el foco
    const focusAt = [...flow.querySelectorAll('button')].indexOf(document.activeElement);
    flow.innerHTML = '';
    const tabs = h('div', 'ptabs');
    tabs.setAttribute('role', 'tablist');
    PAM_USERS.forEach((u) => {
      const b = h('button', null, u.label);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(u.id === arch.user));
      b.addEventListener('click', () => { archStop(); arch.user = u.id; arch.idx = -1; paintArch(); });
      tabs.append(b);
    });
    const ctrl = h('div', 'atk-ctrl');
    const btn = (cls, ico, label, fn, dis) => {
      const b = h('button', cls);
      b.innerHTML = ico;
      if (cls === 'main') b.append(label); else b.setAttribute('aria-label', label);
      b.title = label; b.disabled = !!dis;
      b.addEventListener('click', fn);
      ctrl.append(b);
    };
    btn('main', arch.playing ? ICO.pause : ICO.play, arch.playing ? 'Pausar' : done ? 'Repetir' : arch.idx >= 0 ? 'Continuar' : 'Reproducir flujo', archPlay);
    btn('ic', ICO.prev, 'Paso anterior', () => { archStop(); archGo(arch.idx - 1); }, arch.idx < 0);
    btn('ic', ICO.next, 'Paso siguiente', () => { archStop(); archGo(arch.idx + 1); }, done);
    btn('ic', ICO.reset, 'Reiniciar', () => { archStop(); archGo(-1); }, arch.idx < 0);
    ctrl.append(h('span', 'prog', arch.idx < 0 ? `${n} pasos` : `Paso ${arch.idx + 1} de ${n}`));
    const ol = h('ol', 'atk-steps flow-steps c-amber');
    steps.forEach((s, i) => {
      const li = h('li', `atk-step ${i <= arch.idx ? 'hit' : 'next'}${i === arch.idx ? ' cur' : ''}`);
      const body = h('div', 'body');
      // El botón del título se estira sobre todo el paso (ver .step-go en styles.css)
      const go = h('button', 'step-go', s.title);
      go.type = 'button';
      if (i === arch.idx) go.setAttribute('aria-current', 'step');
      go.addEventListener('click', () => { archStop(); archGo(i); });
      const title = h('b');
      title.append(go);
      body.append(title, h('p', null, s.text));
      li.append(h('span', 'n', String(i + 1)), body);
      ol.append(li);
    });
    flow.append(tabs, ctrl, ol);
    if (focusAt >= 0) {
      const again = flow.querySelectorAll('button')[focusAt];
      (again && !again.disabled ? again : ctrl.querySelector('.main')).focus({ preventScroll: true });
    }
    const cur = ol.querySelector('.cur');
    if (cur && arch.playing && mode !== 'mobile') cur.scrollIntoView({ block: 'nearest', behavior: REDUCED ? 'auto' : 'smooth' });
  }

  // Celular: la arquitectura como lista de componentes
  function pamListHTML(v) {
    const item = (icon, t, d, ref) => `<div class="a-li"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${ref ? `<small>${esc(v.name)}: ${esc(ref)}</small>` : ''}<em>${d}</em></span></div>`;
    return `
      <h3 class="m-group">En la nube</h3>
      ${item('cloud-checked', 'Consola PAM (SaaS)', 'Portal web, bóveda de secretos, políticas y auditoría, acceso remoto sin VPN', v.cloud)}
      <h3 class="m-group">Formas de acceso</h3>
      ${PAM_USERS.map((u) => item(u.icon, u.label, u.via)).join('')}
      <h3 class="m-group">En la red del cliente</h3>
      ${item('firewall', 'Firewall del cliente', 'Solo HTTPS 443 de salida: no se abren puertos de entrada')}
      ${item('active-directory', 'Directorio', 'Active Directory o LDAP: autentica y descubre cuentas')}
      ${item('connected', 'Conector de plataforma', 'Une la red con la consola por HTTPS de salida', v.platform)}
      ${item('engine', 'Motor de descubrimiento y rotación', 'Descubre cuentas, rota contraseñas y abre sesiones', v.engine)}
      ${item('router', 'Gateway de acceso remoto', 'Sesiones remotas sin VPN, grabadas', v.gateway)}
      ${item('settings', 'Recursos administrados', 'Servidores Windows (RDP), Linux (SSH), aplicaciones y consolas (HTTPS), red, bases de datos e hipervisores')}`;
  }

  function renderPamArch(n) {
    archStop();
    arch.idx = -1;
    const v = arch.vendor;
    solView.classList.add('arch-view');
    const wrap = h('div', 'arch');
    const panel = h('aside', 'arch-panel');
    panel.innerHTML = `
      <div class="ap-head"><span class="ico"><img src="${iconUrl(n.icon)}" alt=""></span>
        <div><h1></h1><p>Consola en la nube y un servidor de conectores en la red del cliente. No se abre ningún puerto de entrada.</p></div></div>
      <div class="ap-vendor"></div>
      <ul class="ap-facts">
        <li><img src="${iconUrl('security-checked')}" alt=""><span><b>Sin puertos de entrada</b>El conector solo sale por HTTPS 443</span></li>
        <li><img src="${iconUrl('safe')}" alt=""><span><b>Contraseñas en la bóveda</b>Rotan y el usuario no las ve</span></li>
        <li><img src="${iconUrl('webcam')}" alt=""><span><b>Sesiones grabadas</b>Auditoría de quién hizo qué y cuándo</span></li>
      </ul>
      <h2>Flujo de acceso</h2>
      <div class="ap-flow" aria-live="polite"></div>
      <div class="ap-actions"><button class="sol-btn ghost" data-act="map">Ver PAM en el diagrama general</button></div>`;
    panel.querySelector('h1').textContent = n.tab || n.name;
    // Fabricante de referencia: texto fijo si hay uno; selector si hay varios
    const vend = panel.querySelector('.ap-vendor');
    vend.append(h('span', null, 'Fabricante de referencia'));
    if (PAM_VENDORS.length > 1) {
      const sel = h('select');
      PAM_VENDORS.forEach((x) => sel.append(new Option(x.name, x.id, false, x === v)));
      sel.addEventListener('change', () => { arch.vendor = PAM_VENDORS.find((x) => x.id === sel.value); renderSolution(n); });
      vend.append(sel);
    } else vend.append(h('b', null, v.name));
    panel.querySelector('[data-act="map"]').addEventListener('click', () => { selected.clear(); selected.add(n.id); location.hash = '#inicio'; });

    if (mode === 'mobile') {
      arch.stage = null;
      const list = h('div', 'arch-list');
      list.innerHTML = pamListHTML(v);
      panel.insertBefore(list, panel.querySelector('h2'));
      wrap.append(panel);
    } else {
      const canvas = h('div', 'arch-canvas');
      const st = h('div', 'arch-stage');
      st.innerHTML = pamStageHTML(v);
      canvas.append(st);
      wrap.append(canvas, panel);
      arch.stage = st; arch.canvas = canvas; arch.w = AW; arch.h = AH; arch.draw = drawArchLinks;
    }
    solView.append(wrap);
    fillArchPanel(panel);
    if (arch.stage) { fitArch(); drawArchLinks(); document.fonts?.ready.then(drawArchLinks); }
  }

  // Escala el lienzo: escritorio, todo a la vista; tablet, a lo ancho con desplazamiento vertical
  function fitArch() {
    if (!arch.stage || solView.hidden || !arch.canvas.isConnected) return;
    const cw = arch.canvas.clientWidth, ch = arch.canvas.clientHeight;
    const w = arch.w || AW, ht = arch.h || AH;
    const s = mode === 'desktop' ? Math.min(cw / w, ch / ht) : cw / w;
    if (mode !== 'desktop') arch.canvas.style.height = Math.round(ht * s) + 'px';
    arch.stage.style.transform = `translate(${Math.max(0, (cw - w * s) / 2)}px, ${mode === 'desktop' ? Math.max(0, (ch - ht * s) / 2) : 0}px) scale(${s})`;
  }

  /* =====================================================================
   * ARQUITECTURA ANTIMALWARE CON KASPERSKY (pestaña #antimalware)
   * La infraestructura del cliente siempre está a la vista; cada componente de Kaspersky se
   * activa uno a uno desde el panel y solo entonces aparecen sus bloques, etiquetas y conexiones.
   *
   * Requisitos de visibilidad (atributo data-p, separado por espacios; todos deben cumplirse):
   *   KES, KSMG…  producto activo        !KSMG   producto inactivo
   *   CON         consola activa          INT     alguna integración por API activa
   *   a | b       opción de consola       on | cloud   ubicación del SIEM
   *   KES|KHCS    cualquiera de esos productos activo
   * Las vistas de OT y Threat Intelligence quedan reservadas (KAS_VIEWS).
   * ===================================================================== */
  const KW = 1640, KH = 1024;
  const KAS_VIEWS = [
    { id: 'endpoint', label: 'Endpoints y servidores' },
    { id: 'ot', label: 'Protección OT', soon: true },
    { id: 'ti', label: 'Threat Intelligence', soon: true },
  ];
  const KAS_OPTIONS = {
    a: 'Kaspersky Security Center (KSC) se instala en un servidor del cliente y se integra por API, a través de Internet, con KASAP, Sandbox y MDR.',
    b: 'La consola OSMP vive en la nube de Kaspersky, junto a las integraciones por API. No hay servidor de consola en sitio: los agentes reportan por Internet.',
  };
  const KAS_SIEM = {
    on: { label: 'En sitio', text: 'El SIEM se instala en la red del cliente y recibe directamente los eventos de la consola, el firewall, los servidores, el Directorio Activo y las bases de datos.' },
    cloud: { label: 'En la nube', text: 'El SIEM opera en la nube de Kaspersky. Las fuentes envían sus eventos directamente por Internet, sin componentes del SIEM en sitio.' },
  };
  // console: 'a' | 'b' = es una de las dos consolas; managed = se administra desde la consola
  const KAS_PRODUCTS = [
    { k: 'KSC', group: 'Consola de administración', name: 'Kaspersky Security Center', what: 'Consola on‑premise, opción A', console: 'a', on: ['n-ksc'] },
    { k: 'OSMP', group: 'Consola de administración', name: 'Open Single Management Platform', what: 'Consola cloud, opción B', console: 'b', on: ['n-osmp'] },
    { k: 'KASAP', group: 'Integraciones por API con la consola', name: 'Kaspersky Automated Security Awareness Platform', what: 'Concientización de usuarios', on: ['n-integr'] },
    { k: 'Sandbox', group: 'Integraciones por API con la consola', name: 'Kaspersky Cloud Sandbox', what: 'Detona archivos sospechosos en la nube', on: ['n-integr'] },
    { k: 'KES', group: 'Protección', name: 'Kaspersky Endpoint Security', what: 'Estaciones de trabajo, servidores y laptops remotas', managed: true, on: ['a-ws', 'a-srv', 'n-remote'] },
    { k: 'KHCS', group: 'Protección', name: 'Kaspersky Hybrid Cloud Security', what: 'Servidores virtualizados y servidores en la nube', managed: true, on: ['a-virt', 'n-vms'] },
    { k: 'KCS', group: 'Protección', name: 'Kaspersky Container Security', what: 'Contenedores y cargas de trabajo en la nube', on: ['n-cont'] },
    { k: 'KSMG', group: 'Protección', name: 'Kaspersky Secure Mail Gateway', what: 'Correo on‑premise: filtra en la DMZ antes del servidor', on: ['n-ksmg', 'a-mail', 'n-fw'] },
    { k: 'KO365', group: 'Protección', name: 'Kaspersky Security for Microsoft Office 365', what: 'Solo Microsoft 365, de nube a nube', on: ['n-ko365', 'n-m365'] },
    { k: 'KSE', group: 'Protección', name: 'Kaspersky Scan Engine', what: 'Servidores de aplicaciones y FTP', on: ['a-app'] },
    { k: 'Mobile', group: 'Protección', name: 'Kaspersky Mobile', what: 'Dispositivos móviles Android', managed: true, on: ['n-mobile'] },
    { k: 'KESS', group: 'Protección', name: 'Kaspersky Embedded Systems Security', what: 'POS, cajeros y sistemas embebidos', managed: true, on: ['a-pos'] },
    { k: 'MDR', group: 'Detección y respuesta', name: 'Kaspersky Managed Detection and Response', what: 'Servicio 24/7 de expertos de Kaspersky: recibe la telemetría de la consola y responde', on: ['n-mdr', 'n-ksc', 'n-osmp'] },
    { k: 'KUMA', group: 'Detección y respuesta', name: 'Kaspersky Unified Monitoring and Analysis Platform', what: 'SIEM en sitio o en la nube: eventos de la consola, firewall, servidores, Directorio Activo y bases de datos', on: ['n-kuma', 'n-kuma-cloud', 'n-fw', 'a-srv', 'a-ad', 'a-db', 'n-ksc', 'n-osmp'] },
    { k: 'KATA', group: 'Detección y respuesta', name: 'Kaspersky Anti Targeted Attack Platform', what: 'NDR: analiza una copia del tráfico desde un puerto SPAN y envía eventos al SIEM', on: ['n-kata', 'n-core', 'n-kuma', 'n-kuma-cloud'] },
  ];
  const kas = { con: false, opt: 'a', siem: 'on', active: new Set(), view: 'endpoint', key: null, pinned: null };
  const ASSET_X = ROW_X, ASSET_W = ROW_W, ASSET_Y = 830;

  // ¿Está activo este producto? (las consolas dependen de la opción elegida)
  const kasIsOn = (p) => (p.console ? kas.con && kas.opt === p.console : kas.active.has(p.k));
  function kasToggle(p) {
    if (p.console) {
      if (kasIsOn(p)) kas.con = false;
      else { kas.con = true; kas.opt = p.console; }
    } else if (kas.active.has(p.k)) kas.active.delete(p.k);
    else {
      kas.active.add(p.k);
      if (p.managed && !kas.con) kas.con = true;   // los agentes se administran desde la consola
    }
    kas.pinned = null;
    paintKas();
  }

  function kasStageHTML() {
    const chips = (ks) => ks.map((k) => `<span class="k-chip" data-key="${k}">${k}</span>`).join('');
    // req: requisitos de visibilidad (data-p); vacío = infraestructura del cliente, siempre visible
    const card = (id, x, y, w, ht, icon, t, sub, ks = [], cls = '', extra = '', req = '') => {
      const keys = KAS_PRODUCTS.filter((p) => p.on.includes(id)).map((p) => p.k).join(' ');
      return `<section class="box card k-node ${cls}${req ? ' k-prod' : ''}" data-n="${id}" data-k="${keys}"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="a-head"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>${extra}${ks.length ? `<div class="k-chips">${chips(ks)}</div>` : ''}</section>`;
    };
    const zone = (x, y, w, ht, icon, t, sub) => `<section class="box zone k-zone" style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="zone-title"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub}</span></div></section>`;
    const row = (icon, k, t) => `<div class="k-row" data-p="${k}"><img src="${iconUrl(icon)}" alt=""><span><b>${k}</b>${t}</span></div>`;
    const pill = (x, y, t, req = '') => `<span class="a-pill k-pill"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px">${t}</span>`;
    const assets = [
      ['a-ws', 'workstation', 'Estaciones de trabajo', 'PCs y laptops en la sede', ['KES']],
      ['a-srv', 'server', 'Servidores físicos', 'Windows y Linux', ['KES']],
      ['a-virt', 'virtual-machine', 'Virtualización', 'VMware, Hyper‑V y otros', ['KHCS']],
      ['a-ad', 'active-directory', 'Directorio Activo', 'Autenticación y políticas', []],
      ['a-db', 'database', 'Bases de datos', 'Aplicaciones de negocio', []],
      ['a-pos', 'cash-register', 'POS y cajeros', 'Sistemas embebidos', ['KESS']],
      ['a-app', 'ftp', 'Aplicaciones y FTP', 'Servidores que reciben archivos', ['KSE']],
      ['a-mail', 'microsoft-exchange-2019', 'Servidor de correo', 'Correo local, p. ej. Exchange', ['KSMG']],
    ];
    return `
      <svg class="arch-links" viewBox="0 0 ${KW} ${KH}" aria-hidden="true">
        <defs><marker id="kArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arrowhead"/></marker></defs>
        <g class="arch-lines"></g>
      </svg>
      ${zone(20, 20, 760, 280, 'logo:kaspersky-badge', 'Nube de Kaspersky', 'Aquí aparecen los servicios cloud que actives')}
      ${card('n-integr', 44, ZT, 220, 150, 'security-configuration', 'Integraciones por API', '', [], 'k-integr',
        `<div class="k-rows">${row('classroom', 'KASAP', 'Concientización')}${row('test-tube', 'Sandbox', 'Análisis en la nube')}</div>`, 'INT')}
      ${card('n-osmp', 300, ZT, 230, ZH2, 'cloud-checked', 'Consola cloud', 'OSMP, opción B', [], 'k-console', '', 'CON b')}
      ${card('n-kuma-cloud', 300, ZT2, 230, ZH2, 'combo-chart', 'SIEM en la nube', 'Recibe los eventos directamente de las fuentes', ['KUMA'], '', '', 'KUMA cloud')}
      ${card('n-mdr', 546, ZT2, 210, ZH2, 'customer-support', 'MDR', 'Monitoreo y respuesta 24/7', ['MDR'], '', '', 'MDR')}
      ${card('n-ko365', 546, ZT, 210, ZH2, 'logo:kaspersky-badge', 'Protección de Microsoft 365', 'De nube a nube, sin agentes', ['KO365'], '', '', 'KO365')}
      ${zone(800, 20, 820, 280, 'cloud', 'Nube pública y SaaS del cliente', 'Cargas de trabajo y servicios en la nube')}
      ${card('n-m365', 824, ZT, 250, 110, 'office-365', 'Microsoft 365', 'Exchange Online, OneDrive, Teams', ['KO365'])}
      ${card('n-vms', 1090, ZT, 250, 110, 'virtual-machine', 'VMs en la nube', 'AWS, Azure, Google Cloud', ['KHCS'])}
      ${card('n-cont', 1356, ZT, 240, 110, 'docker', 'Contenedores', 'Docker y Kubernetes', ['KCS'])}
      ${card('n-gws', 824, 204, 772, 76, 'google-logo', 'Google Workspace y otros SaaS', 'Correo, archivos y colaboración en otros servicios', [], 'k-gws')}
      ${card('n-remote', 20, 340, 330, 104, 'laptop', 'Usuarios remotos y sedes', 'Laptops y PCs fuera de la red', ['KES'])}
      ${card('n-mobile', 370, 340, 330, 104, 'android-os', 'Móviles Android', 'Teléfonos y tabletas corporativas', ['Mobile'])}
      <div class="box internet k-inet" data-n="n-inet" style="left:760px;top:340px;width:220px;height:90px"><img src="${iconUrl('globe')}" alt=""><strong>Internet</strong></div>
      <div class="box device" data-n="n-fw" data-k="KUMA KSMG" style="left:740px;top:480px;width:260px;height:56px"><img src="${iconUrl('firewall')}" alt=""><span>Firewall perimetral</span></div>
      <section class="box k-dmzzone" style="left:1296px;top:442px;width:324px;height:132px"><span>DMZ</span></section>
      ${card('n-ksmg', 1320, 468, 290, 96, 'new-post', 'Gateway de correo', 'Filtra el correo antes del servidor local', ['KSMG'], '', '', 'KSMG')}
      ${zone(20, 600, 1600, 404, 'data-center', 'Red del cliente', 'Centro de datos y sedes')}
      ${card('n-ksc', 44, 660, 280, 96, 'administrative-tools', '<span class="x-off">Consola on‑premise</span><span class="x-on">OSMP on‑premise</span>',
        '<span class="x-off">KSC, opción A</span><span class="x-on">Gestiona KSC, el SIEM y el NDR</span>', [], 'k-console', '', 'CON a')}
      ${card('n-kuma', 344, 660, 300, 96, 'combo-chart', 'SIEM en sitio', 'Recibe los eventos de todas las fuentes', ['KUMA'], '', '', 'KUMA on')}
      <div class="box device" data-n="n-core" data-k="KATA" style="left:740px;top:666px;width:260px;height:56px"><img src="${iconUrl('switch')}" alt=""><span>Core switch</span></div>
      ${card('n-kata', 1040, 660, 220, 102, 'radar', 'NDR', 'Copia del tráfico por puerto SPAN', ['KATA'], '', '', 'KATA')}
      ${assets.map(([id, icon, t, sub, ks], i) => card(id, ASSET_X(i), ASSET_Y, ASSET_W, 150, icon, t, sub, ks, 'k-asset')).join('')}
      ${pill(154, 272, 'API', 'CON INT a')}
      ${pill(282, 150, 'API', 'CON INT b')}
      ${pill(1160, 508, 'SMTP')}
      ${pill(1020, 694, 'SPAN', 'KATA')}
      ${pill(560, 776, 'Eventos al SIEM', 'KUMA')}
      ${pill(730, 592, 'Gestión unificada desde OSMP on‑premise', 'XDR')}
      ${pill(400, 788, 'Agentes a la consola', 'KES|KHCS|KESS CON')}
      ${pill(1470, 241, 'Kaspersky solo protege Microsoft 365', 'KO365')}
      <p class="k-empty" data-p="!ANY">Activa los componentes de Kaspersky en el panel para verlos sobre la red del cliente</p>`;
  }

  function drawKasLinks() {
    const st = arch.stage;
    if (!st || solView.hidden) return;
    const g = st.querySelector('.arch-lines');
    const cx = (i) => ASSET_X(i) + ASSET_W / 2;
    // [id, puntos, flecha, clase, requisitos]
    const L = [
      // Infraestructura del cliente
      ['inet-ccloud', [[950, 340], [950, 300]], 'end'],
      ['mobile-inet', [[700, 392], [760, 392]], 'end'],
      ['remote-inet', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end'],
      ['inet-fw', [[870, 430], [870, 480]], 'none'],
      ['fw-core', [[870, 536], [870, 666]], 'none'],
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ['core-a' + i, [[870, 722], [870, 800], [cx(i), 800], [cx(i), ASSET_Y]], 'none']),
      // Correo: sin KSMG llega directo al servidor; con KSMG pasa por la DMZ
      ['fw-mail', [[1000, 508], [1540, 508], [1540, ASSET_Y]], 'end', 'mail', '!KSMG'],
      ['fw-ksmg', [[1000, 508], [1320, 508]], 'end', 'mail', 'KSMG'],
      ['ksmg-mail', [[1540, 560], [1540, ASSET_Y]], 'end', 'mail', 'KSMG'],
      // Componentes de Kaspersky
      ['ko365-m365', [[756, 135], [824, 135]], 'end', 'mgmt', 'KO365'],
      ['core-kata', [[1000, 694], [1040, 694]], 'end', 'span', 'KATA'],
      ['ksc-bus', [[184, 756], [184, 800], [870, 800]], 'none', 'mgmt', 'CON a'],
      ['inet-osmp', [[820, 340], [820, 308], [282, 308], [282, 112], [300, 112]], 'end', 'mgmt', 'CON b'],
      ['ksc-api', [[300, 660], [300, 582], [732, 582], [732, 410], [760, 410]], 'end', 'api', 'CON INT|MDR a'],
      ['inet-integr', [[780, 340], [780, 316], [154, 316], [154, 230]], 'end', 'api', 'CON INT a'],
      ['osmp-integr', [[300, 150], [264, 150]], 'both', 'api', 'CON INT b'],
      // MDR: servicio propio que recibe la telemetría de la consola
      ['ksc-mdr', [[780, 340], [780, 316], [651, 316], [651, 276]], 'end', 'api', 'CON MDR a'],
      ['osmp-mdr', [[530, 124], [538, 124], [538, ZT2 + ZH2 / 2], [546, ZT2 + ZH2 / 2]], 'end', 'api', 'CON MDR b'],
      // Agentes (KES, KHCS, KESS, Mobile) reportando a su consola
      ...[[0, 'KES'], [1, 'KES'], [2, 'KHCS'], [5, 'KESS']].flatMap(([i, k]) => [
        ['ag-a' + i, [[cx(i) - 25, ASSET_Y], [cx(i) - 25, 788], [200, 788], [200, 756]], 'end', 'agent', `${k} CON a`],
        ['ag-b' + i, [[cx(i) - 25, ASSET_Y], [cx(i) - 25, 788], [880, 788], [880, 722]], 'end', 'agent', `${k} CON b`],
      ]),
      ['ag-remote', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end', 'agent', 'KES CON'],
      ['ag-mobile', [[700, 392], [760, 392]], 'end', 'agent', 'Mobile CON'],
      ['ag-vms', [[1215, 190], [1215, 385], [980, 385]], 'end', 'agent', 'KHCS CON'],
      // Opción A: lo que llega por Internet entra por el firewall y el core hasta KSC
      ['ag-inet-fw', [[880, 430], [880, 480]], 'end', 'agent', 'KES|Mobile|KHCS CON a'],
      ['ag-fw-core', [[880, 536], [880, 666]], 'end', 'agent', 'KES|Mobile|KHCS CON a'],
      ['ag-core-ksc', [[880, 722], [880, 788], [200, 788], [200, 756]], 'end', 'agent', 'KES|Mobile|KHCS CON a'],
      // Opción B: lo de la red sale por el core, el firewall e Internet hasta OSMP
      ['ag-core-fw', [[880, 666], [880, 536]], 'end', 'agent', 'KES|KHCS|KESS CON b'],
      ['ag-fw-inet', [[880, 480], [880, 430]], 'end', 'agent', 'KES|KHCS|KESS|Mobile CON b'],
      ['ag-inet-osmp', [[820, 340], [820, 308], [282, 308], [282, 112], [300, 112]], 'end', 'agent', 'KES|KHCS|KESS|Mobile CON b'],
      // Eventos al SIEM en sitio
      ['fw-siem', [[740, 522], [620, 522], [620, 660]], 'end', 'tele', 'KUMA on'],
      ['srv-siem', [[350, ASSET_Y], [350, 776], [450, 776], [450, 756]], 'end', 'tele', 'KUMA on'],
      ['ad-siem', [[740, ASSET_Y], [740, 776], [500, 776], [500, 756]], 'end', 'tele', 'KUMA on'],
      ['db-siem', [[935, ASSET_Y], [935, 776], [540, 776], [540, 756]], 'end', 'tele', 'KUMA on'],
      ['ksc-siem', [[324, 708], [344, 708]], 'end', 'tele', 'KUMA CON a on'],
      ['kata-siem', [[1100, 756], [1100, 766], [600, 766], [600, 756]], 'end', 'tele', 'KATA KUMA on'],
      // OSMP on‑premise: con KSC, SIEM y NDR activos, una sola consola los gestiona
      ['xdr-kuma', [[324, 684], [344, 684]], 'both', 'mgmt', 'XDR'],
      ['xdr-kata', [[312, 660], [312, 592], [1150, 592], [1150, 660]], 'both', 'mgmt', 'XDR'],
      // Eventos al SIEM en la nube: directo por Internet
      ['srv-siemc', [[350, ASSET_Y], [350, 776], [700, 776], [700, 500], [740, 500]], 'end', 'tele', 'KUMA cloud'],
      ['ad-siemc', [[740, ASSET_Y], [740, 776], [700, 776]], 'none', 'tele', 'KUMA cloud'],
      ['db-siemc', [[935, ASSET_Y], [935, 776], [700, 776]], 'none', 'tele', 'KUMA cloud'],
      ['ksc-siemc', [[260, 660], [260, 596], [700, 596]], 'none', 'tele', 'KUMA CON a cloud'],
      ['fw-inet-siem', [[890, 480], [890, 430]], 'end', 'tele', 'KUMA cloud'],
      ['kata-siemc', [[1150, 660], [1150, 580], [990, 580], [990, 536]], 'end', 'tele', 'KATA KUMA cloud'],
      ['inet-siemc', [[800, 340], [800, 326], [415, 326], [415, 276]], 'end', 'tele', 'KUMA cloud'],
      ['osmp-siemc', [[415, ZT + ZH2], [415, ZT2]], 'end', 'tele', 'KUMA CON b cloud'],
    ];
    g.innerHTML = '';
    for (const [id, pts, arrow, kind, req] of L) {
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', roundPath(pts));
      p.setAttribute('class', `link a-line${kind ? ' ' + kind : ''}`);
      p.dataset.l = id;
      if (req) p.dataset.p = req;
      if (arrow === 'end' || arrow === 'both') p.setAttribute('marker-end', 'url(#kArrow)');
      if (arrow === 'both') p.setAttribute('marker-start', 'url(#kArrow)');
      g.appendChild(p);
    }
    paintKas();
  }

  // Muestra solo lo activo, aplica la opción de consola y la ubicación del SIEM, y resalta un producto
  function paintKas() {
    if (kas.con && kas.opt === 'b') kas.siem = 'cloud';   // con la consola SaaS, el SIEM también va en la nube
    // KSC + SIEM + NDR: todo se gestiona desde OSMP on‑premise, con el SIEM en sitio
    const xdr = kas.con && kas.opt === 'a' && kas.active.has('KUMA') && kas.active.has('KATA');
    if (xdr) kas.siem = 'on';
    const act = new Set(kas.active);
    if (kas.con) act.add('CON');
    if (xdr) act.add('XDR');
    if (['KASAP', 'Sandbox'].some((k) => act.has(k))) act.add('INT');
    if (act.size) act.add('ANY');
    const meets = (req) => req.split(' ').every((t) => {
      if (t[0] === '!') return !act.has(t.slice(1));
      if (t === 'a' || t === 'b') return t === kas.opt;
      if (t === 'on' || t === 'cloud') return t === kas.siem;
      return t.split('|').some((x) => act.has(x));   // 'KES|KHCS' = cualquiera de ellos
    });
    const key = kas.key || kas.pinned;
    const st = arch.stage;
    if (st) {
      st.querySelectorAll('[data-p]').forEach((e) => e.classList.toggle('hide', !meets(e.dataset.p)));
      st.querySelectorAll('.k-chip').forEach((c) => c.classList.toggle('hide', !act.has(c.dataset.key)));
      st.classList.toggle('focusing', !!key);
      st.classList.toggle('xdr', xdr);
      st.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
      if (key) {
        KAS_PRODUCTS.find((x) => x.k === key).on.forEach((n) => st.querySelector(`[data-n="${n}"]`)?.classList.add('on'));
        st.querySelectorAll(`.k-chip[data-key="${key}"]`).forEach((e) => e.classList.add('on'));
      }
    }
    const panel = solView.querySelector('.k-panel');
    if (!panel) return;
    panel.querySelectorAll('.k-item').forEach((b) => {
      const p = KAS_PRODUCTS.find((x) => x.k === b.dataset.key);
      const on = kasIsOn(p);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('hl', b.dataset.key === key);
    });
    const n = KAS_PRODUCTS.filter(kasIsOn).length;
    panel.querySelector('.k-count').textContent = n ? `${n} de ${KAS_PRODUCTS.length - 1} activos` : 'Ninguno activo';   // las dos consolas se excluyen
    panel.querySelector('[data-act="none"]').disabled = !n;
    panel.querySelector('[data-act="all"]').disabled = n === KAS_PRODUCTS.length - 1;   // las dos consolas se excluyen
    const cd = panel.querySelector('.k-condesc');
    cd.hidden = !kas.con;
    cd.textContent = KAS_OPTIONS[kas.opt];
    const sb = panel.querySelector('.k-siem-box');
    sb.hidden = !kas.active.has('KUMA');
    sb.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.siem === kas.siem));
      const off = (b.dataset.siem === 'on' && kas.con && kas.opt === 'b') || (b.dataset.siem === 'cloud' && xdr);
      b.disabled = off;
      b.title = !off ? '' : xdr ? 'Con OSMP on‑premise el SIEM forma parte de la plataforma en sitio' : 'No disponible con la consola cloud (opción B)';
    });
    sb.querySelector('p').textContent = (kas.con && kas.opt === 'b' ? 'Con la consola cloud (opción B), el SIEM también va en la nube. ' : '') + KAS_SIEM[kas.siem].text;
    panel.querySelector('.k-xdr').hidden = !xdr;
  }

  function renderKasArch(n) {
    archStop();
    // ?activos=KES,KSMG&consola=b&siem=cloud abre la pestaña con esa combinación
    if (!kas.init) {
      kas.init = true;
      const q = new URLSearchParams(location.search);
      if (q.get('consola') === 'a' || q.get('consola') === 'b') { kas.con = true; kas.opt = q.get('consola'); }
      if (q.get('siem') === 'cloud') kas.siem = 'cloud';
      (q.get('activos') || '').split(',').forEach((k) => {
        const p = KAS_PRODUCTS.find((x) => x.k.toLowerCase() === k.trim().toLowerCase());
        if (p && !kasIsOn(p)) kasToggle(p);
      });
    }
    solView.classList.add('arch-view');
    const wrap = h('div', 'arch');
    const panel = h('aside', 'arch-panel k-panel');
    panel.innerHTML = `
      <div class="ap-head"><span class="ico red"><img src="${iconUrl(n.icon)}" alt=""></span>
        <div><h1></h1><p>La red del cliente siempre está a la vista. Activa los componentes de Kaspersky uno a uno para construir la solución.</p></div></div>
      <div class="ptabs k-views" role="tablist" aria-label="Vistas"></div>
      <div class="k-bulk"><span class="k-count"></span><button data-act="all">Activar todo</button><button data-act="none">Quitar todo</button></div>
      <div class="k-list"></div>
      <div class="ap-actions"><button class="sol-btn ghost" data-act="map">Ver antimalware en el diagrama general</button></div>`;
    panel.querySelector('h1').textContent = n.tab || n.name;
    const views = panel.querySelector('.k-views');
    KAS_VIEWS.forEach((v) => {
      const b = h('button', null, v.label);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(v.id === kas.view));
      if (v.soon) { b.disabled = true; b.title = 'Próximamente'; b.append(h('span', 'soon', 'Próximamente')); }
      views.append(b);
    });
    panel.querySelector('[data-act="all"]').addEventListener('click', () => {
      KAS_PRODUCTS.forEach((p) => { if (!p.console) kas.active.add(p.k); });
      kas.con = true;
      paintKas();
    });
    panel.querySelector('[data-act="none"]').addEventListener('click', () => { kas.active.clear(); kas.con = false; kas.pinned = null; paintKas(); });

    // Cada producto es un interruptor; al pasar el cursor se ilumina lo que protege
    const list = panel.querySelector('.k-list');
    let grp = '';
    KAS_PRODUCTS.forEach((p) => {
      if (p.group !== grp) { grp = p.group; list.append(h('h2', null, grp)); }
      const b = h('button', 'k-item');
      b.dataset.key = p.k;
      b.innerHTML = `<span class="k-chip">${esc(p.k)}</span><span class="t"><b>${esc(p.name)}</b><small>${esc(p.what)}</small></span><span class="sw" aria-hidden="true"></span>`;
      b.addEventListener('mouseenter', () => { kas.key = p.k; paintKas(); });
      b.addEventListener('mouseleave', () => { kas.key = null; paintKas(); });
      b.addEventListener('focus', () => { kas.key = p.k; paintKas(); });
      b.addEventListener('blur', () => { kas.key = null; paintKas(); });
      b.addEventListener('click', () => kasToggle(p));
      list.append(b);
      // Tras las consolas: qué implica la opción elegida. Tras el SIEM: dónde vive.
      if (p.k === 'OSMP') list.append(h('p', 'k-condesc'));
      if (p.k === 'KUMA') {
        const box = h('div', 'k-siem-box');
        const tabs = h('div', 'ptabs k-siems');
        tabs.setAttribute('role', 'tablist');
        tabs.setAttribute('aria-label', 'Ubicación del SIEM');
        ['on', 'cloud'].forEach((o) => {
          const t = h('button', null, KAS_SIEM[o].label);
          t.setAttribute('role', 'tab');
          t.dataset.siem = o;
          t.addEventListener('click', () => { kas.siem = o; paintKas(); });
          tabs.append(t);
        });
        box.append(tabs, h('p'));
        list.append(box);
      }
      if (p.k === 'KATA') {
        const x = h('div', 'k-xdr');
        x.innerHTML = '<b>OSMP on‑premise</b>Con KSC, el SIEM y el NDR activos, todo se gestiona desde una sola consola en sitio. El SIEM queda en sitio.';
        list.append(x);
      }
    });
    panel.querySelector('[data-act="map"]').addEventListener('click', () => { selected.clear(); selected.add(n.id); location.hash = '#inicio'; });

    if (mode === 'mobile') {
      arch.stage = null;
      wrap.append(panel);
    } else {
      const canvas = h('div', 'arch-canvas');
      const st = h('div', 'arch-stage k-stage');
      st.style.width = KW + 'px';
      st.style.height = KH + 'px';
      st.innerHTML = kasStageHTML();
      // Tocar una etiqueta de producto en el diagrama la resalta (otra vez para soltarla)
      st.addEventListener('click', (e) => {
        const c = e.target.closest('.k-chip');
        if (!c) return;
        kas.pinned = kas.pinned === c.dataset.key ? null : c.dataset.key;
        paintKas();
      });
      canvas.append(st);
      wrap.append(canvas, panel);
      arch.stage = st; arch.canvas = canvas; arch.w = KW; arch.h = KH; arch.draw = drawKasLinks;
    }
    solView.append(wrap);
    paintKas();
    if (arch.stage) { fitArch(); drawKasLinks(); document.fonts?.ready.then(drawKasLinks); }
  }

  /* =====================================================================
   * ANÁLISIS DE VULNERABILIDADES (pestaña #vuln)
   * GMS trabaja con Qualys, Tenable y Vicarius. Qualys y Vicarius comparten un mismo motor:
   * la infraestructura del cliente siempre está a la vista y cada componente se activa uno a
   * uno. Cada fabricante aporta sus propios productos (QLY_PRODUCTS, VIC_PRODUCTS) y su propio
   * diagrama (stage) y conexiones (links); todo lo demás —reglas, pintado, panel— es compartido.
   * Reglas de cada producto:
   *   requires  se activan con él (y si se apagan, él también se apaga)
   *   sensor    necesita al menos un sensor de los de D.sensors; si no hay, activa D.sensorDefault
   *   parent    solo aparece en el panel cuando el padre está activo (integraciones de ETM)
   *   hint      texto que aparece bajo el producto mientras está activo
   * Requisitos de visibilidad en el diagrama (data-p): 'A|B' = cualquiera, '!A' = inactivo.
   * ===================================================================== */

  /* ---------- Qualys ---------- */
  const QW = 1640, QH = 1024;
  const QLY_PRODUCTS = [
    { k: 'Platform', chip: 'Plataforma', group: 'Plataforma', name: 'Qualys Enterprise TruRisk Platform', what: 'Consola en la nube: administración, paneles y reportes', on: ['q-plat'] },
    { k: 'Scanner', chip: 'Escáner', group: 'Sensores', name: 'Qualys Virtual Scanner Appliance', what: 'Máquina virtual en sitio que escanea la red interna y sale por HTTPS 443', requires: ['Platform'], on: ['q-scanner', 'q-ws', 'q-win', 'q-lin', 'q-virt', 'q-db', 'q-net', 'q-iot', 'q-intweb'] },
    { k: 'Agent', chip: 'Cloud Agent', group: 'Sensores', name: 'Qualys Cloud Agent', what: 'Agente liviano para Windows, Linux y macOS; reporta por HTTPS', requires: ['Platform'], on: ['q-ws', 'q-win', 'q-lin', 'q-virt', 'q-db', 'q-remote', 'q-branch', 'q-cont', 'q-dmzweb'] },
    { k: 'CSAM', group: 'Módulos', name: 'CyberSecurity Asset Management', what: 'Inventario de activos, software y exposición a Internet', requires: ['Platform'], sensor: true, on: ['q-plat', 'q-ws', 'q-win', 'q-lin', 'q-virt', 'q-db', 'q-net', 'q-iot', 'q-remote', 'q-branch'] },
    { k: 'VMDR', group: 'Módulos', name: 'Vulnerability Management, Detection and Response', what: 'Detecta y prioriza vulnerabilidades con TruRisk, dentro y fuera de la red', requires: ['Platform'], sensor: true, on: ['q-plat', 'q-ext', 'q-dmzweb', 'q-ws', 'q-win', 'q-lin', 'q-virt', 'q-db', 'q-net'] },
    { k: 'Eliminate', chip: 'Eliminate', group: 'Módulos', name: 'TruRisk Eliminate', what: 'Parchea o mitiga las vulnerabilidades a través del Cloud Agent', requires: ['Platform', 'Agent'], on: ['q-plat', 'q-ws', 'q-win', 'q-lin', 'q-virt', 'q-db', 'q-remote', 'q-branch'] },
    { k: 'TAS', chip: 'AppSec', group: 'Módulos', name: 'Total AppSec', what: 'Escaneo de aplicaciones web y APIs, publicadas e internas', requires: ['Platform'], on: ['q-plat', 'q-ext', 'q-webapps', 'q-dmzweb', 'q-intweb'] },
    { k: 'TC', chip: 'TotalCloud', group: 'Módulos', name: 'TotalCloud', what: 'Seguridad de cuentas cloud, cargas y contenedores (CNAPP), sin agentes', requires: ['Platform'], on: ['q-plat', 'q-cconn', 'q-ccloud', 'q-cont'] },
    { k: 'PA', chip: 'Policy Audit', group: 'Módulos', name: 'Policy Audit', what: 'Cumplimiento de configuraciones frente a CIS y normativas', requires: ['Platform'], sensor: true, on: ['q-plat', 'q-ws', 'q-win', 'q-lin', 'q-virt', 'q-db', 'q-net'] },
    { k: 'ETM', group: 'Gestión del riesgo', name: 'Enterprise TruRisk Management', what: 'Centro de operaciones de riesgo (ROC): une los hallazgos de Qualys y de otras herramientas', requires: ['Platform'], on: ['q-plat', 'q-tools'],
      hint: 'Al activar ETM puedes sumar integraciones con Microsoft Defender, Palo Alto Cortex, CrowdStrike y otras herramientas.' },
    { k: 'Defender', chip: 'ETM', group: 'Gestión del riesgo', parent: 'ETM', name: 'Microsoft Defender', what: 'Integración con ETM', requires: ['ETM'], on: ['q-tools'] },
    { k: 'Cortex', chip: 'ETM', group: 'Gestión del riesgo', parent: 'ETM', name: 'Palo Alto Networks Cortex', what: 'Integración con ETM', requires: ['ETM'], on: ['q-tools'] },
    { k: 'CrowdStrike', chip: 'ETM', group: 'Gestión del riesgo', parent: 'ETM', name: 'CrowdStrike Falcon', what: 'Integración con ETM', requires: ['ETM'], on: ['q-tools'] },
    { k: 'Others', chip: 'ETM', group: 'Gestión del riesgo', parent: 'ETM', name: 'Otras fuentes', what: 'Más herramientas por conectores de ETM', requires: ['ETM'], on: ['q-tools'] },
  ];
  const QLY_MODULES = [['CSAM', 'list', 'CSAM'], ['VMDR', 'bug', 'VMDR'], ['Eliminate', 'bandage', 'TruRisk Eliminate'], ['TAS', 'web-shield', 'Total AppSec'], ['TC', 'cloud', 'TotalCloud'], ['PA', 'checklist', 'Policy Audit'], ['ETM', 'speedometer', 'ETM']];
  const QA_X = ROW_X, QA_W = ROW_W, QA_Y = 830;

  function qlyStageHTML() {
    const QP = VULN_VENDORS_MAP.qualys;
    const label = (k) => QP[k]?.chip || k;
    const chips = (ks) => ks.map((k) => `<span class="k-chip" data-key="${k}">${esc(label(k))}</span>`).join('');
    const card = (id, x, y, w, ht, icon, t, sub, ks = [], cls = '', extra = '', req = '') => {
      const keys = QLY_PRODUCTS.filter((p) => p.on.includes(id)).map((p) => p.k).join(' ');
      return `<section class="box card k-node ${cls}${req ? ' k-prod' : ''}" data-n="${id}" data-k="${keys}"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="a-head"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>${extra}${ks.length ? `<div class="k-chips">${chips(ks)}</div>` : ''}</section>`;
    };
    const zone = (x, y, w, ht, icon, t, sub) => `<section class="box zone k-zone" style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="zone-title"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub}</span></div></section>`;
    const pill = (x, y, t, req = '') => `<span class="a-pill k-pill"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px">${t}</span>`;
    const tiles = QLY_MODULES.map(([k, icon, t]) => `<div class="q-tile" data-p="${k}"><img src="${iconUrl(icon)}" alt=""><span>${t}</span></div>`).join('');
    const tool = (k, icon, t) => `<div class="q-tool"><img src="${iconUrl(icon)}" alt=""><span>${t}</span>${chips([k])}</div>`;
    const AG = ['Agent', 'Scanner'];
    const assets = [
      ['q-ws', 'workstation', 'Estaciones de trabajo', 'PCs y laptops en la sede', [...AG, 'Eliminate']],
      ['q-win', 'windows-10', 'Servidores Windows', 'Físicos y virtuales', [...AG, 'Eliminate']],
      ['q-lin', 'linux', 'Servidores Linux', 'Físicos y virtuales', [...AG, 'Eliminate']],
      ['q-virt', 'virtual-machine', 'Virtualización', 'Hipervisores y VMs', [...AG, 'Eliminate']],
      ['q-db', 'database', 'Bases de datos', 'Motores y servidores', [...AG, 'Eliminate']],
      ['q-net', 'router', 'Equipos de red', 'Switches, routers, AP', ['Scanner']],
      ['q-iot', 'print', 'Impresoras e IoT', 'Sin agente posible', ['Scanner']],
      ['q-intweb', 'web', 'Aplicaciones internas', 'Web y APIs en la red', ['Scanner', 'TAS']],
    ];
    return `
      <svg class="arch-links" viewBox="0 0 ${QW} ${QH}" aria-hidden="true">
        <defs><marker id="qArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arrowhead"/></marker></defs>
        <g class="arch-lines"></g>
      </svg>
      ${zone(20, 20, 760, 280, 'logo:qualys', 'Nube de Qualys', 'Enterprise TruRisk Platform')}
      ${card('q-plat', 44, ZT, 480, ZB - ZT, 'cloud-checked', 'Plataforma en la nube', 'Consola, paneles y reportes; aquí viven los módulos', [], 'q-plat', `<div class="q-tiles">${tiles}</div>`, 'Platform')}
      ${card('q-ext', 540, ZT, 216, ZH2, 'radar', 'Escáneres externos', 'Escanean el perímetro y las apps publicadas', [], '', '', 'VMDR|TAS')}
      ${card('q-cconn', 540, ZT2, 216, ZH2, 'api', 'Conectores cloud', 'Leen las cuentas por API, sin agentes', [], '', '', 'TC')}
      ${zone(800, 20, 820, 280, 'cloud', 'Nube y SaaS del cliente', 'Cuentas cloud, aplicaciones y herramientas de seguridad')}
      ${card('q-ccloud', 824, ZT, 250, 96, 'cloud', 'Cuentas cloud', 'AWS, Azure, Google Cloud', ['TC'])}
      ${card('q-cont', 1090, ZT, 250, 96, 'docker', 'Contenedores', 'Docker y Kubernetes', ['TC', 'Agent'])}
      ${card('q-webapps', 1356, ZT, 240, 96, 'web', 'Aplicaciones web y APIs', 'Sitios y APIs publicados', ['TAS'])}
      ${card('q-tools', 824, ZT + 96 + ZG, 772, ZB - ZT - 96 - ZG, 'security-configuration', 'Herramientas de seguridad del cliente', '', [], 'q-tools',
        `<div class="q-toolrow">${tool('Defender', 'logo:microsoft-defender', 'Microsoft Defender')}${tool('Cortex', 'logo:palo-alto-networks', 'Palo Alto Cortex')}${tool('CrowdStrike', 'logo:crowdstrike-falcon', 'CrowdStrike Falcon')}${tool('Others', 'api-settings', 'Otras herramientas')}</div>`)}
      ${card('q-remote', 20, 340, 330, 104, 'laptop', 'Usuarios remotos', 'Laptops fuera de la red', ['Agent', 'Eliminate'])}
      ${card('q-branch', 370, 340, 330, 104, 'company', 'Sucursales', 'Equipos y servidores en sedes', ['Agent', 'Eliminate'])}
      <div class="box internet k-inet" data-n="q-inet" style="left:760px;top:340px;width:220px;height:90px"><img src="${iconUrl('globe')}" alt=""><strong>Internet</strong></div>
      <div class="box device" data-n="q-fw" style="left:740px;top:480px;width:260px;height:56px"><img src="${iconUrl('firewall')}" alt=""><span>Firewall perimetral</span></div>
      <section class="box k-dmzzone" style="left:1296px;top:446px;width:324px;height:124px"><span>DMZ</span></section>
      ${card('q-dmzweb', 1320, 470, 290, 90, 'server', 'Servidores publicados', 'Web, VPN y servicios expuestos', ['Agent', 'TAS'])}
      ${zone(20, 600, 1600, 404, 'data-center', 'Red del cliente', 'Centro de datos y sedes')}
      ${card('q-scanner', 44, 660, 300, 96, 'radar', 'Escáner virtual', 'Qualys Virtual Scanner Appliance', ['Scanner'], '', '', 'Scanner')}
      <div class="box device" data-n="q-core" style="left:740px;top:666px;width:260px;height:56px"><img src="${iconUrl('switch')}" alt=""><span>Core switch</span></div>
      ${assets.map(([id, icon, t, sub, ks], i) => card(id, QA_X(i), QA_Y, QA_W, 150, icon, t, sub, ks, 'k-asset')).join('')}
      ${pill(400, 788, 'Agentes a la plataforma', 'Agent')}
      ${pill(560, 582, 'HTTPS 443', 'Scanner')}
      ${pill(500, 812, 'Escaneo de la red', 'Scanner')}
      ${pill(1220, 412, 'Escaneo perimetral', 'VMDR|TAS')}
      ${pill(660, 288, 'Conectores de ETM', 'ETM Defender|Cortex|CrowdStrike|Others')}
      <p class="k-empty" data-p="!ANY">Activa los componentes de Qualys en el panel para verlos sobre la red del cliente</p>`;
  }

  function qlyLinksData() {
    const cx = (i) => QA_X(i) + QA_W / 2;
    return [
      // Infraestructura del cliente
      ['inet-ccloud', [[950, 340], [950, 300]], 'end'],
      ['branch-inet', [[700, 392], [760, 392]], 'end'],
      ['remote-inet', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end'],
      ['inet-fw', [[870, 430], [870, 480]], 'none'],
      ['fw-core', [[870, 536], [870, 666]], 'none'],
      ['fw-dmz', [[1000, 508], [1320, 508]], 'end'],
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ['core-a' + i, [[870, 722], [870, 800], [cx(i), 800], [cx(i), QA_Y]], 'none']),
      // Cloud Agent: reporta por Internet a la plataforma
      ...[0, 1, 2, 3, 4].map((i) => ['ag-' + i, [[cx(i) - 25, QA_Y], [cx(i) - 25, 788], [880, 788], [880, 722]], 'end', 'agent', 'Agent']),
      ['ag-core-fw', [[880, 666], [880, 536]], 'end', 'agent', 'Agent'],
      ['ag-fw-inet', [[880, 480], [880, 430]], 'end', 'agent', 'Agent'],
      ['ag-remote', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end', 'agent', 'Agent'],
      ['ag-branch', [[700, 392], [760, 392]], 'end', 'agent', 'Agent'],
      ['ag-dmz', [[1440, 470], [1440, 452], [990, 452], [990, 400], [980, 400]], 'end', 'agent', 'Agent'],
      ['ag-inet-plat', [[820, 340], [820, 308], [284, 308], [284, 276]], 'end', 'agent', 'Agent|Scanner'],
      // Escáner virtual: recorre la red y sale por HTTPS 443
      ['sc-lan', [[194, 756], [194, 812], [cx(7) + 30, 812], [cx(7) + 30, QA_Y]], 'end', 'scan', 'Scanner'],
      ['sc-inet', [[300, 660], [300, 582], [732, 582], [732, 410], [760, 410]], 'end', 'agent', 'Scanner'],
      // Escáneres externos de la nube: perímetro y servicios publicados
      ['ext-inet', [[756, 124], [770, 124], [770, 340]], 'end', 'scan', 'VMDR|TAS'],
      ['ext-dmz', [[980, 412], [1500, 412], [1500, 470]], 'end', 'scan', 'VMDR|TAS'],
      // TotalCloud: conectores por API a las cuentas cloud
      ['cconn-ccloud', [[756, 230], [790, 230], [790, 126], [824, 126]], 'both', 'api', 'TC'],
      // ETM: hallazgos de otras herramientas
      ['tools-etm', [[824, 262], [790, 262], [790, 288], [534, 288], [534, 250], [524, 250]], 'end', 'api', 'ETM Defender|Cortex|CrowdStrike|Others'],
    ];
  }

  /* ---------- Vicarius ---------- */
  const VW = 1640, VH = 1040;
  const VIC_PRODUCTS = [
    { k: 'Platform', chip: 'Consola', group: 'Plataforma', name: 'Consola Vicarius (SaaS)', what: 'Administración, prioridades y reportes en la nube', on: ['v-plat'] },
    { k: 'Agent', chip: 'vRx', group: 'Sensores', name: 'Vicarius vRx', what: 'Agente que detecta, prioriza y remedia: aplica el parche oficial, un script, o vShield (mitigación virtual) cuando aún no hay parche', requires: ['Platform'],
      on: ['v-ws', 'v-win', 'v-lin', 'v-iso', 'v-remote', 'v-branch', 'v-dmzsrv'] },
    { k: 'Proxy', chip: 'Proxy', group: 'Sensores', name: 'Servidor proxy (Ubuntu)', what: 'Centraliza la conexión de los agentes o la habilita en equipos sin salida a Internet', requires: ['Agent'], on: ['v-proxy'] },
    { k: 'Radar', chip: 'vRadar', group: 'Módulos', name: 'vRadar', what: 'Descubre y analiza activos sin agente: dominios e IPs públicas, y también bases de datos y virtualización', requires: ['Platform'], on: ['v-plat', 'v-dmzsrv', 'v-virt', 'v-db'] },
    { k: 'Intel', chip: 'vIntelligence', group: 'Módulos', name: 'vIntelligence', what: 'Ingiere y normaliza los hallazgos de los escáneres y el EDR que el cliente ya tiene, para priorizar el riesgo real', requires: ['Platform'], on: ['v-plat', 'v-tools', 'v-reports'],
      hint: 'Al activar vIntelligence puedes sumar integraciones con Qualys, Kaspersky, CrowdStrike y otras herramientas.' },
    { k: 'TQualys', chip: 'vIntelligence', group: 'Módulos', parent: 'Intel', name: 'Qualys', what: 'Integración con vIntelligence', requires: ['Intel'], on: ['v-tools'] },
    { k: 'TKasp', chip: 'vIntelligence', group: 'Módulos', parent: 'Intel', name: 'Kaspersky EDR', what: 'Integración con vIntelligence', requires: ['Intel'], on: ['v-tools'] },
    { k: 'TCrowd', chip: 'vIntelligence', group: 'Módulos', parent: 'Intel', name: 'CrowdStrike Falcon', what: 'Integración con vIntelligence', requires: ['Intel'], on: ['v-tools'] },
    { k: 'TOthers', chip: 'vIntelligence', group: 'Módulos', parent: 'Intel', name: 'Otras fuentes', what: 'Más herramientas por conectores de vIntelligence', requires: ['Intel'], on: ['v-tools'] },
  ];
  const VIC_MODULES = [['Radar', 'radar', 'vRadar'], ['Intel', 'microscope', 'vIntelligence']];
  const VA_X = ROW_X, VA_W = ROW_W, VA_Y = 830;

  function vicStageHTML() {
    const VP = VULN_VENDORS_MAP.vicarius;
    const label = (k) => VP[k]?.chip || k;
    const chips = (ks) => ks.map((k) => `<span class="k-chip" data-key="${k}">${esc(label(k))}</span>`).join('');
    const card = (id, x, y, w, ht, icon, t, sub, ks = [], cls = '', extra = '', req = '') => {
      const keys = VIC_PRODUCTS.filter((p) => p.on.includes(id)).map((p) => p.k).join(' ');
      return `<section class="box card k-node ${cls}${req ? ' k-prod' : ''}" data-n="${id}" data-k="${keys}"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="a-head"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>${extra}${ks.length ? `<div class="k-chips">${chips(ks)}</div>` : ''}</section>`;
    };
    const zone = (x, y, w, ht, icon, t, sub) => `<section class="box zone k-zone" style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="zone-title"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub}</span></div></section>`;
    const pill = (x, y, t, req = '', style = '') => `<span class="a-pill k-pill"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px${style}">${t}</span>`;
    const tiles = VIC_MODULES.map(([k, icon, t]) => `<div class="q-tile" data-p="${k}"><img src="${iconUrl(icon)}" alt=""><span>${t}</span></div>`).join('');
    const tool = (k, icon, t) => `<div class="q-tool"><img src="${iconUrl(icon)}" alt=""><span>${t}</span>${chips([k])}</div>`;
    const AG = ['Agent'];
    const assets = [
      ['v-ws', 'workstation', 'Estaciones de trabajo', 'PCs y laptops en la sede', AG],
      ['v-win', 'windows-10', 'Servidores Windows', 'Físicos y virtuales', AG],
      ['v-lin', 'linux', 'Servidores Linux', 'Físicos y virtuales', AG],
      ['v-virt', 'virtual-machine', 'Virtualización', 'Hipervisores y VMs', ['Radar']],
      ['v-db', 'database', 'Bases de datos', 'Motores y servidores', ['Radar']],
      ['v-iso', 'wifi-off', 'Red aislada', 'Sin salida directa a Internet', AG],
    ];
    return `
      <svg class="arch-links" viewBox="0 0 ${VW} ${VH}" aria-hidden="true">
        <defs><marker id="vArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arrowhead"/></marker></defs>
        <g class="arch-lines"></g>
      </svg>
      ${zone(20, 20, 530, 280, 'radar', 'Nube de Vicarius', 'Consola SaaS y módulos de riesgo')}
      ${card('v-plat', 44, ZT, 480, ZB - ZT, 'cloud-checked', 'Consola en la nube', 'Administración, prioridades y reportes; aquí viven los módulos', [], 'q-plat',
        `<div class="q-tiles" style="grid-template-columns:repeat(2,1fr)">${tiles}</div>`, 'Platform')}
      ${zone(580, 20, 1040, 280, 'cloud', 'Nube y SaaS del cliente', 'Herramientas de seguridad y reportes del cliente')}
      ${card('v-reports', 600, ZT, 1000, ZH2, 'power-bi-2021', 'Reportes y BI', 'Exporta datos para Power BI y otros reportes', [], '', '', 'Intel')}
      ${card('v-tools', 600, ZT2, 1000, ZH2, 'security-configuration', 'Herramientas de seguridad del cliente', '', [], 'q-tools',
        `<div class="q-toolrow">${tool('TQualys', 'logo:qualys', 'Qualys')}${tool('TKasp', 'logo:kaspersky-badge', 'Kaspersky EDR')}${tool('TCrowd', 'logo:crowdstrike-falcon', 'CrowdStrike Falcon')}${tool('TOthers', 'api-settings', 'Otras herramientas')}</div>`, 'Intel')}
      ${card('v-remote', 20, 340, 330, 104, 'laptop', 'Usuarios remotos', 'Laptops fuera de la red', ['Agent'])}
      ${card('v-branch', 370, 340, 330, 104, 'company', 'Sucursales', 'Equipos y servidores en sedes', ['Agent'])}
      <div class="box internet k-inet" data-n="v-inet" style="left:760px;top:340px;width:220px;height:90px"><img src="${iconUrl('globe')}" alt=""><strong>Internet</strong></div>
      <div class="box device" data-n="v-fw" style="left:740px;top:480px;width:260px;height:56px"><img src="${iconUrl('firewall')}" alt=""><span>Firewall perimetral</span></div>
      <section class="box k-dmzzone" style="left:1296px;top:446px;width:324px;height:124px"><span>DMZ</span></section>
      ${card('v-dmzsrv', 1320, 470, 290, 90, 'server', 'Servidores publicados', 'Web, VPN y servicios expuestos', ['Agent', 'Radar'])}
      ${zone(20, 600, 1600, 420, 'data-center', 'Red del cliente', 'Centro de datos y sedes')}
      ${card('v-proxy', 44, 660, 300, 96, 'ubuntu', 'Servidor proxy (Ubuntu)', 'Centraliza o retransmite la conexión a la consola', ['Proxy'], '', '', 'Proxy')}
      <div class="box device" data-n="v-core" style="left:740px;top:666px;width:260px;height:56px"><img src="${iconUrl('switch')}" alt=""><span>Core switch</span></div>
      ${assets.map(([id, icon, t, sub, ks], i) => card(id, VA_X(i), VA_Y, VA_W, 150, icon, t, sub, ks, 'k-asset')).join('')}
      ${pill(400, 788, 'Agentes a la consola', 'Agent')}
      ${pill(620, 770, 'Red aislada al proxy', 'Agent Proxy')}
      ${pill(520, 508, 'Proxy a la consola', 'Proxy')}
      ${pill(VA_X(5) + VA_W / 2, VA_Y + 156, 'Sin proxy, no reporta a la consola', 'Agent !Proxy', ';color:var(--red);box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--red) 45%, transparent)')}
      ${pill((VA_X(3) + VA_X(4) + VA_W) / 2, VA_Y + 156, 'vRx no instala agente aquí; vRadar los descubre y analiza sin agente', 'Agent')}
      ${pill(1220, 412, 'Escaneo externo (vRadar)', 'Radar')}
      <p class="k-empty" data-p="!ANY" style="left:285px;width:440px">Activa los componentes de Vicarius en el panel para verlos sobre la red del cliente</p>`;
  }

  function vicLinksData() {
    const cx = (i) => VA_X(i) + VA_W / 2;
    return [
      // Infraestructura del cliente
      ['branch-inet', [[700, 392], [760, 392]], 'end'],
      ['remote-inet', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end'],
      ['inet-fw', [[870, 430], [870, 480]], 'none'],
      ['fw-core', [[870, 536], [870, 666]], 'none'],
      ['fw-dmz', [[1000, 508], [1320, 508]], 'end'],
      ...[0, 1, 2, 3, 4, 5].map((i) => ['core-a' + i, [[870, 722], [870, 800], [cx(i), 800], [cx(i), VA_Y]], 'none']),
      // vRx: cada activo sube por un tronco común hacia el core (la red aislada solo con proxy)
      ...[0, 1, 2].map((i) => ['ag-' + i, [[cx(i) - 25, VA_Y], [cx(i) - 25, 788], [880, 788], [880, 722]], 'end', 'agent', 'Agent']),
      // Red aislada: sus agentes solo llegan al proxy
      ['ag-iso', [[cx(5) + 25, VA_Y], [cx(5) + 25, 770], [250, 770], [250, 756]], 'end', 'agent', 'Agent Proxy'],
      ['ag-core-fw', [[880, 666], [880, 536]], 'end', 'agent', 'Agent'],
      ['ag-fw-inet', [[880, 480], [880, 430]], 'end', 'agent', 'Agent'],
      ['ag-remote', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end', 'agent', 'Agent'],
      ['ag-branch', [[700, 392], [760, 392]], 'end', 'agent', 'Agent'],
      ['ag-dmz', [[1440, 470], [1440, 452], [990, 452], [990, 400], [980, 400]], 'end', 'agent', 'Agent'],
      ['ag-inet-plat', [[820, 340], [820, 308], [284, 308], [284, 276]], 'end', 'agent', 'Agent'],
      // Proxy: sale a la consola por el firewall y luego Internet
      ['proxy-fw', [[300, 660], [300, 508], [740, 508]], 'end', 'agent', 'Proxy'],
      ['proxy-fw-inet', [[860, 480], [860, 430]], 'end', 'agent', 'Proxy'],
      // vRadar: escanea desde fuera los servidores publicados, y sin agente la virtualización y bases de datos
      ['radar-out', [[200, 276], [200, 318], [770, 318], [770, 340]], 'end', 'scan', 'Radar'],
      ['radar-dmz', [[980, 412], [1500, 412], [1500, 470]], 'end', 'scan', 'Radar'],
      ...[3, 4].map((i) => ['rd-' + i, [[cx(i) + 25, VA_Y], [cx(i) + 25, 806], [900, 806], [900, 722]], 'end', 'scan', 'Radar']),
      ['rd-core-fw', [[900, 666], [900, 536]], 'end', 'scan', 'Radar'],
      ['rd-fw-inet', [[900, 480], [900, 430]], 'end', 'scan', 'Radar'],
      // vIntelligence: ingiere hallazgos de otras herramientas (fuera de la nube de Vicarius) y exporta datos a reportes (Power BI)
      ['tools-plat', [[600, 230], [524, 230]], 'end', 'api', 'Intel'],
      ['plat-reports', [[524, 122], [600, 122]], 'end', 'api', 'Intel'],
    ];
  }

  /* ---------- Protección de correo (genérico: Proofpoint y Trellix) ---------- */
  const MW = 1640, MH = 984;
  const MAIL_PRODUCTS = [
    { k: 'CloudGW', chip: 'Gateway cloud', group: 'Despliegue', name: 'Gateway de correo en la nube', what: 'El registro MX apunta a la nube del fabricante: el correo se filtra antes de llegar al buzón',
      on: ['m-plat', 'm-dns', 'm-m365', 'm-gws', 'm-exch', 'm-ad'] },
    { k: 'API', chip: 'API', group: 'Despliegue', name: 'Integración por API', what: 'Se conecta a Microsoft 365 o Google Workspace sin cambiar el MX; revisa también el correo interno',
      on: ['m-plat', 'm-m365', 'm-gws'] },
    { k: 'OnPremGW', chip: 'Gateway local', group: 'Despliegue', name: 'Gateway on‑premise', what: 'Appliance virtual o físico en la DMZ, delante del servidor de correo local',
      on: ['m-ogw', 'm-dns', 'm-exch', 'm-ad'] },
    { k: 'Filter', chip: 'Antispam', group: 'Protección', name: 'Antispam y antimalware', what: 'Bloquea spam, malware conocido y remitentes de mala reputación', sensor: true, on: ['m-plat', 'm-ogw'] },
    { k: 'Sandbox', chip: 'Sandbox', group: 'Protección', name: 'Sandbox de adjuntos', what: 'Abre los adjuntos sospechosos en un entorno aislado antes de entregarlos', sensor: true, on: ['m-plat', 'm-ogw'] },
    { k: 'URL', chip: 'Enlaces', group: 'Protección', name: 'Protección de enlaces', what: 'Reescribe los enlaces y los vuelve a revisar en el momento del clic', sensor: true, on: ['m-plat', 'm-users'] },
    { k: 'BEC', chip: 'BEC', group: 'Protección', name: 'Anti‑suplantación (BEC)', what: 'Detecta fraude del CEO, dominios parecidos y suplantación del remitente', sensor: true, on: ['m-plat', 'm-dns'] },
    { k: 'DLP', chip: 'DLP', group: 'Protección', name: 'DLP y cifrado', what: 'Revisa el correo saliente y cifra los mensajes con información sensible', sensor: true, on: ['m-plat', 'm-dest'] },
    { k: 'Remed', chip: 'Remediación', group: 'Protección', name: 'Remediación después de la entrega', what: 'Retira de los buzones un correo que resulta malicioso después de entregado', requires: ['API'],
      on: ['m-plat', 'm-m365', 'm-gws'] },
  ];
  const MAIL_MODULES = [['Filter', 'spam', 'Antispam y antimalware'], ['Sandbox', 'test-tube', 'Sandbox de adjuntos'], ['URL', 'link', 'Protección de enlaces'],
    ['BEC', 'fraud', 'Anti‑suplantación'], ['DLP', 'lock', 'DLP y cifrado'], ['Remed', 'undo', 'Remediación']];
  const MA_X = [44, 580, 1116], MA_W = 480, MA_Y = 830;

  function mailStageHTML() {
    const MP = MAIL_VENDORS[0].pmap;
    const chips = (ks) => ks.map((k) => `<span class="k-chip" data-key="${k}">${esc(MP[k]?.chip || k)}</span>`).join('');
    const card = (id, x, y, w, ht, icon, t, sub, ks = [], cls = '', extra = '', req = '') => {
      const keys = MAIL_PRODUCTS.filter((p) => p.on.includes(id)).map((p) => p.k).join(' ');
      return `<section class="box card k-node ${cls}${req ? ' k-prod' : ''}" data-n="${id}" data-k="${keys}"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="a-head"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>${extra}${ks.length ? `<div class="k-chips">${chips(ks)}</div>` : ''}</section>`;
    };
    const zone = (x, y, w, ht, icon, t, sub) => `<section class="box zone k-zone" style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="zone-title"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub}</span></div></section>`;
    const pill = (x, y, t, req = '') => `<span class="a-pill k-pill"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px">${t}</span>`;
    const tiles = MAIL_MODULES.map(([k, icon, t]) => `<div class="q-tile" data-p="${k}"><img src="${iconUrl(icon)}" alt=""><span>${t}</span></div>`).join('');
    const rec = (t, d) => `<div class="q-tool"><b>${t}</b><span style="font-weight:500;color:var(--text-2)">${d}</span></div>`;
    const MX = ['CloudGW', 'OnPremGW'];
    const assets = [
      ['m-users', 'workstation', 'Usuarios', 'Outlook, navegador y móvil', ['URL']],
      ['m-exch', 'microsoft-exchange-2019', 'Servidor de correo local', 'Exchange on‑premise', MX],
      ['m-ad', 'active-directory', 'Active Directory', 'Directorio para validar destinatarios', MX],
    ];
    return `
      <svg class="arch-links" viewBox="0 0 ${MW} ${MH}" aria-hidden="true">
        <defs><marker id="mArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arrowhead"/></marker></defs>
        <g class="arch-lines"></g>
      </svg>
      ${zone(20, 20, 760, 280, 'fluency/96/secure-mail', 'Nube del fabricante', 'Proofpoint o Trellix: filtrado, análisis y consola')}
      ${card('m-plat', 44, ZT, 712, ZB - ZT, 'cloud-checked', 'Plataforma de protección de correo', 'Gateway, consola, cuarentena y reportes; aquí viven los módulos', [], 'q-plat',
        `<div class="q-tiles" style="grid-template-columns:repeat(3,1fr)">${tiles}</div>`, 'CloudGW|API')}
      ${zone(800, 20, 820, 280, 'cloud', 'Nube y SaaS del cliente', 'Buzones en la nube y dominio público')}
      ${card('m-m365', 824, ZT, 370, ZH2, 'office-365', 'Microsoft 365', 'Exchange Online', ['CloudGW', 'API', 'Remed'])}
      ${card('m-gws', 824, ZT2, 370, ZH2, 'gmail-new', 'Google Workspace', 'Gmail', ['CloudGW', 'API', 'Remed'])}
      ${card('m-dns', 1210, ZT, 386, ZB - ZT, 'dns', 'DNS público del dominio', 'Define por dónde entra el correo y autentica al remitente', ['CloudGW', 'OnPremGW', 'BEC'], '',
        `<div class="q-toolrow" style="grid-template-columns:repeat(2,1fr)">${rec('MX', 'Entrada del correo')}${rec('SPF', 'Quién puede enviar')}${rec('DKIM', 'Firma del mensaje')}${rec('DMARC', 'Política anti‑suplantación')}</div>`)}
      ${card('m-senders', 20, 340, 330, 104, 'new-post', 'Remitentes externos', 'Correo entrante: legítimo, spam, phishing y malware')}
      ${card('m-dest', 370, 340, 330, 104, 'sent', 'Destinatarios externos', 'Correo saliente del cliente', ['DLP'])}
      <div class="box internet k-inet" data-n="m-inet" style="left:760px;top:340px;width:220px;height:90px"><img src="${iconUrl('globe')}" alt=""><strong>Internet</strong></div>
      <div class="box device" data-n="m-fw" style="left:740px;top:480px;width:260px;height:56px"><img src="${iconUrl('firewall')}" alt=""><span>Firewall perimetral</span></div>
      <section class="box k-dmzzone" style="left:1296px;top:446px;width:324px;height:124px"><span>DMZ</span></section>
      ${card('m-ogw', 1320, 470, 290, 90, 'fluency/96/secure-mail', 'Gateway on‑premise', 'Appliance virtual o físico', ['OnPremGW'], '', '', 'OnPremGW')}
      ${zone(20, 600, 1600, 364, 'data-center', 'Red del cliente', 'Centro de datos y usuarios')}
      <div class="box device" data-n="m-core" style="left:740px;top:666px;width:260px;height:56px"><img src="${iconUrl('switch')}" alt=""><span>Core switch</span></div>
      ${assets.map(([id, icon, t, sub, ks], i) => card(id, MA_X[i], MA_Y, MA_W, 110, icon, t, sub, ks, 'k-asset')).join('')}
      ${pill(1160, 520, 'El MX apunta al gateway local', 'OnPremGW')}
      ${pill(560, 780, 'Clic revisado en tiempo real', 'URL')}
      <p class="k-empty" data-p="!ANY">Activa los componentes en el panel para verlos sobre la red del cliente</p>`;
  }

  function mailLinksData() {
    const cx = (i) => MA_X[i] + MA_W / 2;
    return [
      // Infraestructura del cliente
      ['snd-inet', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end'],
      ['inet-dst', [[760, 392], [700, 392]], 'end'],
      ['inet-fw', [[870, 430], [870, 480]], 'none'],
      ['fw-core', [[870, 536], [870, 666]], 'none'],
      ['fw-dmz', [[1000, 508], [1320, 508]], 'none'],
      ...[0, 1, 2].map((i) => ['core-a' + i, [[870, 722], [870, 800], [cx(i), 800], [cx(i), MA_Y]], 'none']),
      // Entrada con gateway en la nube: MX → nube del fabricante → buzones
      ['m-snd', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end', 'mail', 'ANY'],
      ['mx-in', [[790, 340], [790, 318], [620, 318], [620, 276]], 'end', 'mail', 'CloudGW'],
      ['cg-m365', [[756, 104], [824, 104]], 'end', 'mail', 'CloudGW'],
      ['cg-gws', [[756, 212], [824, 212]], 'end', 'mail', 'CloudGW'],
      ['cg-local', [[700, 276], [700, 306], [810, 306], [810, 340]], 'end', 'mail', 'CloudGW'],
      ['in-fw', [[884, 430], [884, 480]], 'end', 'mail', 'CloudGW|OnPremGW'],
      ['cg-core', [[884, 536], [884, 666]], 'end', 'mail', 'CloudGW'],
      // Entrada con gateway on-premise: firewall → DMZ → core
      ['og-dmz', [[1000, 520], [1320, 520]], 'end', 'mail', 'OnPremGW'],
      ['og-core', [[1465, 560], [1465, 694], [1000, 694]], 'end', 'mail', 'OnPremGW'],
      ['core-exch', [[884, 722], [884, 790], [cx(1) + 16, 790], [cx(1) + 16, MA_Y]], 'end', 'mail', 'CloudGW|OnPremGW'],
      // API con los buzones en la nube (lectura y retiro de mensajes)
      ['api-m365', [[756, 132], [824, 132]], 'both', 'api', 'API'],
      ['api-gws', [[756, 240], [824, 240]], 'both', 'api', 'API'],
      // Salida: buzones → nube del fabricante (DLP y cifrado) → destinatarios
      ['out-m365', [[824, 156], [756, 156]], 'end', 'mail', 'DLP CloudGW'],
      ['out-gws', [[824, 264], [756, 264]], 'end', 'mail', 'DLP CloudGW'],
      ['out-dst', [[760, 392], [700, 392]], 'end', 'mail', 'DLP'],
      // Clic en un enlace: el usuario pasa por la revisión en la nube del fabricante
      ['url-u', [[cx(0) + 16, MA_Y], [cx(0) + 16, 780], [856, 780], [856, 722]], 'end', 'scan', 'URL'],
      ['url-cf', [[856, 666], [856, 536]], 'end', 'scan', 'URL'],
      ['url-fi', [[856, 480], [856, 430]], 'end', 'scan', 'URL'],
      ['url-ip', [[770, 340], [770, 328], [560, 328], [560, 276]], 'end', 'scan', 'URL'],
    ];
  }

  const MAIL_VENDORS = [{ id: 'generic', label: 'Genérico', w: MW, h: MH, products: MAIL_PRODUCTS, stage: mailStageHTML, links: mailLinksData, arrow: 'mArrow',
    sensors: ['CloudGW', 'OnPremGW', 'API'], sensorDefault: 'CloudGW' }];
  MAIL_VENDORS[0].pmap = Object.fromEntries(MAIL_PRODUCTS.map((p) => [p.k, p]));

  /* ---------- Backup y recuperación (genérico, con la guía de seguridad de Acronis Cyber Protect 15 como referencia) ---------- */
  const BW = 1640, BH = 1094;
  const BKP_PRODUCTS = [
    { k: 'Mgmt', chip: 'Gestión local', group: 'Gestión', name: 'Servidor de gestión on‑premise', what: 'Consola, planes y licencias dentro de la red; no se instala en el controlador de dominio',
      on: ['b-ms', 'b-ad'] },
    { k: 'CloudConsole', chip: 'Consola cloud', group: 'Gestión', name: 'Consola en la nube', what: 'La gestión se entrega como servicio y no requiere un servidor local',
      on: ['b-cloud'] },
    { k: 'Agent', chip: 'Agente', group: 'Protección', name: 'Agentes de protección', what: 'Se registran con un token e inician la conexión; no requieren puertos abiertos para backup y restauración', sensor: true,
      on: ['b-srv', 'b-db', 'b-ws', 'b-home', 'b-branch', 'b-iaas'] },
    { k: 'AgentVM', chip: 'VMs', group: 'Protección', name: 'Backup de máquinas virtuales', what: 'Respalda las VMs a través de vCenter o ESXi (TCP 443 y 902), sin agente en cada VM', sensor: true,
      on: ['b-virt'] },
    { k: 'SaaS', chip: 'SaaS', group: 'Protección', name: 'Backup de Microsoft 365 y Google Workspace', what: 'Copia buzones, OneDrive, SharePoint y Drive en la nube del fabricante', sensor: true, requires: ['CloudStorage'],
      on: ['b-cloud', 'b-m365', 'b-gws'] },
    { k: 'StorageNode', chip: 'Nodo', group: 'Destinos', name: 'Nodo de almacenamiento', what: 'Ubicación administrada con deduplicación; recibe los backups por TLS (TCP 9876 y 9852)', sensor: true,
      on: ['b-sn'] },
    { k: 'Catalog', chip: 'Catálogo', group: 'Destinos', parent: 'StorageNode', name: 'Catálogo', what: 'Indexa los backups para buscar y restaurar archivos (TCP 9200)', sensor: true, requires: ['StorageNode'],
      on: ['b-sn', 'b-ms'] },
    { k: 'Repo', chip: 'NAS', group: 'Destinos', name: 'Carpeta de red o NAS', what: 'Destino en sitio por SMB/CIFS, NFS o SFTP', sensor: true,
      on: ['b-repo'] },
    { k: 'CloudStorage', chip: 'Nube', group: 'Destinos', name: 'Almacenamiento en la nube', what: 'Copia fuera del sitio por TLS y aislada por cliente; sale por TCP 443, 8443, 44445 y 5060', sensor: true,
      on: ['b-cloud', 'b-fw'] },
    { k: 'Encrypt', chip: 'Cifrado', group: 'Seguridad', name: 'Cifrado de backups', what: 'Los backups quedan cifrados en reposo; para ver o restaurar se pide la contraseña', sensor: true,
      on: ['b-sn', 'b-repo', 'b-cloud'] },
    { k: 'RBAC', chip: 'Roles', group: 'Seguridad', name: 'Administradores delegados', what: 'Pocos administradores, asignados por un grupo de Active Directory y limitados a su unidad', sensor: true,
      on: ['b-ms', 'b-ad', 'b-cloud'] },
  ];
  const BKP_MODULES = [['CloudConsole', 'dashboard', 'Consola de gestión'], ['CloudStorage', 'cloud-storage', 'Almacenamiento de backups'], ['SaaS', 'office-365', 'Backup de M365 y Workspace'],
    ['Encrypt', 'data-encryption', 'Cifrado en reposo'], ['RBAC', 'admin-settings-male', 'Roles y unidades']];
  const BA_X = [44, 444, 916, 1266], BA_W = [380, 380, 330, 330];
  const B_ROW = 724, B_AST = 930;
  const bcx = (i) => BA_X[i] + BA_W[i] / 2;

  function bkpStageHTML() {
    const MP = BKP_VENDORS[0].pmap;
    const chips = (ks) => ks.map((k) => `<span class="k-chip" data-key="${k}">${esc(MP[k]?.chip || k)}</span>`).join('');
    const card = (id, x, y, w, ht, icon, t, sub, ks = [], cls = '', extra = '', req = '') => {
      const keys = BKP_PRODUCTS.filter((p) => p.on.includes(id)).map((p) => p.k).join(' ');
      return `<section class="box card k-node ${cls}${req ? ' k-prod' : ''}" data-n="${id}" data-k="${keys}"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="a-head"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>${extra}${ks.length ? `<div class="k-chips">${chips(ks)}</div>` : ''}</section>`;
    };
    const zone = (x, y, w, ht, icon, t, sub) => `<section class="box zone k-zone" style="left:${x}px;top:${y}px;width:${w}px;height:${ht}px">
        <div class="zone-title"><img src="${iconUrl(icon)}" alt=""><span><b>${t}</b>${sub}</span></div></section>`;
    const pill = (x, y, t, req = '') => `<span class="a-pill k-pill"${req ? ` data-p="${req}"` : ''} style="left:${x}px;top:${y}px">${t}</span>`;
    const tiles = BKP_MODULES.map(([k, icon, t]) => `<div class="q-tile" data-p="${k}"><img src="${iconUrl(icon)}" alt=""><span>${t}</span></div>`).join('');
    const rec = (t, d) => `<div class="q-tool"><b>${t}</b><span style="font-weight:500;color:var(--text-2)">${d}</span></div>`;
    const infra = [
      ['b-ms', 'dashboard', 'Servidor de gestión', 'Consola web y planes; recibe TCP 9877 y 7780', ['Mgmt', 'RBAC', 'Catalog'], 'Mgmt'],
      ['b-sn', 'storage', 'Nodo de almacenamiento', 'Deduplicación; recibe TCP 9876 y 9852', ['StorageNode', 'Catalog', 'Encrypt'], 'StorageNode'],
      ['b-repo', 'nas', 'Carpeta de red o NAS', 'SMB/CIFS, NFS o SFTP', ['Repo', 'Encrypt'], 'Repo'],
      ['b-ad', 'active-directory', 'Active Directory y SMTP', 'Grupo de administradores y envío de reportes', ['RBAC', 'Mgmt'], ''],
    ];
    const assets = [
      ['b-srv', 'server', 'Servidores físicos', 'Windows y Linux', ['Agent']],
      ['b-virt', 'virtual-machine', 'Virtualización', 'VMware vSphere y Hyper‑V', ['AgentVM']],
      ['b-db', 'database', 'Bases de datos y aplicaciones', 'SQL Server, Exchange y Active Directory', ['Agent']],
      ['b-ws', 'workstation', 'PCs y laptops', 'Equipos de los usuarios', ['Agent']],
    ];
    return `
      <svg class="arch-links" viewBox="0 0 ${BW} ${BH}" aria-hidden="true">
        <defs><marker id="bArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arrowhead"/></marker></defs>
        <g class="arch-lines"></g>
      </svg>
      ${zone(20, 20, 760, 280, 'cloud-backup-restore', 'Nube del fabricante', 'Consola SaaS y almacenamiento de backups')}
      ${card('b-cloud', 44, ZT, 712, ZB - ZT, 'cloud-checked', 'Plataforma de backup en la nube', 'Gestión, almacenamiento fuera del sitio y backup de SaaS', [], 'q-plat',
        `<div class="q-tiles" style="grid-template-columns:repeat(3,1fr)">${tiles}</div>`, 'CloudConsole|CloudStorage|SaaS')}
      ${zone(800, 20, 820, 280, 'cloud', 'Nube y SaaS del cliente', 'Datos en la nube que también se respaldan')}
      ${card('b-m365', 824, ZT, 370, ZH2, 'office-365', 'Microsoft 365', 'Exchange Online, OneDrive y SharePoint', ['SaaS'])}
      ${card('b-gws', 824, ZT2, 370, ZH2, 'gmail-new', 'Google Workspace', 'Gmail y Drive', ['SaaS'])}
      ${card('b-iaas', 1210, ZT, 386, ZB - ZT, 'amazon-web-services', 'Máquinas en nube pública', 'AWS, Azure y Google Cloud con agente', ['Agent'])}
      ${card('b-home', 20, 340, 330, 104, 'home', 'Usuarios home office', 'Laptops fuera de la red corporativa', ['Agent'])}
      ${card('b-branch', 370, 340, 330, 104, 'company', 'Sucursales', 'Equipos en sedes remotas', ['Agent'])}
      <div class="box internet k-inet" data-n="b-inet" style="left:760px;top:340px;width:220px;height:90px"><img src="${iconUrl('globe')}" alt=""><strong>Internet</strong></div>
      <div class="box device" data-n="b-fw" style="left:740px;top:480px;width:260px;height:56px"><img src="${iconUrl('firewall')}" alt=""><span>Firewall perimetral</span></div>
      ${card('b-sec', 1060, 340, 560, 216, 'lock', 'Seguridad de los destinos', 'Protocolo de cada destino según la guía del fabricante', [], 'q-tools-sec',
        `<div class="q-toolrow" style="grid-template-columns:repeat(2,1fr)">${rec('Nube', 'TLS y certificado; aísla clientes')}${rec('Nodo', 'TLS')}${rec('Carpeta de red', 'SMB/CIFS')}${rec('SFTP', 'SSH2')}${rec('NFS', 'Sin cifrado en tránsito')}${rec('Carpeta local', 'Sin aislamiento')}</div>`, 'ANY')}
      ${zone(20, 600, 1600, 474, 'data-center', 'Red del cliente', 'Infraestructura de backup y equipos protegidos')}
      <div class="box device" data-n="b-core" style="left:740px;top:630px;width:260px;height:56px"><img src="${iconUrl('switch')}" alt=""><span>Core switch</span></div>
      ${infra.map(([id, icon, t, sub, ks, req], i) => card(id, BA_X[i], B_ROW, BA_W[i], 120, icon, t, sub, ks, '', '', req)).join('')}
      ${assets.map(([id, icon, t, sub, ks], i) => card(id, BA_X[i], B_AST, BA_W[i], 120, icon, t, sub, ks, 'k-asset')).join('')}
      ${pill(500, 494, 'Salida: TCP 443, 8443, 44445 y 5060', 'CloudStorage')}
      <p class="k-empty" data-p="!ANY">Activa los componentes en el panel para ver por dónde viajan los backups</p>`;
  }

  function bkpLinksData() {
    const dx = (i) => bcx(i) + (i < 2 ? 14 : -14);
    const agentKey = ['Agent', 'AgentVM', 'Agent', 'Agent'];
    const SRC = 'Agent|AgentVM';
    return [
      // Infraestructura del cliente
      ['home-inet', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'none'],
      ['br-inet', [[535, 444], [535, 462]], 'none'],
      ['inet-fw', [[870, 430], [870, 480]], 'none'],
      ['fw-core', [[870, 536], [870, 630]], 'none'],
      // La infraestructura de backup solo se conecta cuando su tarjeta está visible
      ...['Mgmt', 'StorageNode', 'Repo', ''].map((req, i) => ['core-r' + i, [[870, 686], [870, 706], [bcx(i), 706], [bcx(i), B_ROW]], 'none', '', req]),
      ...[0, 1, 2, 3].map((i) => ['core-a' + i, [[870, 686], [870, 900], [bcx(i), 900], [bcx(i), B_AST]], 'none']),
      // Datos de backup: cada equipo protegido entrega sus datos al destino
      ...[0, 1, 2, 3].map((i) => ['dat-a' + i, [[dx(i), B_AST], [dx(i), 914], [870, 914]], 'none', 'data', agentKey[i]]),
      ['dat-sn', [[856, 914], [856, 864], [648, 864], [648, 844]], 'end', 'data', 'StorageNode ' + SRC],
      ['dat-repo', [[884, 914], [884, 864], [1067, 864], [1067, 844]], 'end', 'data', 'Repo ' + SRC],
      ['dat-c1', [[884, 914], [884, 686]], 'none', 'data', 'CloudStorage ' + SRC],
      ['dat-c2', [[884, 630], [884, 536]], 'none', 'data', 'CloudStorage ' + SRC],
      ['dat-c3', [[884, 480], [884, 430]], 'end', 'data', 'CloudStorage ' + SRC],
      ['dat-c4', [[800, 340], [800, 318], [620, 318], [620, 276]], 'end', 'data', 'CloudStorage ' + SRC],
      ['dat-home', [[185, 444], [185, 462], [746, 462], [746, 420], [760, 420]], 'end', 'data', 'Agent CloudStorage'],
      ['dat-br', [[535, 444], [535, 462]], 'none', 'data', 'Agent CloudStorage'],
      ['dat-iaas', [[1403, 276], [1403, 288], [790, 288], [790, 250], [756, 250]], 'end', 'data', 'Agent CloudStorage'],
      ['dat-m365', [[824, 122], [756, 122]], 'end', 'data', 'SaaS'],
      ['dat-gws', [[824, 230], [756, 230]], 'end', 'data', 'SaaS'],
      // Gestión: los agentes se registran y reciben sus planes del servidor de gestión o de la consola en la nube
      ['mg-ms', [[842, 914], [842, 880], [220, 880], [220, 844]], 'end', 'api', 'Mgmt ' + SRC],
      ['mg-sn', [[424, 784], [444, 784]], 'none', 'api', 'Mgmt StorageNode'],
      ['cc-1', [[898, 900], [898, 686]], 'none', 'api', 'CloudConsole'],
      ['cc-2', [[898, 630], [898, 536]], 'none', 'api', 'CloudConsole'],
      ['cc-3', [[898, 480], [898, 430]], 'none', 'api', 'CloudConsole'],
      ['cc-4', [[812, 340], [812, 306], [700, 306], [700, 276]], 'both', 'api', 'CloudConsole'],
    ];
  }

  const BKP_VENDORS = [{ id: 'generic', label: 'Genérico', w: BW, h: BH, products: BKP_PRODUCTS, stage: bkpStageHTML, links: bkpLinksData, arrow: 'bArrow',
    sensors: ['Mgmt', 'CloudConsole'], sensorDefault: 'Mgmt' }];
  BKP_VENDORS[0].pmap = Object.fromEntries(BKP_PRODUCTS.map((p) => [p.k, p]));

  /* ---------- Motor compartido ---------- */
  const VULN_VENDORS = [
    { id: 'qualys', label: 'Qualys', accent: 'q-qualys', w: QW, h: QH, products: QLY_PRODUCTS, stage: qlyStageHTML, links: qlyLinksData, arrow: 'qArrow' },
    { id: 'vicarius', label: 'Vicarius', accent: 'q-vicarius', w: VW, h: VH, products: VIC_PRODUCTS, stage: vicStageHTML, links: vicLinksData, arrow: 'vArrow' },
    { id: 'tenable', label: 'Tenable', soon: true },
  ];
  const VULN_VENDORS_MAP = {};
  VULN_VENDORS.forEach((v) => { if (v.products) VULN_VENDORS_MAP[v.id] = v.pmap = Object.fromEntries(v.products.map((p) => [p.k, p])); });
  // Qualys: VMDR, CSAM y Policy Audit necesitan al menos un sensor; sin ninguno, activan el Cloud Agent
  Object.assign(VULN_VENDORS.find((v) => v.id === 'qualys'), { sensors: ['Scanner', 'Agent'], sensorDefault: 'Agent' });

  /* Pestañas que usan este motor; cada una con sus fabricantes, textos y color de acento */
  const ENGINES = {
    vuln: {
      vendors: VULN_VENDORS, ico: 'violet', accent: '',
      intro: 'GMS trabaja con tres fabricantes. La red del cliente siempre está a la vista: activa los componentes uno a uno para construir la solución.',
      mapLabel: 'Ver vulnerabilidades en el diagrama general',
      st: { vendor: 'qualys', byVendor: {}, key: null, pinned: null, init: false },
    },
    mail: {
      vendors: MAIL_VENDORS, ico: 'blue', accent: 'q-blue',
      intro: 'Arquitectura de referencia válida para Proofpoint y Trellix. Activa los componentes uno a uno para ver por dónde pasa el correo.',
      mapLabel: 'Ver correo en el diagrama general',
      st: { vendor: 'generic', byVendor: {}, key: null, pinned: null, init: false },
    },
    backup: {
      vendors: BKP_VENDORS, ico: 'teal', accent: 'q-teal',
      intro: 'Arquitectura de referencia basada en la guía de seguridad de Acronis Cyber Protect 15. Activa los componentes para ver por dónde viajan los backups.',
      mapLabel: 'Ver backup en el diagrama general',
      st: { vendor: 'generic', byVendor: {}, key: null, pinned: null, init: false },
    },
  };
  let engId = 'vuln';
  const es = () => ENGINES[engId].st;
  const vdef = () => ENGINES[engId].vendors.find((v) => v.id === es().vendor);
  const vst = () => es().byVendor[es().vendor] || (es().byVendor[es().vendor] = { active: new Set() });

  // Activar arrastra sus requisitos; apagar arrastra a quienes dependen de él
  function vOn(k) {
    const D = vdef(), S = vst(), p = D.pmap[k];
    S.active.add(k);
    (p.requires || []).forEach((r) => { if (!S.active.has(r)) vOn(r); });
    if (p.sensor && D.sensors && !D.sensors.some((s) => S.active.has(s))) vOn(D.sensorDefault);
  }
  function vOff(k) {
    const D = vdef(), S = vst();
    S.active.delete(k);
    D.products.forEach((p) => {
      if (S.active.has(p.k) && (p.requires || []).includes(k)) vOff(p.k);
      if (S.active.has(p.k) && p.sensor && D.sensors && !D.sensors.some((s) => S.active.has(s))) vOff(p.k);
    });
  }
  const vToggle = (k) => { vst().active.has(k) ? vOff(k) : vOn(k); es().pinned = null; paintVuln(); };

  function drawVulnLinks() {
    const st = arch.stage;
    if (!st || solView.hidden) return;
    const g = st.querySelector('.arch-lines');
    const D = vdef();
    g.innerHTML = '';
    for (const [id, pts, arrow, kind, req] of D.links()) {
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', roundPath(pts));
      p.setAttribute('class', `link a-line${kind ? ' ' + kind : ''}`);
      p.dataset.l = id;
      if (req) p.dataset.p = req;
      if (arrow === 'end' || arrow === 'both') p.setAttribute('marker-end', `url(#${D.arrow})`);
      if (arrow === 'both') p.setAttribute('marker-start', `url(#${D.arrow})`);
      g.appendChild(p);
    }
    paintVuln();
  }

  function paintVuln() {
    const D = vdef(), S = vst();
    const act = new Set(S.active);
    if (act.size) act.add('ANY');
    const meets = (req) => req.split(' ').every((t) => (t[0] === '!' ? !act.has(t.slice(1)) : t.split('|').some((x) => act.has(x))));
    const key = es().key || es().pinned;
    const st = arch.stage;
    if (st) {
      st.querySelectorAll('[data-p]').forEach((e) => e.classList.toggle('hide', !meets(e.dataset.p)));
      st.querySelectorAll('.k-chip').forEach((c) => c.classList.toggle('hide', !act.has(c.dataset.key)));
      st.classList.toggle('focusing', !!key);
      st.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
      if (key) {
        D.pmap[key].on.forEach((nid) => st.querySelector(`[data-n="${nid}"]`)?.classList.add('on'));
        st.querySelectorAll(`.k-chip[data-key="${key}"], .q-tile[data-p="${key}"]`).forEach((e) => e.classList.add('on'));
      }
    }
    const panel = solView.querySelector('.q-panel');
    if (!panel) return;
    panel.querySelectorAll('.k-item').forEach((b) => {
      const p = D.pmap[b.dataset.key];
      const on = S.active.has(p.k);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('hl', p.k === key);
      if (p.parent) b.hidden = !S.active.has(p.parent);
    });
    const n = S.active.size;
    panel.querySelector('.k-count').textContent = n ? `${n} de ${D.products.length} activos` : 'Ninguno activo';
    panel.querySelector('[data-act="none"]').disabled = !n;
    panel.querySelector('[data-act="all"]').disabled = n === D.products.length;
    panel.querySelectorAll('.q-etmhint[data-hint-for]').forEach((e) => { e.hidden = !S.active.has(e.dataset.hintFor); });
  }

  function renderEngineArch(n) {
    archStop();
    engId = n.id;
    const E = ENGINES[engId];
    // ?fab=vicarius&activos=Agent,Proxy abre la pestaña con ese fabricante y esos componentes
    if (!es().init) {
      es().init = true;
      const q = new URLSearchParams(location.search);
      const fab = (q.get('fab') || '').toLowerCase();
      if (E.vendors.some((v) => v.id === fab && !v.soon)) es().vendor = fab;
      (q.get('activos') || '').split(',').forEach((k) => {
        const p = vdef().products.find((x) => x.k.toLowerCase() === k.trim().toLowerCase());
        if (p) vOn(p.k);
      });
    }
    solView.innerHTML = '';
    solView.classList.add('arch-view');
    const wrap = h('div', 'arch');
    const D = vdef();
    const acc = D.accent ?? E.accent;
    const panel = h('aside', `arch-panel k-panel q-panel ${acc}`);
    panel.innerHTML = `
      <div class="ap-head"><span class="ico ${E.ico}"><img src="${iconUrl(n.icon)}" alt=""></span>
        <div><h1></h1><p></p></div></div>
      <div class="ptabs k-views" role="tablist" aria-label="Fabricante"></div>
      <div class="k-bulk"><span class="k-count"></span><button data-act="all">Activar todo</button><button data-act="none">Quitar todo</button></div>
      <div class="k-list"></div>
      <div class="ap-actions"><button class="sol-btn ghost" data-act="map"></button></div>`;
    panel.querySelector('h1').textContent = n.tab || n.name;
    panel.querySelector('.ap-head p').textContent = E.intro;
    panel.querySelector('[data-act="map"]').textContent = E.mapLabel;
    const views = panel.querySelector('.k-views');
    views.hidden = E.vendors.length < 2;
    E.vendors.forEach((v) => {
      const b = h('button', null, v.label);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(v.id === es().vendor));
      if (v.soon) { b.disabled = true; b.title = 'Próximamente'; b.append(h('span', 'soon', 'Próximamente')); }
      else b.addEventListener('click', () => { if (es().vendor !== v.id) { es().vendor = v.id; es().key = null; es().pinned = null; renderEngineArch(n); } });
      views.append(b);
    });
    panel.querySelector('[data-act="all"]').addEventListener('click', () => { D.products.forEach((p) => vst().active.add(p.k)); paintVuln(); });
    panel.querySelector('[data-act="none"]').addEventListener('click', () => { vst().active.clear(); es().pinned = null; paintVuln(); });
    const list = panel.querySelector('.k-list');
    let grp = '';
    D.products.forEach((p) => {
      if (p.group !== grp) { grp = p.group; list.append(h('h2', null, grp)); }
      const b = h('button', 'k-item' + (p.parent ? ' q-sub' : ''));
      b.dataset.key = p.k;
      b.innerHTML = `<span class="k-chip">${esc(p.chip || p.k)}</span><span class="t"><b>${esc(p.name)}</b><small>${esc(p.what)}</small></span><span class="sw" aria-hidden="true"></span>`;
      b.addEventListener('mouseenter', () => { es().key = p.k; paintVuln(); });
      b.addEventListener('mouseleave', () => { es().key = null; paintVuln(); });
      b.addEventListener('focus', () => { es().key = p.k; paintVuln(); });
      b.addEventListener('blur', () => { es().key = null; paintVuln(); });
      b.addEventListener('click', () => vToggle(p.k));
      list.append(b);
      if (p.hint) { const hp = h('p', 'q-etmhint', p.hint); hp.dataset.hintFor = p.k; list.append(hp); }
    });
    panel.querySelector('[data-act="map"]').addEventListener('click', () => { selected.clear(); selected.add(n.id); location.hash = '#inicio'; });

    if (mode === 'mobile') {
      arch.stage = null;
      wrap.append(panel);
    } else {
      const canvas = h('div', 'arch-canvas');
      const st = h('div', `arch-stage k-stage q-stage ${acc}`);
      st.style.width = D.w + 'px';
      st.style.height = D.h + 'px';
      st.innerHTML = D.stage();
      st.addEventListener('click', (e) => {
        const c = e.target.closest('.k-chip');
        if (!c) return;
        es().pinned = es().pinned === c.dataset.key ? null : c.dataset.key;
        paintVuln();
      });
      canvas.append(st);
      wrap.append(canvas, panel);
      arch.stage = st; arch.canvas = canvas; arch.w = D.w; arch.h = D.h; arch.draw = drawVulnLinks;
    }
    solView.append(wrap);
    paintVuln();
    if (arch.stage) { fitArch(); drawVulnLinks(); document.fonts?.ready.then(drawVulnLinks); }
  }


  function renderSolution(n) {
    solView.innerHTML = '';
    solView.classList.remove('arch-view');
    arch.stage = null;
    if (n.id === 'pam') { renderPamArch(n); return; }
    if (n.id === 'antimalware') { renderKasArch(n); return; }
    if (ENGINES[n.id]) { renderEngineArch(n); return; }
    const card = document.createElement('article');
    card.className = 'sol-card';
    card.innerHTML = `
      <span class="ico"><img src="${iconUrl(n.icon)}" alt=""></span>
      <span class="sol-status">Arquitectura en diseño</span>
      <h1></h1><p class="desc"></p>
      <h2>Componentes de la solución</h2><div class="sol-comps"></div>
      <div class="sol-actions">
        <button class="sol-btn" data-act="map">Ver en el diagrama general</button>
        <button class="sol-btn ghost" data-act="home">Volver a Inicio</button>
      </div>`;
    card.querySelector('h1').textContent = n.name;
    card.querySelector('.desc').textContent = n.desc;
    const comps = card.querySelector('.sol-comps');
    (n.components || []).forEach((c) => comps.appendChild(h('span', null, compLabel(c))));
    card.querySelector('[data-act="map"]').addEventListener('click', () => {
      selected.clear(); selected.add(n.id);
      location.hash = '#inicio';
    });
    card.querySelector('[data-act="home"]').addEventListener('click', () => { location.hash = '#inicio'; });
    solView.appendChild(card);
  }

  let pdfJsPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (navigator.onLine === false) return Promise.reject(new Error('Sin conexión para PDF.js'));
    if (pdfJsPromise) return pdfJsPromise;
    pdfJsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      s.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      };
      s.onerror = () => reject(new Error('No se pudo cargar PDF.js'));
      document.head.appendChild(s);
    });
    return pdfJsPromise;
  }

  function renderPdfViewer(info) {
    solView.innerHTML = '';
    solView.classList.remove('arch-view');
    arch.stage = null;
    const wrap = h('section', 'pdf-viewer');
    wrap.innerHTML = `
      <header class="pdf-bar">
        <h1></h1>
        <div class="pdf-ctrl">
          <button type="button" data-act="prev" disabled>← Anterior</button>
          <span class="pdf-page-info" data-role="info">Cargando…</span>
          <button type="button" data-act="next" disabled>Siguiente →</button>
          <button type="button" data-act="zout" title="Alejar">−</button>
          <button type="button" data-act="zin" title="Acercar">+</button>
          <a class="pdf-dl" href="${info.pdf}" download>Descargar PDF</a>
          <button type="button" data-act="home">Volver a Inicio</button>
        </div>
      </header>
      <div class="pdf-stage" data-role="stage">
        <div class="pdf-msg">Cargando documento…</div>
      </div>`;
    wrap.querySelector('h1').textContent = info.title;
    wrap.querySelector('[data-act="home"]').addEventListener('click', () => { location.hash = '#inicio'; });
    solView.appendChild(wrap);

    const stageEl = wrap.querySelector('[data-role="stage"]');
    const infoEl = wrap.querySelector('[data-role="info"]');
    const prevBtn = wrap.querySelector('[data-act="prev"]');
    const nextBtn = wrap.querySelector('[data-act="next"]');
    let pdfDoc = null, pageNum = 1, zoomFactor = 1, rendering = false;

    const renderPage = async () => {
      if (!pdfDoc || rendering) return;
      rendering = true;
      prevBtn.disabled = pageNum <= 1;
      nextBtn.disabled = pageNum >= pdfDoc.numPages;
      infoEl.textContent = `Página ${pageNum} de ${pdfDoc.numPages}`;
      try {
        const page = await pdfDoc.getPage(pageNum);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const fitW = Math.max(360, stageEl.clientWidth - 36);
        const baseVp = page.getViewport({ scale: 1 });
        const autoScale = (fitW / baseVp.width) * zoomFactor;
        const vp = page.getViewport({ scale: autoScale * dpr });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        canvas.style.width = Math.round(vp.width / dpr) + 'px';
        canvas.style.height = Math.round(vp.height / dpr) + 'px';
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        stageEl.replaceChildren(canvas);
        stageEl.scrollTop = 0;
      } finally {
        rendering = false;
      }
    };

    prevBtn.addEventListener('click', () => { if (pageNum > 1) { pageNum--; renderPage(); } });
    nextBtn.addEventListener('click', () => { if (pdfDoc && pageNum < pdfDoc.numPages) { pageNum++; renderPage(); } });
    wrap.querySelector('[data-act="zout"]').addEventListener('click', () => { zoomFactor = Math.max(0.6, zoomFactor - 0.15); renderPage(); });
    wrap.querySelector('[data-act="zin"]').addEventListener('click', () => { zoomFactor = Math.min(1.8, zoomFactor + 0.15); renderPage(); });

    loadPdfJs()
      .then((lib) => lib.getDocument(info.pdf).promise)
      .then((doc) => { pdfDoc = doc; return renderPage(); })
      .catch(() => {
        infoEl.textContent = 'Visor nativo';
        prevBtn.hidden = nextBtn.hidden = true;
        wrap.querySelector('[data-act="zout"]').hidden = true;
        wrap.querySelector('[data-act="zin"]').hidden = true;
        const frame = document.createElement('iframe');
        frame.className = 'pdf-frame';
        frame.src = info.pdf;
        frame.title = info.title;
        stageEl.replaceChildren(frame);
      });
  }

  function renderAboutPage(info) {
    solView.innerHTML = '';
    solView.classList.remove('arch-view');
    arch.stage = null;

    const wrap = h('section', 'about-view');
    wrap.innerHTML = `
      <div class="about-map-stage">
        <div class="about-map-wrap" id="saMapWrap"></div>
      </div>

      <div class="about-info-card">
        <div class="about-header">
          <div>
            <span class="sol-status">${esc(info.subtitle)}</span>
            <h1>${esc(info.title)}</h1>
            <div class="about-contact">
              <a href="mailto:mario.mendoza@gmsseguridad.com">mario.mendoza@gmsseguridad.com</a>
              <a href="https://wa.me/+573185599414" target="_blank" rel="noopener">+57 318 559 9414</a>
              <span>Bogotá, Colombia</span>
              <a href="https://www.linkedin.com/in/mariomegu" target="_blank" rel="noopener">LinkedIn</a>
            </div>
            <div class="about-exec">
              <strong>${esc(info.tag)}</strong>
              ${(Array.isArray(info.desc) ? info.desc : [info.desc]).map((p) => `<p>${esc(p)}</p>`).join('')}
            </div>
          </div>
        </div>

        <div class="about-tiers">
          <div class="about-tier" data-tier="1" style="--tc:#5FFFE5">
            <div class="about-tier-head">
              <strong>Tier 1</strong>
              <span class="about-tier-scope">Colombia (salvo desborde de Ecuador)</span>
            </div>
            <div class="about-tier-grid">
              <div class="about-tech">
                <div class="about-logos">
                  <span class="about-logo lg"><img src="${ASSET_BASE}logos/Kaspersky_logo.svg" alt="Kaspersky"></span>
                </div>
                <span>Protección endpoint, EDR/XDR, servidores, nube híbrida y correo</span>
              </div>
            </div>
          </div>

          <div class="about-tier" data-tier="2" style="--tc:#75A8FF">
            <div class="about-tier-head">
              <strong>Tier 2</strong>
              <span class="about-tier-scope">Regional · Colombia, Ecuador y Perú</span>
            </div>
            <div class="about-tier-grid">
              <div class="about-tech">
                <b>Plataforma de gestión de identidades</b>
                <div class="about-logos">
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Delinea.svg" alt="Delinea"></span>
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Paloalto_Idira.svg" alt="Idira"></span>
                  <span class="about-logo"><img src="${ASSET_BASE}logos/OneIdentity.svg" alt="One Identity"></span>
                </div>
              </div>
              <div class="about-tech">
                <b>Plataformas de gestión de vulnerabilidades</b>
                <div class="about-logos">
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Qualys_Complete.svg" alt="Qualys"></span>
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Tenable.svg" alt="Tenable"></span>
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Vicarius.png" alt="Vicarius"></span>
                </div>
              </div>
            </div>
          </div>

          <div class="about-tier" data-tier="3" style="--tc:#C8C8C8">
            <div class="about-tier-head">
              <strong>Tier 3</strong>
              <span class="about-tier-scope">Regional · Colombia, Ecuador y Perú</span>
            </div>
            <div class="about-tier-grid">
              <div class="about-tech">
                <b>Plataforma de respaldo de información</b>
                <div class="about-logos">
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Acronis.svg" alt="Acronis"></span>
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Veritas%20(Cohesity).svg" alt="Veritas (Cohesity)"></span>
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Veeam.svg" alt="Veeam"></span>
                </div>
              </div>
              <div class="about-tech">
                <b>Plataformas de seguridad de correo</b>
                <div class="about-logos">
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Proofpoint.svg" alt="Proofpoint"></span>
                  <span class="about-logo"><img src="${ASSET_BASE}logos/Trellix.svg" alt="Trellix"></span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="sol-actions">
          <button class="sol-btn ghost" data-act="home">Volver a Inicio</button>
        </div>
      </div>`;

    wrap.querySelector('[data-act="home"]').addEventListener('click', () => { location.hash = '#inicio'; });
    solView.appendChild(wrap);

    const mapWrap = wrap.querySelector('#saMapWrap');
    const PATHS = {
      co: 'M838.4,671 L828.6,677.4 L818.5,646.8 L804,630.3 L786.8,648.2 L685.5,647 L686.2,679.6 L716.6,684.9 L714.9,704.9 L704.5,699.5 L675.2,708 L674.9,745.8 L698,764.8 L706.1,794.6 L704.9,817.1 L681.5,959.7 L655.5,932.1 L640,930.8 L673.5,877.9 L633.7,853.6 L602.5,858 L583.7,849 L555.1,862.8 L516.3,856.3 L485.7,801.7 L461.6,788.3 L445,763.8 L410.5,739.2 L396.6,744.1 L374.3,731.8 L348.8,714.6 L334,722.8 L289.9,715.6 L277.2,693.3 L267.5,694.1 L215.5,664.4 L208.5,648.2 L227.9,644.3 L225.6,618.3 L237.8,599.5 L263.6,596 L285.5,563.3 L305.4,536 L286.2,523.6 L296,493.5 L284.3,445.9 L295.4,432.2 L287.2,388.3 L266.2,360.6 L272.8,335.3 L289.6,339 L299.4,323.6 L287.3,292.9 L293.6,285.3 L320.5,287 L359.5,250.7 L380.9,245.2 L381.4,228 L391,184 L420.8,159.9 L453.6,158.9 L457.7,148.1 L498.4,152.4 L539.4,126.1 L559.6,114.5 L584.8,89.5 L603.2,92.6 L616.9,106.3 L606.8,123.8 L573.4,132.5 L560.2,158.5 L540,173.5 L524.9,192.8 L518.6,229.9 L504.1,260.3 L531,263.8 L537.7,287.7 L549.1,299.1 L553.2,320.1 L547.1,339.3 L548.9,350.2 L561.7,354.5 L574.1,372.6 L640.9,367.6 L671.1,374.3 L707.7,419 L728.8,413.4 L766.2,416.2 L795.9,410.3 L814.2,419.2 L804.9,447.2 L793.3,464.7 L789.2,502 L799.7,536.5 L814.4,552 L816.2,563.6 L789.9,589.5 L808.8,601 L822.6,619.2 L838.4,671Z',
      ec: 'M396.6,744.1 L403.8,783.6 L387.7,817.4 L331,871.9 L268.4,892.4 L236.6,937.6 L226.7,972.7 L197.3,994.1 L175.5,967.8 L154.5,962.2 L133,966.3 L131.6,947.3 L146.4,934.9 L140.3,913.3 L167.9,874.4 L156.7,851.7 L136.8,875.8 L105.7,853 L116.2,838.4 L107.4,791.2 L125.7,783.3 L135.2,751 L154.9,717.5 L151.3,696.2 L179.8,685.1 L215.5,664.4 L267.5,694.1 L277.2,693.3 L289.9,715.6 L334,722.8 L348.8,714.6 L374.3,731.8 L396.6,744.1Z',
      pe: 'M681.5,959.7 L634.7,957.3 L627.7,965.1 L585.1,975.1 L525.6,1010.5 L521.8,1034.7 L508.6,1052.8 L513.8,1081 L482.3,1096 L482.4,1117.9 L468.7,1127.4 L490.3,1174.3 L519.2,1205.9 L508.2,1228.2 L542.7,1231.3 L562.4,1259 L608.3,1260.3 L650.9,1229.7 L647.5,1308.7 L671.1,1314.6 L700.5,1305.7 L745.4,1389.4 L734.2,1407 L731.7,1443.5 L730.7,1487.8 L710.3,1513.8 L719.7,1533 L707.7,1550.5 L730.1,1594.2 L697.3,1650.4 L683.4,1677 L656.6,1690.3 L604.5,1660.4 L600,1639.1 L496.9,1586.9 L403.6,1530 L363.5,1498 L342,1455 L350.5,1440 L306.5,1371.8 L255.2,1275.8 L206.1,1172.3 L184.8,1148.6 L168.4,1110.3 L128.1,1076.4 L91,1055.3 L107.8,1032.1 L82.6,982.5 L98.8,946.1 L140.3,913.3 L146.4,934.9 L131.6,947.3 L133,966.3 L154.5,962.2 L175.5,967.8 L197.3,994.1 L226.7,972.7 L236.6,937.6 L268.4,892.4 L331,871.9 L387.7,817.4 L403.8,783.6 L396.6,744.1 L410.5,739.2 L445,763.8 L461.6,788.3 L485.7,801.7 L516.3,856.3 L555.1,862.8 L583.7,849 L602.5,858 L633.7,853.6 L673.5,877.9 L640,930.8 L655.5,932.1 L681.5,959.7Z',
    };

    const renderCountry = (c) => `
      <g class="sa-country-group" data-c="${c}">
        <path class="sa-country ${c}" d="${PATHS[c]}"/>
      </g>`;

    const bog = { x: 464.3, y: 491.2 };
    const CITIES = [
      { id: 'med', name: 'Medellín', x: 386.7, y: 411.1, anchor: 'end', lx: 368, ly: 396, qx: 412, qy: 418, color: '#5FFFE5', cls: '', dur: '1.35s', delay: '0s' },
      { id: 'iba', name: 'Ibagué', x: 403.9, y: 505.4, anchor: 'end', lx: 386, ly: 528, qx: 432, qy: 472, color: '#5FFFE5', cls: '', dur: '1.15s', delay: '.25s' },
      { id: 'cal', name: 'Cali', x: 336.3, y: 556.7, anchor: 'end', lx: 318, ly: 580, qx: 376, qy: 485, color: '#5FFFE5', cls: '', dur: '1.5s', delay: '.45s' },
      { id: 'qui', name: 'Quito', x: 235.7, y: 745.6, anchor: 'end', lx: 216, ly: 730, qx: 268, qy: 520, color: '#8FD0FF', cls: 'reg', dur: '1.85s', delay: '.2s' },
      { id: 'gye', name: 'Guayaquil', x: 161.8, y: 849.1, anchor: 'end', lx: 144, ly: 834, qx: 185, qy: 555, color: '#8FD0FF', cls: 'reg', dur: '2.15s', delay: '.55s' },
      { id: 'cue', name: 'Cuenca', x: 207.7, y: 887.0, anchor: 'start', lx: 226, ly: 910, qx: 335, qy: 665, color: '#8FD0FF', cls: 'reg', dur: '2.05s', delay: '.85s' },
      { id: 'lim', name: 'Lima', x: 309.8, y: 1362.6, anchor: 'start', lx: 334, ly: 1352, qx: 525, qy: 920, color: '#CDB5FF', cls: 'pe', dur: '2.5s', delay: '.4s' },
    ];

    const flowsMarkup = CITIES.map((c) => {
      const d = `M${bog.x},${bog.y} Q${c.qx},${c.qy} ${c.x},${c.y}`;
      return `
        <path class="sa-arc-glow ${c.cls}" d="${d}"/>
        <path class="sa-arc ${c.cls}" d="${d}"/>
        <circle r="7.5" fill="#FFFFFF">
          <animateMotion dur="${c.dur}" begin="${c.delay}" repeatCount="indefinite" path="${d}"/>
        </circle>
        <circle r="4.5" fill="${c.color}" opacity=".85">
          <animateMotion dur="${c.dur}" begin="${c.delay}" keyPoints="0;1" keyTimes="0;1" repeatCount="indefinite" path="${d}"/>
        </circle>`;
    }).join('');

    const citiesMarkup = CITIES.map((c, idx) => `
      <g>
        <ellipse class="sa-beacon-ellipse" cx="${c.x}" cy="${c.y}" rx="15" ry="9" stroke="${c.color}" style="animation-delay:${(idx * 0.3).toFixed(2)}s"/>
        <circle cx="${c.x}" cy="${c.y}" r="8" fill="${c.color}" stroke="#00205D" stroke-width="2.8"/>
        <text class="sa-city-label sub" x="${c.lx}" y="${c.ly}" text-anchor="${c.anchor}">${c.name}</text>
      </g>`).join('');

    mapWrap.innerHTML = `
      <svg class="sa-map" viewBox="0 0 920 1800" role="img" aria-label="Mapa de Colombia, Ecuador y Perú">
        <defs>
          <linearGradient id="gradCO" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#005BFD" stop-opacity=".72"/>
            <stop offset="55%" stop-color="#1D358C" stop-opacity=".9"/>
            <stop offset="100%" stop-color="#0D2060" stop-opacity=".95"/>
          </linearGradient>
          <linearGradient id="gradEC" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2440A0" stop-opacity=".88"/>
            <stop offset="100%" stop-color="#142668" stop-opacity=".95"/>
          </linearGradient>
          <linearGradient id="gradPE" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2A3394" stop-opacity=".88"/>
            <stop offset="100%" stop-color="#161F62" stop-opacity=".95"/>
          </linearGradient>
          <filter id="glowCO" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="12" flood-color="#5FFFE5" flood-opacity=".55"/>
          </filter>
          <filter id="glowEC" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="12" flood-color="#8FD0FF" flood-opacity=".55"/>
          </filter>
          <filter id="glowPE" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="12" flood-color="#A78BFA" flood-opacity=".55"/>
          </filter>
        </defs>

        ${renderCountry('pe')}
        ${renderCountry('ec')}
        ${renderCountry('co')}

        ${flowsMarkup}
        ${citiesMarkup}

        <g>
          <ellipse class="sa-beacon-ellipse" cx="${bog.x}" cy="${bog.y}" rx="26" ry="16" stroke="#5FFFE5"/>
          <circle cx="${bog.x}" cy="${bog.y}" r="13" fill="#5FFFE5" stroke="#00205D" stroke-width="4"/>
          <text class="sa-city-label" x="${bog.x + 26}" y="${bog.y - 10}" text-anchor="start">Bogotá · Base</text>
        </g>
      </svg>`;
  }

  function renderInfoPage(info) {
    if (info.about) { renderAboutPage(info); return; }
    if (info.pdf) { renderPdfViewer(info); return; }
    solView.innerHTML = '';
    solView.classList.remove('arch-view');
    arch.stage = null;
    const card = document.createElement('article');
    card.className = 'sol-card';
    card.innerHTML = `
      <span class="ico"><img src="${iconUrl(info.icon)}" alt=""></span>
      <span class="sol-status"></span>
      <h1></h1><p class="desc"></p>
      <div class="sol-comps"></div>
      <div class="sol-actions">
        ${info.link ? `<a class="sol-btn sol-btn-booking" href="${info.link.href}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg><span>${info.link.label}</span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg></a>` : ''}
        <button class="sol-btn ghost" data-act="home">Volver a Inicio</button>
      </div>`;
    card.querySelector('.sol-status').textContent = info.tag;
    card.querySelector('h1').textContent = info.title;
    card.querySelector('.desc').textContent = info.desc;
    const comps = card.querySelector('.sol-comps');
    (info.items || []).forEach((txt) => comps.appendChild(h('span', null, txt)));
    card.querySelector('[data-act="home"]').addEventListener('click', () => { location.hash = '#inicio'; });
    const bookingBtn = card.querySelector('.sol-actions a.sol-btn');
    if (bookingBtn) {
      bookingBtn.addEventListener('click', (e) => {
        const w = Math.min(980, Math.round(screen.availWidth * 0.9));
        const h = Math.min(760, Math.round(screen.availHeight * 0.9));
        const left = Math.round((screen.availWidth - w) / 2 + (screen.availLeft || 0));
        const top = Math.round((screen.availHeight - h) / 2 + (screen.availTop || 0));
        const popup = window.open(
          bookingBtn.href,
          'gmsBookingsPopup',
          `popup=yes,width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
        );
        if (popup) {
          e.preventDefault();
          popup.focus();
        }
      });
    }
    solView.appendChild(card);
  }

  function route() {
    const id = (location.hash || '#inicio').slice(1);
    const need = NEEDS.find((n) => n.id === id);
    const info = !need ? INFO_PAGES[id] : null;
    const current = need || info ? id : 'inicio';
    if (!need) { archStop(); arch.stage = null; }
    for (const [k, a] of Object.entries(tabBtns)) {
      if (k === current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    tabSelect.value = need || info ? id : '';
    document.body.classList.toggle('on-solution', !!(need || info));
    setDrawer(false);
    if (need || info) {
      if (need) renderSolution(need); else renderInfoPage(info);
      solView.hidden = false;
      if (arch.stage) { fitArch(); arch.draw?.(); }
      viewport.hidden = true;
      listView.hidden = true;
    } else if (mode === 'mobile') {
      solView.hidden = true;
      viewport.hidden = true;
      listView.hidden = false;
      renderAll();
    } else {
      solView.hidden = true;
      listView.hidden = true;
      viewport.hidden = false;
      fit();
      renderAll();
    }
    tabBtns[current].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  addEventListener('hashchange', route);
  addEventListener('resize', () => {
    if (applyMode()) route();
    else if (!viewport.hidden) fit();
    else if (!solView.hidden) fitArch();
  });

  // ?sel=pam,antimalware abre el diagrama con esas necesidades activas (útil para compartir un escenario)
  new URLSearchParams(location.search).get("sel")?.split(",").forEach((id) => { if (NEEDS.some((n) => n.id === id)) selected.add(id); });
  applyMode();
  // ?sim=ransomware abre el panel en la simulación de ese ataque
  const simQ = new URLSearchParams(location.search).get('sim');
  // &paso=3 lo abre ya en ese paso (útil para compartir un momento concreto del ataque)
  if (simQ) {
    sim.atk = ATTACKS.find((a) => a.id === simQ) || ATTACKS[0];
    setPane('atk');
    const paso = parseInt(new URLSearchParams(location.search).get('paso'), 10);
    if (paso > 0) sim.idx = Math.min(outcome().end, paso - 1);
  }
  route();
  document.fonts?.ready.then(() => renderAll()); // con la fuente cargada cambian las medidas
})();
