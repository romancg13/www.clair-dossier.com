// Rôle d'administration : mémorisé le temps d'une session, jamais au-delà d'un changement de compte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { probe, resetAdminCache } from '../src/lib/admin-cache.ts';

test('cache d’administration : une vérification par session, revérifiée après un changement de compte', async () => {
  let role = true;
  let appels = 0;
  const verifier = () => probe('super-admin', async () => (appels++, role));
  assert.equal(await verifier(), true);
  role = false; // un autre compte se connecte dans le même onglet
  assert.equal(await verifier(), true, 'sans changement de session, la réponse reste mémorisée');
  assert.equal(appels, 1);
  resetAdminCache();
  assert.equal(await verifier(), false, 'le rôle du compte précédent ne survit pas');
  assert.equal(appels, 2);
  resetAdminCache();
  assert.equal(await probe('x', () => Promise.reject(new Error('réseau'))), false, 'échec = pas de privilège');
});

test('cache d’administration : vidé à chaque changement de session', () => {
  const auth = readFileSync(new URL('../src/lib/auth.tsx', import.meta.url), 'utf8');
  assert.match(auth, /function setSession\(next: Session \| null\) \{[^}]*resetAdminCache\(\);[^}]*setSessionState\(next\);/);
});
