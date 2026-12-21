document.addEventListener('DOMContentLoaded', function () {
  const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  function updateDateTime() {
    const now = new Date();
    const dayName = days[now.getDay()];
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');

    const formatted = `${dayName} ${year}-${month}-${day} ${hours}:${minutes}`;

    document.querySelectorAll('.current-datetime').forEach(function (el) {
      el.textContent = formatted;
    });
  }

  updateDateTime();
  setInterval(updateDateTime, 30000);

  // Evita navegación real en los enlaces simulados
  document.querySelectorAll('.simulated-link').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
    });
  });

  // Toggle "Revelar Red Flags" (botón y tecla R)
  const toggleBtn = document.getElementById('toggle-redflags');
  const toggleLabel = document.getElementById('toggle-redflags-label');

  function setRedFlagsVisible(visible) {
    document.body.classList.toggle('show-redflags', visible);
    if (toggleBtn && toggleLabel) {
      toggleBtn.setAttribute('aria-pressed', String(visible));
      toggleLabel.textContent = visible ? 'Ocultar Red Flags (R)' : 'Revelar Red Flags (R)';
    }
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      const next = !document.body.classList.contains('show-redflags');
      setRedFlagsVisible(next);
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    if (e.key === 'r' || e.key === 'R') {
      const next = !document.body.classList.contains('show-redflags');
      setRedFlagsVisible(next);
    }
  });

  // Soporte táctil/clic para abrir tooltips en móviles o tablets
  function closeAllTooltips(except) {
    document.querySelectorAll('.tooltip.tooltip-open').forEach(function (el) {
      if (el !== except) el.classList.remove('tooltip-open');
    });
  }

  document.querySelectorAll('.tooltip').forEach(function (tip) {
    tip.addEventListener('click', function (e) {
      const isOpen = tip.classList.contains('tooltip-open');
      closeAllTooltips(tip);
      tip.classList.toggle('tooltip-open', !isOpen);
      e.stopPropagation();
    });
  });

  document.addEventListener('click', function () {
    closeAllTooltips(null);
  });
});
