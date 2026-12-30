// Fonction « fichier » : le stockage n'est touché qu'après un accord de la base, l'original n'est jamais remis au
// support, une révocation pendant le rendu bloque l'envoi, et la page rendue est une vraie image. Données fictives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { accesSupabase } from '../supabase/functions/fichier/acces.ts';
import { cheminAdmis, type Decision, type Deps, dispositionPiece, gerer, nomSur, OCTETS_MAX, texteFiligrane } from '../supabase/functions/fichier/gestionnaire.ts';
import { rendrePage, rotationExif } from '../supabase/functions/fichier/rendu.ts';
import { decoderWebp, dimensionsWebp } from '../supabase/functions/fichier/webp.ts';
import { buildDocx, buildXlsx } from '../supabase/functions/_shared/office.ts';

const WEBP = {
  vp8: 'UklGRnoAAABXRUJQVlA4IG4AAACQBQCdASo8ACgAPrVSpU2nJCOiKrQIAOAWiWMA0bkANBXQAKoAyQD9AACUHBLlF8G3yZsLYAD+694psPAij/5Z/7Lfeb2R9iVhA6qTpLyp6lDE3x+PAeFdCx38njxLmTM+q2IBPiAKkAI/AAAAAA==',
  vp8x: 'UklGRqoAAABXRUJQVlA4WAoAAAAQAAAAOwAAJwAAQUxQSBYAAAABDzD/ERGCMNtoJudPWYV7RvQ/wOo3VlA4IG4AAACQBQCdASo8ACgAPrVSpU2nJCOiKrQIAOAWiWMA0bkANBXQAKoAyQD9AACUHBLlF8G3yZsLYAD+694psPAij/5Z/7Lfeb2R9iVhA6qTpLyp6lDE3x+PAeFdCx38njxLmTM+q2IBPiAKkAI/AAAAAA==',
  vp8l: 'UklGRjwAAABXRUJQVlA4TC8AAAAvO8AJEBcwHgKBJMDBxxLIJifJf1HOf8C7QVHbNlA0joG4E+5eEf0PVTXvLoBHAgA=',
};
const DOC = '11111111-1111-4111-8111-111111111111';
const DOSSIER = '22222222-2222-4222-8222-222222222222';
const TITULAIRE = '33333333-3333-4333-8333-333333333333';
const SITE = 'https://www.clair-dossier.com';
const octets = (s: string) => new TextEncoder().encode(s);

async function pdf(pages = 2): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) d.addPage([595, 842]).drawText(`Contrat fictif, page ${i}`, { x: 60, y: 700, size: 24, font: f });
  return d.save();
}

/** Pixels RVB du PNG produit (filtre « Up » sur chaque ligne). */
function lirePng(png: Uint8Array): { largeur: number; hauteur: number; pixel: (x: number, y: number) => number[]; sombres: number } {
  const b = Buffer.from(png);
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const largeur = b.readUInt32BE(16);
  const hauteur = b.readUInt32BE(20);
  const brut = inflateSync(b.subarray(41, 41 + b.readUInt32BE(33)));
  const pas = largeur * 3 + 1;
  assert.equal(brut.length, pas * hauteur);
  for (let y = 1; y < hauteur; y++) for (let i = 1; i < pas; i++) brut[y * pas + i] = (brut[y * pas + i] + brut[(y - 1) * pas + i]) & 255;
  const pixel = (x: number, y: number) => [...brut.subarray(y * pas + 1 + x * 3, y * pas + 4 + x * 3)];
  let sombres = 0;
  for (let y = 0; y < hauteur; y++) for (let x = 0; x < largeur; x++) if (brut[y * pas + 1 + x * 3] < 100) sombres++;
  return { largeur, hauteur, pixel, sombres };
}

function monter(o: { decision?: Decision; nom?: string; chemin?: string; masquee?: boolean; contenu?: Uint8Array; type?: string; encore?: () => boolean; plus?: Partial<Deps> } = {}) {
  const appels: string[] = [];
  const deps: Deps = {
    origines: new Set([SITE, 'https://dossiers.exemple.test']),
    site: SITE,
    decider: async (jeton, _document, usage) => {
      appels.push(`decider:${jeton}:${usage}`);
      return o.decision ?? { autorise: true, role: 'titulaire' };
    },
    encoreAutorise: async (_jeton, dossier, role, usage) => {
      appels.push(`encore:${dossier === DOSSIER}:${role}:${usage}`);
      return o.encore?.() ?? true;
    },
    piece: async () => {
      appels.push('piece');
      return { chemin: o.chemin ?? `${TITULAIRE}/${DOSSIER}/1_piece.pdf`, nom: o.nom ?? 'Pièce.pdf', dossier: DOSSIER, titulaire: TITULAIRE, masquee: o.masquee ?? false };
    },
    objet: async () => {
      appels.push('objet');
      return new Response((o.contenu ?? octets('contenu')) as BodyInit, { headers: { 'content-type': o.type ?? 'text/html' } });
    },
    ...o.plus,
  };
  return { deps, appels };
}
const requete = (q = `document=${DOC}&usage=original`, entetes: Record<string, string> = { Authorization: 'Bearer jeton-a' }, method = 'GET') =>
  new Request(`https://x.test/functions/v1/fichier?${q}`, { method, headers: entetes });
