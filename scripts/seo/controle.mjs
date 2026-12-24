#!/usr/bin/env node
/**
 * Contrôle SEO local — commande unique : `npm run controle:seo`.
 *
 *   1. build de production (`npm run build`) ;
 *   2. scripts/seo/seo_check.py sur dist/ : statuts, robots.txt, sitemap,
 *      canoniques, titres, descriptions, H1, JSON-LD, liens cassés, orphelines ;
 *      puis scripts/seo/regles-bloquantes.mjs : alertes qui bloquent ici, et
 *      `noindex` exigé sur les écrans privés et les coquilles ;
 *   3. scripts/seo/liens-dist.mjs sur dist/ : barres finales, ancres,
 *      redirections déclarées, adresses finales au sitemap ;
 *   4. bilan dans rapports-seo/ : bilan.json et bilan.md (plus le détail :
 *      controle.json, controle.md, liens.json).
 *
 * Tout se lit dans dist/ : aucune requête réseau, aucun envoi, aucun
 * déploiement. Les deux contrôles s'exécutent même si le premier échoue, pour
 * que le bilan soit complet. Le fichier suivi public/sitemap.xml, que le build
 * régénère, est remis dans l'état où la commande l'a trouvé (le sitemap servi
 * est dist/sitemap.xml).
 *
 * Options :
 *   --sans-build          contrôler le dossier tel quel, sans reconstruire
 *   --dist <dossier>      dossier à contrôler (défaut : dist)
 *   --rapports <dossier>  dossier des rapports (défaut : rapports-seo)
 *
 * Code de sortie : 0 si tout est réussi, 1 sinon, 2 = outil manquant (python3).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, controlerLiens, resumerLiens } from './liens-dist.mjs';
import { controlerNoindex, releverGravite } from './regles-bloquantes.mjs';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const ICI = fileURLToPath(new URL('./', import.meta.url));
const args = process.argv.slice(2);
const option = (nom, defaut) => (args.includes(nom) ? args[args.indexOf(nom) + 1] : defaut);
const sansBuild = args.includes('--sans-build');
const dist = resolve(RACINE, option('--dist', 'dist'));
const rapports = resolve(RACINE, option('--rapports', 'rapports-seo'));
const SITEMAP_SUIVI = join(RACINE, 'public', 'sitemap.xml');

const git = (...a) => {
  const r = spawnSync('git', a, { cwd: RACINE, encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};
const etape = (titre) => console.log(`\n── ${titre}`);

mkdirSync(rapports, { recursive: true });
const bilan = {
  genere_le: new Date().toISOString(),
  site: SITE,
  commit: git('rev-parse', 'HEAD') ?? 'inconnu',
  arbre_de_travail_propre: git('status', '--porcelain') === '',
  dossier: relative(RACINE, dist) || '.',
  etapes: {},
};

// ── 1. Build ────────────────────────────────────────────────────────────
if (sansBuild) {
  bilan.etapes.build = { execute: false, note: 'dossier contrôlé tel quel (--sans-build)' };
} else {
  etape('1/3 Build de production (npm run build)');
  const sitemapAvant = existsSync(SITEMAP_SUIVI) ? readFileSync(SITEMAP_SUIVI) : null;
  const r = spawnSync('npm', ['run', 'build'], { cwd: RACINE, stdio: 'inherit', shell: process.platform === 'win32' });
  if (sitemapAvant && !sitemapAvant.equals(readFileSync(SITEMAP_SUIVI))) {
    writeFileSync(SITEMAP_SUIVI, sitemapAvant);
    console.log('public/sitemap.xml remis dans son état d\'avant le contrôle (le sitemap servi est dist/sitemap.xml).');
  }
  bilan.etapes.build = { execute: true, code: r.status ?? 1 };
}
const buildReussi = bilan.etapes.build.execute === false || bilan.etapes.build.code === 0;

// ── 2. Contrôle des pages ───────────────────────────────────────────────
if (buildReussi && existsSync(dist)) {
  etape('2/3 Pages, robots, sitemap, canoniques, métadonnées, JSON-LD (seo_check.py)');
  const sortieJson = join(rapports, 'controle.json');
  const r = spawnSync(
    'python3',
    [
      join(ICI, 'seo_check.py'),
      '--dir', dist,
      '--site-url', SITE,
      '--expect', 'indexable',
      '--max-pages', '500',
      '--max-links', '5000',
      '--json', sortieJson,
      '--md', join(rapports, 'controle.md'),
    ],
    { cwd: RACINE, encoding: 'utf8' },
  );
  if (r.error) {
    console.error(`python3 introuvable ou inutilisable : ${r.error.message}`);
    bilan.etapes.pages = { code: 2, erreur: 'python3 introuvable (Python 3.9 ou plus requis)' };
  } else {
    process.stdout.write(r.stdout ?? '');
    process.stderr.write(r.stderr ?? '');
    const rapport = r.status === 0 || r.status === 1 ? JSON.parse(readFileSync(sortieJson, 'utf8')) : null;
    const problemes = [...releverGravite(rapport?.problemes ?? []), ...controlerNoindex(dist)];
    const bloquants = problemes.filter((p) => p.gravite === 'erreur');
    const releves = bloquants.length - (rapport?.compteurs?.erreur ?? 0);
    if (rapport) rapport.compteurs = { ...rapport.compteurs, erreur: bloquants.length, alerte: problemes.filter((p) => p.gravite === 'alerte').length };
    if (releves > 0) {
      console.log(`Règles propres au site : ${releves} erreur(s) de plus.`);
      for (const p of bloquants) console.log(`  ERREUR ${p.code} ${p.url} — ${p.detail}`);
    }
    bilan.etapes.pages = {
      code: r.status === 0 && bloquants.length > 0 ? 1 : (r.status ?? 1),
      pages_controlees: rapport?.faits?.pages ?? null,
      sitemap_urls: rapport?.faits?.sitemap_urls ?? null,
      compteurs: rapport?.compteurs ?? null,
      problemes: problemes.filter((p) => p.gravite !== 'info'),
    };
  }

  // ── 3. Liens internes et redirections ─────────────────────────────────
  etape('3/3 Liens internes, ancres, redirections (liens-dist.mjs)');
  const liens = controlerLiens(dist);
  writeFileSync(join(rapports, 'liens.json'), `${JSON.stringify(liens, null, 1)}\n`);
  console.log(resumerLiens(liens));
  for (const p of liens.problemes) console.log(`  ${p.gravite.toUpperCase()} ${p.code} ${p.page} — ${p.detail}`);
  bilan.etapes.liens = { code: liens.compteurs.erreurs > 0 ? 1 : 0, compteurs: liens.compteurs, toleres: liens.toleres, problemes: liens.problemes };
} else {
  console.error(buildReussi ? `dossier introuvable : ${dist}` : 'build en échec : aucun contrôle exécuté');
}

// ── 4. Bilan ────────────────────────────────────────────────────────────
const codes = [bilan.etapes.build.code ?? 0, bilan.etapes.pages?.code ?? 1, bilan.etapes.liens?.code ?? 1];
bilan.verdict = codes.every((c) => c === 0) ? 'réussi' : 'échec';
writeFileSync(join(rapports, 'bilan.json'), `${JSON.stringify(bilan, null, 1)}\n`);

const ligne = (cells) => `| ${cells.map((c) => String(c).replace(/\|/g, '/')).join(' | ')} |`;
const md = [
  `# Bilan du contrôle SEO local — ${SITE.replace('https://', '')}`,
  '',
  `- Généré le ${bilan.genere_le} (UTC).`,
  `- Commit ${bilan.commit.slice(0, 7)}, arbre de travail ${bilan.arbre_de_travail_propre ? 'propre' : 'modifié (le build reflète les fichiers non validés)'}.`,
  `- Build : ${bilan.etapes.build.execute ? (bilan.etapes.build.code === 0 ? 'réussi' : `en échec (code ${bilan.etapes.build.code})`) : 'non relancé (--sans-build)'}.`,
  `- **Verdict : ${bilan.verdict}.**`,
  '',
  '## 1. Pages, robots, sitemap, canoniques, métadonnées, JSON-LD',
  '',
];
const pages = bilan.etapes.pages;
if (!pages) md.push('Non exécuté.');
else if (!pages.compteurs) md.push(`Non exécuté : ${pages.erreur ?? `code ${pages.code}`}.`);
else {
  md.push(
    `${pages.pages_controlees} page(s) contrôlée(s), ${pages.sitemap_urls} adresse(s) au sitemap : ` +
      `**${pages.compteurs.erreur} erreur(s), ${pages.compteurs.alerte} alerte(s)**, ${pages.compteurs.info} information(s).`,
  );
  if (pages.problemes.length) {
    md.push('', '| Gravité | Code | Adresse | Détail |', '|---|---|---|---|');
    for (const p of pages.problemes) md.push(ligne([p.gravite, `\`${p.code}\``, p.url, p.detail.slice(0, 200)]));
  }
}
md.push('', '## 2. Liens internes, ancres, redirections', '');
const liens = bilan.etapes.liens;
if (!liens) md.push('Non exécuté.');
else {
  md.push(resumerLiens(liens));
  if (liens.toleres.length) {
    md.push('', 'Liens sans barre finale tolérés (fichiers réservés au propriétaire : tarifs, documents légaux) :', '');
    for (const t of liens.toleres) md.push(`- \`${t.lien}\` sur \`${t.page}\` — ${t.source}`);
  }
  if (liens.problemes.length) {
    md.push('', '| Gravité | Code | Page | Détail |', '|---|---|---|---|');
    for (const p of liens.problemes) md.push(ligne([p.gravite, `\`${p.code}\``, p.page, p.detail]));
  }
}
md.push(
  '',
  '## Ce que ce contrôle ne voit pas',
  '',
  'Il lit le build local. Les en-têtes, les redirections réellement servies, les autres hôtes et l\'indexation se constatent en ligne, après déploiement.',
  '',
);
writeFileSync(join(rapports, 'bilan.md'), md.join('\n'));

console.log(`\nBilan : ${bilan.verdict} — ${join(rapports, 'bilan.md')}`);
process.exit(bilan.verdict === 'réussi' ? 0 : codes.includes(2) ? 2 : 1);
