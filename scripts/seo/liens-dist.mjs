#!/usr/bin/env node
/**
 * Liens internes et redirections d'un build statique (dist/).
 *
 * Complète scripts/seo/seo_check.py (statuts, robots, sitemap, canoniques,
 * métadonnées, JSON-LD) sur ce qu'il ne regarde pas :
 *   - chaque lien interne mène à un fichier du build, sans redirection :
 *     barre finale sur les pages publiques, aucune ancienne adresse, aucune
 *     page de recette (/demo), ancre présente dans le HTML pré-rendu ;
 *   - chaque redirection déclarée (deploy/vercel-production/vercel.json) est
 *     permanente, directe (pas de chaîne), mène à une page du build, ne masque
 *     aucune page et s'accorde avec la page de repli écrite par le pré-rendu ;
 *   - le sitemap ne liste que des adresses finales.
 *
 * Lecture seule de fichiers locaux : aucune requête réseau, rien n'est écrit
 * hors du rapport demandé par --json.
 *
 * Usage : node scripts/seo/liens-dist.mjs <dist> [--json <fichier>] [--vercel <vercel.json>]
 * Code de sortie : 0 sans erreur, 1 avec au moins une erreur, 2 = usage.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE = 'https://www.clair-dossier.com';

/** Espaces privés et écrans d'authentification : mêmes préfixes que src/lib/seo.tsx (PRIVATE_PATH_PREFIXES). */
const PREFIXES_PRIVES = ['/compte', '/dossier', '/admin', '/corbeille', '/connexion', '/inscription'];

const DOCUMENTS_LEGAUX = ['mentions-legales', 'cgv', 'politique-confidentialite', 'cookies'];

/**
 * Liens sans barre finale tolérés À LA CHAÎNE ET À LA PAGE PRÈS : ils viennent
 * des fichiers de tarifs gelés (tests/paiements-geles.test.ts) et de la page des
 * documents légaux, non modifiables sans décision écrite du propriétaire. Même liste que FICHIERS_GELES de
 * tests/liens-internes.test.ts. Le jour où un fichier est dégelé et corrigé,
 * retirer sa ligne ici (le contrôle le signale par une alerte).
 */
const TOLERES_FICHIERS_GELES = [
  { page: 'index.html', lien: '/tarifs', source: 'src/components/landing/PricingCinematic.tsx (ou sections/PricingPreview.tsx)' },
  { page: 'tarifs/index.html', lien: '/contact', source: 'src/pages/Pricing.tsx' },
  { page: 'tarifs/index.html', lien: '/contact?topic=commercial', source: 'src/pages/Pricing.tsx' },
  { page: 'tarifs/index.html', lien: '/contact?plan=sur-mesure', source: 'src/data/pricing.ts' },
  // « Documents associés » : chaque document légal renvoie vers les trois autres.
  ...DOCUMENTS_LEGAUX.flatMap((page) =>
    DOCUMENTS_LEGAUX.filter((autre) => autre !== page).map((autre) => ({
      page: `${page}/index.html`,
      lien: `/${autre}`,
      source: 'src/pages/LegalPage.tsx',
    })),
  ),
];

const VERCEL_PAR_DEFAUT = fileURLToPath(new URL('../../deploy/vercel-production/vercel.json', import.meta.url));

function* fichiersHtml(dossier) {
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) yield* fichiersHtml(chemin);
    else if (nom.endsWith('.html')) yield chemin;
  }
}

const decoder = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const estPrive = (chemin) => {
  const net = chemin.replace(/\/+$/, '') || '/';
  return PREFIXES_PRIVES.some((p) => net === p || net.startsWith(`${p}/`));
};
const estFichier = (chemin) => /\.[a-z0-9]+$/i.test(chemin);
/** Page qui redirige par le navigateur (meta refresh). */
const estRepli = (html) => /<meta http-equiv="refresh"/i.test(html);
/** Page de repli d'une ANCIENNE ADRESSE : redirection immédiate + canonique vers la nouvelle (scripts/prerender.ts). */
const estRepliAncienneAdresse = (html) => estRepli(html) && /<link rel="canonical"/i.test(html);
const estNoindex = (html) => /<meta name="robots" content="[^"]*noindex/i.test(html);

/**
 * Contrôle un build. Rend { compteurs, toleres, problemes } ; chaque problème
 * porte une gravité (« erreur » ou « alerte »), un code, la page et un détail.
 */
