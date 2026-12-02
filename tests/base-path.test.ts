// Publication en sous-chemin (démonstration GitHub Pages) : à la racine, rien ne change ; en sous-chemin,
// le routeur et le service worker restent confinés au préfixe (jamais la racine du domaine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appPath, routerBasename, serviceWorkerTarget } from '../src/lib/base-path.ts';

const DEMO = '/clairdossier-homepage-v2-demo/';

test('production (base « / ») : aucun basename, service worker à la racine comme avant', () => {
  assert.equal(routerBasename('/'), undefined);
  assert.deepEqual(serviceWorkerTarget('/'), { url: '/sw.js', scope: '/' });
  assert.equal(appPath('/tarifs/', '/'), '/tarifs/');
});

test('démonstration en sous-chemin : basename sans barre finale, service worker confiné au préfixe', () => {
  assert.equal(routerBasename(DEMO), '/clairdossier-homepage-v2-demo');
  assert.deepEqual(serviceWorkerTarget(DEMO), { url: `${DEMO}sw.js`, scope: DEMO });
  assert.equal(appPath('/clairdossier-homepage-v2-demo/tarifs/', DEMO), '/tarifs/');
  assert.equal(appPath('/clairdossier-homepage-v2-demo/', DEMO), '/');
  assert.equal(appPath('/clairdossier-homepage-v2-demo', DEMO), '/');
});
