import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { manquantes } from '../scripts/verifier-coupure.mjs';

const reponse = (status: number, corps: unknown) => async () => new Response(JSON.stringify(corps), { status });

test('publication : refusée si la base n’a pas la coupure, admise si la fonction existe', async () => {
  assert.deepEqual(await manquantes('https://x.test', 'k', reponse(404, { code: 'PGRST202' })), ['moteur_etat', 'mes_organisations']);
  assert.deepEqual(await manquantes('https://x.test', 'k', reponse(401, { code: '42501' })), []);
  assert.deepEqual(await manquantes('https://x.test', 'k', reponse(200, [])), []);
});

test('publication : une panne n’est jamais prise pour un succès', async () => {
  await assert.rejects(manquantes('https://x.test', 'k', reponse(503, {})), /inattendue/);
  await assert.rejects(manquantes('https://x.test', 'k', reponse(401, { message: 'Invalid API key' })), /inattendue/);
});

test('les deux circuits de publication passent par ce contrôle avant de construire', () => {
  for (const [fichier, construction] of [['.github/workflows/deploy.yml', 'npm run build'], ['deploy/vercel-production/deployer.sh', '\nnpm run build']]) {
    const texte = readFileSync(fichier, 'utf8');
    const controle = texte.indexOf('scripts/verifier-coupure.mjs');
    assert.ok(controle > 0 && controle < texte.indexOf(construction), fichier);
  }
});