const erreur = async (r: Response) => ((await r.json()) as { error: string }).error;

test('sans jeton : 401, ni base ni stockage consultés', async () => {
  for (const h of [{}, { Authorization: 'Basic abc' }, { Authorization: 'Bearer ' }] as Record<string, string>[]) {
    const { deps, appels } = monter();
    const r = await gerer(requete(undefined, h), deps);
    assert.equal(r.status, 401);
    assert.deepEqual(appels, []);
  }
});

test('paramètres invalides : 400 avant tout appel ; méthode refusée ; requête préalable', async () => {
  const { deps, appels } = monter();
  for (const q of ['', 'document=abc&usage=page', `document=${DOC}`, `document=${DOC}&usage=export`, `document=${DOC}&usage=page&page=0`, `document=${DOC}&usage=page&page=-1`, `document=${DOC}&usage=page&page=1e3`, `document=${DOC}%26select=*&usage=page`])
    assert.equal((await gerer(requete(q), deps)).status, 400, q);
  assert.equal((await gerer(requete(undefined, undefined, 'POST'), deps)).status, 405);
  const o = await gerer(requete(undefined, { origin: 'https://dossiers.exemple.test' }, 'OPTIONS'), deps);
  assert.equal(o.status, 204);
  assert.equal(o.headers.get('access-control-allow-origin'), 'https://dossiers.exemple.test');
  assert.match(o.headers.get('access-control-allow-headers')!, /authorization/);
  assert.equal((await gerer(requete(undefined, { origin: 'https://pirate.test' }, 'OPTIONS'), deps)).headers.get('access-control-allow-origin'), SITE);
  assert.deepEqual(appels, []);
});

test('refus de la base : 403 neutre et AUCUNE lecture avec la clé de service', async () => {
  for (const decision of [{ autorise: false }, { autorise: true }, { autorise: true, role: 'inconnu' }, { autorise: 'true' as unknown as boolean, role: 'titulaire' }]) {
    const { deps, appels } = monter({ decision });
    const r = await gerer(requete(), deps);
    assert.equal(r.status, 403);
    assert.equal(await r.text(), '{"error":"acces_refuse"}');
    assert.deepEqual(appels, ['decider:jeton-a:original']);
  }
});

test("support : l'original est refusé même si la base se trompait ; page : filigrane exigé et accord revérifié", async () => {
  const decision = { autorise: true, role: 'support', intervenant: 'Camille Essai' };
  const o = monter({ decision });
  assert.equal((await gerer(requete(), o.deps)).status, 403);
  assert.deepEqual(o.appels, ['decider:jeton-a:original']);

  let marque: string | null = null;
  const p = monter({ decision, plus: { maintenant: () => new Date('2026-12-30T01:44:00Z'), rendre: async (_o, _n, _p, f) => ((marque = f), { png: octets('PNG'), pages: 3 }) } });
  const r = await gerer(requete(`document=${DOC}&usage=page&page=2`), p.deps);
  assert.equal(r.status, 200);
  assert.equal(marque, 'Assistance — Camille Essai — 30/12/2026 02:44');
  assert.deepEqual(p.appels, ['decider:jeton-a:page', 'piece', 'objet', 'encore:true:support:page']);
  assert.equal(r.headers.get('x-pages'), '3');
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.equal(texteFiligrane('  ', new Date('2026-07-01T10:00:00Z')), 'Assistance — Support ClairDossier — 01/07/2026 12:00');
});

