// Relais d'ouverture d'une pièce de la démonstration isolée (copié dans dist/demo/ par build-db.mjs).
// Page statique, même origine que le site : elle lit le fichier gardé dans CE navigateur (IndexedDB)
// et l'affiche, ou le télécharge si l'adresse porte « download= ». Rien n'est demandé au réseau.
// Noms de base et de clé : identiques à src/demo/runtime.ts (vérifié par tests/demo-build.test.ts).
(async () => {
  const q = new URLSearchParams(location.search);
  const dire = (m) => (document.getElementById('message').textContent = m);
  try {
    const partie = (q.get('t') || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const cle = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(partie), (c) => c.charCodeAt(0)))).url;
    const version = localStorage.getItem('clairdossier-demo-version');
    const base = await new Promise((ok, ko) => {
      const r = indexedDB.open(`clairdossier-demo-fichiers-${version}`);
      r.onupgradeneeded = () => r.transaction.abort(); // base absente : ne rien créer
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    const blob = await new Promise((ok, ko) => {
      const r = base.transaction('f').objectStore('f').get(cle);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    if (!blob) throw new Error('absent');
    const url = URL.createObjectURL(blob);
    if (!q.has('download')) return location.replace(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = q.get('download') || cle.split('/').pop() || 'document';
    document.body.appendChild(a);
    a.click();
    dire('Téléchargement lancé.');
    setTimeout(() => (history.length > 1 ? history.back() : window.close()), 900);
  } catch {
    dire('Ce fichier est introuvable dans la démonstration.');
  }
})();
