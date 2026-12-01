/* Apply a local appearance preference before styles paint. No history is stored here. */
(() => {
  const key = 'pc35.appearance.v1';
  const modes = new Set(['light', 'dark', 'system']);
  let mode = 'light';
  try { const saved = localStorage.getItem(key); if (modes.has(saved)) mode = saved; } catch { /* Optional preference. */ }
  const system = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    const theme = mode === 'system' ? (system.matches ? 'dark' : 'light') : mode;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.bsTheme = theme;
  }
  apply();
  system.addEventListener('change', () => { if (mode === 'system') apply(); });
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('appearance');
    if (!select) return;
    select.value = mode;
    select.addEventListener('change', () => {
      mode = modes.has(select.value) ? select.value : 'light'; apply();
      try { localStorage.setItem(key, mode); } catch { /* Remains usable without storage. */ }
    });
    window.addEventListener('storage', event => {
      if (event.key !== key) return;
      mode = modes.has(event.newValue) ? event.newValue : 'light'; select.value = mode; apply();
    });
  }, { once: true });
})();
