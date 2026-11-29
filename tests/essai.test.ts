// Recette hébergée privée — page /essai et fonction essai-acces (logique pure, sans réseau).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { appelerEssai, echeanceLisible, lireJeton, messageRefus, sourcesExport, validerAvis } from '../src/lib/essai.ts';
import {
  egaliteConstante, hacherJeton, jetonValide, lireDemande, motDePasseAleatoire, origineAutorisee, purger, refusDepuisBase,
} from '../supabase/functions/essai-acces/logique.ts';

const J = 'a'.repeat(32) + '0123456789abcdef0123456789abcdef';
const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('jeton : 64 hexadécimaux seulement, lu dans l’adresse', () => {
  assert.equal(lireJeton(`?jeton=${J}`), J);
  assert.equal(lireJeton(`?jeton=${J.toUpperCase()}`), J);
  assert.equal(lireJeton('?jeton=abc'), null);
  assert.equal(lireJeton(`?jeton=${J}x`), null);
  assert.equal(lireJeton(''), null);
  assert.ok(jetonValide(J));
  assert.ok(!jetonValide(J.toUpperCase()) && !jetonValide(123) && !jetonValide(`${J} `));
});

test('empreinte : identique à sha256 de la base (encode(sha256(...), hex))', async () => {
  assert.equal(await hacherJeton(J), createHash('sha256').update(J, 'utf8').digest('hex'));
});

test('comparaison en temps constant : égalité stricte, longueurs différentes refusées', () => {
  assert.ok(egaliteConstante(J, J));
  assert.ok(!egaliteConstante(J, `${J.slice(0, 63)}b`));
  assert.ok(!egaliteConstante(J, J.slice(0, 63)));
  assert.ok(!egaliteConstante('', J));
});

test('mot de passe du testeur : aléatoire, 43 caractères sûrs, jamais deux fois le même', () => {
  const a = motDePasseAleatoire();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, motDePasseAleatoire());
});

test('origines : site de recette déclaré et local seulement ; jamais la production ni une origine absente', () => {
  const site = 'https://clairdossier-essai.vercel.app';
  assert.ok(origineAutorisee(site, `${site}/`));
  assert.ok(origineAutorisee('http://localhost:5173', site));
  assert.ok(!origineAutorisee('https://www.clair-dossier.com', site));
  assert.ok(!origineAutorisee('https://evil.example', site));
  assert.ok(!origineAutorisee(null, site));
  assert.ok(!origineAutorisee(site, 'pas une adresse'));
});

test('demande : entrer exige un jeton valide ; consentement seulement si vrai ; purge reconnue', () => {
  assert.deepEqual(lireDemande({ jeton: J }), { action: 'entrer', jeton: J, consentement: false });
  assert.deepEqual(lireDemande({ jeton: J, consentement: 'oui' }), { action: 'entrer', jeton: J, consentement: false });
  assert.deepEqual(lireDemande({ jeton: J, consentement: true }), { action: 'entrer', jeton: J, consentement: true });
  assert.deepEqual(lireDemande({ action: 'purge' }), { action: 'purge' });
  assert.equal(lireDemande({ jeton: 'x' }), null);
  assert.equal(lireDemande({ action: 'autre', jeton: J }), null);
  assert.equal(lireDemande(null), null);
});

test('refus de la base : codes clairs, aucun détail interne', () => {
  assert.deepEqual(refusDepuisBase('TESTEUR_EXPIRE'), { status: 410, code: 'expire' });
  assert.deepEqual(refusDepuisBase('ERROR: TESTEUR_REVOQUE'), { status: 410, code: 'revoque' });
  assert.deepEqual(refusDepuisBase('TESTEUR_JETON_INVALIDE'), { status: 404, code: 'jeton_invalide' });
  assert.deepEqual(refusDepuisBase('TESTEUR_ADRESSE_ADMIN'), { status: 403, code: 'compte_existant' });
  assert.deepEqual(refusDepuisBase('relation does not exist'), { status: 500, code: 'erreur' });
  for (const code of ['expire', 'revoque', 'jeton_invalide', 'efface', 'epuise', 'compte_existant', 'accord_requis', 'reseau', 'erreur']) {
    assert.ok(messageRefus(code).length > 20, code);
  }
  assert.equal(messageRefus('inconnu'), messageRefus('erreur'));
});

test('purge : fichiers puis compte, invitation vidée ; un échec n’arrête pas les suivants', async () => {
  const effaces: string[] = [];
  const marques: string[] = [];
  const bilan = await purger(
    [{ invitation_id: 'i1', user_id: 'u1' }, { invitation_id: 'i2', user_id: 'u2' }, { invitation_id: 'i3', user_id: null }, { invitation_id: 'i4', user_id: 'u4' }],
    async (u) => {
      effaces.push(u);
      if (u === 'u4') throw new Error('réseau');
      return u === 'u2' ? 'storage_failed' : 'deleted';
    },
    async (i) => (marques.push(i), true),
  );
  assert.deepEqual(bilan, { effaces: 2, echecs: 2 });
  assert.deepEqual(effaces, ['u1', 'u2', 'u4']);
  assert.deepEqual(marques, ['i1', 'i3'], 'invitation vidée seulement si le compte est supprimé');
});

