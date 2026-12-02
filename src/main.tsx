import './index.css';

// Point d'entrée minimal (perf mobile). Une page publique arrive entièrement pré-rendue
// (HTML + CSS en ligne) : son premier affichage n'a besoin d'aucun JavaScript. Le code
// de l'application (React, routeur, animations ~180 ko compressés) n'est donc demandé
// qu'après le premier affichage de contenu (FCP), au lieu de disputer la bande passante
// au texte et aux polices. Coquille vide (espace client, 404), onglet en arrière-plan ou
// navigateur sans mesure du FCP : démarrage immédiat.
const FILET_MS = 3000; // FCP jamais signalé : on démarre quand même.

let demarre = false;
const demarrer = () => {
  if (demarre) return;
  demarre = true;
  void import('./boot');
};

const root = document.getElementById('root');
const attendreFcp =
  !!root?.firstElementChild &&
  document.visibilityState === 'visible' &&
  typeof PerformanceObserver !== 'undefined' &&
  PerformanceObserver.supportedEntryTypes?.includes('paint');

if (attendreFcp) {
  new PerformanceObserver((liste, observateur) => {
    if (liste.getEntriesByName('first-contentful-paint').length === 0) return;
    observateur.disconnect();
    setTimeout(demarrer, 0);
  }).observe({ type: 'paint', buffered: true });
  setTimeout(demarrer, FILET_MS);
} else {
  demarrer();
}
