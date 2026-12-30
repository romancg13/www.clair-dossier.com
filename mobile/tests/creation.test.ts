/** Création depuis le mobile : refus net au collaborateur sans dossier à lui, inchangé pour tous les autres. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CreationRefusee, verifierCreation } from '../src/data/creation';

const membre = { role: 'membre', statut: 'actif', peut_creer: true };
const essai = (organisations: unknown, dossiers: number, error: { code?: string; message: string } | null = null) => {
  let comptes = 0;
  const p = verifierCreation({
    organisations: async () => ({ data: organisations, error }),
    dossiers: async () => ((comptes += 1), { count: dossiers, error: null }),
  });
  return { p, comptes: () => comptes };
};

test('collaborateur sans dossier à lui : refus qui renvoie au site', async () => {
  await assert.rejects(essai([membre], 0).p, (e: unknown) => e instanceof CreationRefusee && /depuis le site/.test(e.message));
});

test('inchangé : dossier personnel existant, aucun rôle de création, titulaire, invitation, fonction absente', async () => {
  await essai([membre], 1).p;
  for (const o of [[], null, [{ ...membre, peut_creer: false }], [{ ...membre, role: 'titulaire' }], [{ ...membre, statut: 'invite' }]]) {
    const e = essai(o, 0);
    await e.p;
    assert.equal(e.comptes(), 0, 'aucune lecture de plus');
  }
  await essai(null, 0, { code: 'PGRST202', message: 'absente' }).p;
});

test('lecture en panne : aucune création dans le doute', async () => {
  await assert.rejects(essai(null, 0, { message: 'Failed to fetch' }).p, (e: unknown) => !(e instanceof CreationRefusee));
});
