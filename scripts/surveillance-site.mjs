/**
 * Surveillance quotidienne hébergée (GitHub Actions, .github/workflows/surveillance.yml).
 * Aucune donnée client, aucun secret : uniquement des requêtes publiques.
 *
 * Échec (= alerte GitHub au propriétaire) SEULEMENT si une action est requise :
 * site indisponible, lien de paiement inattendu, indexation bloquée.
 * L'état du moteur IA est rapporté sans jamais faire échouer le contrôle.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { verdictVersion } from './surveillance-version.mjs';

const SITE = 'https://www.clair-dossier.com';
const SUPABASE = 'https://buzgokfmxpmyceppvjpp.supabase.co';
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emdva2ZteHBteWNlcHB2anBwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1NDk5NjksImV4cCI6MjA5NzEyNTk2OX0.MBRiuEYKl-b4_dNYpWKjWRm8qaFAXfwHjyAvf3Kzn2U';
const ROUTES = ['/', '/tarifs/', '/fonctionnalites/', '/securite/', '/etat-du-produit/', '/contact/', '/cgv/', '/politique-confidentialite/', '/mentions-legales/', '/sitemap.xml', '/robots.txt', '/llms.txt'];

const lignes = [];
let echecs = 0;
const ok = (m) => lignes.push(`- ✅ ${m}`);
const info = (m) => lignes.push(`- ℹ️ ${m}`);
const ko = (m) => {
  lignes.push(`- ❌ ${m}`);
  echecs++;
};
const get = (url, init) => fetch(url, { redirect: 'follow', ...init }).catch(() => null);

// 1. Disponibilité
for (const r of ROUTES) {
  const res = await get(SITE + r);
  if (!res || res.status !== 200) ko(`${r} → ${res ? res.status : 'injoignable'}`);
}
if (!echecs) ok(`${ROUTES.length} routes publiques en HTTP 200`);
// Routes de l'application : coquille noindex servie en 200 ; une URL inconnue reste un vrai 404.
const avant = echecs;
for (const r of ['/connexion/', '/inscription/', '/compte/', '/dossier/nouveau/']) {
  const res = await get(SITE + r);
  const html = res?.status === 200 ? await res.text() : '';
  if (!res || res.status !== 200) ko(`${r} → ${res ? res.status : 'injoignable'} (route d'application attendue en 200)`);
  else if (!/name="robots" content="noindex/.test(html)) ko(`${r} servie sans noindex (espace privé indexable)`);
}
const inconnue = await get(`${SITE}/page-inexistante-${Date.now()}`);
if (inconnue?.status !== 404) ko(`URL inconnue → ${inconnue ? inconnue.status : 'injoignable'} (404 attendu)`);
if (echecs === avant) ok('routes d’application en 200 + noindex, URL inconnue en 404');

// Dernier déploiement de production : un échec = site figé sur une ancienne version.
if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) {
  const runs = await get(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/deploy.yml/runs?branch=main&per_page=1`, {
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  }).then((r) => r?.json()).catch(() => null);
  const dernier = runs?.workflow_runs?.[0];
  if (!dernier) info('dernier déploiement : non lisible');
  else if (dernier.status === 'completed' && dernier.conclusion !== 'success') ko(`dernier déploiement en échec (${dernier.head_sha.slice(0, 7)}) : ${dernier.html_url}`);
  else ok(`dernier déploiement ${dernier.conclusion ?? dernier.status} (${dernier.head_sha.slice(0, 7)})`);
}
const version = await get(`${SITE}/version.json?t=${Date.now()}`).then((r) => r?.json()).catch(() => null);
if (version?.commit) {
  const attendu = process.env.GITHUB_SHA;
  ok(`version servie ${version.commit.slice(0, 7)} (construite le ${version.builtAt}, hébergeur ${version.hebergeur ?? 'non indiqué'})`);
  // Vercel est déployé à la main, parfois depuis une branche de livraison : voir surveillance-version.mjs.
  if (attendu && process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) {
    const lire = (chemin) => get(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${chemin}`, { headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } });
    const mainDate = await lire(`commits/${attendu}`).then((r) => r?.json()).then((c) => c?.commit?.committer?.date).catch(() => null);
    const res = await lire(`compare/${encodeURIComponent(version.commit)}...${attendu}`);
    const verdict = verdictVersion({
      servie: version.commit,
      main: attendu,
      retard: mainDate ? (Date.now() - Date.parse(mainDate)) / 3_600_000 : 0,
      statut: res?.status ?? 0,
      compare: await res?.json().catch(() => null),
    });
    ({ ok, info, ko })[verdict.niveau](verdict.message);
  }
}

// 2. Paiements gelés : aucun lien de paiement inattendu sur le site public
const gel = JSON.parse(readFileSync(new URL('../tests/paiements-geles.json', import.meta.url), 'utf8'));
const autorises = new Set(gel.liensStripe);
const vus = new Set();
for (const r of ['/', '/tarifs/']) {
  const html = await get(SITE + r).then((x) => x?.text()).catch(() => '');
  for (const l of html?.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g) ?? []) vus.add(l);
}
const inattendus = [...vus].filter((l) => !autorises.has(l));
if (inattendus.length) ko(`lien(s) de paiement absent(s) de la référence gelée : ${inattendus.join(', ')}`);
else ok(`liens de paiement servis conformes à la référence gelée (${vus.size} vus)`);

// 3. Indexation
const robots = await get(`${SITE}/robots.txt`).then((r) => r?.text()).catch(() => '');
if (/^Disallow:\s*\/\s*$/m.test(robots ?? '')) ko('robots.txt bloque tout le site');
else ok('robots.txt sans blocage global');
if (!/^Sitemap:\s*https:\/\/www\.clair-dossier\.com\/sitemap\.xml/m.test(robots ?? '')) ko('robots.txt sans ligne Sitemap vers www');
const plan = (await get(`${SITE}/sitemap.xml`).then((r) => r?.text()).catch(() => '')) ?? '';
const prives = plan.match(/<loc>[^<]*\/(compte|dossier|admin|connexion|inscription|investisseurs)[/<][^<]*<\/loc>/g) ?? [];
if (prives.length) ko(`sitemap : ${prives.length} URL privée(s) exposée(s), ex. ${prives[0]}`);
else ok(`sitemap sans URL privée (${(plan.match(/<loc>/g) ?? []).length} URL)`);
const canonique = async (url) => (await get(url).then((r) => r?.text()).catch(() => ''))?.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
const c1 = await canonique(`${SITE}/`);
if (c1 !== `${SITE}/`) ko(`canonical de l’accueil : ${c1 ?? 'absente'} (attendu ${SITE}/)`);
else ok('canonical de l’accueil vers www');
// Domaine technique Vercel : servi, mais canonique vers www (aucun doublon indexable).
const c2 = await canonique('https://projet-clair-dossier.vercel.app/tarifs/');
if (c2 && c2 !== `${SITE}/tarifs/`) ko(`domaine technique Vercel : canonical ${c2} (attendu ${SITE}/tarifs/)`);
else ok(`domaine technique Vercel ${c2 ? 'canonique vers www' : 'non servi'}`);
const apex = await fetch('https://clair-dossier.com/', { redirect: 'manual' }).catch(() => null);
const cible = apex?.headers.get('location') ?? '';
if (!apex || ![301, 308].includes(apex.status) || !cible.startsWith(`${SITE}/`)) ko(`domaine racine : ${apex ? `${apex.status} → ${cible || '—'}` : 'injoignable'} (redirection permanente vers www attendue)`);
else ok(`domaine racine → www (${apex.status})`);

// 4. Moteur IA (rapport seulement)
const table = await get(`${SUPABASE}/rest/v1/ai_jobs?select=id&limit=0`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
const worker = await get(`${SUPABASE}/functions/v1/ai-worker`, { method: 'OPTIONS' });
const installe = table && table.status !== 404;
const deploye = worker && worker.status !== 404;
info(`moteur IA : migrations ${installe ? 'présentes' : 'absentes'}, ai-worker ${deploye ? 'déployé' : 'non déployé'} — ${installe && deploye ? 'infrastructure en place (état détaillé : console admin « IA privée »)' : 'inactif, aucun dossier traité'}`);
const deployYml = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const panneau = deployYml.includes("VITE_AI_ENGINE: '1'") ? 'ACTIVÉ dans le build' : deployYml.includes('vars.VITE_AI_ENGINE') ? 'piloté par la variable de dépôt VITE_AI_ENGINE (et, côté clients, par l’interrupteur serveur ai_auto_gate)' : 'désactivé (VITE_AI_ENGINE absent)';
info(`panneau IA client : ${panneau}`);

const rapport = `## Surveillance ClairDossier — ${new Date().toISOString().slice(0, 10)}\n\n${lignes.join('\n')}\n\n${echecs ? `**${echecs} problème(s) à traiter.**` : 'Aucune action requise.'}\n`;
console.log(rapport);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, rapport);
process.exit(echecs ? 1 : 0);
