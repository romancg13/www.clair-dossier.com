// Client de la fonction « fichier » : aucun lien durable, repli sur l'ancien lien réservé au titulaire et au seul
// cas où la fonction n'est pas en service, erreurs en français. Données fictives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type AccesFichier, creerFichier, FichierErreur } from '../src/lib/fichier.ts';

const DOC = '11111111-1111-4111-8111-111111111111';

function monter(reponse: () => Response | Promise<Response>, o: Partial<AccesFichier> = {}) {
  const vus = { requetes: [] as { url: string; init: RequestInit }[], liens: 0, telecharges: [] as string[] };
  const acces: AccesFichier = {
    base: () => ({ url: 'https://base.test/', cle: 'anon' }),
    fetch: (async (url: string, init: RequestInit) => {
      vus.requetes.push({ url, init });
      return reponse();
    }) as typeof fetch,
    session: async () => ({ jeton: 'jeton-a', utilisateur: 'u1' }),
    role: async () => 'titulaire',
    piece: async () => ({ user_id: 'u1', file_path: 'u1/d/a.pdf', file_name: 'a.pdf' }),
    lienSigne: async () => {
      vus.liens++;
      return 'https://base.test/ancien';
    },
    telecharger: (url, nom) => void vus.telecharges.push(`${url.split(':')[0]} ${nom}`),
    ...o,
  };
  return { vus, ...creerFichier(acces) };
}
const json = (statut: number, corps: unknown) => () => Response.json(corps, { status: statut });
const image = () => new Response('PNG', { headers: { 'content-type': 'image/png', 'x-pages': '4' } });
const echec = (code: string) => (e: unknown) => e instanceof FichierErreur && e.code === code && /^[A-ZÀ-Ý].+\.$/.test(e.message);

test('image : jeton dans l\'en-tête, jamais dans l\'adresse ; blob et nombre de pages', async () => {
  const f = monter(image);
  const r = await f.imagePage(DOC, 2);
  assert.match(r.url, /^blob:/);
  assert.equal(r.pages, 4);
  URL.revokeObjectURL(r.url);
  const { url, init } = f.vus.requetes[0];
  assert.equal(url, `https://base.test/functions/v1/fichier?document=${DOC}&usage=page&page=2`);
  assert.equal(new Headers(init.headers).get('authorization'), 'Bearer jeton-a');
  assert.equal(init.cache, 'no-store');
});

test('image : aucun repli quand la fonction manque ; réponse qui n\'est pas une image refusée ; abandon silencieux', async () => {
  const absente = monter(json(404, { code: 'NOT_FOUND' }));
  await assert.rejects(absente.imagePage(DOC, 1), echec('fonction_absente'));
  assert.equal(absente.vus.liens, 0);
  await assert.rejects(monter(() => new Response('<html>', { headers: { 'content-type': 'text/html' } })).imagePage(DOC, 1), echec('indisponible'));
  const c = new AbortController();
  await assert.rejects(monter(() => (c.abort(), image())).imagePage(DOC, 1, c.signal), { name: 'AbortError' });
});

test('original : téléchargement sous le nom du serveur', async () => {
  const f = monter(() => new Response('x', { headers: { 'content-disposition': "attachment; filename=\"e.pdf\"; filename*=UTF-8''%C3%A9.pdf" } }));
  await f.ouvrirOriginal(DOC);
  assert.deepEqual(f.vus.telecharges, ['blob é.pdf']);
  assert.equal(f.vus.liens, 0);
});

test('ancien lien : titulaire et fonction absente seulement', async () => {
  const passerelle = json(404, { code: 'NOT_FOUND', message: 'Requested function was not found' });
  const enPanne = () => Promise.reject(new TypeError('Failed to fetch'));
  for (const reponse of [passerelle, json(404, { error: 'PGRST202' }), json(404, { error: 'not_found' }), enPanne]) {
    const f = monter(reponse);
    await f.ouvrirOriginal(DOC);
    assert.deepEqual(f.vus.telecharges, ['https a.pdf']);
  }
  // Une autre personne que le titulaire : refus, aucun lien demandé.
  const autre = monter(passerelle, { piece: async () => ({ user_id: 'u2', file_path: 'u2/d/a.pdf', file_name: 'a.pdf' }) });
  await assert.rejects(autre.ouvrirOriginal(DOC), echec('acces_refuse'));
  assert.equal(autre.vus.liens, 0);
  // Coupure réseau : sans confirmation de la base, ou pour un membre, aucun repli.
  for (const role of [null, 'membre', 'refuse']) {
    const f = monter(enPanne, { role: async () => role });
    await assert.rejects(f.ouvrirOriginal(DOC), echec('reseau'));
    assert.equal(f.vus.liens, 0);
  }
  // La fonction a répondu : son refus est définitif, même pour le titulaire.
  for (const [statut, code, attendu] of [[403, 'acces_refuse', 'acces_refuse'], [404, 'fichier_absent', 'fichier_absent'], [503, 'indisponible', 'indisponible'], [500, 'server_misconfigured', 'indisponible'], [401, 'unauthorized', 'unauthorized']] as const) {
    const f = monter(json(statut, { error: code }));
    await assert.rejects(f.ouvrirOriginal(DOC), echec(attendu));
    assert.equal(f.vus.liens, 0);
  }
  await assert.rejects(monter(image, { session: async () => null }).ouvrirOriginal(DOC), echec('unauthorized'));
});

test('archive : contenu rendu par la fonction, ancien lien du titulaire seulement si elle manque', async () => {
  const texte = (o: Uint8Array) => new TextDecoder().decode(o);
  const direct = monter(() => new Response('contenu'));
  assert.equal(texte(await direct.octetsOriginal(DOC)), 'contenu');
  assert.equal(direct.vus.liens, 0);
  let appels = 0;
  const absente = monter(() => (appels++ ? new Response('ancien') : Response.json({ code: 'NOT_FOUND' }, { status: 404 })));
  assert.equal(texte(await absente.octetsOriginal(DOC)), 'ancien');
  assert.deepEqual(absente.vus.requetes.map((r) => r.url.split('?')[0]), ['https://base.test/functions/v1/fichier', 'https://base.test/ancien']);
  const refus = monter(json(403, { error: 'acces_refuse' }));
  await assert.rejects(refus.octetsOriginal(DOC), echec('acces_refuse'));
  assert.equal(refus.vus.liens, 0);
});
