/**
 * Politique de sécurité du contenu (CSP) posée en balise <meta> AU BUILD seulement :
 * GitHub Pages ne permet aucun en-tête HTTP, et le serveur de développement de Vite
 * injecte des scripts en ligne qu'une politique stricte bloquerait.
 *
 * - vite.config.ts (plugin cspMeta, commande build) l'écrit dans dist/index.html, dont
 *   dérivent 404.html, spa-shell.html, les coquilles d'application et les pages prérendues ;
 *   le lien court /v (gabarit à part) reçoit la sienne par le même constructeur.
 * - scripts/prerender.ts vérifie chaque page écrite avec cspCovers().
 *
 * Aucun script tiers n'est autorisé. Chaque script en ligne exécutable réellement présent
 * est autorisé par son empreinte sha256, calculée ici (jamais recopiée à la main).
 * Une balise <meta> ne peut pas porter frame-ancestors, report-uri ni sandbox : la
 * protection contre l'encadrement du site reste donc hors de portée sur GitHub Pages.
 */
import { createHash } from 'node:crypto';

type Env = Record<string, string | undefined>;

export const SUPABASE_DEFAUT = 'https://buzgokfmxpmyceppvjpp.supabase.co';
const PLAUSIBLE_DEFAUT = 'https://plausible.io';

function origine(valeur: string | undefined, defaut: string): string {
  try {
    const u = new URL(valeur || defaut);
    return /^https?:$/.test(u.protocol) ? u.origin : defaut;
  } catch {
    return defaut;
  }
}

/** Contenu des scripts en ligne EXÉCUTABLES (sans src ; les blocs de données comme application/ld+json sont ignorés). */
export function inlineScripts(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const [, attrs, code] = m;
    if (/\bsrc\s*=/i.test(attrs) || code.trim() === '') continue;
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1];
    if (type && !/^(module|(text|application)\/(java|ecma)script)$/i.test(type)) continue;
    out.push(code);
  }
  return out;
}

export const scriptHash = (code: string): string => `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'`;

/** Directives, dans l'ordre d'écriture. */
export function cspDirectives(html: string, env: Env = process.env): Record<string, string[]> {
  const supabase = origine(env.VITE_SUPABASE_URL, SUPABASE_DEFAUT);
  const tempsReel = supabase.replace(/^http/, 'ws');
  const plausible = origine(env.VITE_PLAUSIBLE_HOST, PLAUSIBLE_DEFAUT);
  // Recette (Vercel) : le dépôt direct passe par le client @vercel/blob (src/recette/DossierPage.tsx).
  const recette = env.VITE_RECETTE === '1' ? ['https://vercel.com', 'https://*.blob.vercel-storage.com'] : [];
  const fichiers = ["'self'", 'blob:', supabase];
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...new Set(inlineScripts(html).map(scriptHash))],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', supabase],
    'font-src': ["'self'", 'data:'],
    'connect-src': ["'self'", supabase, tempsReel, plausible, ...recette],
    'frame-src': fichiers,
    'media-src': fichiers,
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
}

export function buildCsp(html: string, env: Env = process.env): string {
  return Object.entries(cspDirectives(html, env))
    .map(([nom, sources]) => `${nom} ${sources.join(' ')}`)
    .join('; ');
}

const META = /[ \t]*<meta http-equiv="Content-Security-Policy" content="([^"]*)"\s*\/?>\n?/i;
const CHARSET = /<meta charset="[^"]*"\s*\/?>\n?/i;

/**
 * Pose (ou remplace) la balise CSP juste après <meta charset> : une politique en <meta>
 * ne s'applique qu'à ce qui la suit, elle doit donc précéder tout script.
 */
export function withCsp(html: string, env: Env = process.env): string {
  const sans = html.replace(META, '');
  if (!CHARSET.test(sans)) throw new Error('csp : <meta charset> introuvable — la politique ne peut pas être posée en tête de page.');
  return sans.replace(CHARSET, (charset) => `${charset.trimEnd()}\n    <meta http-equiv="Content-Security-Policy" content="${buildCsp(sans, env)}" />\n`);
}

/** Vrai si la page porte une politique qui précède et autorise chacun de ses scripts en ligne. */
export function cspCovers(html: string): boolean {
  const m = META.exec(html);
  if (!m) return false;
  const premier = html.search(/<script\b/i);
  if (premier !== -1 && premier < m.index) return false;
  return inlineScripts(html).every((code) => m[1].includes(scriptHash(code)));
}
