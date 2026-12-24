// Règles propres au site (scripts/seo/regles-bloquantes.mjs) : ce que la commande controle:seo refuse de laisser passer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// @ts-expect-error module JavaScript sans déclarations
import { CODES_BLOQUANTS, PAGES_NOINDEX, controlerNoindex, releverGravite } from '../scripts/seo/regles-bloquantes.mjs';
import { isPrivatePath } from '../src/lib/seo.tsx';

type Probleme = { gravite: string; code: string; url: string };
const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function coquilles(modifier: (rel: string) => string | null): Probleme[] {
  const dist = mkdtempSync(join(tmpdir(), 'regles-seo-'));
  try {
    for (const rel of PAGES_NOINDEX as string[]) {
      const contenu = modifier(rel);
      if (contenu === null) continue;
      mkdirSync(dirname(join(dist, rel)), { recursive: true });
      writeFileSync(join(dist, rel), contenu);
    }
    return controlerNoindex(dist) as Probleme[];
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
}
const SAINE = '<meta name="robots" content="noindex, follow" />';

test('règles SEO : les alertes de canonique, titre, H1 et description bloquent, les autres non', () => {
  const avant = [...(CODES_BLOQUANTS as string[]), 'DESCRIPTION_LONGUEUR'].map((code) => ({ gravite: 'alerte', code, url: '/' }));
  const apres = releverGravite([...avant, { gravite: 'info', code: 'H1_NOMBRE', url: '/' }]) as Probleme[];
  assert.deepEqual(apres.filter((p) => p.gravite === 'erreur').map((p) => p.code), CODES_BLOQUANTS);
  assert.deepEqual(apres.filter((p) => p.gravite !== 'erreur').map((p) => p.gravite), ['alerte', 'info']);
  const script = lire('scripts/seo/seo_check.py');
  for (const code of CODES_BLOQUANTS as string[]) assert.ok(script.includes(`"${code}"`), `${code} : code inconnu de seo_check.py`);
});

test('règles SEO : un écran privé ou une coquille indexable, ou absent, est une erreur', () => {
  assert.deepEqual(coquilles(() => SAINE), []);
  const indexable = coquilles((rel) => (rel === 'connexion/index.html' ? SAINE.replace('noindex', 'index') : SAINE));
  assert.deepEqual(indexable.map((p) => `${p.code} ${p.url}`), ['NOINDEX_MANQUANT /connexion/']);
  assert.deepEqual(coquilles((rel) => (rel === '404.html' ? '' : SAINE)).map((p) => p.code), ['NOINDEX_MANQUANT']);
  assert.deepEqual(coquilles((rel) => (rel === 'spa-shell.html' ? null : SAINE)).map((p) => p.code), ['COQUILLE_ABSENTE']);
});

test('règles SEO : les écrans contrôlés sont bien privés, et la commande applique ces règles', () => {
  for (const rel of (PAGES_NOINDEX as string[]).filter((r) => r.endsWith('/index.html'))) {
    assert.ok(isPrivatePath(`/${rel.replace('/index.html', '')}`), rel);
  }
  const commande = lire('scripts/seo/controle.mjs');
  assert.match(commande, /releverGravite\(rapport\?\.problemes \?\? \[\]\)/);
  assert.match(commande, /controlerNoindex\(dist\)/);
});
