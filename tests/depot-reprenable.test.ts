// Dépôt reprenable des gros fichiers : découpage, reprise à partir de l'offset rendu par le serveur,
// progression, et déroulé complet contre un faux serveur TUS (avec coupures réseau).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MORCEAU_OCTETS,
  SEUIL_REPRENABLE_OCTETS,
  adresseEnvoi,
  decouper,
  deposerReprenable,
  estReprenable,
  libelleAvancement,
  metadonnees,
  morceauSuivant,
  offsetDeReprise,
  progression,
} from '../src/lib/depot-reprenable.ts';
import { buildCsp, SUPABASE_DEFAUT } from '../scripts/lib/csp.ts';

const MO = 1024 * 1024;

test('seuil : 6 Mo et moins gardent le dépôt simple, au-delà le dépôt reprenable', () => {
  assert.equal(MORCEAU_OCTETS, 6 * MO);
  assert.equal(SEUIL_REPRENABLE_OCTETS, 6 * MO);
  assert.equal(estReprenable(6 * MO), false);
  assert.equal(estReprenable(6 * MO + 1), true);
});

test('découpage : morceaux de 6 Mo contigus, le dernier plus court, rien de perdu', () => {
  assert.deepEqual(decouper(0), []);
  assert.deepEqual(decouper(5), [{ debut: 0, fin: 5 }]);
  assert.deepEqual(decouper(12 * MO), [{ debut: 0, fin: 6 * MO }, { debut: 6 * MO, fin: 12 * MO }]);
  const m = decouper(25 * MO);
  assert.equal(m.length, 5);
  assert.deepEqual(m.at(-1), { debut: 24 * MO, fin: 25 * MO });
  for (let i = 1; i < m.length; i++) assert.equal(m[i].debut, m[i - 1].fin);
  assert.equal(morceauSuivant(25 * MO, 25 * MO), null);
});

test('reprise : on repart exactement de l’offset du serveur, jamais d’une valeur douteuse', () => {
  assert.equal(offsetDeReprise('6291456', 25 * MO), 6 * MO);
  assert.deepEqual(morceauSuivant(offsetDeReprise('6291456', 25 * MO)!, 25 * MO), { debut: 6 * MO, fin: 12 * MO });
  // Morceau partiellement reçu avant la coupure : le suivant part du milieu.
  assert.deepEqual(morceauSuivant(offsetDeReprise('7000000', 25 * MO)!, 25 * MO), { debut: 7000000, fin: 7000000 + 6 * MO });
  assert.equal(offsetDeReprise('0', 10), 0);
  assert.equal(offsetDeReprise('10', 10), 10);
  for (const douteux of [null, undefined, '', '-1', '1.5', 'abc', '11', '1e3']) assert.equal(offsetDeReprise(douteux, 10), null, String(douteux));
});

test('progression : pourcentage réel, 100 seulement quand tout est reçu', () => {
  assert.equal(progression(0, 25 * MO), 0);
  assert.equal(progression(6 * MO, 25 * MO), 24);
  assert.equal(progression(25 * MO - 1, 25 * MO), 99);
  assert.equal(progression(25 * MO, 25 * MO), 100);
  assert.equal(libelleAvancement({}), null);
  assert.equal(libelleAvancement({ 'a.pdf': 100 }), null);
  assert.equal(libelleAvancement({ 'a.pdf': 42, 'b.pdf': 100 }), '« a.pdf » 42 %');
});

test('métadonnées TUS : valeurs en base64 (accents compris), champs vides omis', () => {
  const m = metadonnees({ bucketName: 'documents', objectName: 'u/d/1-relevé.pdf', contentType: undefined });
  assert.equal(m, `bucketName ${Buffer.from('documents').toString('base64')},objectName ${Buffer.from('u/d/1-relevé.pdf').toString('base64')}`);
});

test('adresse d’envoi : toujours sur l’origine du point d’accès (jeton jamais envoyé ailleurs)', () => {
  const p = 'https://x.supabase.co/storage/v1/upload/resumable';
  assert.equal(adresseEnvoi('/storage/v1/upload/resumable/abc', p), 'https://x.supabase.co/storage/v1/upload/resumable/abc');
  assert.equal(adresseEnvoi('https://x.supabase.co/storage/v1/upload/resumable/abc', p), 'https://x.supabase.co/storage/v1/upload/resumable/abc');
  assert.equal(adresseEnvoi('https://ailleurs.example/storage/v1/upload/resumable/abc', p), 'https://x.supabase.co/storage/v1/upload/resumable/abc');
  assert.equal(adresseEnvoi(null, p), null);
});

test('politique de sécurité du contenu : le point d’accès reprenable est sur l’origine Supabase déjà autorisée', () => {
  const csp = buildCsp('<html></html>', {});
  const connect = csp.split('; ').find((d) => d.startsWith('connect-src '))!;
  assert.ok(connect.split(' ').includes(new URL(`${SUPABASE_DEFAUT}/storage/v1/upload/resumable`).origin));
  // uploadVerified construit bien l'adresse à partir de la même origine.
  assert.match(readFileSync(new URL('../src/lib/document-links.ts', import.meta.url), 'utf8'), /VITE_SUPABASE_URL\)[^\n]*\/storage\/v1\/upload\/resumable/);
});

