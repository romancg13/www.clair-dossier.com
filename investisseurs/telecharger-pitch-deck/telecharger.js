// Déclenche le téléchargement une seule fois, sans quitter la page (script externe : CSP script-src 'self').
window.addEventListener('DOMContentLoaded', function () {
  var link = document.getElementById('dl');
  if (link && typeof link.click === 'function') link.click();
});
