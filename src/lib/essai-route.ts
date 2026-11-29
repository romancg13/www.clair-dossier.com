// Route /essai — recette hébergée privée seulement (build VITE_ESSAI=1, scripts/recette-hebergee/build.mjs).
// Appels marqués purs : sans VITE_ESSAI, la condition de src/App.tsx élimine l'appel et l'import()
// dynamique avec lui — aucun chunk d'essai n'est publié dans le build de production.
import { createElement, lazy, Suspense } from 'react';
import { Route } from 'react-router-dom';

const Essai = /* @__PURE__ */ lazy(() => import('../pages/Essai').then((m) => ({ default: m.Essai })));

export const essaiRoute = () =>
  createElement(Route, { path: 'essai', element: createElement(Suspense, { fallback: null }, createElement(Essai)) });
