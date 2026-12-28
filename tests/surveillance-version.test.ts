// Surveillance quotidienne : l'alerte « version servie » ne part que si main contient un changement du site absent de la production.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verdictVersion } from '../scripts/surveillance-version.mjs';

const servie = '0673347aaaeb6c0d56656e9a87d6331c48451e9e';
const main = '2b0dba9a759c367866a05997887d3250533937b4';
const cas = (compare: unknown, retard = 428, statut = 200) => verdictVersion({ servie, main, retard, statut, compare });
const fichiers = (...noms: string[]) => noms.map((filename) => ({ filename }));

test('28/12/2026 : la production contient tout main, plus 23 commits de livraison → aucune alerte', () => {
  assert.equal(cas({ ahead_by: 0, behind_by: 23, files: [] }).niveau, 'ok');
});

test('11/12/2026 : articles de main jamais mis en ligne → alerte après 24 h, simple information avant', () => {
  const compare = { ahead_by: 3, behind_by: 0, files: fichiers('docs/juridique/RELECTURE.md', 'src/data/blog/ia-droit.ts') };
  const v = cas(compare, 27);
  assert.equal(v.niveau, 'ko');
  assert.match(v.message, /3 commit\(s\).*src\/data\/blog\/ia-droit\.ts/);
  assert.equal(cas(compare, 5).niveau, 'info');
});

test('main avancée par le seul outillage (dont ce correctif) → aucune alerte ; liste tronquée → prudence', () => {
  const outillage = fichiers('.github/workflows/surveillance.yml', 'scripts/surveillance-version.mjs', 'tests/surveillance-version.test.ts');
  assert.equal(cas({ ahead_by: 1, behind_by: 23, files: outillage }).niveau, 'ok');
  assert.equal(cas({ ahead_by: 9, behind_by: 0, files: fichiers(...Array(300).fill('docs/a.md')) }).niveau, 'ko');
  for (const f of ['public/cgv.md', 'package.json', 'packages/core/src/index.ts', 'scripts/prerender.ts']) {
    assert.equal(cas({ ahead_by: 1, behind_by: 0, files: fichiers(f) }).niveau, 'ko', f);
  }
});

test('commit servi absent de GitHub → alerte ; API injoignable ou limitée → information, jamais un faux succès', () => {
  assert.equal(cas(null, 1, 404).niveau, 'ko');
  assert.equal(cas(null, 428, 0).niveau, 'info');
  assert.equal(cas({ message: 'rate limit' }, 428, 403).niveau, 'info');
  assert.equal(verdictVersion({ servie: main, main, retard: 999, statut: 200, compare: null }).niveau, 'ok');
});