// ── Faux serveur TUS : garde les octets reçus, peut couper la connexion à la demande ──
function fauxServeur(taille: number, pannes: { patch?: number[]; perteReponse?: number[]; statuts?: Record<number, number> } = {}) {
  const recu = new Uint8Array(taille);
  let offset = 0;
  let patchs = 0;
  const journal: string[] = [];
  const entetesVus: Record<string, string>[] = [];
  const appel = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const h = init.headers as Record<string, string>;
    entetesVus.push(h);
    journal.push(`${init.method} ${h['Upload-Offset'] ?? ''}`.trim());
    if (init.method === 'POST') {
      assert.equal(h['Upload-Length'], String(taille));
      assert.equal(h['x-upsert'], 'false');
      return new Response(null, { status: 201, headers: { Location: '/storage/v1/upload/resumable/ID' } });
    }
    assert.ok(url.endsWith('/storage/v1/upload/resumable/ID'));
    if (init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'Upload-Offset': String(offset) } });
    const n = ++patchs;
    if (pannes.statuts?.[n]) return new Response(null, { status: pannes.statuts[n] });
    if (pannes.patch?.includes(n)) throw new TypeError('Failed to fetch');
    if (Number(h['Upload-Offset']) !== offset) return new Response(null, { status: 409 });
    const octets = new Uint8Array(await (init.body as Blob).arrayBuffer());
    assert.ok(octets.length <= 4, 'morceaux de la taille demandée');
    recu.set(octets, offset);
    offset += octets.length;
    // Octets reçus mais réponse perdue en route : le client doit redemander la position.
    if (pannes.perteReponse?.includes(n)) throw new TypeError('Failed to fetch');
    return new Response(null, { status: 204, headers: { 'Upload-Offset': String(offset) } });
  };
  return { appel, recu, journal, entetesVus, offset: () => offset };
}

const contenu = Uint8Array.from({ length: 10 }, (_, i) => i + 1);
const depot = (s: ReturnType<typeof fauxServeur>, plus: Record<string, unknown> = {}) => {
  const attentes: number[] = [];
  const progres: number[] = [];
  const p = deposerReprenable({
    pointAcces: 'https://x.supabase.co/storage/v1/upload/resumable',
    bucket: 'documents',
    chemin: 'u/d/1-a.pdf',
    fichier: new Blob([contenu]),
    typeContenu: 'application/pdf',
    cle: 'anon',
    jeton: async () => 'JETON',
    morceau: 4,
    fetch: s.appel,
    attendre: async (ms) => void attentes.push(ms),
    onProgress: (x) => progres.push(x),
    ...plus,
  });
  return { p, attentes, progres };
};

test('dépôt sans incident : création puis morceaux successifs, progression réelle, jeton à chaque requête', async () => {
  const s = fauxServeur(10);
  const { p, attentes, progres } = depot(s);
  await p;
  assert.deepEqual(s.journal, ['POST', 'PATCH 0', 'PATCH 4', 'PATCH 8']);
  assert.deepEqual([...s.recu], [...contenu]);
  assert.deepEqual(progres, [0, 40, 80, 100]);
  assert.deepEqual(attentes, []);
  for (const h of s.entetesVus) {
    assert.equal(h.authorization, 'Bearer JETON');
    assert.equal(h.apikey, 'anon');
    assert.equal(h['Tus-Resumable'], '1.0.0');
  }
});

test('coupure réseau : attente, HEAD, reprise à l’offset du serveur — fichier intact', async () => {
  const s = fauxServeur(10, { patch: [2], perteReponse: [4] });
  const { p, attentes } = depot(s);
  await p;
  // 2e envoi coupé avant réception → HEAD rend 4, on renvoie 4. Dernier envoi reçu mais réponse perdue → HEAD rend 10 : terminé, rien n'est renvoyé.
  assert.deepEqual(s.journal, ['POST', 'PATCH 0', 'PATCH 4', 'HEAD', 'PATCH 4', 'PATCH 8', 'HEAD']);
  assert.deepEqual([...s.recu], [...contenu]);
  assert.deepEqual(attentes, [2000, 2000], 'le compteur de reprises repart à zéro après un morceau réussi');
});

test('coupure durable : 3 reprises espacées puis échec réessayable (pas de boucle sans fin)', async () => {
  const s = fauxServeur(10, { patch: [1, 2, 3, 4, 5, 6] });
  const { p, attentes } = depot(s);
  await assert.rejects(p, (e: Error & { status?: number }) => e.status === undefined);
  assert.deepEqual(attentes, [2000, 5000, 10000]);
  assert.equal(s.offset(), 0);
});

test('refus du serveur (droits, taille) : remonté tout de suite avec son statut, sans nouvelle tentative', async () => {
  const s = fauxServeur(10, { statuts: { 1: 403 } });
  const { p, attentes } = depot(s);
  await assert.rejects(p, (e: Error & { status?: number }) => e.status === 403);
  assert.deepEqual(attentes, []);
  const s2 = fauxServeur(10);
  const refusCreation = depot(s2, { fetch: async () => new Response(null, { status: 413 }) });
  await assert.rejects(refusCreation.p, (e: Error & { status?: number }) => e.status === 413);
});

test('session expirée pendant l’envoi : arrêt net (401), aucun envoi sans jeton', async () => {
  const s = fauxServeur(10);
  const { p } = depot(s, { jeton: async () => { throw Object.assign(new Error('session expirée'), { status: 401 }); } });
  await assert.rejects(p, (e: Error & { status?: number }) => e.status === 401);
  assert.deepEqual(s.journal, []);
});
