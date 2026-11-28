/**
 * Mémoire des vérifications d'administration (rôle super administrateur, capacités du schéma).
 * Module à part, sans dépendance : src/lib/auth.tsx le vide à chaque changement de session sans
 * charger la console d'administration. Un rôle ne survit ainsi jamais à un changement de compte.
 */
let cache: Record<string, Promise<boolean>> = {};

export function probe(key: string, run: () => Promise<boolean>): Promise<boolean> {
  if (!(key in cache)) cache[key] = run().catch(() => false);
  return cache[key];
}

export function resetAdminCache(): void {
  cache = {};
}
