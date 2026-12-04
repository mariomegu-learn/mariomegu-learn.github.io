/* Autor: Mario Raúl Mendoza Guzmán (@mariomegu) · GMS
 * Flujos de datos de Inicio (solo index.html): cada solución lleva su flujo, en su color, hasta su consola.
 * Se muestran A LA VEZ los flujos de todas las necesidades seleccionadas (un cliente puede tener varias).
 * Para que se distingan, cada solución va en su carril: donde comparten camino, las líneas corren en
 * paralelo. El selector del panel permite resaltar una sola sin quitar las demás de la selección.
 *
 * Un flujo es una lista de tramos (polilíneas en coordenadas del lienzo), en el sentido en que viajan los
 * datos. Los tramos compartidos se dibujan una sola vez. Los pulsos los pone js/fx.js (clase .sflow). */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const stage = document.getElementById('stage');
  const links = document.getElementById('links');
  const needsList = document.getElementById('needsList');
  if (!stage || !links || !needsList) return;

  const layer = document.createElementNS(NS, 'g');
  layer.id = 'sflowLayer';
  document.getElementById('linkLayer').after(layer);

  const BUS_Y = 800; // bus de la LAN (igual que en app.js)
  const SVC_Y = 607; // bus de servicios bajo el core
  const rect = (id) => {
    const el = stage.querySelector(`.box[data-id="${id}"]`);
    if (!el) return null;
    const x = el.offsetLeft, y = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight;
    return { el, x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: x + w, b: y + h };
  };

  /* ---------- Tramos ---------- */
  function routes() {
    const core = rect('core'), fw = rect('fw'), net = rect('internet'), nube = rect('nube'), saas = rect('saas'), cloud = rect('cloudsec');
    const X = core.cx; // eje central: core, firewall e Internet
    // Salida a la consola en la nube: Internet → tarjeta "Consolas cloud de seguridad" (carril sin cruces en x=1026)
    const exitY = net.cy + 50, midX = 1026, saasMidX = 1044, nubeMidX = 1016;
    const toCloud = [[X, net.b], [X, exitY], [midX, exitY], [midX, cloud.cy], [cloud.x, cloud.cy]];
    const upToCloud = [[[X, core.y], [X, fw.b]], [[X, fw.y], [X, net.b]], toCloud];
    // Ruta dedicada desde el borde inferior del switch (core) hasta la consola en sitio
    const switchToConsole = (b) => {
      const s = parseInt(b.el.dataset.slot || '1', 10);
      if (s <= 4) {
        const portX = [812, 830, 890, 908][s - 1];
        const laneY = s === 1 || s === 4 ? 602 : 614;
        return [[portX, core.b], [portX, laneY], [b.cx, laneY], [b.cx, b.y]];
      }
      const col = (s - 1) % 4;
      const portX = col < 2 ? 846 : 874;
      const laneY = BUS_Y - 12;
      return [[portX, core.b], [portX, laneY], [b.cx, laneY], [b.cx, b.b]];
    };
    return {
      // Equipos de una VLAN hasta el switch (core), por el bus de la LAN
      lanTrunk: (vlans) => vlans.map((v) => { const a = rect(v); return [[a.cx, a.y], [a.cx, BUS_Y], [X, BUS_Y], [X, core.b]]; }),
      // Desde el switch (core) hasta cada consola en sitio por su puerto dedicado
      axisToBox(id) {
        return [switchToConsole(rect(id))];
      },
      // Desde cada consola en sitio hacia el switch (core) y de ahí a la consola en la nube
      boxToCloud(id) {
        const seg = switchToConsole(rect(id)).slice().reverse();
        return [seg, ...upToCloud];
      },
      // Equipos de la LAN directo a la consola en la nube
      lanToCloud: () => [[[X, BUS_Y], [X, core.b]], ...upToCloud],
      // Equipos fuera de la sede: home office por la VPN y sucursales por MPLS / SD‑WAN hasta el firewall.
      // Cada tramo sigue la misma conexión que dibuja app.js (LINKS)
      remoteToFirewall() {
        return [['home', 'vpn', 18], ['suc', 'mpls', -10]].flatMap(([from, via, dy]) => {
          const a = rect(from), b = rect(via), y = fw.cy + dy;
          return [[[a.cx, a.b], [a.cx, b.y]], [[b.cx, b.b], [b.cx, y], [fw.x, y]]];
        });
      },
      // …y del firewall salen por Internet hacia la consola en la nube
      remoteToCloud() { return [...this.remoteToFirewall(), upToCloud[1], upToCloud[2]]; },
      // …o entran por el switch (core) hasta la consola en sitio
      remoteToBox(id) {
        return [...this.remoteToFirewall(), [[X, fw.b], [X, core.y]], switchToConsole(rect(id))];
      },
      // Datos de Nube pública (AWS / Azure / GCP) pasando primero por Internet hacia la consola en la nube
      nubeToCloud: () => [
        [[nube.x, nube.cy], [nubeMidX, nube.cy], [nubeMidX, net.cy - 30], [X, net.cy - 30]],
        toCloud,
      ],
      // Datos de Microsoft 365 / Google Workspace pasando primero por Internet hacia la consola en la nube (carril en x=1044)
      saasToCloud: () => [
        [[saas.x, saas.cy], [saasMidX, saas.cy], [saasMidX, net.cy + 20], [X, net.cy + 20]],
        toCloud,
      ],
      // Entrada desde Internet → firewall → switch (core) hasta una consola en sitio
      internetToBox(id) {
        return [[[X, net.b], [X, fw.y]], [[X, fw.b], [X, core.y]], switchToConsole(rect(id))];
      },
    };
  }

  const reverse = (segments) => segments.map((s) => s.slice().reverse()).reverse();
  const has = (id) => !!rect(id);

  /* Por solución: de dónde salen los datos y a qué consola llegan. "consoles" nombra lo que se resalta */
  const FLOWS = {
    antimalware: {
      text: 'Equipos, servidores y remotos (por VPN y MPLS) → Consola EDR/XDR',
      via: ['vpn', 'mpls'],
      boxes: ['av-onprem'], cloud: true,
      segments(R) {
        const lan = ['v10', 'v20', 'v30', 'v40', 'v50'];
        const onSite = has('av-onprem') ? [...R.axisToBox('av-onprem'), ...R.remoteToBox('av-onprem')] : [];
        return [...R.lanTrunk(lan), ...onSite, ...R.lanToCloud(), ...R.remoteToCloud()];
      },
    },
    pam: {
      text: 'Administradores → Conector PAM → Consola PAM (incluye nube pública)',
      boxes: ['pam-conn'], cloud: true,
      segments: (R) => [...R.lanTrunk(['v50']), ...R.axisToBox('pam-conn'), ...R.boxToCloud('pam-conn'), ...R.nubeToCloud()],
    },
    vuln: {
      text: 'Activos → Escáner interno → Consola de vulnerabilidades · nube pública y agentes remotos',
      via: ['vpn', 'mpls'],
      boxes: ['vuln-scan'], cloud: true,
      segments: (R) => [...R.lanTrunk(['v10', 'v20', 'v30', 'v40', 'v50', 'v60']), ...R.axisToBox('vuln-scan'), ...R.boxToCloud('vuln-scan'), ...R.remoteToCloud(), ...R.nubeToCloud()],
    },
    mail: {
      text: 'Opción A: buzones en la nube → consola de correo · Opción B: Internet → gateway → servidor',
      boxes: ['mail-gw'], cloud: true,
      segments(R) {
        const toServer = (() => {
          const gw = rect('mail-gw'), v40 = rect('v40'), X = rect('core').cx;
          return [[[gw.cx + 24, gw.y], [gw.cx + 24, SVC_Y + 6], [X + 14, SVC_Y + 6], [X + 14, BUS_Y - 8], [v40.cx + 24, BUS_Y - 8], [v40.cx + 24, v40.y]]];
        })();
        return [...R.saasToCloud(), ...R.internetToBox('mail-gw'), ...toServer];
      },
    },
    backup: {
      text: 'Servidores, VMs y nube pública → Servidor de backup → Copia en la nube',
      boxes: ['bkp-server'], cloud: true,
      segments: (R) => [...R.lanTrunk(['v40', 'v60']), ...R.axisToBox('bkp-server'), ...R.boxToCloud('bkp-server'), ...R.saasToCloud(), ...R.nubeToCloud()],
    },
  };

  /* ---------- Selección ---------- */
  const COLOR = { antimalware: 'red', pam: 'amber', vuln: 'violet', mail: 'blue', backup: 'teal' };
  const ORDER = Object.keys(FLOWS); // mismo orden que las tarjetas de necesidades
  const buttons = () => [...needsList.querySelectorAll('.need:not(.slot)')];
  const selectedIds = () => buttons().map((b, i) => (b.getAttribute('aria-pressed') === 'true' ? ORDER[i] : null)).filter(Boolean);

  const only = null; // todas las soluciones seleccionadas se muestran por igual

  // Separación entre carriles y grosor, según cuántas soluciones comparten el diagrama
  const lane = (count) => ({ gap: count > 3 ? 4.6 : 5.5, width: count > 3 ? 2.8 : count > 1 ? 3.2 : 3.5 });

  function draw() {
    layer.replaceChildren();
    stage.querySelectorAll('.flow-dest, .flow-via').forEach((e) => { e.classList.remove('flow-dest', 'flow-via'); e.style.removeProperty('--flow'); });
    const ids = selectedIds();
    const active = ids.length > 0 && !stage.classList.contains('sim');
    stage.classList.toggle('has-sflow', active);
    stage.classList.toggle('many-flows', active && ids.length > 1);
    if (!active) return;
    const { gap, width } = lane(ids.length);
    stage.style.setProperty('--flow-width', String(width));
    const R = routes();
    const via = new Map();
    // La solución resaltada se dibuja al final, para quedar por encima
    ids.map((id, index) => ({ id, index })).sort((a, b) => Number(a.id === only) - Number(b.id === only)).forEach(({ id, index }) => {
      const flow = FLOWS[id];
      const dim = !!only && only !== id;
      // Desplazar en diagonal separa a la vez los tramos horizontales y los verticales
      const off = (index - (ids.length - 1) / 2) * gap;
      const drawn = new Set();
      flow.segments(R).forEach((points, i) => {
        const key = points.join(' ');
        if (drawn.has(key)) return;
        drawn.add(key);
        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', rounded(points.map(([x, y]) => [x + off, y + off])));
        path.setAttribute('class', `link sflow c-${COLOR[id]}${dim ? ' sflow-dim' : ''}`);
        path.dataset.l = `${id}-${i}`;
        layer.appendChild(path);
      });
      if (dim) return;
      (flow.via || []).forEach((v) => via.set(v, [...(via.get(v) || []), id]));
      // Consolas de destino: componentes en sitio y la consola de la solución en la nube
      const targets = [...flow.boxes.map((b) => rect(b)?.el), id === 'antimalware' ? rect('av-onprem')?.el : null,
        stage.querySelector(`.citem[data-need="${id}"]`)];
      targets.filter(Boolean).forEach((el) => { el.classList.add('flow-dest'); el.style.setProperty('--flow', `var(--${COLOR[id]})`); });
    });
    // VPN y MPLS: con una sola solución toman su color; si las comparten varias, un color neutro
    via.forEach((users, v) => {
      const el = rect(v)?.el;
      if (!el) return;
      el.classList.add('flow-via');
      el.style.setProperty('--flow', users.length === 1 ? `var(--${COLOR[users[0]]})` : 'var(--gms-aqua)');
    });
  }

  // Esquinas redondeadas, igual que el resto de conexiones
  function rounded(pts, r = 14) {
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
      const l1 = Math.hypot(cx - px, cy - py), l2 = Math.hypot(nx - cx, ny - cy);
      const rr = Math.min(r, l1 / 2, l2 / 2);
      if (!rr) { d += ` L${cx} ${cy}`; continue; }
      d += ` L${cx - ((cx - px) / l1) * rr} ${cy - ((cy - py) / l1) * rr} Q${cx} ${cy} ${cx + ((nx - cx) / l2) * rr} ${cy + ((ny - cy) / l2) * rr}`;
    }
    const last = pts[pts.length - 1];
    return `${d} L${last[0]} ${last[1]}`;
  }

  function update() {
    draw();
  }

  // app.js vuelve a dibujar tras cada cambio de selección o al entrar y salir de la simulación
  let wasSim = false;
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; update(); }, 30); };
  new MutationObserver(schedule).observe(needsList, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  new MutationObserver(() => { const sim = stage.classList.contains('sim'); if (sim !== wasSim) { wasSim = sim; schedule(); } })
    .observe(stage, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', schedule);
  addEventListener('hashchange', schedule);
  update();
})();
