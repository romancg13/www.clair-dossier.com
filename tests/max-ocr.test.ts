/**
 * Lecture des caractères (OCR) souveraine des scans et photos : passerelle (POST /v1/ocr, Tesseract simulé), client
 * du moteur documentaire (bascule A → B, panne passagère = reprise, absence = « lecture reportée »), puis lecture du
 * texte reconnu. Aucune donnée réelle, aucun Tesseract requis, aucun réseau hors 127.0.0.1.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync } from 'node:fs';
import { creerPasserelle, creerOcrTesseract } from '../scripts/max-souverain/passerelle.mjs';
import { preparePiece } from '../supabase/functions/_shared/engine/reading.ts';
import { readFileSync } from 'node:fs';
import { lireCaracteres, pagesNonLues, pieceDepuisOcr, repriseOcr, MOTIF_OCR_PAGES, MOTIF_OCR_REFUS, MOTIF_OCR_VIDE, OCR_PAGES_MAX } from '../supabase/functions/_shared/inference/ocr.ts';
import { DEFAUTS } from '../scripts/max-souverain/passerelle.mjs';
import { lireSouverain } from '../supabase/functions/_shared/inference/documents.ts';
import { EXTRACTION_JSON, ExtractionSchema, validateurZod } from '../supabase/functions/_shared/inference/schemas-v2.ts';

const JETON = 'j'.repeat(40);
const SECRET = 'NOM-CONFIDENTIEL-9921';
const serveurs: http.Server[] = [];
after(() => { for (const s of serveurs) s.closeAllConnections?.(), s.close(); });

const REGISTRE = {
  version: 'test',
  amonts: { A: { modele: 'reel-A', url: 'http://127.0.0.1:9', contexte_max: 8192 } },
  efforts: Object.fromEntries(['minimal', 'normal', 'ultra', 'extra'].map((e) => [`max-${e}`, { effort: e, plans: ['A'], max_tokens: 100, temperature: 0.1, reflexion: false }])),
};

async function passerelle(ocr: (octets: Buffer, type: string, delaiMs: number, signal?: AbortSignal) => Promise<string[]>) {
  const journal: any[] = [];
  const p = creerPasserelle({ registre: REGISTRE, jeton: JETON, options: { sondeMs: 0, ocr }, journal: (o: any) => journal.push(o) });
  const port = await p.ecouter(0, '127.0.0.1');
  serveurs.push(p.serveur);
  const envoyer = (corps: Uint8Array, type: string, jeton = JETON, signal?: AbortSignal) => fetch(`http://127.0.0.1:${port}/v1/ocr`, { method: 'POST', headers: { authorization: `Bearer ${jeton}`, 'content-type': type }, body: corps as BodyInit, signal });
  return { envoyer, journal };
}

test('passerelle /v1/ocr : authentifiée, types de fichier bornés, texte rendu par page, journal sans contenu', async () => {
  const recus: { taille: number; type: string }[] = [];
  const { envoyer, journal } = await passerelle(async (octets, type) => {
    recus.push({ taille: octets.length, type });
    return [`Mise en demeure adressée à ${SECRET}`, 'Échéance : 15 janvier 2027'];
  });
  const photo = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
  assert.equal((await envoyer(photo, 'image/jpeg', 'x'.repeat(40))).status, 401, 'sans le jeton : refus');
  assert.equal((await envoyer(photo, 'text/html')).status, 415, 'type non lu : refus');
  const r = await envoyer(photo, 'image/jpeg');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-max-ocr'), 'tesseract');
  assert.deepEqual((await r.json()).pages, [`Mise en demeure adressée à ${SECRET}`, 'Échéance : 15 janvier 2027']);
  assert.deepEqual(recus, [{ taille: 6, type: 'image/jpeg' }], 'octets transmis tels quels, une seule lecture');
  const ligne = journal.find((l) => l.route === '/v1/ocr' && l.statut === 200);
  assert.equal(ligne.pages, 2);
  assert.ok(!JSON.stringify(journal).includes(SECRET), 'aucun texte reconnu dans le journal');
});

test('passerelle /v1/ocr : Tesseract absent → 501 (non installé), échec de lecture → 503 avec Retry-After', async () => {
  const absent = await passerelle(async () => { throw Object.assign(new Error('spawn tesseract ENOENT'), { code: 'ENOENT' }); });
  assert.equal((await absent.envoyer(new Uint8Array([1]), 'application/pdf')).status, 501);
  const panne = await passerelle(async () => { throw new Error('tesseract a planté'); });
  const r = await panne.envoyer(new Uint8Array([1]), 'image/png');
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('retry-after'), '60');
});

test('Tesseract : PDF converti (pages bornées), pages lues dans l’ordre numérique, dossier temporaire effacé', async () => {
  const appels: { commande: string; args: string[] }[] = [];
  let dossier = '';
  const { writeFile } = await import('node:fs/promises');
  const { dirname, join } = await import('node:path');
  const lire = creerOcrTesseract({ pagesMax: 15, exec: async (commande: string, args: string[]) => {
    appels.push({ commande, args });
    if (commande === 'pdftoppm') {
      dossier = dirname(args.at(-1)!);
      for (const n of ['10', '2', '1']) await writeFile(join(dossier, `p-${n}.png`), 'x');
      return '';
    }
    return ` texte de ${args[0].split('/').pop()} \n`;
  } });
  const pages = await lire(Buffer.from('%PDF-1.4'), 'application/pdf', 10_000);
  assert.deepEqual(pages, ['texte de p-1.png', 'texte de p-2.png', 'texte de p-10.png']);
  assert.deepEqual(appels[0].args.slice(0, 4), ['-scale-to', '2400', '-l', '15'], 'taille des pages bornée en pixels (format démesuré réduit)');
  assert.ok(appels.slice(1).every((a) => a.commande === 'tesseract' && a.args.includes('fra+eng')));
  assert.equal(existsSync(dossier), false, 'aucune pièce ne reste sur le disque du serveur');
});

/* ── Client du moteur documentaire ─────────────────────────────────────── */

