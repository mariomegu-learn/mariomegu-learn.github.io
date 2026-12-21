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

  // Evita navegación real en los enlaces simulados dentro de los ejemplos
  document.querySelectorAll('.simulated-link').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
    });
  });
});