export function controlerLiens(dist, { vercel = VERCEL_PAR_DEFAUT, toleres = TOLERES_FICHIERS_GELES } = {}) {
  const problemes = [];
  const signaler = (gravite, code, page, detail) => problemes.push({ gravite, code, page, detail });
  const pages = new Map(); // chemin relatif (séparateur /) → HTML
  for (const fichier of fichiersHtml(dist)) pages.set(relative(dist, fichier).split(sep).join('/'), readFileSync(fichier, 'utf8'));
  const ids = new Map();
  const idsDe = (rel) => {
    if (!ids.has(rel)) ids.set(rel, new Set([...pages.get(rel).matchAll(/\sid="([^"]+)"/g)].map((m) => decoder(m[1]))));
    return ids.get(rel);
  };
  /** Fichier du build visé par un chemin du site : { rel, html } ou null. */
  const cible = (chemin) => {
    let propre;
    try {
      propre = decodeURIComponent(chemin).replace(/^\/+/, '');
    } catch {
      return null;
    }
    const rel = propre === '' ? 'index.html' : estFichier(propre) ? propre : `${propre.replace(/\/+$/, '')}/index.html`;
    if (rel.split('/').includes('..')) return null;
    if (pages.has(rel)) return { rel, html: pages.get(rel) };
    return existsSync(join(dist, rel)) && statSync(join(dist, rel)).isFile() ? { rel, html: null } : null;
  };

  // ── 1. Liens internes ────────────────────────────────────────────────
  // liens_internes : toutes les occurrences ; liens_distincts : une fois par page et par adresse (ceux qui sont contrôlés).
  const compteurs = { pages_html: pages.size, liens_internes: 0, liens_distincts: 0, liens_prives_non_controles: 0, sans_barre_toleres: 0, ancres_controlees: 0 };
  const toleresVus = new Set();
  for (const [page, html] of pages) {
    const vus = new Set();
    for (const m of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
      let lien = decoder(m[1]);
      if (lien.startsWith(`${SITE}/`) || lien === SITE) lien = lien.slice(SITE.length) || '/';
      if (lien.startsWith('#')) {
        // Ancre de la page elle-même.
        const ancre = lien.slice(1);
        if (ancre && !vus.has(lien)) {
          compteurs.ancres_controlees += 1;
          if (!idsDe(page).has(decodeURIComponent(ancre))) signaler('erreur', 'ANCRE_ABSENTE', page, `${lien} : aucun élément ne porte cet identifiant dans le HTML pré-rendu`);
        }
        vus.add(lien);
        continue;
      }
      if (!lien.startsWith('/') || lien.startsWith('//')) continue; // hors site, mailto:, tel:
      compteurs.liens_internes += 1;
      if (vus.has(lien)) continue;
      vus.add(lien);
      compteurs.liens_distincts += 1;
      const coupe = lien.search(/[?#]/);
      const chemin = coupe === -1 ? lien : lien.slice(0, coupe);
      const ancre = lien.includes('#') ? lien.slice(lien.indexOf('#') + 1) : '';
      if (chemin === '/demo' || chemin.startsWith('/demo/')) {
        signaler('erreur', 'LIEN_VERS_DEMO', page, `${lien} : la démonstration de recette n'existe pas en production`);
        continue;
      }
      if (estPrive(chemin)) {
        compteurs.liens_prives_non_controles += 1; // routes de l'application, servies par une coquille
        continue;
      }
      if (chemin !== '/' && !chemin.endsWith('/') && !estFichier(chemin)) {
        const tolere = toleres.find((t) => t.page === page && t.lien === lien);
        if (tolere) {
          compteurs.sans_barre_toleres += 1;
          toleresVus.add(tolere);
        } else {
          signaler('erreur', 'LIEN_SANS_BARRE', page, `${lien} : écrire la barre finale (sinon redirection à chaque clic)`);
        }
      }
      const vise = cible(chemin);
      if (!vise) {
        signaler('erreur', 'LIEN_CASSE', page, `${lien} : aucun fichier correspondant dans le build`);
        continue;
      }
      if (vise.html !== null && estRepli(vise.html)) {
        signaler('erreur', 'LIEN_VERS_REDIRECTION', page, `${lien} : ancienne adresse redirigée, lier l'adresse finale`);
        continue;
      }
      if (ancre && vise.html !== null) {
        compteurs.ancres_controlees += 1;
        if (!idsDe(vise.rel).has(decodeURIComponent(ancre))) signaler('erreur', 'ANCRE_ABSENTE', page, `${lien} : identifiant absent du HTML pré-rendu de la page visée`);
      }
    }
  }
  for (const t of toleres) {
    if (!toleresVus.has(t)) signaler('alerte', 'TOLERANCE_INUTILE', t.page, `${t.lien} n'est plus dans le build : retirer la ligne de TOLERES_FICHIERS_GELES`);
  }

  // ── 2. Sitemap : adresses finales seulement ──────────────────────────
  const sitemap = existsSync(join(dist, 'sitemap.xml')) ? readFileSync(join(dist, 'sitemap.xml'), 'utf8') : '';
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decoder(m[1].trim()));
  if (locs.length === 0) signaler('erreur', 'SITEMAP_VIDE', 'sitemap.xml', 'aucune adresse lue');
  const cheminsSitemap = new Set();
  for (const loc of locs) {
    if (!loc.startsWith(`${SITE}/`)) {
      signaler('erreur', 'SITEMAP_AUTRE_HOTE', 'sitemap.xml', `${loc} : attendu sous ${SITE}/`);
      continue;
    }
    const chemin = loc.slice(SITE.length);
    cheminsSitemap.add(chemin);
    if (!chemin.endsWith('/')) signaler('erreur', 'SITEMAP_SANS_BARRE', 'sitemap.xml', `${loc} : adresse sans barre finale`);
    const vise = cible(chemin);
    if (!vise) signaler('erreur', 'SITEMAP_SANS_FICHIER', 'sitemap.xml', `${loc} : aucun fichier dans le build`);
    else if (vise.html !== null && estRepli(vise.html)) signaler('erreur', 'SITEMAP_REDIRECTION', 'sitemap.xml', `${loc} : page de redirection`);
  }
  compteurs.sitemap_urls = locs.length;

  // ── 3. Redirections déclarées pour l'hébergeur ───────────────────────
  compteurs.redirections = 0;
  compteurs.redirections_hote = 0;
  const replis = [...pages].filter(([, html]) => estRepliAncienneAdresse(html)).map(([rel]) => rel);
  compteurs.pages_de_repli = replis.length;
  // Autres pages à redirection immédiate : liens courts de campagne (src/shortlink/), tenus hors index.
  const liensCourts = [...pages].filter(([, html]) => estRepli(html) && !estRepliAncienneAdresse(html));
  compteurs.liens_courts = liensCourts.length;
  for (const [rel, html] of liensCourts) {
    if (!estNoindex(html)) signaler('alerte', 'REDIRECTION_SANS_NOINDEX', rel, 'page à redirection immédiate sans canonique ni noindex');
  }
  if (!existsSync(vercel)) {
    signaler('alerte', 'REDIRECTIONS_NON_LUES', vercel, 'fichier de configuration absent : redirections non contrôlées');
  } else {
    const conf = JSON.parse(readFileSync(vercel, 'utf8'));
    if (conf.trailingSlash !== true) signaler('erreur', 'BARRE_FINALE_NON_IMPOSEE', 'vercel.json', 'trailingSlash doit valoir true (canoniques en « / »)');
    const regles = conf.redirects ?? [];
    const sources = new Set(regles.filter((r) => !r.has).map((r) => r.source));
    for (const r of regles) {
      const nom = `${r.source} → ${r.destination}`;
      if (![301, 308].includes(r.statusCode) && r.permanent !== true) signaler('erreur', 'REDIRECTION_NON_PERMANENTE', 'vercel.json', `${nom} : code ${r.statusCode ?? 'absent'}`);
      if (r.has) {
        compteurs.redirections_hote += 1;
        if (!String(r.destination).startsWith(`${SITE}/`)) signaler('erreur', 'REDIRECTION_HOTE', 'vercel.json', `${nom} : la règle d'hôte doit mener à ${SITE}/`);
        continue;
      }
      compteurs.redirections += 1;
      const dest = String(r.destination);
      if (!dest.startsWith('/')) {
        signaler('erreur', 'REDIRECTION_CIBLE_EXTERNE', 'vercel.json', `${nom} : cible hors du site`);
        continue;
      }
      if (sources.has(dest)) signaler('erreur', 'REDIRECTION_EN_CHAINE', 'vercel.json', `${nom} : la cible est elle-même redirigée`);
      if (!estFichier(dest) && !dest.endsWith('/')) signaler('erreur', 'REDIRECTION_CIBLE_SANS_BARRE', 'vercel.json', `${nom} : la cible subirait une seconde redirection`);
      const vise = cible(dest);
      if (!vise) signaler('erreur', 'REDIRECTION_CIBLE_ABSENTE', 'vercel.json', `${nom} : aucun fichier correspondant dans le build`);
      else if (vise.html !== null && estRepli(vise.html)) signaler('erreur', 'REDIRECTION_EN_CHAINE', 'vercel.json', `${nom} : la cible est une page de redirection`);
      if (cheminsSitemap.has(r.source)) signaler('erreur', 'REDIRECTION_DANS_SITEMAP', 'vercel.json', `${r.source} : adresse redirigée listée dans le sitemap`);
      // Page de repli du pré-rendu (hébergeur de secours) : même cible que la règle.
      const origine = estFichier(r.source) ? null : cible(r.source);
      if (origine && origine.html !== null) {
        const repli = /<meta http-equiv="refresh" content="0; url=([^"]+)"/i.exec(origine.html)?.[1];
        const canonique = /<link rel="canonical" href="([^"]+)"/i.exec(origine.html)?.[1];
        if (!repli) signaler('erreur', 'REDIRECTION_MASQUE_UNE_PAGE', 'vercel.json', `${r.source} : une vraie page du build porte cette adresse`);
        else if (decoder(repli) !== dest || canonique !== `${SITE}${dest}`) signaler('erreur', 'REDIRECTION_INCOHERENTE', 'vercel.json', `${nom} : la page de repli du build mène à ${repli} (canonique ${canonique ?? 'absente'})`);
      }
    }
    for (const rel of replis) {
      const adresse = `/${rel.replace(/index\.html$/, '')}`;
      if (!sources.has(adresse)) signaler('erreur', 'REPLI_SANS_REGLE', rel, `${adresse} : page de redirection du build sans règle 301 dans vercel.json (l'hébergeur la servirait en 200)`);
    }
  }

  compteurs.erreurs = problemes.filter((p) => p.gravite === 'erreur').length;
  compteurs.alertes = problemes.filter((p) => p.gravite === 'alerte').length;
  const ordre = (p) => `${p.gravite === 'erreur' ? 0 : 1}|${p.code}|${p.page}|${p.detail}`;
  problemes.sort((a, b) => ordre(a).localeCompare(ordre(b)));
  return { outil: 'liens-dist', site: SITE, compteurs, toleres: [...toleresVus], problemes };
}

