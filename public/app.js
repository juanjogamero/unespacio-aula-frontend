// Mejora progresiva: menú móvil y confirmación de acciones destructivas (sin JS en línea por la CSP).
document.addEventListener('click', e => {
  const t = e.target.closest('[data-toggle]');
  if (t) { document.body.classList.toggle('menu-open'); t.setAttribute('aria-expanded', document.body.classList.contains('menu-open')); return; }
  document.querySelectorAll('.usermenu[open]').forEach(d => { if (!d.contains(e.target)) d.removeAttribute('open'); });
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  document.body.classList.remove('menu-open');
  document.querySelectorAll('.usermenu[open]').forEach(d => d.removeAttribute('open'));
});
document.addEventListener('submit', e => {
  const m = e.target.closest('[data-confirm]');
  if (m && !confirm(m.dataset.confirm)) e.preventDefault();
});
