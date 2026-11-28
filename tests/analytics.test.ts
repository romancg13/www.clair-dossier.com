// Mesure d'audience : aucun script tiers, adresses expurgées, espaces privés exclus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eventBody, eventUrl, isPrivatePath, mayTrack } from '../src/lib/analytics.ts';

const source = readFileSync(new URL('../src/lib/analytics.ts', import.meta.url), 'utf8');
const origin = 'https://www.clair-dossier.com';

test('analytique : aucun script tiers chargé, envoi par fetch vers l’API d’événements', () => {
  const code = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /createElement|appendChild|\.js['"`]|<script/, 'aucune injection de script');
  assert.match(code, /fetch\(`\$\{HOST\}\/api\/event`/);
  assert.match(code, /credentials: 'omit'/);
  assert.match(code, /if \(!DOMAIN \|\| typeof window === 'undefined'\) return;/, 'inactif sans VITE_PLAUSIBLE_DOMAIN');
});

test('analytique : l’adresse envoyée ne garde que les paramètres de campagne, jamais de fragment', () => {
  assert.equal(eventUrl({ origin, pathname: '/tarifs', search: '' }), `${origin}/tarifs`);
  assert.equal(
    eventUrl({ origin, pathname: '/', search: '?utm_source=village-justice&token=secret&next=%2Fcompte&utm_campaign=2026&utm_=x&UTM_X=1' }),
    `${origin}/?utm_source=village-justice&utm_campaign=2026`,
  );
  // Le fragment (jeton de récupération, ancre) n'est pas un paramètre d'entrée : il ne peut pas sortir.
  assert.doesNotMatch(eventUrl({ origin, pathname: '/contact', search: '?email=a%40b.fr' }), /[?#]/);
});

test('analytique : rien depuis les espaces privés, connexion et inscription', () => {
  for (const p of ['/compte', '/compte/dossier/42', '/admin', '/admin/clients', '/dossier', '/dossier/nouveau', '/connexion', '/inscription', '/inscription/']) {
    assert.equal(isPrivatePath(p), true, p);
    assert.equal(mayTrack('pageview', p), false, `page vue ${p}`);
    assert.equal(mayTrack('debut_checkout', p), false, `événement ${p}`);
  }
  for (const p of ['/', '/tarifs', '/contact', '/securite', '/comptes-rendus', '/dossiers-types', '/administration']) {
    assert.equal(isPrivatePath(p), false, p);
    assert.equal(mayTrack('pageview', p), true, p);
  }
  // Seule exception : la conversion « création de compte », émise par la page d'inscription.
  assert.equal(mayTrack('creation_compte', '/inscription'), true);
  assert.equal(mayTrack('creation_compte', '/compte'), false);
});

test('analytique : corps conforme à l’API d’événements (name, url, domain, referrer, props)', () => {
  assert.deepEqual(JSON.parse(eventBody('demande_demo', 'www.clair-dossier.com', `${origin}/contact`, null, { canal: 'formulaire' })), {
    name: 'demande_demo',
    url: `${origin}/contact`,
    domain: 'www.clair-dossier.com',
    referrer: null,
    props: { canal: 'formulaire' },
  });
  assert.deepEqual(Object.keys(JSON.parse(eventBody('pageview', 'd', 'u', 'https://exemple.fr/'))), ['name', 'url', 'domain', 'referrer']);
});