/** Résumé d'une ligne, pour la console et le bilan. */
export function resumerLiens(r) {
  const c = r.compteurs;
  return (
    `${c.pages_html} pages HTML, ${c.liens_internes} liens internes (${c.liens_distincts} distincts par page), ${c.ancres_controlees} ancres, ` +
    `${c.redirections} redirections d'adresse et ${c.redirections_hote} d'hôte, ${c.pages_de_repli} pages de repli, ` +
    `${c.sitemap_urls} adresses au sitemap : ` +
    `${c.erreurs} erreur(s), ${c.alertes} alerte(s) ; ${c.sans_barre_toleres} lien(s) sans barre toléré(s) (tarifs gelés, documents légaux), ` +
    `${c.liens_prives_non_controles} lien(s) vers l'espace privé non contrôlé(s).`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const option = (nom) => (args.includes(nom) ? args[args.indexOf(nom) + 1] : undefined);
  const dist = args[0] && !args[0].startsWith('--') ? args[0] : undefined;
  if (!dist || !existsSync(dist)) {
    console.error('usage : node scripts/seo/liens-dist.mjs <dist> [--json <fichier>] [--vercel <vercel.json>]');
    process.exit(2);
  }
  const rapport = controlerLiens(dist, { vercel: option('--vercel') ?? VERCEL_PAR_DEFAUT });
  if (option('--json')) writeFileSync(option('--json'), `${JSON.stringify(rapport, null, 1)}\n`);
  console.log(`liens et redirections : ${resumerLiens(rapport)}`);
  for (const p of rapport.problemes) console.log(`  ${p.gravite.toUpperCase()} ${p.code} ${p.page} — ${p.detail}`);
  process.exit(rapport.compteurs.erreurs > 0 ? 1 : 0);
}
