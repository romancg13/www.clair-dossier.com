// Assistance, côté intervenant : l'affichage se ferme dès que le serveur ne confirme plus l'accès.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { INTERVALLE_VERIFICATION_MS, accesOuvert, estAutorise, messageErreur, surveiller, tempsRestant } from '../src/components/assistance/assistance.ts';

const OUI = { autorise: true, expire_at: '2026-12-30T12:00:00Z' };
const vider = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function banc(reponses: unknown[]) {
  const fenetre = new EventTarget();
  const doc = new EventTarget();
  const fins: string[] = [];
  let appels = 0;
  const suivi = surveiller({
    verifier: async () => {
      const r = reponses[Math.min(appels++, reponses.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    },
    surExpiration: () => {},
    surFin: (m) => fins.push(m),
    fenetre,
    document: doc,
  });
  return { fenetre, doc, fins, suivi, appels: () => appels };
}

test('seul un accord explicite autorise', () => {
  assert.equal(estAutorise(OUI), true);
  for (const r of [null, undefined, {}, [], 'true', { autorise: 'true' }, { autorise: 1 }, { autorise: false, motif: 'ACCES_REFUSE' }]) assert.equal(estAutorise(r), false);
});

test('vérifie toutes les 10 secondes et ferme au premier refus, une seule fois', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  assert.equal(INTERVALLE_VERIFICATION_MS, 10_000);
  const b = banc([OUI, { autorise: false }]);
  t.mock.timers.tick(9_999); await vider();
  assert.equal(b.appels(), 0);
  t.mock.timers.tick(1); await vider();
  assert.deepEqual([b.appels(), b.fins], [1, []]);
  t.mock.timers.tick(10_000); await vider();
  assert.deepEqual(b.fins, ['termine']);
  t.mock.timers.tick(60_000); b.fenetre.dispatchEvent(new Event('focus')); await b.suivi.verifier(); await vider();
  assert.deepEqual([b.appels(), b.fins], [2, ['termine']]);
});

test('vérifie au retour de focus, d\'onglet et de page', async () => {
  const b = banc([OUI]);
  b.fenetre.dispatchEvent(new Event('focus'));
  b.fenetre.dispatchEvent(new Event('pageshow'));
  b.doc.dispatchEvent(new Event('visibilitychange'));
  await vider();
  assert.equal(b.appels(), 3);
  b.suivi.arreter();
  b.fenetre.dispatchEvent(new Event('focus'));
  assert.equal(b.appels(), 3);
});

test('serveur injoignable : l\'affichage se ferme aussi', async () => {
  const b = banc([new Error('réseau')]);
  await b.suivi.verifier();
  assert.deepEqual(b.fins, ['indisponible']);
});

test('compte à rebours et accès en cours', () => {
  const t0 = Date.parse('2026-12-30T10:00:00Z');
  assert.equal(tempsRestant('2026-12-30T10:04:09Z', t0), '04 min 09 s');
  assert.equal(tempsRestant('2026-12-30T11:05:00Z', t0), '1 h 05 min');
  assert.equal(tempsRestant('2026-12-30T09:00:00Z', t0), '00 min 00 s');
  assert.equal(accesOuvert({ statut: 'accordee', expire_at: '2026-12-30T10:00:01Z' }, t0), true);
  assert.equal(accesOuvert({ statut: 'accordee', expire_at: '2026-12-30T10:00:00Z' }, t0), false);
  assert.equal(accesOuvert({ statut: 'revoquee', expire_at: '2026-12-31T10:00:00Z' }, t0), false);
  assert.doesNotMatch(messageErreur({ message: 'relation interne xyz' }), /xyz/);
});

test('visionneuse : ni téléchargement, ni export, ni impression, ni stockage local ; limite dite honnêtement', () => {
  const dossier = new URL('../src/components/assistance/', import.meta.url);
  const source = readdirSync(dossier).map((f) => readFileSync(new URL(f, dossier), 'utf8')).join('\n');
  for (const motif of [/\bdownload\b/, /window\.print|\.print\(/, /localStorage|sessionStorage|indexedDB|caches\./, /clipboard/, /createSignedUrl|signDocument|\.storage\b/, /window\.open/, /href=/]) {
    assert.doesNotMatch(source, motif);
  }
  assert.match(source, /print:hidden/);
  assert.match(source, /onCopy=\{bloquer\}/);
  assert.match(source, /URL\.revokeObjectURL/);
  assert.match(source, /photo de l'écran reste possible/);
});

test('sur site : l’intervenant trouve son écran dans Mon compte, seule page ouverte, et le mode d’emploi le dit', () => {
  const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const compte = lire('src/pages/Account.tsx');
  assert.match(compte, /SUR_SITE && isAdmin && \([^]{0,200}<AssistanceIntervenant dossiers=\{\[\]\} \/>/);
  assert.match(compte, /!SUR_SITE && isAdmin && \([^]*?to="\/admin"/, 'aucun renvoi vers une page fermée');
  const section = lire('deploy/sur-site/README.md').split(/^## /m).find((s) => s.startsWith('11.')) ?? '';
  assert.match(section, /compte\.sh assistance/);
  assert.doesNotMatch(section, /ne sait pas désigner/);
  assert.match(lire('deploy/sur-site/compte.sh'), /assistance/);
});
