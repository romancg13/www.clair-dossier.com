import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ASSISTANT_MESSAGE, originesAdmises, parseAssistantRequest } from '../supabase/functions/_shared/intelligence/assistant-request.ts';

const ID = '3f2b8c1e-5d4a-4b6c-9e8f-0a1b2c3d4e5f';

test('requête assistant : corps valide, message nettoyé et borné, clés de documents filtrées', () => {
  const r = parseAssistantRequest({ dossier_id: ID.toUpperCase(), message: `  Résume\u0000 ce dossier  ${'x'.repeat(5000)}`, available: ['resume', 'inconnu', 'resume', 3] });
  assert.ok(r);
  assert.equal(r.dossierId, ID);
  assert.ok(r.message.startsWith('Résume  ce dossier'));
  assert.equal(r.message.length, MAX_ASSISTANT_MESSAGE);
  assert.deepEqual(r.available, ['resume']);
  assert.equal(r.stream, false, 'sans « stream », réponse JSON comme avant');
});

test('requête assistant : réponse diffusée seulement sur « stream: true » strict', () => {
  const body = { dossier_id: ID, message: 'Résume ce dossier' };
  assert.equal(parseAssistantRequest({ ...body, stream: true })?.stream, true);
  for (const stream of [false, 'true', 1, null, {}]) assert.equal(parseAssistantRequest({ ...body, stream })?.stream, false, JSON.stringify(stream));
});

test('requête assistant : refus des corps invalides', () => {
  for (const body of [null, 'texte', {}, { dossier_id: 'pas-un-uuid', message: 'x' }, { dossier_id: ID, message: '   ' }, { dossier_id: ID, message: 42 }]) {
    assert.equal(parseAssistantRequest(body), null, JSON.stringify(body));
  }
});

test('origines : le site, plus l’adresse de l’installation (origine seule) ; valeur invalide ignorée', () => {
  assert.ok(originesAdmises('https://dossiers.cabinet.lan/connexion').has('https://dossiers.cabinet.lan'));
  const base = originesAdmises(undefined);
  assert.ok(base.has('https://www.clair-dossier.com'));
  for (const v of ['', 'pas une adresse', 'javascript:alert(1)', '*', 'null']) assert.deepEqual([...originesAdmises(v)], [...base], v);
});
