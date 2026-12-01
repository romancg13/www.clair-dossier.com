// Recette hébergée privée — fonctions pures partagées par installer.mjs, inviter.mjs et build.mjs
// (testées dans tests/essai-installation.test.ts, sans réseau). Aucune valeur secrète n'est journalisée.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Projets à ne JAMAIS toucher : production ClairDossier et second projet du propriétaire. */
export const REFS_INTERDITES = ['buzgokfmxpmyceppvjpp', 'fqgorejfxfjavyejbaqh'];
export const HOTE_PROD = 'buzgokfmxpmyceppvjpp.supabase.co';

/** Identifiant de projet Supabase de recette : 20 lettres minuscules, jamais un projet interdit. */
export function verifierRef(ref) {
  const r = String(ref ?? '').trim();
  if (REFS_INTERDITES.includes(r)) throw new Error(`REFUS : ${r} est un projet de PRODUCTION — la recette exige un projet distinct.`);
  if (!/^[a-z]{20}$/.test(r)) throw new Error('Identifiant de projet de recette invalide (20 lettres minuscules attendues).');
  return r;
}

/** Adresse du site de recette : https, origine seule, jamais le domaine de production. */
export function verifierSite(site) {
  let u;
  try {
    u = new URL(String(site ?? ''));
  } catch {
    throw new Error('Adresse du site de recette invalide (ex. https://clairdossier-essai.vercel.app).');
  }
  if (u.protocol !== 'https:') throw new Error('Le site de recette doit être servi en https.');
  if (/(^|\.)clair-dossier\.com$/i.test(u.hostname)) throw new Error('REFUS : le site de recette ne peut pas être le domaine de production.');
  return u.origin;
}

/** Version et nom d'une migration (convention du CLI Supabase : <version>_<nom>.sql). */
export function versionMigration(file) {
  const m = /^(\d{14})_(.+)\.sql$/.exec(file);
  if (!m) throw new Error(`Nom de migration inattendu : ${file}`);
  return { version: m[1], name: m[2] };
}

/** Migrations du dépôt dans l'ordre, sans les copies parasites (« nom 2.sql »). */
export function migrationsDuDepot(dir) {
  return readdirSync(dir).filter((f) => f.endsWith('.sql') && !/ \d+\.sql$/.test(f)).sort();
}

/** Fonctions appelées sans session Supabase (webhook, pg_cron, lien d'essai) : la fonction vérifie elle-même. */
export const SANS_JWT = ['email-inbound', 'stripe-reconcile', 'push-send', 'essai-acces'];
/** Jamais déployée en recette : aucun paiement, aucune clé Stripe. */
export const EXCLUES = ['stripe-webhook'];

/** Fonctions à déployer (dossiers de supabase/functions, hors _shared et exclusions), dans l'ordre alphabétique. */
export function planFonctions(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !EXCLUES.includes(d.name))
    .map((d) => d.name)
    .sort()
    .map((slug) => ({ slug, sansJwt: SANS_JWT.includes(slug) }));
}

/**
 * Copie de déploiement d'une fonction, adaptée à la recette SANS toucher au dépôt :
 * le site de recette est ajouté aux origines autorisées (CORS) et remplace le site de production
 * dans les liens produits (e-mails, redirections). Rend aussi le nombre de remplacements.
 * `precedent` (facultatif) : ancienne origine de recette conservée en CORS lors d'un changement d'hôte.
 */
