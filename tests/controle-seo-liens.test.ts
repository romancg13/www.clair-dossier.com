// Contrôle SEO local (scripts/seo/liens-dist.mjs) : il doit voir ce qu'il prétend contrôler.
// Mini-build fictif écrit dans un dossier temporaire ; aucune requête réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// @ts-expect-error module JavaScript sans déclarations
import { controlerLiens } from '../scripts/seo/liens-dist.mjs';

type Probleme = { gravite: string; code: string; page: string; detail: string };
type Rapport = { compteurs: Record<string, number>; problemes: Probleme[] };

const SITE = 'https://www.clair-dossier.com';
const page = (corps: string, tete = '') =>
  `<!doctype html><html lang="fr"><head><title>Exemple fictif</title>${tete}</head><body>${corps}</body></html>`;
const repli = (cible: string) =>
  page(`<a href="${cible}">déplacée</a>`, `<link rel="canonical" href="${SITE}${cible}" /><meta http-equiv="refresh" content="0; url=${cible}" />`);

/** Build fictif sain : deux pages, une ancienne adresse redirigée, un fichier, un sitemap. */
function fichiersSains(): Record<string, string> {
  return {
    'index.html': page('<a href="/guide/">Guide</a> <a href="/guide/#etape">Étape</a> <a href="/modele.csv">Fichier</a> <a href="/connexion">Connexion</a> <a href="#haut">Haut</a><p id="haut"></p>'),
    'guide/index.html': page('<h1 id="etape">Guide</h1><a href="/">Accueil</a>'),
    'ancien/index.html': repli('/guide/'),
    'modele.csv': 'a;b\n',
    'sitemap.xml': `<urlset><url><loc>${SITE}/</loc></url><url><loc>${SITE}/guide/</loc></url></urlset>`,
  };
}
const VERCEL_SAIN = {
  trailingSlash: true,
  redirects: [
    { source: '/(.*)', has: [{ type: 'host', value: 'clair-dossier.com' }], destination: `${SITE}/$1`, statusCode: 301 },
    { source: '/ancien/', destination: '/guide/', statusCode: 301 },
  ],
};

type Tolere = { page: string; lien: string; source: string };

/** Contrôle un build fictif. Sans tolérance par défaut : celles du site réel n'y ont pas cours. */
function controler(fichiers: Record<string, string>, vercel: unknown = VERCEL_SAIN, toleres: Tolere[] = []): Rapport {
  const racine = mkdtempSync(join(tmpdir(), 'controle-seo-'));
  try {
    const dist = join(racine, 'dist');
    for (const [rel, contenu] of Object.entries(fichiers)) {
      mkdirSync(dirname(join(dist, rel)), { recursive: true });
      writeFileSync(join(dist, rel), contenu);
    }
    const conf = join(racine, 'vercel.json');
    writeFileSync(conf, JSON.stringify(vercel));
    return controlerLiens(dist, { vercel: conf, toleres }) as Rapport;
  } finally {
    rmSync(racine, { recursive: true, force: true });
  }
}
const codes = (r: Rapport) => r.problemes.map((p) => p.code).sort();

test('contrôle des liens : un build sain ne lève rien', () => {
  const r = controler(fichiersSains());
  assert.deepEqual(r.problemes, []);
  assert.equal(r.compteurs.erreurs, 0);
  assert.equal(r.compteurs.pages_de_repli, 1);
  assert.equal(r.compteurs.redirections, 1);
  assert.equal(r.compteurs.redirections_hote, 1);
  assert.equal(r.compteurs.liens_prives_non_controles, 1);
});