test("révocation pendant le rendu ou la lecture : rien n'est envoyé", async () => {
  for (const [decision, usage] of [
    [{ autorise: true, role: 'support', intervenant: 'X' }, 'page'],
    [{ autorise: true, role: 'membre' }, 'page'],
    [{ autorise: true, role: 'membre' }, 'original'],
  ] as const) {
    let accord = true;
    const { deps, appels } = monter({ decision, encore: () => accord, plus: { rendre: async () => ((accord = false), { png: octets('SECRET'), pages: 1 }) } });
    if (usage === 'original') accord = false;
    const r = await gerer(requete(`document=${DOC}&usage=${usage}`), deps);
    assert.equal(r.status, 403, `${decision.role} ${usage}`);
    assert.ok(appels.includes('objet'));
    assert.doesNotMatch(await r.text(), /SECRET|contenu/);
  }
});

test("trace impossible ou panne : refus, sans détail ni dans la réponse ni au journal technique", async (t) => {
  const journal: string[] = [];
  t.mock.method(console, 'error', (...a: unknown[]) => void journal.push(a.join(' ')));
  for (const casse of ['decider', 'piece', 'objet', 'encoreAutorise'] as const) {
    const { deps } = monter({ decision: { autorise: true, role: 'membre' }, plus: { [casse]: async () => { throw new Error(`Pièce secrète ${DOC}`); } } });
    const r = await gerer(requete(), deps);
    assert.equal(r.status, 503, casse);
    assert.equal(await erreur(r), 'indisponible');
  }
  assert.equal(journal.length, 4);
  assert.ok(journal.every((l) => l === '[fichier] indisponible'));
});

test('livrable non publié et chemin hors de l\'espace du titulaire : jamais lus', async () => {
  const m = monter({ masquee: true });
  assert.equal((await gerer(requete(), m.deps)).status, 403);
  assert.ok(!m.appels.includes('objet'));
  for (const chemin of [`${DOSSIER}/x/f.pdf`, `${TITULAIRE}/../${DOSSIER}/f.pdf`, `/${TITULAIRE}/f.pdf`, `${TITULAIRE}//f.pdf`, `${TITULAIRE}/./f.pdf`, TITULAIRE, `ai-review/${TITULAIRE}/f.pdf`]) {
    const x = monter({ chemin });
    assert.equal((await gerer(requete(), x.deps)).status, 404, chemin);
    assert.ok(!x.appels.includes('objet'), chemin);
  }
  assert.ok(cheminAdmis(`${TITULAIRE}/${DOSSIER}/f.pdf`, TITULAIRE));
});

test("original : flux complet, en-têtes de protection, type jamais exécutable quel que soit celui du stockage", async () => {
  const { deps } = monter({ nom: 'Été 2026 — bail.pdf' });
  const r = await gerer(requete(undefined, { Authorization: 'Bearer jeton-a', origin: SITE }), deps);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'contenu');
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-security-policy')!, /sandbox/);
  assert.equal(r.headers.get('access-control-expose-headers'), 'X-Pages, Content-Disposition');
  assert.equal(r.headers.get('content-disposition'), `attachment; filename="Ete 2026 _ bail.pdf"; filename*=UTF-8''%C3%89t%C3%A9%202026%20%E2%80%94%20bail.pdf`);
  for (const nom of ['page.html', 'dessin.svg', 'f.xhtml', 'x.xml', 'sans-extension'])
    assert.equal((await gerer(requete(), monter({ nom, chemin: `${TITULAIRE}/${DOSSIER}/f` }).deps)).headers.get('content-type'), 'application/octet-stream', nom);
});

