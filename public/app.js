// Mejora progresiva: menú móvil y confirmación de acciones destructivas (sin JS en línea por la CSP).
document.addEventListener('click', e => {
  const t = e.target.closest('[data-toggle]');
  if (t) { document.body.classList.toggle('menu-open'); t.setAttribute?.('aria-expanded', document.body.classList.contains('menu-open')); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('menu-open'); });
document.addEventListener('submit', e => {
  const m = e.target.closest('[data-confirm]');
  if (m && !confirm(m.dataset.confirm)) e.preventDefault();
});
