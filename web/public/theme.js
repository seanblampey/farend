// Runs before anything is drawn, so the page never flashes the wrong colours.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('farend-theme'); } catch (e) { /* storage can be switched off */ }
  var dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
