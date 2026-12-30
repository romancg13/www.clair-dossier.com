import test from 'node:test';
import assert from 'node:assert/strict';
import { createSseParser, sseFrame, type SseEvent } from '../supabase/functions/_shared/intelligence/sse.ts';
import { streamAssistant, type AssistantProgress } from '../src/lib/assistant-stream.ts';

const REPLY = { text: 'Échéance le **10/01/2027** — à vérifier.\nRien d’autre.', steps: [{ tool: 'echeances', label: 'Lecture des échéances', ok: true }], sources: [], files: [], confirm: [], mode: 'modele' };
const FLUX = sseFrame('step', { label: 'Lecture des échéances' }) + sseFrame('delta', { text: 'Échéance le **10/01/2027**' }) + sseFrame('delta', { text: ' — à vérifier.\nRien d’autre.' }) + sseFrame('done', REPLY);
const ATTENDU: SseEvent[] = [
  { event: 'step', data: { label: 'Lecture des échéances' } },
  { event: 'delta', data: { text: 'Échéance le **10/01/2027**' } },
  { event: 'delta', data: { text: ' — à vérifier.\nRien d’autre.' } },
  { event: 'done', data: REPLY },
];

const parse = (chunks: string[]) => {
  const events: SseEvent[] = [];
  const feed = createSseParser((e) => events.push(e));
  chunks.forEach(feed);
  return events;
};

test('flux SSE : mêmes événements quel que soit le découpage des morceaux', () => {
  // Arrange / Act / Assert : toute coupure en deux, puis caractère par caractère.
  for (let i = 0; i <= FLUX.length; i++) assert.deepEqual(parse([FLUX.slice(0, i), FLUX.slice(i)]), ATTENDU, `coupure à ${i}`);
  assert.deepEqual(parse([...FLUX]), ATTENDU, 'caractère par caractère');
});

test('flux SSE : fins de ligne CRLF coupées, commentaires et trames illisibles ignorés', () => {
  const crlf = FLUX.replace(/\n/g, '\r\n');
  for (let i = 0; i <= crlf.length; i++) assert.deepEqual(parse([crlf.slice(0, i), crlf.slice(i)]), ATTENDU, `coupure à ${i}`);
  assert.deepEqual(parse([': ping\n\n', 'event: delta\ndata: {pas du json\n\n', sseFrame('delta', { text: 'ok' })]), [{ event: 'delta', data: { text: 'ok' } }]);
  assert.deepEqual(parse(['event: delta\ndata: {"text":"incomplet"}\n']), [], 'pas d’événement sans ligne vide finale');
});