const MOTEURS = [{ url: 'https://a.exemple.test', jeton: 'ja', nom: 'principal' as const }, { url: 'https://b.exemple.test', jeton: 'jb', nom: 'secours' as const }];
const reseau = (gestion: (url: string, init: RequestInit) => Response | Promise<Response>) => (async (input: RequestInfo | URL, init?: RequestInit) => gestion(String(input), init!)) as typeof fetch;
const PAGE = 'Société Exemple Bâtiment SARL — mise en demeure de payer la somme de 4 210,00 € avant le 15/01/2027.';

test('client OCR : principal en panne → secours ; octets et type transmis, jeton de chaque moteur', async () => {
  const vus: string[] = [];
  const lu = await lireCaracteres({ moteurs: MOTEURS, delaiMs: 5_000, octets: new Uint8Array([7, 7]), type: 'image/png', fetch: reseau((url, init) => {
    vus.push(`${url} ${(init.headers as Record<string, string>).Authorization} ${(init.headers as Record<string, string>)['Content-Type']}`);
    return url.startsWith('https://a.') ? new Response('{}', { status: 502 }) : Response.json({ pages: [PAGE] });
  }) });
  assert.ok(lu.ok);
  assert.deepEqual(lu.pages, [PAGE]);
  assert.deepEqual(vus, ['https://a.exemple.test/v1/ocr Bearer ja image/png', 'https://b.exemple.test/v1/ocr Bearer jb image/png']);
});

test('client OCR : panne passagère → reprise demandée ; lecture non installée → pas de reprise (lecture reportée)', async () => {
  const injoignable = await lireCaracteres({ moteurs: MOTEURS, delaiMs: 5_000, octets: new Uint8Array([1]), type: 'application/pdf', fetch: reseau(() => Promise.reject(new TypeError('fetch failed'))) });
  assert.deepEqual(injoignable, { ok: false, reessayer: true, motif: 'lecture des caractères momentanément indisponible' });
  const absente = await lireCaracteres({ moteurs: MOTEURS, delaiMs: 5_000, octets: new Uint8Array([1]), type: 'application/pdf', fetch: reseau((url) => new Response('{}', { status: url.startsWith('https://a.') ? 404 : 501 })) });
  assert.deepEqual([absente.ok, !absente.ok && absente.reessayer], [false, false]);
  const illisible = await lireCaracteres({ moteurs: MOTEURS.slice(0, 1), delaiMs: 5_000, octets: new Uint8Array([1]), type: 'image/png', fetch: reseau(() => Response.json({ pages: [1, 2] })) });
  assert.deepEqual([illisible.ok, !illisible.ok && illisible.reessayer], [false, true], 'réponse non conforme : jamais prise pour du texte');
  await assert.rejects(lireCaracteres({ moteurs: [{ url: 'https://api.openai.com', jeton: 'x', nom: 'principal' }], delaiMs: 5_000, octets: new Uint8Array([1]), type: 'image/png', fetch: reseau(() => Response.json({ pages: [] })) }), /interdit/);
});