export function adapterFonction(source, site, precedent = null) {
  let n = 0;
  const origines = [site, ...(precedent && precedent !== site ? [precedent] : [])].map((o) => JSON.stringify(o)).join(', ');
  const out = source
    .replace(/(ALLOWED_ORIGINS\s*=\s*new Set\(\[)/g, (m) => (n++, `${m}${origines}, `))
    .replace(/(const SITE\s*=\s*)'https:\/\/www\.clair-dossier\.com'/g, (_m, p) => (n++, `${p}${JSON.stringify(site)}`));
  return { source: out, remplacements: n };
}

/** neutraliser.sql avec l'hôte et la clé publique de la recette. */
export function neutraliserSql(gabarit, { ref, anon }) {
  verifierRef(ref);
  if (typeof anon !== 'string' || anon.length < 100 || /['\\]/.test(anon)) throw new Error('Clé publique (anon) de la recette invalide.');
  return gabarit.replaceAll('__HOTE_RECETTE__', `${ref}.supabase.co`).replaceAll('__ANON_RECETTE__', anon);
}

/** Budgets serrés de la recette, en centimes (même unité que le registre du moteur). */
export const BUDGETS = { AI_BUDGET_CENTS_GLOBAL_MONTH: '1500', AI_BUDGET_CENTS_PER_USER_MONTH: '500' };
const MODELES = ['AI_MODEL_EXTRACT', 'AI_MODEL_EXTRACT_FAST', 'AI_MODEL_CONSOLIDATE'];
/** Modèles de la production (sinon le worker prend Opus par défaut : plus lent, ≈ 3× plus cher). */
export const MODELES_DEFAUT = { AI_MODEL_EXTRACT: 'claude-sonnet-5-5', AI_MODEL_CONSOLIDATE: 'claude-sonnet-5-5' };

/**
 * Secrets des fonctions de recette. ANTHROPIC_API_KEY est lue dans l'environnement (jamais affichée) ;
 * AI_WORKER_TOKEN vient du coffre ; aucune clé Stripe, jamais. Rend [{ name, value }].
 */
export function secretsRecette(env, { workerToken, site }) {
  const fournisseur = env.MAX_PROVIDER ?? 'anthropic';
  if (!['anthropic', 'souverain', 'regles'].includes(fournisseur)) throw new Error('MAX_PROVIDER invalide (anthropic | souverain | regles).');
  const cle = env.ANTHROPIC_API_KEY ?? '';
  // Souverain / règles : aucune clé d'API propriétaire n'est posée (indépendance prouvée en recette).
  if (fournisseur === 'anthropic' && !cle.startsWith('sk-ant-')) throw new Error('ANTHROPIC_API_KEY absente ou mal formée dans l’environnement (clé de RECETTE attendue).');
  if (!/^[0-9a-f]{64}$/.test(workerToken ?? '')) throw new Error('Jeton du worker introuvable dans le coffre.');
  const liste = [
    ...(fournisseur === 'anthropic' ? [{ name: 'ANTHROPIC_API_KEY', value: cle }] : []),
    { name: 'MAX_PROVIDER', value: fournisseur },
    ...(fournisseur === 'souverain' && env.MAX_INFERENCE_URL ? [{ name: 'MAX_INFERENCE_URL', value: env.MAX_INFERENCE_URL }, { name: 'MAX_INFERENCE_TOKEN', value: env.MAX_INFERENCE_TOKEN ?? '' }] : []),
    { name: 'AI_WORKER_TOKEN', value: workerToken },
    { name: 'ESSAI_SITE_URL', value: verifierSite(site) },
    ...Object.entries(BUDGETS).map(([name, value]) => ({ name, value })),
    ...MODELES.filter((m) => env[m] || MODELES_DEFAUT[m]).map((name) => ({ name, value: env[name] || MODELES_DEFAUT[name] })),
  ];
  if (liste.some((s) => /STRIPE/i.test(s.name))) throw new Error('REFUS : aucune clé Stripe en recette.');
  return liste;
}

/** Réglages d'authentification de la recette : inscription libre fermée, site et redirections de la recette. */
export function configAuthRecette(site) {
  const s = verifierSite(site);
  return { disable_signup: true, site_url: s, uri_allow_list: `${s}/**` };
}

/** Lien privé d'un testeur. */
export function lienEssai(site, jeton) {
  if (!/^[0-9a-f]{64}$/.test(jeton ?? '')) throw new Error('Jeton d’invitation invalide.');
  return `${verifierSite(site)}/essai?jeton=${jeton}`;
}

/** Littéral SQL sûr (guillemets simples doublés). */
export const litteral = (v) => `'${String(v).replaceAll("'", "''")}'`;

/** Lecture d'un fichier texte du dépôt (relatif à la racine). */
export const lire = (root, chemin) => readFileSync(join(root, chemin), 'utf8');

/** Configuration Vercel du site de recette : SPA (coquille vierge), aucune indexation, aucun cache du HTML. */
export function vercelJson() {
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    cleanUrls: false,
    trailingSlash: false,
    rewrites: [{ source: '/(.*)', destination: '/spa-shell.html' }],
    headers: [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
      { source: '/(.*).html', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
    ],
  };
}
