import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { isNetworkFailure, runQueue, signatureError, sniffFormat } from '../src/lib/depot.ts';
import { expandArchives } from '../src/lib/archives.ts';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const PDF = strToU8('%PDF-1.7\n');
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]);

test('signature : PDF, PNG, JPEG et ZIP reconnus à leurs premiers octets', () => {
  assert.equal(sniffFormat(PDF), 'pdf');
  assert.equal(sniffFormat(PNG), 'png');
  assert.equal(sniffFormat(JPEG), 'jpeg');
  assert.equal(sniffFormat(ZIP), 'zip');
  assert.equal(sniffFormat(strToU8('simple note')), null);
  assert.equal(sniffFormat(new Uint8Array(0)), null);
});

test('signature : un fichier conforme à son extension est accepté', () => {
  assert.equal(signatureError('a.pdf', PDF), null);
  assert.equal(signatureError('a.PNG', PNG), null);
  assert.equal(signatureError('a.jpg', JPEG), null);
  assert.equal(signatureError('a.jpeg', JPEG), null);
  assert.equal(signatureError('a.docx', ZIP), null);
  assert.equal(signatureError('a.txt', strToU8('bonjour')), null);
  // PDF précédé de quelques octets (toléré par la norme) : accepté pour un .pdf uniquement.
  assert.equal(signatureError('scan.pdf', strToU8('\n\n%PDF-1.4')), null);
  assert.equal(signatureError('note.txt', strToU8('le fichier commence par %PDF-')), null);
});

test('signature : une extension qui ment est refusée avec le format réel nommé', () => {
  assert.match(signatureError('photo.pdf', PNG)!, /« photo\.pdf » : le contenu est une image PNG, pas un fichier \.pdf/);
  assert.match(signatureError('contrat.png', PDF)!, /un PDF/);
  assert.match(signatureError('note.txt', ZIP)!, /une archive ZIP/);
  assert.match(signatureError('lettre.docx', PDF)!, /un PDF/);
  assert.match(signatureError('faux.pdf', strToU8('<html>'))!, /ne correspond pas à un fichier \.pdf/);
});

test('file de dépôt : jamais plus de 3 en parallèle, progression réelle, ordre conservé', async () => {
  let running = 0;
  let peak = 0;
  const progress: string[] = [];
  const r = await runQueue(
    [1, 2, 3, 4, 5, 6, 7],
    async (n) => {
      peak = Math.max(peak, ++running);
      await new Promise((res) => setTimeout(res, 5));
      running--;
      return n * 10;
    },
    { onProgress: (done, total) => progress.push(`${done} / ${total}`) },
  );
  assert.equal(peak, 3);
  assert.deepEqual(r.ok.map((o) => o.value), [10, 20, 30, 40, 50, 60, 70]);
  assert.equal(r.failed.length, 0);
  assert.equal(progress.at(-1), '7 / 7');
  assert.equal(progress.length, 7);
});

test('file de dépôt : échec réseau réessayé une fois ; un refus 4xx ne l’est pas ; les suivants continuent', async () => {
  const attempts: Record<string, number> = {};
  const r = await runQueue(['coupure', 'refus', 'panne', 'ok'], async (name, attempt) => {
    attempts[name] = attempt + 1;
    if (name === 'coupure' && attempt === 0) throw new TypeError('Failed to fetch');
    if (name === 'refus') throw Object.assign(new Error('trop gros'), { status: 413 });
    if (name === 'panne') throw new TypeError('Failed to fetch');
    return name;
  });
  assert.deepEqual(attempts, { coupure: 2, refus: 1, panne: 2, ok: 1 });
  assert.deepEqual(r.ok.map((o) => o.item), ['coupure', 'ok']);
  // Les fichiers restants ne sont jamais perdus : ils reviennent, avec leur motif.
  assert.deepEqual(r.failed.map((f) => f.item), ['refus', 'panne']);
  assert.equal((r.failed[0].error as { status: number }).status, 413);
  assert.equal(isNetworkFailure({ statusCode: '403' }), false);
  assert.equal(isNetworkFailure({ status: 500 }), true);
});

test('archive : taille totale décompressée plafonnée, rien n’est déposé au-delà', async () => {
  const z = zipSync({ 'a.pdf': strToU8('%PDF-' + 'x'.repeat(600)), 'b.pdf': strToU8('%PDF-' + 'y'.repeat(600)) });
  const trop = await expandArchives([new File([z as BlobPart], 'gros.zip')], 1000);
  assert.equal(trop.files.length, 0);
  assert.match(trop.skipped[0], /gros\.zip \(archive trop volumineuse une fois ouverte/);
  const ok = await expandArchives([new File([z as BlobPart], 'gros.zip')], 2000);
  assert.deepEqual(ok.files.map((f) => f.name), ['a.pdf', 'b.pdf']);
});

test('archive : archive imbriquée refusée (par extension ou par signature), le reste est déposé', async () => {
  const interne = zipSync({ 'secret.pdf': strToU8('%PDF-1.4') });
  const z = zipSync({ 'ok.pdf': strToU8('%PDF-1.4'), 'lot.zip': interne, 'deguisee.pdf': interne, 'courrier.docx': interne });
  const r = await expandArchives([new File([z as BlobPart], 'pieces.zip')]);
  assert.deepEqual(r.files.map((f) => f.name), ['ok.pdf', 'courrier.docx']);
  assert.equal(r.skipped.length, 2);
  for (const s of r.skipped) assert.match(s, /^(lot\.zip|deguisee\.pdf) \(archive rangée dans une archive/);
});

test('archive : au-delà de 250 fichiers, le surplus est signalé et non déposé', async () => {
  const entries: Record<string, Uint8Array> = {};
  for (let i = 0; i < 253; i++) entries[`p${i}.txt`] = strToU8('x');
  const r = await expandArchives([new File([zipSync(entries) as BlobPart], 'lot.zip')]);
  assert.equal(r.files.length, 250);
  assert.match(r.skipped[0], /^3 fichiers de lot\.zip \(au-delà de 250 fichiers par archive\)$/);
});

test('écran dossier : aucun lien signé au chargement, liste par tranches de 50, dépôt par file d’attente', () => {
  const src = readFileSync(new URL('../src/pages/DossierDetail.tsx', import.meta.url), 'utf8');
  const reload = src.slice(src.indexOf('async function reloadDocuments'), src.indexOf('async function reloadDeadlines'));
  assert.doesNotMatch(reload, /signDocument|createSignedUrl/);
  assert.match(src, /const PIECES_PAGE = 50;/);
  assert.match(src, /Afficher les \{Math\.min\(PIECES_PAGE, hiddenPieces\)\} suivantes/);
  const upload = src.slice(src.indexOf('async function handleUpload'), src.indexOf('async function handleRenameDoc'));
  assert.match(upload, /runQueue\(/);
  assert.match(upload, /fileSignatureError\(/);
  assert.doesNotMatch(src, /getPublicUrl/);
});
