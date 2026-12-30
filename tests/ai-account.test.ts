// Mon compte : l'ancien accord de transmission est remplacé par un état réel et une commande de pause.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANALYSE_INDISPONIBLE, erreurAnalyse, lireAnalyse, moteurPret } from '../src/lib/analyse-locale.ts';

const absente = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
const pret = { mode: 'sur_site', version: '1', etat: 'pret', modele: 'modele-local', lecture_scans: true, vu_at: '2026-12-30T10:00:00Z' };
const reglage = { ...pret, titulaire_id: 'u1', compte_active: true, peut_regler_compte: true, dossier_active: null, peut_regler_dossier: false };

type Reponse = { data: unknown; error: unknown };
const base = (reponses: Record<string, Reponse>) => {
  const appels: [string, unknown][] = [];
  return { appels, rpc: async (nom: string, args?: Record<string, unknown>) => (appels.push([nom, args]), reponses[nom] ?? absente) };
};

test('aucune migration : état non disponible, seules les deux lectures sont appelées', async () => {
  const b = base({});
  assert.equal(await lireAnalyse(b.rpc, 'd1'), null);
  assert.deepEqual(b.appels, [['moteur_etat', undefined], ['mon_analyse', { p_dossier: 'd1' }]], 'aucun accord lu ni enregistré');
});

test('première migration seule : état affiché, commande masquée', async () => {
  const a = await lireAnalyse(base({ moteur_etat: { data: { mode: 'heberge', version: null, etat: 'absent', modele: null, lecture_scans: false, vu_at: null }, error: null } }).rpc);
  assert.deepEqual(a, { mode: 'heberge', etat: 'absent', modele: null, lectureScans: false, vuAt: null, reglage: null });
  assert.equal(moteurPret(a), false);
});

test('installation sur site : réglages lus, moteur prêt seulement à l’état « pret »', async () => {
  const lire = (etat: unknown) => lireAnalyse(base({ moteur_etat: { data: { ...pret, etat }, error: null }, mon_analyse: { data: reglage, error: null } }).rpc);
  const a = await lire('pret');
  assert.deepEqual(a?.reglage, { titulaireId: 'u1', compteActive: true, peutReglerCompte: true, dossierActive: null, peutReglerDossier: false });
  assert.equal(moteurPret(a), true);
  for (const etat of ['absent', 'sature', 'indisponible']) assert.equal(moteurPret(await lire(etat)), false, etat);
  for (const etat of ['PRET', 'inconnu', null, 1]) assert.equal((await lire(etat))?.etat, 'indisponible', `valeur inattendue : ${String(etat)}`);
});

test('réponse inattendue : jamais présentée comme une installation prête', async () => {
  for (const data of [null, [], 'sur_site', {}, { ...pret, mode: 'nuage' }]) assert.equal(await lireAnalyse(base({ moteur_etat: { data, error: null } }).rpc), null);
  assert.equal(moteurPret(null), false);
  const heberge = await lireAnalyse(base({ moteur_etat: { data: { ...pret, mode: 'heberge' }, error: null } }).rpc);
  assert.equal(moteurPret(heberge), false, 'offre hébergée : aucune analyse, même si un moteur se disait prêt');
  const sansTitulaire = await lireAnalyse(base({ moteur_etat: { data: pret, error: null }, mon_analyse: { data: { compte_active: true, peut_regler_compte: true }, error: null } }).rpc);
  assert.equal(sansTitulaire?.reglage, null, 'réglage illisible : commande masquée');
});

test('messages d’erreur : codes serveur traduits, reste générique, sans proposition d’accord', () => {
  assert.equal(erreurAnalyse('ERROR: ANALYSE_LOCALE_ABSENTE'), `${ANALYSE_INDISPONIBLE}.`);
  assert.match(erreurAnalyse('FORBIDDEN'), /pas le droit/);
  assert.match(erreurAnalyse('ANALYSE_EN_PAUSE'), /en pause/);
  assert.match(erreurAnalyse('boom'), /n'a pas abouti/);
});
