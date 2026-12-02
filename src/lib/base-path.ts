// Préfixe de publication : VITE_BASE_PATH → `base` de vite.config.ts → import.meta.env.BASE_URL.
// Production : '/' (comportement inchangé). Démonstration en sous-chemin, ex. '/clairdossier-homepage-v2-demo/'.

/** basename du routeur : undefined à la racine (aucun basename, comme avant), préfixe sans barre finale sinon. */
export function routerBasename(base: string): string | undefined {
  return base.replace(/\/+$/, '') || undefined;
}

/** Chemin de la route dans l'application (préfixe retiré), pour le préchargement avant hydratation. */
export function appPath(pathname: string, base: string): string {
  const prefixe = routerBasename(base);
  return prefixe && pathname.startsWith(prefixe) ? pathname.slice(prefixe.length) || '/' : pathname;
}

/** Service worker : script et portée confinés au préfixe — jamais la racine du domaine en sous-chemin. */
export function serviceWorkerTarget(base: string): { url: string; scope: string } {
  return { url: `${base}sw.js`, scope: base };
}