test('contrôle des liens : lien sans barre, lien cassé, ancre absente, ancienne adresse, page de recette', () => {
  const cas: Array<[string, string]> = [
    ['<a href="/guide">Guide</a>', 'LIEN_SANS_BARRE'],
    ['<a href="/absente/">Absente</a>', 'LIEN_CASSE'],
    ['<a href="/absent.pdf">Fichier</a>', 'LIEN_CASSE'],
    ['<a href="/guide/#inconnue">Ancre</a>', 'ANCRE_ABSENTE'],
    ['<a href="#inconnue">Ancre</a>', 'ANCRE_ABSENTE'],
    ['<a href="/ancien/">Ancienne adresse</a>', 'LIEN_VERS_REDIRECTION'],
    ['<a href="/demo/">Démo</a>', 'LIEN_VERS_DEMO'],
    [`<a href="${SITE}/guide">Adresse complète sans barre</a>`, 'LIEN_SANS_BARRE'],
  ];
  for (const [lien, attendu] of cas) {
    const fichiers = fichiersSains();
    fichiers['guide/index.html'] = page(`<h1 id="etape">Guide</h1>${lien}`);
    assert.deepEqual(codes(controler(fichiers)), [attendu], lien);
  }
});

test('contrôle des liens : les liens hors site, mailto: et tel: ne sont pas des liens internes', () => {
  const fichiers = fichiersSains();
  fichiers['guide/index.html'] = page('<h1 id="etape">Guide</h1><a href="https://exemple.fr/page">x</a><a href="mailto:test@exemple.fr">x</a><a href="tel:+33100000000">x</a><a href="//exemple.fr/x">x</a>');
  assert.deepEqual(controler(fichiers).problemes, []);
});

test('contrôle des redirections : cible absente, chaîne, code temporaire, adresse au sitemap, repli sans règle', () => {
  const avec = (redirects: unknown[], extra: Record<string, unknown> = {}) => ({ ...VERCEL_SAIN, ...extra, redirects });
  const hote = VERCEL_SAIN.redirects[0];

  // Cible absente du build (et page de repli en désaccord avec la règle).
  assert.deepEqual(codes(controler(fichiersSains(), avec([hote, { source: '/ancien/', destination: '/nulle-part/', statusCode: 301 }]))), [
    'REDIRECTION_CIBLE_ABSENTE',
    'REDIRECTION_INCOHERENTE',
  ]);
  // Redirection temporaire.
  assert.deepEqual(codes(controler(fichiersSains(), avec([hote, { source: '/ancien/', destination: '/guide/', statusCode: 302 }]))), ['REDIRECTION_NON_PERMANENTE']);
  // Cible sans barre finale : seconde redirection à la clé.
  assert.ok(codes(controler(fichiersSains(), avec([hote, { source: '/ancien/', destination: '/guide', statusCode: 301 }]))).includes('REDIRECTION_CIBLE_SANS_BARRE'));
  // Chaîne : la cible est elle-même une source.
  const chaine = fichiersSains();
  chaine['plus-ancien/index.html'] = repli('/ancien/');
  assert.ok(
    codes(
      controler(chaine, avec([hote, { source: '/ancien/', destination: '/guide/', statusCode: 301 }, { source: '/plus-ancien/', destination: '/ancien/', statusCode: 301 }])),
    ).includes('REDIRECTION_EN_CHAINE'),
  );
  // Page de repli écrite par le build, mais aucune règle pour l'hébergeur.
  assert.deepEqual(codes(controler(fichiersSains(), avec([hote]))), ['REPLI_SANS_REGLE']);
  // Une règle qui masquerait une vraie page.
  assert.ok(codes(controler(fichiersSains(), avec([hote, { source: '/ancien/', destination: '/guide/', statusCode: 301 }, { source: '/guide/', destination: '/', statusCode: 301 }]))).includes('REDIRECTION_MASQUE_UNE_PAGE'));
  // Barre finale non imposée par l'hébergeur.
  assert.deepEqual(codes(controler(fichiersSains(), avec(VERCEL_SAIN.redirects, { trailingSlash: false }))), ['BARRE_FINALE_NON_IMPOSEE']);
});