function faux(status: number, body: unknown) {
  const appels: Array<{ url: string; init: RequestInit }> = [];
  const f = (async (url: string, init: RequestInit) => {
    appels.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, appels };
}

test('appel de la fonction : POST, en-têtes acceptés par CORS seulement, réponses traduites', async () => {
  const { f, appels } = faux(200, { consentement_requis: true, expires_at: '2026-12-06T10:00:00Z' });
  const o = { fetch: f, supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co/', anonKey: 'cle-publique' };
  assert.deepEqual(await appelerEssai(o, J, false), { etat: 'consentement', expiresAt: '2026-12-06T10:00:00Z' });
  assert.equal(appels[0].url, 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/essai-acces');
  assert.equal(appels[0].init.method, 'POST');
  assert.deepEqual(Object.keys(appels[0].init.headers as Record<string, string>).sort(), ['apikey', 'content-type']);
  assert.deepEqual(JSON.parse(String(appels[0].init.body)), { jeton: J, consentement: false });
  assert.deepEqual(await appelerEssai({ ...o, fetch: faux(200, { token_hash: 'h' }).f }, J, true), { etat: 'connexion', tokenHash: 'h' });
  assert.deepEqual(await appelerEssai({ ...o, fetch: faux(410, { error: 'expire' }).f }, J, true), { etat: 'refus', code: 'expire' });
  assert.deepEqual(await appelerEssai({ ...o, fetch: faux(500, 'x').f }, J, true), { etat: 'refus', code: 'erreur' });
  const panne = (async () => { throw new Error('hors ligne'); }) as unknown as typeof fetch;
  assert.deepEqual(await appelerEssai({ ...o, fetch: panne }, J, true), { etat: 'refus', code: 'reseau' });
});

test('avis : message obligatoire et borné, note facultative de 1 à 5', () => {
  assert.deepEqual(validerAvis({ message: '  Très clair. ', note: 5 }), { ok: true, avis: { message: 'Très clair.', note: 5 } });
  assert.deepEqual(validerAvis({ message: 'Bien', note: null }), { ok: true, avis: { message: 'Bien', note: null } });
  assert.equal(validerAvis({ message: '   ', note: 3 }).ok, false);
  assert.equal(validerAvis({ message: 'x'.repeat(2001), note: null }).ok, false);
  assert.equal(validerAvis({ message: 'ok', note: 6 }).ok, false);
  assert.equal(validerAvis({ message: 'ok', note: 2.5 }).ok, false);
});

test('export : pièces et rendus non supprimés, préfixés, contenu demandé au stockage', async () => {
  const demandes: string[] = [];
  const sources = sourcesExport(
    [
      { file_path: 'u/d/a.pdf', file_name: 'Contrat', kind: 'piece' },
      { file_path: 'u/d/r.pdf', file_name: 'Synthese.pdf', kind: 'deliverable' },
      { file_path: 'u/d/x.pdf', file_name: 'Ancien', kind: 'piece', deleted_at: '2026-11-01' },
      { file_path: '  ', file_name: 'vide', kind: 'piece' },
    ],
    async (p) => (demandes.push(p), new Blob(['x'])),
    (nom, chemin) => `${nom}${chemin.endsWith('.pdf') && !String(nom).endsWith('.pdf') ? '.pdf' : ''}`,
  );
  assert.deepEqual(sources.map((s) => s.name), ['piece-Contrat.pdf', 'rendu-Synthese.pdf']);
  await sources[1].getBlob();
  assert.deepEqual(demandes, ['u/d/r.pdf']);
});

test('échéance lisible à l’heure de Paris ; vide si absente ou invalide', () => {
  assert.match(echeanceLisible('2026-12-06T10:00:00Z'), /6 décembre/);
  assert.equal(echeanceLisible(null), '');
  assert.equal(echeanceLisible('nimporte'), '');
});

test('page : information avant tout compte (IA Anthropic, États-Unis, fictifs, 7 jours, droits), case d’accord, Mon compte ORIGINAL', () => {
  const page = lire('src/pages/Essai.tsx');
  for (const attendu of ['Anthropic', 'États-Unis', 'sous-traitant', 'fictifs ou réellement anonymisés', 'pseudonyme ne suffit pas', '7 jours, puis effacement', 'CNIL']) {
    assert.ok(page.includes(attendu), attendu);
  }
  assert.match(page, /type="checkbox"/);
  assert.match(page, /disabled=\{!accord\}/, 'aucune entrée sans accord');
  assert.match(page, /navigate\('\/compte', \{ replace: true \}\)/, 'redirection vers Mon compte d’origine');
  assert.match(page, /verifyOtp\(\{ token_hash: r\.tokenHash, type: 'magiclink' \}\)/, 'connexion par lien à usage unique');
  assert.match(page, /history\.replaceState\(null, '', '\/essai'\)/, 'jeton retiré de la barre d’adresse');
  for (const action of ['Exporter mes données', 'Supprimer mes données de test', 'Donner mon avis']) assert.ok(page.includes(action), action);
  assert.match(page, /requeteSuppression\(/, 'suppression par delete-account (fonction existante)');
  assert.match(page, /buildZip\(/, 'archive par la fonction existante');
  assert.match(page, /noindex/);
  assert.doesNotMatch(page, /buy\.stripe\.com|Pricing|tarifs/i, 'rien de commercial');
});

test('route /essai : seulement dans le build de recette (VITE_ESSAI=1), chunk éliminé ailleurs', () => {
  const app = lire('src/App.tsx');
  assert.match(app, /\{import\.meta\.env\.VITE_ESSAI === '1' && essaiRoute\(\)\}/);
  assert.match(lire('src/lib/essai-route.ts'), /\/\* @__PURE__ \*\/ lazy\(/);
});
