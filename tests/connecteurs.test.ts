// Registre des connecteurs : état réel, jamais une connexion fictive affichée comme active.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { connecteurs, type SourcesConnecteurs } from '../src/lib/connecteurs.ts';

const rien: SourcesConnecteurs = { domaineReception: '', messagerieOuverte: false, receptionReelle: null, boites: null };
const etat = (s: SourcesConnecteurs) => Object.fromEntries(connecteurs(s).map((c) => [c.id, c.etat]));

test('sans configuration : rien de connecté, codes présents « à configurer », reste par fichiers ou sur étude', () => {
  const e = etat(rien);
  assert.equal(Object.values(e).includes('connecte'), false);
  assert.deepEqual([e['reception-email'], e.gmail, e.outlook], ['a_configurer', 'a_configurer', 'a_configurer']);
  for (const id of ['google-drive', 'onedrive', 'dropbox', 'sharepoint', 'calendrier', 'docs-sheets', 'word-excel']) assert.equal(e[id], 'fichiers', id);
  for (const id of ['canva', 'reseaux-sociaux', 'crm-compta', 'webhooks']) assert.equal(e[id], 'sur_etude', id);
});

test('« connecté » exige une preuve d’échange réel ; une boîte en attente ou en erreur ne compte pas', () => {
  const configure = { ...rien, domaineReception: 'recevoir.exemple.fr', messagerieOuverte: true };
  assert.deepEqual([etat(configure)['reception-email'], etat(configure).gmail], ['disponible', 'disponible']);
  assert.equal(etat({ ...configure, receptionReelle: true })['reception-email'], 'connecte');
  assert.equal(etat({ ...configure, receptionReelle: null })['reception-email'], 'disponible', 'inconnu ≠ preuve');
  const boites = [{ provider: 'gmail', status: 'pending' }, { provider: 'microsoft', status: 'error' }];
  assert.deepEqual([etat({ ...configure, boites }).gmail, etat({ ...configure, boites }).outlook], ['disponible', 'disponible']);
  const reliee = etat({ ...configure, boites: [{ provider: 'microsoft', status: 'connected' }] });
  assert.deepEqual([reliee.gmail, reliee.outlook], ['disponible', 'connecte']);
});

test('chaque connecteur : plans A/B/C, preuve ; « Comment l’utiliser » pour tout mode utilisable aujourd’hui', () => {
  for (const s of [rien, { ...rien, domaineReception: 'r.exemple.fr' }]) {
    const liste = connecteurs(s);
    assert.equal(new Set(liste.map((c) => c.id)).size, liste.length, 'identifiants uniques');
    for (const c of liste) {
      assert.ok(c.plans.A && c.plans.B && c.plans.C && c.preuve && c.permet, c.id);
      if (c.etat !== 'sur_etude') assert.ok(c.usage, `${c.id} : mode d’emploi`);
    }
  }
  const gmail = connecteurs({ ...rien, domaineReception: 'r.exemple.fr' }).find((c) => c.id === 'gmail')!;
  assert.match(gmail.usage!, /adresse de dépôt/, 'mode C : transfert vers l’adresse de dépôt');
});

test('composant : aucun flux OAuth ni jeton, monté replié dans les paramètres du compte', () => {
  const src = readFileSync('src/components/account/Connecteurs.tsx', 'utf8');
  assert.doesNotMatch(src, /mail-oauth|functions\.invoke|access_token|refresh_token|signIn/);
  assert.match(src, /<details/);
  assert.match(readFileSync('src/pages/Account.tsx', 'utf8'), /<Connecteurs \/>/);
  assert.ok(existsSync('docs/max/CONNECTEURS.md'));
});