test('contrôle du sitemap : adresse redirigée, sans barre, sans fichier, autre hôte', () => {
  const avecSitemap = (locs: string[]) => {
    const fichiers = fichiersSains();
    fichiers['sitemap.xml'] = `<urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join('')}</urlset>`;
    return codes(controler(fichiers));
  };
  assert.deepEqual(avecSitemap([`${SITE}/`, `${SITE}/ancien/`]), ['REDIRECTION_DANS_SITEMAP', 'SITEMAP_REDIRECTION']);
  assert.deepEqual(avecSitemap([`${SITE}/`, `${SITE}/guide`]), ['SITEMAP_SANS_BARRE']);
  assert.deepEqual(avecSitemap([`${SITE}/`, `${SITE}/absente/`]), ['SITEMAP_SANS_FICHIER']);
  assert.deepEqual(avecSitemap([`${SITE}/`, 'https://clair-dossier.com/guide/']), ['SITEMAP_AUTRE_HOTE']);
  assert.deepEqual(avecSitemap([]), ['SITEMAP_VIDE']);
});

test('contrôle des liens : un lien court de campagne (noindex) n\'est pas une ancienne adresse', () => {
  const fichiers = fichiersSains();
  fichiers['v/index.html'] = page('', `<meta name="robots" content="noindex, nofollow" /><meta http-equiv="refresh" content="0;url=${SITE}/?utm_source=exemple" />`);
  const r = controler(fichiers);
  assert.deepEqual(r.problemes, []);
  assert.equal(r.compteurs.liens_courts, 1);
  // Sans noindex : signalé, sans bloquer.
  fichiers['v/index.html'] = page('', `<meta http-equiv="refresh" content="0;url=${SITE}/" />`);
  const sans = controler(fichiers);
  assert.deepEqual(codes(sans), ['REDIRECTION_SANS_NOINDEX']);
  assert.equal(sans.compteurs.erreurs, 0);
});

test('contrôle des liens : une tolérance vaut pour une page et un lien précis, et se signale quand elle ne sert plus', () => {
  const tolere: Tolere = { page: 'guide/index.html', lien: '/tarifs', source: 'fichier gelé fictif' };
  const fichiers = fichiersSains();
  fichiers['tarifs/index.html'] = page('<h1>Tarifs</h1><a href="/">Accueil</a>');
  // Toléré sur la page prévue.
  fichiers['guide/index.html'] = page('<h1 id="etape">Guide</h1><a href="/tarifs">Tarifs</a>');
  const admis = controler(fichiers, VERCEL_SAIN, [tolere]);
  assert.deepEqual(admis.problemes, []);
  assert.equal(admis.compteurs.sans_barre_toleres, 1);
  // Le même lien sur une autre page reste une erreur.
  fichiers['index.html'] = page('<a href="/guide/">Guide</a> <a href="/tarifs">Tarifs</a>');
  assert.deepEqual(codes(controler(fichiers, VERCEL_SAIN, [tolere])), ['LIEN_SANS_BARRE']);
  // Tolérance devenue sans objet : alerte, sans bloquer.
  const inutile = controler(fichiersSains(), VERCEL_SAIN, [tolere]);
  assert.deepEqual(codes(inutile), ['TOLERANCE_INUTILE']);
  assert.equal(inutile.compteurs.erreurs, 0);
});

test('contrôle SEO : les tolérances du build sont celles du test des sources (fichiers de tarifs gelés)', () => {
  const script = readFileSync(new URL('../scripts/seo/liens-dist.mjs', import.meta.url), 'utf8');
  const liens = [...script.matchAll(/\{ page: '[^']+', lien: '([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(liens, ['/contact', '/contact?plan=sur-mesure', '/contact?topic=commercial', '/tarifs']);
  const sources = readFileSync(new URL('./liens-internes.test.ts', import.meta.url), 'utf8');
  for (const lien of liens) assert.ok(sources.includes(`'${lien}'`), `${lien} toléré aussi dans tests/liens-internes.test.ts`);
});

test('contrôle SEO : la commande npm existe et les rapports ne sont pas suivis', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts['controle:seo'], 'node scripts/seo/controle.mjs');
  assert.match(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8'), /^rapports-seo\/$/m);
});
