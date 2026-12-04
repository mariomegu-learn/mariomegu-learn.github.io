/* Autor: Mario Raúl Mendoza Guzmán (@mariomegu) · GMS
 * Menú "Soluciones Preventa" (solo index.html): agrupa las arquitecturas por nivel (T1, T2, T3).
 * Reemplaza las pestañas de solución que crea app.js; "Inicio" se mantiene aparte. En celular se usa el
 * selector del sistema con los mismos grupos.
 *
 * Para mover una solución de nivel, cambiar su nombre o añadir una nueva, se edita MENU. "id" es el de
 * NEEDS en app.js. Las soluciones de NEEDS que falten aquí aparecen solas en un grupo "Otras". */
(() => {
  'use strict';
  const TITLE = 'Soluciones Preventa';
  const MENU = [
    { tier: 'Protección de endpoints', items: [['antimalware', 'Kaspersky']] },
    { tier: 'Identidad y vulnerabilidades', items: [['pam', 'Gestión de Identidades (PAM / IAM)'], ['vuln', 'Análisis de Vulnerabilidades']] },
    { tier: 'Correo y respaldo', items: [['mail', 'Protección de correo'], ['backup', 'Backup']] },
  ];

  const nav = document.querySelector('.topnav');
  const tabs = document.getElementById('tabs');
  const select = document.getElementById('tabSelect');
  if (!nav || !tabs) return;
  const originals = [...tabs.querySelectorAll('a.tab')];
  if (!originals.length) return;
  const idOf = (a) => a.getAttribute('href').slice(1);
  const iconOf = (id) => originals.find((a) => idOf(a) === id)?.querySelector('img')?.getAttribute('src');

  const listed = MENU.flatMap((g) => g.items.map(([id]) => id));
  const missing = originals.filter((a) => !listed.includes(idOf(a))).map((a) => [idOf(a), a.textContent.trim()]);
  const groups = [...MENU, ...(missing.length ? [{ tier: 'Otras', items: missing }] : [])]
    .map((g) => ({ tier: g.tier, items: g.items.filter(([id]) => originals.some((a) => idOf(a) === id)) }))
    .filter((g) => g.items.length);
  const labelOf = Object.fromEntries(groups.flatMap((g) => g.items));

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const image = (id) => {
    const img = el('img');
    img.alt = '';
    img.src = iconOf(id) || '';
    return img;
  };

  /* ---------- Escritorio y tableta ---------- */
  const menu = el('div', 'solmenu fx-ui');
  const button = el('button', 'solmenu-btn fx-ui');
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'solmenuPanel');
  const title = el('span', 'solmenu-title', TITLE);
  const currentName = el('span', 'solmenu-current');
  const caret = el('span', 'solmenu-caret');
  caret.setAttribute('aria-hidden', 'true');
  button.append(title, currentName, caret);

  const panel = el('div', 'solmenu-panel fx-ui');
  panel.id = 'solmenuPanel';
  panel.hidden = true;
  const links = new Map();
  groups.forEach((group) => {
    const section = el('div', 'solmenu-group');
    const heading = el('p', 'solmenu-tier', group.tier);
    heading.id = `solmenu-${group.tier}`;
    const list = el('ul');
    list.setAttribute('aria-labelledby', heading.id);
    group.items.forEach(([id, label]) => {
      const item = el('li');
      const link = el('a', 'solmenu-item fx-ui');
      link.href = `#${id}`;
      link.append(image(id), el('span', '', label));
      link.addEventListener('click', () => close(false));
      links.set(id, link);
      item.append(link);
      list.append(item);
    });
    section.append(heading, list);
    panel.append(section);
  });
  menu.append(button, panel);
  tabs.before(menu);
  nav.classList.add('has-solmenu');

  const isOpen = () => !panel.hidden;
  function open(focusItem) {
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    if (focusItem) (links.get(location.hash.slice(1)) || links.values().next().value).focus();
  }
  function close(returnFocus) {
    if (!isOpen()) return;
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus) button.focus();
  }
  button.addEventListener('click', () => (isOpen() ? close(false) : open(false)));
  addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) close(false); }, true);
  menu.addEventListener('focusout', (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) close(false); });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) { e.stopPropagation(); close(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation(); // las flechas del menú no avanzan flujos ni simulaciones
    if (!isOpen()) { open(true); return; }
    const items = [...links.values()];
    const at = items.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
      : at < 0 ? 0 : (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  });

  /* ---------- Celular: selector del sistema con los mismos grupos ---------- */
  if (select) {
    const infoOpts = [...document.querySelectorAll('#navExtra a.tab')].map((a) => {
      const href = a.getAttribute('href');
      return [href.startsWith('#') ? href.slice(1) : 'disponibilidad', a.textContent.trim()];
    });
    const infoGroup = document.createElement('optgroup');
    infoGroup.label = 'Información';
    infoOpts.forEach(([id, label]) => infoGroup.append(new Option(label, id)));
    select.replaceChildren(new Option(TITLE, ''), ...groups.map((group) => {
      const optgroup = document.createElement('optgroup');
      optgroup.label = group.tier;
      group.items.forEach(([id, label]) => optgroup.append(new Option(label, id)));
      return optgroup;
    }), ...(infoOpts.length ? [infoGroup] : []));
    select.setAttribute('aria-label', TITLE);
  }

  /* ---------- Vista actual ---------- */
  function sync() {
    const id = location.hash.slice(1);
    const active = labelOf[id];
    links.forEach((link, key) => {
      if (key === id) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
    button.classList.toggle('active', !!active);
    currentName.textContent = active || '';
    currentName.hidden = !active;
    button.setAttribute('aria-label', active ? `${TITLE}: ${active}` : TITLE);
    const isInfo = !!document.querySelector(`#navExtra a[href="#${id}"]`);
    if (select) select.value = (active || isInfo) ? id : '';
    close(false);
  }
  addEventListener('hashchange', sync);
  sync();
})();