/** Réponse HTTP factice dont le corps arrive en morceaux d'octets ; « cut » rompt le flux après le dernier morceau. */
function fakeFetch(chunks: Uint8Array[], o: { status?: number; type?: string; cut?: boolean } = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    let i = 0;
    const body = new ReadableStream<Uint8Array>({
      // Un morceau par lecture : une erreur émise plus tôt effacerait les morceaux encore en file.
      pull(c) {
        if (i < chunks.length) c.enqueue(chunks[i++]);
        else if (o.cut) c.error(new Error('connexion coupée'));
        else c.close();
      },
    });
    return new Response(body, { status: o.status ?? 200, headers: { 'Content-Type': o.type ?? 'text/event-stream; charset=utf-8' } });
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const bytes = (s: string) => new TextEncoder().encode(s);
const call = (f: typeof fetch, onProgress?: (e: AssistantProgress) => void) => streamAssistant({ url: 'https://exemple.test', anonKey: 'cle-publique', token: 'jeton', body: { dossier_id: 'd', message: 'm' }, onProgress, fetch: f });

test('appel diffusé : étapes et texte dans l’ordre, réponse finale = « done », même si un caractère est coupé entre deux morceaux', async () => {
  const all = bytes(FLUX);
  for (let i = 0; i <= all.length; i++) {
    const seen: AssistantProgress[] = [];
    const r = await call(fakeFetch([all.slice(0, i), all.slice(i)]).impl, (e) => seen.push(e));
    assert.deepEqual(r, { kind: 'reply', reply: REPLY }, `coupure à l’octet ${i}`);
    assert.deepEqual(seen.map((e) => e.type), ['step', 'delta', 'delta']);
    assert.equal(seen.flatMap((e) => (e.type === 'delta' ? [e.text] : [])).join(''), REPLY.text);
  }
});

test('appel diffusé : requête avec « stream: true », jeton et clé publique en en-têtes, jamais dans l’adresse', async () => {
  const f = fakeFetch([bytes(FLUX)]);
  await call(f.impl);
  assert.equal(f.calls[0].url, 'https://exemple.test/functions/v1/assistant');
  await streamAssistant({ url: 'https://exemple.test/', anonKey: 'k', token: 't', body: {}, fetch: f.impl });
  assert.equal(f.calls[1].url, 'https://exemple.test/functions/v1/assistant', 'barre finale de l’adresse tolérée');
  assert.deepEqual(JSON.parse(String(f.calls[0].init.body)), { dossier_id: 'd', message: 'm', stream: true });
  assert.deepEqual(f.calls[0].init.headers, { Authorization: 'Bearer jeton', apikey: 'cle-publique', 'Content-Type': 'application/json' });
});

test('appel diffusé : réponse JSON (serveur sans flux, ou réponse par les règles) acceptée telle quelle', async () => {
  assert.deepEqual(await call(fakeFetch([bytes(JSON.stringify(REPLY))], { type: 'application/json' }).impl), { kind: 'reply', reply: REPLY });
  assert.deepEqual(await call(fakeFetch([bytes('{"text":"sans tableaux"}')], { type: 'application/json' }).impl), { kind: 'failed', partial: '' }, 'réponse mal formée refusée');
});

test('appel diffusé : refus de la fonction (409, 429) distingué d’une panne, qui laisse sa chance à l’appel habituel', async () => {
  for (const status of [409, 429]) assert.deepEqual(await call(fakeFetch([bytes('{"error":"x"}')], { status, type: 'application/json' }).impl), { kind: 'refused' });
  for (const status of [401, 404, 500, 502]) assert.deepEqual(await call(fakeFetch([bytes('{"error":"x"}')], { status, type: 'application/json' }).impl), { kind: 'failed', partial: '' });
  assert.deepEqual(await call((async () => Promise.reject(new Error('hors ligne'))) as unknown as typeof fetch), { kind: 'failed', partial: '' });
});

test('appel diffusé : flux rompu avant tout texte → rien à afficher ; après → le texte déjà arrivé est rendu', async () => {
  const step = sseFrame('step', { label: 'Lecture des échéances' });
  const delta = sseFrame('delta', { text: 'Début de réponse' });
  assert.deepEqual(await call(fakeFetch([bytes(step)], { cut: true }).impl), { kind: 'failed', partial: '' });
  assert.deepEqual(await call(fakeFetch([bytes(step + delta)], { cut: true }).impl), { kind: 'failed', partial: 'Début de réponse' });
  assert.deepEqual(await call(fakeFetch([bytes(step + delta)]).impl), { kind: 'failed', partial: 'Début de réponse' }, 'flux clos sans « done »');
  assert.deepEqual(await call(fakeFetch([bytes(delta + sseFrame('error', { error: 'assistant_erreur' }))]).impl), { kind: 'failed', partial: 'Début de réponse' });
});

test('appel diffusé : une étape efface le texte reçu avant elle (ce n’était pas la réponse finale)', async () => {
  const flux = sseFrame('delta', { text: 'Je regarde.' }) + sseFrame('step', { label: 'Lecture des échéances' }) + sseFrame('delta', { text: 'Voici.' });
  assert.deepEqual(await call(fakeFetch([bytes(flux)], { cut: true }).impl), { kind: 'failed', partial: 'Voici.' });
});

test('appel diffusé : texte du premier tour puis étape → effacé ; « reset » efface aussi, sans étape ; « done » fait foi', async () => {
  const debut = sseFrame('delta', { text: 'Je regarde.' });
  const seen: AssistantProgress[] = [];
  // Outil refusé (aucune étape) ou flux du modèle rompu : « reset » seul.
  assert.deepEqual(await call(fakeFetch([bytes(debut + sseFrame('reset', {}))], { cut: true }).impl, (e) => seen.push(e)), { kind: 'failed', partial: '' });
  assert.deepEqual(seen, [{ type: 'delta', text: 'Je regarde.' }, { type: 'reset' }]);
  assert.deepEqual(await call(fakeFetch([bytes(debut + sseFrame('reset', {}) + sseFrame('delta', { text: 'Voici.' }))], { cut: true }).impl), { kind: 'failed', partial: 'Voici.' });
  // Réponse complète : le texte partiel, quel qu'il soit, est remplacé par « done ».
  assert.deepEqual(await call(fakeFetch([bytes(debut + sseFrame('reset', {}) + sseFrame('step', { label: 'Lecture des échéances' }) + sseFrame('delta', { text: 'Voi' }) + sseFrame('done', REPLY))]).impl), { kind: 'reply', reply: REPLY });
});

test('appel diffusé : erreur annoncée par le serveur avant tout texte = refus avec son code, donc aucun second appel', async () => {
  const flux = sseFrame('step', { label: 'Recherche dans le dossier' }) + sseFrame('error', { error: 'moteur_occupe' });
  assert.deepEqual(await call(fakeFetch([bytes(flux)]).impl), { kind: 'refused', code: 'moteur_occupe' });
});
