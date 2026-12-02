#!/usr/bin/env node
/**
 * Garde-fous de la sortie de production avant tout envoi vers Vercel.
 * Usage : node deploy/vercel-production/garde-fous.mjs <dossier dist> <commit attendu>
 * Lit seulement (dist/, src/data/pricing.ts) ; n'écrit rien. Code de sortie 1 au premier écart.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const [dist, commit] = process.argv.slice(2);
if (!dist || !commit) {
  console.error('usage : garde-fous.mjs <dist> <commit>');
  process.exit(2);
}
const RACINE = new URL('../../', import.meta.url).pathname;
const DOMAINE = 'www.clair-dossier.com';
const SUPABASE_PROD = 'buzgokfmxpmyceppvjpp';
const SUPABASE_RECETTE = 'vqtqlctjgfjngkqzvtzx';
const STRIPE = /https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g;
const TEXTE = /\.(html|js|mjs|css|json|md|txt|xml|webmanifest)$/;
const ROBOTS = /<meta name="robots" content="([^"]*)"/i;

const ecarts = [];
const ecart = (m) => ecarts.push(m);
const lire = (p) => readFileSync(p, 'utf8');

function* fichiers(dir) {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom);
    if (statSync(p).isDirectory()) yield* fichiers(p);
    else yield p;
  }
}
const tous = [...fichiers(dist)];
const textes = tous.filter((p) => TEXTE.test(p));

// 1. Domaine (CNAME conservé : GitHub Pages reste le secours) et repère de version.
if (!existsSync(join(dist, 'CNAME')) || lire(join(dist, 'CNAME')).trim() !== DOMAINE) ecart(`dist/CNAME absent ou différent de ${DOMAINE}`);
try {
  if (JSON.parse(lire(join(dist, 'version.json'))).commit !== commit) ecart('version.json ne porte pas le commit construit');
} catch {
  ecart('version.json absent ou illisible');
}

// 2. Sortie propre : aucun doublon « fichier 2.ext » laissé par deux builds concurrents.
for (const p of tous) if (/ \d+(\.[^./]+)?$/.test(p)) ecart(`fichier parasite : ${relative(dist, p)}`);

// 3. Indexation : jamais de noindex sur les pages publiques ni de bandeau de prévisualisation.
const conf = JSON.parse(lire(join(dist, 'vercel.json')));
for (const regle of conf.headers ?? [])
  for (const h of regle.headers)
    if (/x-robots-tag/i.test(h.key) && !regle.source.startsWith('/investisseurs/')) ecart(`X-Robots-Tag hors /investisseurs : ${regle.source}`);
if (conf.trailingSlash !== true) ecart('vercel.json : trailingSlash doit valoir true (canoniques en « / »)');
const robots = lire(join(dist, 'robots.txt'));
if (/^Disallow:\s*\/\s*$/m.test(robots)) ecart('robots.txt interdit tout le site');
const locs = [...lire(join(dist, 'sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (locs.length === 0) ecart('sitemap.xml vide');
for (const loc of locs) {
  const u = new URL(loc);
  if (u.host !== DOMAINE) ecart(`sitemap : hôte inattendu ${loc}`);
  const f = join(dist, decodeURIComponent(u.pathname), u.pathname.endsWith('/') ? 'index.html' : '');
  if (!existsSync(f)) {
    ecart(`sitemap : ${u.pathname} sans fichier dans dist`);
    continue;
  }
  if (!f.endsWith('.html')) continue;
  const html = lire(f);
  const meta = ROBOTS.exec(html)?.[1] ?? '';
  if (/noindex/i.test(meta)) ecart(`noindex sur une page du sitemap : ${u.pathname}`);
  const canon = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
  if (canon !== loc) ecart(`canonique ${canon ?? 'absente'} ≠ sitemap ${loc}`);
}
for (const p of textes) if (lire(p).includes('Prévisualisation privée')) ecart(`bandeau de prévisualisation dans ${relative(dist, p)}`);

// 4. Paiements : exactement les liens Stripe de src/data/pricing.ts, aucun autre, aucun manquant.
const attendus = new Set(lire(join(RACINE, 'src/data/pricing.ts')).match(STRIPE) ?? []);
const servis = new Set(textes.flatMap((p) => lire(p).match(STRIPE) ?? []));
if (attendus.size === 0) ecart('aucun lien Stripe lu dans src/data/pricing.ts');
for (const l of servis) if (!attendus.has(l)) ecart(`lien Stripe inconnu de pricing.ts : ${l}`);
for (const l of attendus) if (!servis.has(l)) ecart(`lien Stripe de pricing.ts absent de dist : ${l}`);

// 5. Supabase : la production, jamais la recette.
for (const p of textes) if (lire(p).includes(SUPABASE_RECETTE)) ecart(`URL Supabase de RECETTE dans ${relative(dist, p)}`);
if (!textes.some((p) => p.includes('/assets/') && lire(p).includes(`${SUPABASE_PROD}.supabase.co`))) ecart('URL Supabase de production absente du bundle');

// 6. CSP d'en-tête : jamais plus stricte que la balise <meta> (qui porte les empreintes des scripts en ligne).
for (const regle of conf.headers ?? [])
  for (const h of regle.headers)
    if (/content-security-policy/i.test(h.key))
      for (const d of h.value.split(';').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean))
        if (!['frame-ancestors', 'object-src', 'base-uri'].includes(d)) ecart(`CSP d'en-tête : directive ${d} interdite (casserait les scripts autorisés par empreinte)`);

// 7. PWA : fichiers présents à la racine.
for (const f of ['sw.js', 'manifest.webmanifest', 'pwa.json', 'hors-connexion.html', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'])
  if (!existsSync(join(dist, f))) ecart(`PWA : ${f} absent`);

if (ecarts.length) {
  for (const m of ecarts) console.error(`  ✗ ${m}`);
  console.error(`garde-fous : ${ecarts.length} écart(s) — envoi refusé.`);
  process.exit(1);
}
console.log(`garde-fous : OK — ${locs.length} pages du sitemap indexables, ${servis.size} liens Stripe = pricing.ts, Supabase production, CNAME ${DOMAINE}, commit ${commit.slice(0, 7)}.`);
