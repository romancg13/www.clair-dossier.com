import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enregistrerDossier, type AccesDossiers, type LigneDossier } from '../src/lib/creation-dossier.ts';

const LIGNE = { user_id: 'u1', title: 'Factures Dupont', typology: 'facture-paiement', status: 'transmis' };
const CLE = '11111111-1111-4111-8111-111111111111';
const DOUBLON = { code: '23505', message: 'duplicate key value violates unique constraint "dossiers_client_request_id_key"' };

/** Faux accès à la base : note les appels, répond ce qu'on lui donne. */
function acces(over: Partial<AccesDossiers> = {}) {
  const inserees: LigneDossier[] = [];
  const appels: string[] = [];
  const a: AccesDossiers = {
    inserer: async (ligne) => {
      inserees.push(ligne);
      return { id: 'd1', error: null };
    },
    retrouver: async () => {
      appels.push('retrouver');
      return 'd-existant';
    },
    compterPieces: async () => {
      appels.push('compter');
      return 3;
    },
    ...over,
  };
  return { a, inserees, appels };
}

test('création : la clé du brouillon accompagne l’insertion, le dossier est enregistré', async () => {
  const { a, inserees, appels } = acces();
  assert.deepEqual(await enregistrerDossier(LIGNE, CLE, a), { etat: 'enregistre', dossierId: 'd1', dejaDepose: false });
  assert.deepEqual(inserees, [{ ...LIGNE, client_request_id: CLE }]);
  assert.deepEqual(appels, [], 'aucune relecture quand tout va bien');
});

test('création sans moteur de quota : aucune clé envoyée (colonne absente), rien de cassé', async () => {
  const { a, inserees } = acces();
  await enregistrerDossier(LIGNE, null, a);
  assert.deepEqual(inserees, [LIGNE]);
});

test('double envoi : le dossier existant est retrouvé, ses pièces ne repartent pas', async () => {
  const { a, appels } = acces({ inserer: async () => ({ id: null, error: DOUBLON }) });
  assert.deepEqual(await enregistrerDossier(LIGNE, CLE, a), { etat: 'enregistre', dossierId: 'd-existant', dejaDepose: true });
  assert.deepEqual(appels, ['retrouver', 'compter']);
});

test('réponse perdue : dossier retrouvé VIDE → le lot est déposé (aucun fichier perdu)', async () => {
  const { a } = acces({ inserer: async () => ({ id: null, error: DOUBLON }), compterPieces: async () => 0 });
  assert.deepEqual(await enregistrerDossier(LIGNE, CLE, a), { etat: 'enregistre', dossierId: 'd-existant', dejaDepose: false });
});

test('double envoi, nombre de pièces inconnu : prudence, pas de second dépôt', async () => {
  const { a } = acces({ inserer: async () => ({ id: null, error: DOUBLON }), compterPieces: async () => null });
  const r = await enregistrerDossier(LIGNE, CLE, a);
  assert.equal(r.etat === 'enregistre' && r.dejaDepose, true);
});

test('plafond de l’offre atteint : refus du serveur rendu en message simple, rien n’est créé', async () => {
  const quota = { message: 'DOSSIER_QUOTA_EXCEEDED', details: JSON.stringify({ period_end: '2026-12-15T00:00:00Z' }) };
  const { a, appels } = acces({ inserer: async () => ({ id: null, error: quota }) });
  const r = await enregistrerDossier(LIGNE, CLE, a);
  assert.equal(r.etat, 'refuse');
  assert.ok(r.etat === 'refuse' && r.quota && /limite de dossiers/.test(r.message ?? ''));
  assert.deepEqual(appels, []);
});

test('compte suspendu, erreur inconnue, doublon introuvable : refus sans message technique', async () => {
  const suspendu = await enregistrerDossier(LIGNE, CLE, acces({ inserer: async () => ({ id: null, error: { message: 'SUBMISSION_BLOCKED', details: 'suspended' } }) }).a);
  assert.ok(suspendu.etat === 'refuse' && !suspendu.quota && /suspendu/.test(suspendu.message ?? ''));
  const inconnue = await enregistrerDossier(LIGNE, CLE, acces({ inserer: async () => ({ id: null, error: { message: 'permission denied for table dossiers' } }) }).a);
  assert.deepEqual(inconnue, { etat: 'refuse', message: null, quota: false });
  const introuvable = await enregistrerDossier(LIGNE, CLE, acces({ inserer: async () => ({ id: null, error: DOUBLON }), retrouver: async () => null }).a);
  assert.deepEqual(introuvable, { etat: 'refuse', message: null, quota: false });
  // Un doublon signalé alors qu'aucune clé n'a été envoyée n'est pas « notre » dossier.
  const sansCle = await enregistrerDossier(LIGNE, null, acces({ inserer: async () => ({ id: null, error: DOUBLON }) }).a);
  assert.equal(sansCle.etat, 'refuse');
});
