// Confirmación para acciones destructivas (sin JS en línea por la política CSP).
document.addEventListener('submit', e => {
  const m = e.target.closest('[data-confirm]');
  if (m && !confirm(m.dataset.confirm)) e.preventDefault();
});
