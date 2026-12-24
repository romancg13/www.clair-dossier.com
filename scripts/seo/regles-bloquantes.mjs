/**
 * Règles du contrôle SEO local qui dépassent le script commun (seo_check.py) :
 * ce dernier signale certains défauts en simple alerte, et ne regarde que les
 * pages publiques. Ici, sur ce site :
 *   - certains codes d'alerte bloquent la commande (canonique, titre, H1, description) ;
 *   - les écrans privés et les coquilles du build doivent partir en `noindex`.
 *
 * Tout se lit dans le dossier de build : aucune requête réseau.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Codes que seo_check.py classe en « alerte » et que ce site traite en « erreur ». */
export const CODES_BLOQUANTS = [
  'SITEMAP_CANONICAL_DIFFERENTE',
  'CANONICAL_ABSENTE',
  'TITRE_DOUBLON',
  'H1_NOMBRE',
  'DESCRIPTION_ABSENTE',
];

/** Coquilles sans contenu public : jamais indexables (src/lib/seo.tsx, PRIVATE_PATH_PREFIXES ; scripts/prerender.ts). */
export const PAGES_NOINDEX = [
  '404.html',
  'spa-shell.html',
  'admin/index.html',
  'compte/index.html',
  'connexion/index.html',
  'dossier/nouveau/index.html',
  'inscription/index.html',
];

/** Rend les problèmes de seo_check.py avec les codes ci-dessus relevés en « erreur ». */
export function releverGravite(problemes) {
  return problemes.map((p) =>
    p.gravite === 'alerte' && CODES_BLOQUANTS.includes(p.code) ? { ...p, gravite: 'erreur' } : p,
  );
}

/** Une erreur par coquille absente du build ou servie sans `noindex`. */
export function controlerNoindex(dist, pages = PAGES_NOINDEX) {
  const problemes = [];
  for (const rel of pages) {
    const url = `/${rel.replace(/index\.html$/, '')}`;
    const fichier = join(dist, rel);
    if (!existsSync(fichier)) {
      problemes.push({ gravite: 'erreur', code: 'COQUILLE_ABSENTE', url, detail: `${rel} absent du build` });
      continue;
    }
    const balises = [...readFileSync(fichier, 'utf8').matchAll(/<meta\b[^>]*\bname="robots"[^>]*>/gi)].map((m) => m[0]);
    if (!balises.some((b) => /content="[^"]*\bnoindex\b/i.test(b)))
      problemes.push({ gravite: 'erreur', code: 'NOINDEX_MANQUANT', url, detail: `${rel} : écran privé ou coquille indexable` });
  }
  return problemes;
}