test('scan lu : texte reconnu → pièce lisible, puis lecture du texte (date et montant retrouvés) ; page blanche → motif clair', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const p = await preparePiece(png, 'photo-courrier.png', 'image/png');
  assert.ok(p.ok && p.piece.needsVision);
  assert.equal(pieceDepuisOcr(p.piece, ['  ', '…']), null);
  assert.match(MOTIF_OCR_VIDE, /sans texte reconnaissable/);
  const lisible = pieceDepuisOcr(p.piece, [PAGE]);
  assert.ok(lisible);
  assert.deepEqual([lisible.needsVision, lisible.pageTexts, lisible.pages], [false, [PAGE], 1]);
  const lu = await lireSouverain({ fournisseur: null, piece: lisible, fileName: 'photo-courrier.png', effort: 'minimal', systeme: 'extraction', schemaJson: EXTRACTION_JSON, valider: validateurZod(ExtractionSchema) });
  assert.ok(lu.data.dates.some((d) => d.date === '2027-01-15'), 'la date du courrier photographié est lue');
  assert.ok(lu.data.amounts.some((a) => a.amount === 4210), 'le montant du courrier photographié est lu');
});

test('passerelle /v1/ocr : délai propre à la pièce → 422 (définitif) ; client parti → calcul annulé, place rendue', async () => {
  const lente = await passerelle(async () => { throw Object.assign(new Error('délai'), { code: 'DELAI' }); });
  assert.equal((await lente.envoyer(new Uint8Array([1]), 'application/pdf')).status, 422);
  let signalRecu: AbortSignal | undefined;
  let fini = false;
  const p = await passerelle((_o, _t, _d, signal) => new Promise((_ok, ko) => {
    signalRecu = signal;
    signal!.addEventListener('abort', () => { fini = true; ko(Object.assign(new Error('tué'), { code: 'ABORT_ERR' })); });
  }));
  const client = new AbortController();
  const envoi = p.envoyer(new Uint8Array([1]), 'image/png', JETON, client.signal).catch(() => null);
  while (!signalRecu) await new Promise((r) => setTimeout(r, 5));
  client.abort();
  await envoi;
  for (let i = 0; i < 100 && !fini; i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(fini, 'connexion fermée par le client : pdftoppm / tesseract reçoivent le signal d’arrêt');
  assert.ok(DEFAUTS.ocrDelaiMs < 60_000, 'délai de la passerelle sous celui du client (ai-worker : 60 s) : réponse avant abandon');
});

test('client OCR : pièce refusée (413, 415, 422, 400) → refus définitif, motif clair, ni reprise ni envoi au secours', async () => {
  for (const statut of [400, 413, 415, 422]) {
    const vus: string[] = [];
    const lu = await lireCaracteres({ moteurs: MOTEURS, delaiMs: 5_000, octets: new Uint8Array([1]), type: 'application/pdf', fetch: reseau((url) => { vus.push(url); return new Response('{}', { status: statut }); }) });
    assert.ok(!lu.ok && !lu.reessayer, `${statut} : pas de reprise`);
    assert.equal(!lu.ok && lu.motifClient, MOTIF_OCR_REFUS);
    assert.equal(vus.length, 1, `${statut} : le secours ne reçoit pas la pièce`);
  }
});

test('pages : PDF numérisé de plus de 15 pages refusé avant l’envoi ; lecture partielle jamais présentée comme complète', () => {
  const piece = (pages: number) => ({ kind: 'pdf', mime: 'application/pdf', pages, pageTexts: null, text: null, needsVision: true, bytes: new Uint8Array() }) as any;
  assert.equal(OCR_PAGES_MAX, DEFAUTS.ocrPagesMax, 'même borne côté client et passerelle');
  assert.equal(pagesNonLues(piece(15)), null);
  assert.equal(pagesNonLues(piece(40)), MOTIF_OCR_PAGES);
  assert.equal(pagesNonLues(piece(12), 11), MOTIF_OCR_PAGES, 'une page manquante dans la réponse : refus, pas de lecture partielle');
  assert.equal(pagesNonLues(piece(12), 12), null);
});

test('ai-worker : quota et essai vérifiés AVANT la lecture des caractères (aucun calcul partagé hors quota)', () => {
  const src = readFileSync(new URL('../supabase/functions/ai-worker/index.ts', import.meta.url), 'utf8');
  const quota = src.indexOf("db.rpc('ai_quota_allows_pages'");
  const essai = src.indexOf('await stoppedByTrial(job, prepared.pages');
  const ocr = src.indexOf('await lireScan(prepared.scan');
  assert.ok(quota > 0 && essai > quota && ocr > essai, 'ordre : quota → essai → OCR');
});

test('reprise : panne de la lecture des caractères → nouvel essai après 15 min puis 2 h ; au dernier essai, lecture reportée', () => {
  assert.deepEqual([1, 2, 3].map((essai) => repriseOcr(essai, 3)), [15 * 60_000, 2 * 60 * 60_000, null]);
  assert.equal(repriseOcr(5, 6), 2 * 60 * 60_000, 'au-delà de la liste : la plus longue attente');
});