test('nom de fichier hostile : ni en-tête injecté, ni chemin, ni caractère de direction', async () => {
  const hostiles = ['a"; filename="x.exe', 'a\r\nSet-Cookie: k=v.pdf', '../../etc/passwd', 'facture\u202Efdp.exe', '\ud800seul.pdf', '....', '', '%00.pdf', "l'acte (1)*.pdf", 'x'.repeat(5000) + '.pdf', '名前.pdf'];
  for (const nom of hostiles) {
    const r = await gerer(requete(), monter({ nom }).deps);
    assert.equal(r.status, 200, nom.slice(0, 20));
    assert.equal(r.headers.get('set-cookie'), null);
    const d = r.headers.get('content-disposition')!;
    assert.match(d, /^attachment; filename="[\x20-\x7e]*"; filename\*=UTF-8''[A-Za-z0-9%._!~-]+$/, d);
    assert.equal(d.split('"').length, 3);
    const complet = decodeURIComponent(d.split("UTF-8''")[1]);
    assert.doesNotMatch(complet, /[\\/"\r\n\u202a-\u202e]/);
    assert.ok(complet.length <= 130);
  }
  assert.equal(nomSur('Courrier', 'u/d/1_c.PDF'), 'Courrier.pdf');
  assert.equal(nomSur('', 'u/d/f'), 'document');
  assert.match(dispositionPiece('é.pdf'), /filename="e\.pdf"/);
});

test('délai dépassé, pièce trop lourde, file pleine', async () => {
  const lent = monter({ plus: { delaiMs: 20, piece: () => new Promise(() => {}) } });
  assert.equal((await gerer(requete(), lent.deps)).status, 504);

  const page = `document=${DOC}&usage=page`;
  const lourd = monter({ plus: { objet: async () => new Response('x', { headers: { 'content-length': String(OCTETS_MAX + 1) } }) } });
  assert.equal((await gerer(requete(page), lourd.deps)).status, 413);

  // Un seul rendu à la fois ; au-delà de huit demandes en attente, refus immédiat.
  let enCours = 0;
  let maximum = 0;
  let ouvrir = () => {};
  const verrou = new Promise<void>((r) => (ouvrir = r));
  const { deps } = monter({ plus: { rendre: async () => {
    maximum = Math.max(maximum, ++enCours);
    await verrou;
    enCours--;
    return { png: octets('PNG'), pages: 1 };
  } } });
  const demandes = Array.from({ length: 9 }, () => gerer(requete(page), deps));
  assert.equal((await demandes[8]).status, 503);
  ouvrir();
  assert.deepEqual((await Promise.all(demandes.slice(0, 8))).map((r) => r.status), Array(8).fill(200));
  assert.equal(maximum, 1);
});

test('vrai PDF : page rendue en PNG, nombre de pages, filigrane dans les pixels, hors bornes 404', async () => {
  const contenu = await pdf(2);
  const simple = await gerer(requete(`document=${DOC}&usage=page&page=1`), monter({ contenu }).deps);
  assert.equal(simple.status, 200);
  assert.equal(simple.headers.get('x-pages'), '2');
  const a = lirePng(new Uint8Array(await simple.arrayBuffer()));
  assert.deepEqual([a.largeur, a.hauteur], [1240, 1754]);
  assert.ok(a.sombres > 1000, 'le texte est dessiné');
  assert.deepEqual(a.pixel(5, 1500), [255, 255, 255]);

  const support = await gerer(requete(`document=${DOC}&usage=page&page=1`), monter({ contenu, decision: { autorise: true, role: 'support', intervenant: 'Zoë Łęcka' } }).deps);
  const b = lirePng(new Uint8Array(await support.arrayBuffer()));
  let teintes = 0;
  for (let y = 1000; y < 1754; y += 3) for (let x = 0; x < 1240; x += 3) if (a.pixel(x, y)[0] === 255 && b.pixel(x, y)[0] < 230) teintes++;
  assert.ok(teintes > 500, `filigrane visible sur le blanc (${teintes})`);

  const fin = await gerer(requete(`document=${DOC}&usage=page&page=3`), monter({ contenu }).deps);
  assert.equal(fin.status, 404);
  assert.equal(await erreur(fin), 'page_absente');
  assert.equal(fin.headers.get('x-pages'), '2');
});

test('le contenu de la réponse « page » ne contient jamais les octets déposés', async () => {
  const jpeg = Buffer.from(await (await import('node:fs/promises')).readFile(new URL('../public/og-default.jpg', import.meta.url)));
  const r = await rendrePage(jpeg, 'photo.jpg', 1, null);
  assert.ok(!Buffer.from(r.png).includes(jpeg.subarray(200, 260)));
  assert.deepEqual([lirePng(r.png).largeur, lirePng(r.png).hauteur], [1200, 630]);
  // Photo prise en portrait : l'orientation EXIF est appliquée.
  const exif = Buffer.from('ffe100224578696600004949' + '2a0008000000' + '0100' + '12010300' + '01000000' + '06000000' + '00000000', 'hex');
  const tournee = Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
  assert.equal(rotationExif(tournee), 90);
  assert.equal(rotationExif(jpeg), 0);
  const t = lirePng((await rendrePage(tournee, 'photo.jpg', 1, null)).png);
  assert.deepEqual([t.largeur, t.hauteur], [630, 1200]);
});

test('WebP : trois encodages lus et réencodés, transparence posée sur blanc', async () => {
  for (const [nom, base64] of Object.entries(WEBP)) {
    const o = Uint8Array.from(Buffer.from(base64, 'base64'));
    assert.deepEqual(dimensionsWebp(o), { largeur: 60, hauteur: 40 }, nom);
    const p = lirePng((await rendrePage(o, 'image.webp', 1, null)).png);
    assert.deepEqual([p.largeur, p.hauteur], [60, 40]);
    const [r, v] = p.pixel(8, 20);
    assert.ok(r > 170 && v < 60, `${nom} rouge à gauche : ${p.pixel(8, 20)}`);
    if (nom !== 'vp8') assert.ok(p.pixel(55, 20).every((c) => c > 245), `${nom} transparent à droite`);
  }
  await assert.rejects(decoderWebp(octets('RIFF0000WEBPVP8 illisible, trop court')));
});

test('Word, tableur, courriel et texte : aperçu du texte ; formats exécutables, abîmés ou inconnus : refus', async () => {
  const docx = buildDocx(Array.from({ length: 90 }, (_, i) => ({ kind: 'para' as const, text: `Paragraphe fictif ${i} — échéance prévue au bail.` })), 'Essai');
  const p1 = await rendrePage(docx, 'courrier.docx', 1, null);
  assert.ok(p1.pages >= 2);
  assert.ok(lirePng(p1.png).sombres > 5000);
  await assert.rejects(rendrePage(docx, 'courrier.docx', p1.pages + 1, null), { statut: 404, code: 'page_absente' });
  assert.equal((await rendrePage(buildXlsx([{ name: 'F', headers: ['Mois'], rows: [['Janvier']] }]), 't.xlsx', 1, null)).pages, 1);
  assert.equal((await rendrePage(octets('From: a@exemple.test\r\nSubject: Essai\r\n\r\nBonjour.'), 'm.eml', 1, null)).pages, 1);
  assert.equal((await rendrePage(Uint8Array.from(Buffer.from('Échéance', 'latin1')), 'note.txt', 1, null)).pages, 1);
  for (const [o, nom] of [
    [octets('<script>alert(1)</script>'), 'page.html'],
    [octets('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'dessin.svg'],
    [octets('%PDF-1.7 tronqué'), 'a.pdf'],
    [new Uint8Array(), 'vide.pdf'],
    [Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0), 'ancien.doc'],
    [Uint8Array.of(0x50, 0x4b, 3, 4, 0, 0), 'abime.docx'],
  ] as const)
    await assert.rejects(rendrePage(o, nom, 1, null), { statut: 415, code: 'apercu_impossible' }, nom);
  // Image annoncée géante : refusée sur son en-tête, avant tout décodage.
  const png = Buffer.alloc(40);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(png);
  png.writeUInt32BE(60000, 16);
  png.writeUInt32BE(60000, 20);
  await assert.rejects(rendrePage(png, 'bombe.png', 1, null), { statut: 413 });
});

test('accès réels : décision avec le jeton de la personne, clé de service seulement après l\'accord', async (t) => {
  const vus: { url: string; cle: string }[] = [];
  let autorise = false;
  let absente = false;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    vus.push({ url, cle: new Headers(init.headers).get('authorization')! });
    if (url.includes('/rpc/piece_ouvrir')) return absente ? Response.json({ code: 'PGRST202' }, { status: 404 }) : Response.json({ autorise, role: 'support', intervenant: 'X' });
    if (url.includes('/rpc/assistance_verifier')) return Response.json({ autorise: true });
    if (url.includes('/rest/v1/dossier_documents')) return Response.json([{ file_path: `${TITULAIRE}/${DOSSIER}/a b#é.pdf`, file_name: 'a.pdf', review_status: null, dossier_id: DOSSIER, dossiers: { user_id: TITULAIRE } }]);
    return new Response((await pdf(1)) as BodyInit);
  });
  const env: Record<string, string> = { SUPABASE_URL: 'http://base.test/', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', SITE_URL: 'https://dossiers.exemple.test/x' };
  const deps = accesSupabase((n) => env[n]);
  assert.ok(deps.origines.has('https://dossiers.exemple.test'));
  const q = `document=${DOC}&usage=page`;

  assert.equal((await gerer(requete(q), deps)).status, 403);
  assert.deepEqual(vus.map((v) => v.cle), ['Bearer jeton-a']);
  vus.length = 0;
  autorise = true;
  assert.equal((await gerer(requete(q), deps)).status, 200);
  assert.deepEqual(vus.map((v) => v.cle), ['Bearer jeton-a', 'Bearer service', 'Bearer service', 'Bearer jeton-a']);
  assert.equal(vus[2].url, `http://base.test/storage/v1/object/documents/${TITULAIRE}/${DOSSIER}/a%20b%23%C3%A9.pdf`);
  absente = true;
  const r = await gerer(requete(q), deps);
  assert.deepEqual([r.status, await erreur(r)], [404, 'PGRST202']);
  assert.equal((await gerer(requete(q), accesSupabase(() => undefined))).status, 500);
});
