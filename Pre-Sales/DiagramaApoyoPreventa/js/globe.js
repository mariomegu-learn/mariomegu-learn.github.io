/* Autor: Mario Raúl Mendoza Guzmán (@mariomegu) · GMS
 * Globo 3D de "Internet" (solo index.html). Sustituye la tarjeta y el ícono del mundo.
 * Es un canvas 2D que proyecta puntos sobre una esfera: no necesita bibliotecas y funciona sin internet.
 * La caja original se conserva, invisible, porque las conexiones, el trazado y los recorridos usan su posición. */
(() => {
  'use strict';
  const TARGETS = '.box.internet, .mcard.internet';
  const TURN_MS = 32000; // una vuelta completa
  const SCALE = 2; // resolución del canvas respecto del lienzo del diagrama
  const TILT = .34; // inclinación del eje, en radianes
  const START_LON = -75; // arranca mostrando América
  const RAD = Math.PI / 180;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => reduced.matches || document.body.classList.contains('fx-lite');

  /* ---------- Geografía muy simplificada [longitud, latitud]: solo sugiere los continentes ---------- */
  const LAND = [
    [[-168, 66], [-156, 71], [-125, 70], [-95, 72], [-82, 68], [-95, 60], [-82, 55], [-78, 62], [-64, 60], [-55, 52], [-66, 45], [-75, 38], [-81, 31], [-80, 25], [-84, 30], [-97, 28], [-97, 22], [-87, 21], [-83, 15], [-78, 9], [-85, 10], [-95, 16], [-106, 23], [-115, 31], [-124, 40], [-124, 49], [-135, 58], [-152, 60], [-165, 55]],
    [[-78, 9], [-72, 12], [-60, 10], [-50, 2], [-35, -6], [-39, -16], [-48, -26], [-58, -35], [-65, -41], [-66, -48], [-69, -55], [-74, -50], [-73, -37], [-70, -18], [-81, -6], [-80, 1]],
    [[-17, 15], [-16, 28], [-6, 36], [10, 37], [20, 32], [32, 31], [35, 24], [43, 12], [51, 11], [40, -5], [40, -16], [33, -26], [20, -35], [12, -17], [9, -1], [8, 5], [-8, 4], [-13, 9]],
    [[-10, 37], [-9, 43], [-2, 43], [-5, 48], [2, 51], [8, 54], [5, 61], [14, 68], [28, 71], [42, 67], [60, 69], [75, 73], [105, 77], [140, 73], [170, 70], [180, 66], [163, 60], [157, 52], [143, 54], [135, 44], [129, 35], [122, 39], [122, 30], [110, 20], [106, 10], [100, 2], [98, 10], [94, 18], [90, 22], [80, 14], [77, 8], [72, 20], [66, 25], [57, 26], [59, 22], [45, 13], [35, 28], [36, 36], [27, 37], [23, 38], [19, 40], [12, 44], [16, 38], [8, 44], [3, 42], [-1, 37]],
    [[-6, 50], [1, 51], [-2, 56], [-5, 58], [-5, 54], [-3, 53]],
    [[-55, 60], [-43, 60], [-20, 70], [-18, 80], [-35, 83], [-60, 82], [-72, 77], [-52, 70]],
    [[114, -22], [122, -17], [131, -12], [137, -12], [142, -11], [146, -19], [153, -27], [150, -37], [140, -38], [132, -32], [115, -34]],
    [[44, -13], [50, -16], [47, -25], [44, -22]],
    [[95, 5], [106, -6], [120, -9], [118, -3], [104, 1]],
    [[109, 1], [118, 7], [119, -3], [111, -3]],
    [[131, -2], [141, -3], [150, -10], [138, -8]],
    [[130, 31], [140, 35], [142, 44], [136, 37]],
  ];
  function onLand(lon, lat) {
    return LAND.some((poly) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    });
  }

  const vector = (lon, lat) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];

  // Puntos repartidos de forma uniforme (espiral de Fibonacci); los de tierra se dibujan más brillantes
  const DOTS = [];
  const COUNT = 3600;
  for (let i = 0; i < COUNT; i++) {
    const lat = Math.asin(1 - (2 * (i + .5)) / COUNT) / RAD;
    const lon = ((i * 137.508) % 360) - 180;
    const land = onLand(lon, lat);
    if (land || i % 4 === 0) DOTS.push({ v: vector(lon, lat), land });
  }

  // Red sobre la superficie: nodos en distintas regiones unidos por arcos
  const NODES = [[-74, 5], [-78, 0], [-77, -12], [-99, 19], [-80, 26], [-74, 41], [-122, 38], [-47, -23], [-58, -34], [-4, 40], [0, 51], [13, 52], [37, 56], [31, 30], [18, -33], [3, 6], [55, 25], [77, 29], [104, 1], [121, 31], [139, 36], [151, -34]]
    .map(([lon, lat]) => vector(lon, lat));
  const LINKS = [[0, 1], [0, 2], [0, 4], [0, 7], [3, 4], [3, 6], [4, 5], [5, 10], [6, 20], [7, 8], [2, 8], [7, 15], [9, 10], [10, 11], [11, 12], [9, 13], [13, 16], [15, 14], [14, 18], [16, 17], [17, 18], [18, 19], [19, 20], [18, 21], [5, 9], [12, 19]];
  const ARCS = LINKS.map(([a, b]) => {
    const p = NODES[a], q = NODES[b];
    const angle = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
    return Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      const wa = Math.sin((1 - t) * angle) / Math.sin(angle), wb = Math.sin(t * angle) / Math.sin(angle);
      const lift = 1 + Math.sin(Math.PI * t) * .11 * Math.min(1, angle);
      return [0, 1, 2].map((k) => (p[k] * wa + q[k] * wb) * lift);
    });
  });

  /* ---------- Dibujo ---------- */
  function projector(turn, cx, cy, r) {
    const cosY = Math.cos(turn), sinY = Math.sin(turn), cosX = Math.cos(TILT), sinX = Math.sin(TILT);
    return ([x, y, z]) => {
      const x1 = x * cosY + z * sinY, z1 = z * cosY - x * sinY;
      const y2 = y * cosX - z1 * sinX, z2 = y * sinX + z1 * cosX;
      return [cx + x1 * r, cy - y2 * r, z2];
    };
  }

  function dot(ctx, x, y, size, color, alpha) {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * .25;
    ctx.beginPath(); ctx.arc(x, y, size * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Une cada conexión del diagrama, que termina en el borde de la caja, con la superficie del globo
  function ports(ctx, g, time) {
    const { cx, cy, r } = g;
    g.ports.forEach(({ x, y, color, alpha }, i) => {
      const dx = x - cx, dy = y - cy, distance = Math.hypot(dx, dy);
      if (distance <= r + 1) return;
      const sx = cx + (dx / distance) * r, sy = cy + (dy / distance) * r;
      ctx.globalAlpha = alpha;
      const beam = ctx.createLinearGradient(x, y, sx, sy);
      beam.addColorStop(0, color);
      beam.addColorStop(1, '#5FD8FF');
      ctx.strokeStyle = beam;
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(sx, sy); ctx.stroke();
      ctx.globalAlpha = 1;
      const t = ((time + i * 430) % 1900) / 1900;
      if (!still()) dot(ctx, x + (sx - x) * t, y + (sy - y) * t, 1.6, '#DDF6FF', alpha);
      dot(ctx, sx, sy, 2.4, '#8FE6FF', alpha);
    });
  }

  function draw(g, time) {
    const { ctx, canvas, cx, cy, r } = g;
    if (still()) time = 0; // todo quieto: giro y puntos de luz
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.lineCap = 'round';
    const turn = -(START_LON * RAD) - (still() ? 0 : (time / TURN_MS) * Math.PI * 2);
    const project = projector(turn, cx, cy, r);

    // Resplandor exterior
    const halo = ctx.createRadialGradient(cx, cy, r * .86, cx, cy, r * 1.17);
    halo.addColorStop(0, 'rgba(60, 170, 255, .55)');
    halo.addColorStop(1, 'rgba(60, 170, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.17, 0, Math.PI * 2); ctx.fill();

    ports(ctx, g, time);

    // Esfera opaca: oculta las líneas que pasan por detrás
    const body = ctx.createRadialGradient(cx - r * .35, cy - r * .4, r * .1, cx, cy, r);
    body.addColorStop(0, '#1F62C9');
    body.addColorStop(.55, '#0C2C78');
    body.addColorStop(1, '#061340');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

    // Continentes y océano en puntos; la cara oculta no se dibuja
    const size = Math.max(.9, r / 58);
    DOTS.forEach(({ v, land }) => {
      const [x, y, z] = project(v);
      if (z <= 0) return;
      ctx.globalAlpha = land ? .35 + z * .65 : .1 + z * .18;
      ctx.fillStyle = land ? '#8DEBFF' : '#5F8CFF';
      const s = land ? size * (1 + z * .35) : size * .75;
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
    });
    ctx.globalAlpha = 1;

    // Arcos de la red, con un punto de luz que los recorre
    ARCS.forEach((arc, i) => {
      const points = arc.map(project);
      ctx.strokeStyle = 'rgba(150, 205, 255, .55)';
      ctx.lineWidth = .8;
      ctx.beginPath();
      let drawing = false;
      points.forEach(([x, y, z]) => {
        if (z <= .02) { drawing = false; return; }
        if (drawing) ctx.lineTo(x, y); else { ctx.moveTo(x, y); drawing = true; }
      });
      ctx.stroke();
      if (!still() && i % 2 === 0) {
        const [x, y, z] = points[Math.floor((((time + i * 371) % 2600) / 2600) * points.length)];
        if (z > .02) dot(ctx, x, y, 1.4, '#FFFFFF', .9);
      }
    });
    NODES.forEach((v, i) => {
      const [x, y, z] = project(v);
      if (z > .05) dot(ctx, x, y, 1.3 + z * .8, i < 3 ? '#5FFFE5' : '#D7ECFF', .5 + z * .5);
    });

    // Borde luminoso
    ctx.strokeStyle = 'rgba(130, 215, 255, .85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }

  /* ---------- Montaje sobre las cajas de Internet ---------- */
  const globes = new Map(); // caja → globo

  function measure(box, g) {
    const w = box.offsetWidth, h = box.offsetHeight;
    if (!w || !h) return false;
    const mobile = box.classList.contains('mcard');
    // En el diagrama la esfera puede sobresalir un poco de la caja; en la lista del celular no
    const r = Math.round(mobile ? h / 2 - 6 : Math.min(w * .42, Math.max(h * .55, 66)));
    const padX = 14, padY = Math.max(14, Math.ceil(r * 1.2 - h / 2));
    const width = w + padX * 2, height = h + padY * 2;
    Object.assign(g, { cx: width / 2, cy: height / 2, r, padX, padY });
    if (g.canvas.width !== width * SCALE || g.canvas.height !== height * SCALE) {
      g.canvas.width = width * SCALE;
      g.canvas.height = height * SCALE;
      // Posición relativa a la caja (el -1 compensa su borde invisible)
      Object.assign(g.canvas.style, { left: `${-padX - box.clientLeft}px`, top: `${-padY - box.clientTop}px`, width: `${width}px`, height: `${height}px` });
    }
    return true;
  }

  function snapEndpoint(px, py, left, top, right, bottom, cx, cy, R) {
    const dx = px - cx, dy = py - cy;
    const onLR = Math.abs(px - left) < 8 || Math.abs(px - right) < 8;
    const onTB = Math.abs(py - top) < 8 || Math.abs(py - bottom) < 8;
    if (onLR && Math.abs(dy) < R - 2) {
      return [Math.round((cx + Math.sign(dx) * Math.sqrt(R * R - dy * dy)) * 10) / 10, py];
    }
    if (onTB && Math.abs(dx) < R - 2) {
      return [px, Math.round((cy + Math.sign(dy) * Math.sqrt(R * R - dx * dx)) * 10) / 10];
    }
    return [px, py];
  }

  function findPorts(box, g) {
    const stage = box.closest('.arch-stage, #stage');
    if (!stage) return [];
    const left = box.offsetLeft, top = box.offsetTop, right = left + box.offsetWidth, bottom = top + box.offsetHeight;
    const gcx = left + box.offsetWidth / 2, gcy = top + box.offsetHeight / 2;
    const R = g.r + 3;
    const near = (p) => p.x >= left - 8 && p.x <= right + 8 && p.y >= top - 8 && p.y <= bottom + 8;
    const found = new Map();
    stage.querySelectorAll('svg.links path.link, svg.arch-links path.a-line').forEach((path) => {
      const cs = getComputedStyle(path);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const orig = path.dataset.origD || path.getAttribute('d') || '';
      if (!path.dataset.origD && orig) path.dataset.origD = orig;
      if (orig !== path.getAttribute('d')) path.setAttribute('d', orig);
      const len = path.getTotalLength();
      if (!len) return;
      const p0 = path.getPointAtLength(0), p1 = path.getPointAtLength(len);
      let d = orig;
      if (near(p0)) {
        const [nx, ny] = snapEndpoint(p0.x, p0.y, left, top, right, bottom, gcx, gcy, R);
        d = d.replace(/^M\s*-?[\d.]+\s*[\s,]-?[\d.]+/, `M${nx} ${ny}`);
      }
      if (near(p1)) {
        const [nx, ny] = snapEndpoint(p1.x, p1.y, left, top, right, bottom, gcx, gcy, R);
        d = d.replace(/L\s*-?[\d.]+\s*[\s,]-?[\d.]+$/, `L${nx} ${ny}`);
      }
      if (d !== path.getAttribute('d')) path.setAttribute('d', d);
      const newLen = path.getTotalLength();
      [path.getPointAtLength(0), path.getPointAtLength(newLen)].filter(near).forEach((p) => {
        // Varias líneas pueden llegar al mismo punto: manda la que se ve más
        const key = `${Math.round(p.x / 6)}:${Math.round(p.y / 6)}`;
        const port = { x: p.x - left + g.padX, y: p.y - top + g.padY, color: cs.stroke, alpha: Math.max(.3, +cs.opacity) };
        if (!found.has(key) || found.get(key).alpha <= port.alpha) found.set(key, port);
      });
    });
    return [...found.values()];
  }

  function scan() {
    globes.forEach((g, box) => { if (!box.isConnected) globes.delete(box); });
    document.querySelectorAll(TARGETS).forEach((box) => {
      let g = globes.get(box);
      if (!g) {
        // Quita el ícono del mundo y cualquier canvas copiado junto con el contenido (lista del celular)
        box.querySelectorAll('img, canvas.fx-globe').forEach((e) => e.remove());
        const canvas = document.createElement('canvas');
        canvas.className = 'fx-globe fx-ui';
        canvas.setAttribute('aria-hidden', 'true');
        box.prepend(canvas);
        g = { canvas, ctx: canvas.getContext('2d'), ports: [] };
        globes.set(box, g);
      }
      if (!box.getClientRects().length || !measure(box, g)) return;
      g.ports = findPorts(box, g);
      draw(g, performance.now());
    });
  }

  let last = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden || now - last < 33 || still()) return; // 30 cuadros por segundo bastan para el giro
    last = now;
    globes.forEach((g, box) => { if (g.r && box.getClientRects().length) draw(g, now); });
  }

  let scanTimer = 0;
  const scheduleScan = () => {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 80);
  };
  scan();
  new MutationObserver((records) => {
    if (records.some((r) => ![...(r.addedNodes || [])].every((n) => n.nodeType === 1 && n.classList?.contains('fx-globe')))) {
      scheduleScan();
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  addEventListener('hashchange', scheduleScan);
  addEventListener('resize', scheduleScan);
  requestAnimationFrame(tick);
})();
