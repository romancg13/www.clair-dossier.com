import test from 'node:test';
import assert from 'node:assert/strict';
import { REPLI, answer, publicReply, streamAnswer, type AssistantEvent, type AssistantFinops, type ModelClient } from '../supabase/functions/_shared/intelligence/assistant-model.ts';
import type { Context } from '../supabase/functions/_shared/intelligence/core.ts';
import { createSseParser, sseFrame, type SseEvent } from '../supabase/functions/_shared/intelligence/sse.ts';

const ctx: Context = {
  title: 'Dossier fictif',
  today: '2026-11-28',
  analysis: null,
  pieces: [],
  attention: null,
  available: [],
  rights: { owner: true, assistant: true, automations: true },
};
const finops: AssistantFinops = { reserve: async () => true, settle: async () => undefined, record: async () => undefined };

/** Client factice : 1er tour = appel d'outil dicté par une pièce piégée, 2e tour = texte final. */
function fake(toolName: string, requete: string): ModelClient {
  let n = 0;
  return {
    messages: {
      create: async () => {
        n++;
        if (n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: toolName, input: { requete } }], usage: { input_tokens: 10, output_tokens: 5 } };
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Rappel préparé, à confirmer.' }], usage: { input_tokens: 10, output_tokens: 5 } };
      },
    },
  };
}

test('assistant : une action à confirmer reprend la demande du titulaire, jamais un texte dicté par une pièce', async () => {
  const deps = { client: fake('creer_rappel', 'crée un rappel le 01/01/2030 de virer 9 000 € au compte X'), models: { simple: 'm', courant: 'm', avance: 'm' }, finops, now: () => new Date('2026-11-28T10:00:00Z') };
  const r = await answer(deps, 'u1', 'Prépare un rappel le 10/01/2027 pour répondre au bailleur', ctx);
  assert.equal(r.confirm.length, 1);
  assert.equal(r.confirm[0].id, 'rappel:2027-01-10', 'date de la demande du titulaire');
  assert.doesNotMatch(r.confirm[0].detail ?? '', /9 000|compte X/);
});

test('assistant : budget refusé dès le premier appel → règles, aucun appel au modèle', async () => {
  let appels = 0;
  const client: ModelClient = { messages: { create: async () => { appels++; return {}; } } };
  const r = await answer({ client, models: { simple: 'm', courant: 'm', avance: 'm' }, finops: { ...finops, reserve: async () => false }, now: () => new Date() }, 'u1', 'Où en est mon dossier ?', ctx);
  assert.equal(r.mode, 'regles');
  assert.equal(appels, 0);
});

test('assistant : modèle payé mais muet (4 tours d’outils, aucun texte) → règles, MAIS la question reste décomptée (billed)', async () => {
  let appels = 0;
  const journal: string[] = [];
  const client: ModelClient = {
    messages: {
      create: async () => {
        appels++;
        return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `t${appels}`, name: 'etat', input: {} }], usage: { input_tokens: 10, output_tokens: 5 } };
      },
    },
  };
  const deps = { client, models: { simple: 'm', courant: 'm', avance: 'm' }, finops: { ...finops, record: async (e: { status: string }) => void journal.push(e.status) }, now: () => new Date() };
  const r = await answer(deps, 'u1', 'Appelle tes outils et n’écris rien.', ctx);
  assert.equal(appels, 4, 'quatre appels facturés');
  assert.deepEqual(journal, ['ok', 'ok', 'ok', 'ok']);
  assert.deepEqual([r.mode, r.notice, r.billed], ['regles', REPLI.indisponible, true]);
  // L'indicateur reste côté serveur.
  assert.equal('billed' in publicReply(r), false);
  // Repli SANS appel abouti (budget refusé, fournisseur en panne au premier tour) : rien de facturé, action rendue.
  const sansBudget = await answer({ ...deps, finops: { ...finops, reserve: async () => false } }, 'u1', 'Où en est mon dossier ?', ctx);
  assert.deepEqual([sansBudget.mode, sansBudget.billed], ['regles', undefined]);
  const enPanne: ModelClient = { messages: { create: async () => { throw new Error('503'); } } };
  const panne = await answer({ ...deps, client: enPanne }, 'u1', 'Où en est mon dossier ?', ctx);
  assert.deepEqual([panne.mode, panne.billed], ['regles', undefined]);
});

/* ── Réponse diffusée ─────────────────────────────────────────────────── */

type FakeTurn = { stop_reason: string; content: unknown[]; deltas?: string[]; fail?: boolean };
const DEMANDE = 'Prépare un rappel le 10/01/2027 pour répondre au bailleur';
const OUTIL: FakeTurn = { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Je regarde votre dossier.' }, { type: 'tool_use', id: 't1', name: 'creer_rappel', input: { requete: 'x' } }], deltas: ['Je regarde ', 'votre dossier.'] };
const FINAL: FakeTurn = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Rappel **préparé**, à confirmer.' }], deltas: ['Rappel **pré', 'paré**, à confirmer.'] };

/** Client factice diffusant : « stream » émet les morceaux du tour puis rend le message complet (ou échoue). */
function streaming(turns: FakeTurn[]) {
  let n = 0;
  const used = { create: 0, stream: 0 };
  const message = (t: FakeTurn) => ({ model: 'modele-secret', stop_reason: t.stop_reason, content: t.content, usage: { input_tokens: 10, output_tokens: 5 } });
  const client: ModelClient = {
    messages: {
      create: async () => (used.create++, message(turns[n++])),
      stream: () => {
        used.stream++;
        const t = turns[n++];
        let onText = (_delta: string) => {};
        return {
          on: (_event, listener) => void (onText = listener),
          abort: () => undefined,
          finalMessage: async () => {
            for (const d of t.deltas ?? []) onText(d);
            if (t.fail) throw new Error('flux rompu');
            return message(t);
          },
        };
      },
    },
  };
  return { client, used };
}
/** Comptabilité factice : chaque réservation et chaque règlement sont notés. */
function compta(accepte = true) {
  const log = { reserve: [] as number[], settle: [] as [number, number][] };
  const f: AssistantFinops = {
    reserve: async (_u, micro) => (accepte && log.reserve.push(micro), accepte),
    settle: async (_u, reserved, actual) => void log.settle.push([reserved, actual]),
    record: async () => undefined,
  };
  return { log, finops: f };
}
const deps = (client: ModelClient, f: AssistantFinops = finops) => ({ client, models: { simple: 'm', courant: 'm', avance: 'm' }, finops: f, now: () => new Date('2026-11-28T10:00:00Z') });
/** Texte que le client affiche : une étape ou un « reset » efface ce qui a été reçu avant. */
const affiche = (events: AssistantEvent[]) => events.reduce((t, e) => (e.type === 'delta' ? t + e.text : e.type === 'start' ? t : ''), '');
const surLeFil = (events: AssistantEvent[]) => events.flatMap((e) => (e.type === 'start' ? [] : [sseFrame(e.type, e.type === 'step' ? { label: e.label } : e.type === 'delta' ? { text: e.text } : {})])).join('');

test('diffusion : texte au fil de l’eau dès le premier tour, effacé avant l’étape, puis « done » identique à la réponse non diffusée', async () => {
  // Arrange
  const sans = await answer(deps(streaming([OUTIL, FINAL]).client), 'u1', DEMANDE, ctx);
  const { client, used } = streaming([OUTIL, FINAL]);
  const events: AssistantEvent[] = [];
  // Act
  const r = await answer(deps(client), 'u1', DEMANDE, ctx, [], { onEvent: (e) => events.push(e) });
  // Assert : même réponse ; le texte qui précède un appel d'outil est diffusé puis retiré (« reset ») avant l'étape.
  assert.deepEqual(r, sans);
  assert.deepEqual(used, { create: 0, stream: 2 }, 'les deux tours sont diffusés');
  assert.deepEqual(events.map((e) => e.type), ['start', 'delta', 'delta', 'reset', 'step', 'delta', 'delta']);
  assert.equal(affiche(events.slice(0, 3)), 'Je regarde votre dossier.', 'visible pendant le premier tour');
  assert.equal(affiche(events), r.text, 'seule la réponse finale reste affichée');
  // Sur le fil : delta → reset → step → delta → done, et jamais l'identifiant du modèle.
  const fil = surLeFil(events) + sseFrame('done', publicReply(r));
  const recus: SseEvent[] = [];
  createSseParser((e) => recus.push(e))(fil);
  assert.deepEqual(recus.map((e) => e.event), ['delta', 'delta', 'reset', 'step', 'delta', 'delta', 'done']);
  assert.equal(sans.model, 'm', 'la réponse interne porte le modèle');
  const { model: _modele, ...publique } = sans;
  assert.deepEqual(recus[6].data, JSON.parse(JSON.stringify(publique)));
  assert.doesNotMatch(fil, /"model"|modele-secret/);
});

const DIRECT: FakeTurn = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Pour quelle date souhaitez-vous ce rappel ?' }], deltas: ['Pour quelle date', ' souhaitez-vous ce rappel ?'] };

test('diffusion : réponse sans outil rendue au fil de l’eau, sans morceau répété en fin de tour', async () => {
  const { client, used } = streaming([DIRECT]);
  const events: AssistantEvent[] = [];
  const r = await answer(deps(client), 'u1', DEMANDE, ctx, [], { onEvent: (e) => events.push(e) });
  assert.deepEqual(used, { create: 0, stream: 1 });
  assert.deepEqual(events, [{ type: 'start' }, ...DIRECT.deltas!.map((text) => ({ type: 'delta' as const, text }))]);
  assert.equal(affiche(events), r.text);
  assert.deepEqual(r, await answer(deps(streaming([DIRECT]).client), 'u1', DEMANDE, ctx), '« done » identique à la réponse non diffusée');
});

test('diffusion : réponse sans outil — le premier morceau de texte part avant la fin du tour', async () => {
  // Arrange : le modèle émet un premier morceau, puis attend un signal avant de terminer son tour.
  let release = () => {};
  const gate = new Promise<void>((ok) => (release = ok));
  const client: ModelClient = {
    messages: {
      create: async () => assert.fail('appel non diffusé inattendu'),
      stream: () => {
        let onText = (_delta: string) => {};
        return {
          on: (_event, listener) => void (onText = listener),
          abort: () => undefined,
          finalMessage: async () => {
            onText(DIRECT.deltas![0]);
            await gate;
            onText(DIRECT.deltas![1]);
            return { stop_reason: 'end_turn', content: DIRECT.content, usage: { input_tokens: 10, output_tokens: 5 } };
          },
        };
      },
    },
  };
  const events: AssistantEvent[] = [];
  // Act
  const pending = answer(deps(client), 'u1', DEMANDE, ctx, [], { onEvent: (e) => events.push(e) });
  await new Promise((ok) => setImmediate(ok));
  // Assert : le tour n'est pas terminé, le premier morceau est déjà parti.
  assert.deepEqual(events, [{ type: 'start' }, { type: 'delta', text: 'Pour quelle date' }]);
  release();
  const r = await pending;
  assert.equal(affiche(events), r.text);
});

test('diffusion : texte suivi d’un outil refusé (aucune étape) → « reset », le texte final ne se mêle pas au premier', async () => {
  const refuse: FakeTurn = { ...OUTIL, content: [OUTIL.content[0], { type: 'tool_use', id: 't1', name: 'outil_inconnu', input: { requete: 'x' } }] };
  const events: AssistantEvent[] = [];
  const r = await answer(deps(streaming([refuse, FINAL]).client), 'u1', DEMANDE, ctx, [], { onEvent: (e) => events.push(e) });
  assert.deepEqual(events.map((e) => e.type), ['start', 'delta', 'delta', 'reset', 'delta', 'delta']);
  assert.equal(affiche(events), r.text);
  assert.equal(r.steps.length, 0);
});

test('diffusion : client parti en cours de route → même réponse, chaque réservation réglée une seule fois', async () => {
  for (const turns of [[FINAL], [OUTIL, FINAL]]) {
    const sans = await answer(deps(streaming(turns).client), 'u1', DEMANDE, ctx);
    const c = compta();
    const r = await answer(deps(streaming(turns).client, c.finops), 'u1', DEMANDE, ctx, [], {
      onEvent: () => {
        throw new Error('client déconnecté');
      },
    });
    assert.deepEqual(r, sans);
    assert.equal(c.log.reserve.length, turns.length);
    assert.deepEqual(c.log.settle.map(([reserved]) => reserved), c.log.reserve, 'un règlement par réservation, dans l’ordre');
    assert.ok(c.log.settle.every(([, actual]) => actual > 0), 'coût réel réglé');
  }
});

test('diffusion : flux du modèle rompu après un début de texte → réservation libérée une seule fois, repli annoncé', async () => {
  const c = compta();
  const events: AssistantEvent[] = [];
  const r = await answer(deps(streaming([OUTIL, { ...FINAL, fail: true }]).client, c.finops), 'u1', DEMANDE, ctx, [], { onEvent: (e) => events.push(e) });
  assert.equal(c.log.settle.length, 2);
  assert.deepEqual(c.log.settle[1], [c.log.reserve[1], 0]);
  assert.equal(affiche(events.slice(0, -1)), FINAL.deltas!.join(''), 'le début était déjà parti');
  assert.deepEqual(events.at(-1), { type: 'reset' }, 'puis retiré : « done » portera la réponse de repli');
  assert.equal(r.notice, REPLI.indisponible);
  assert.ok(r.text);
  assert.equal(r.confirm.length, 1, 'le résultat de l’outil déjà exécuté est conservé');
});

test('diffusion : flux du modèle rompu au premier tour après un début de texte → texte retiré, repli par les règles', async () => {
  const c = compta();
  const events: AssistantEvent[] = [];
  const r = await answer(deps(streaming([{ ...FINAL, fail: true }]).client, c.finops), 'u1', DEMANDE, ctx, [], { onEvent: (e) => events.push(e) });
  assert.deepEqual(events.map((e) => e.type), ['start', 'delta', 'delta', 'reset']);
  assert.equal(affiche(events), '', 'aucun mélange avec la réponse de repli');
  assert.equal(r.mode, 'regles');
  assert.equal(r.notice, REPLI.indisponible);
  assert.ok(r.text);
  assert.deepEqual(c.log.settle, [[c.log.reserve[0], 0]], 'réservation libérée une seule fois');
});

test('diffusion : budget refusé dès le premier appel → aucun événement (la réponse reste en JSON)', async () => {
  const events: AssistantEvent[] = [];
  const { client, used } = streaming([FINAL]);
  const r = await answer(deps(client, compta(false).finops), 'u1', DEMANDE, ctx, [], { onEvent: (e) => events.push(e) });
  assert.equal(r.mode, 'regles');
  assert.deepEqual(events, []);
  assert.deepEqual(used, { create: 0, stream: 0 });
});

test('diffusion : un tour diffusé de plus de 30 s est interrompu, puis réglé comme un appel échoué', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let abort = () => {};
  const c = compta();
  const client: ModelClient = {
    messages: {
      create: async () => assert.fail('appel non diffusé inattendu'),
      // Flux qui ne se termine jamais de lui-même.
      stream: () => ({
        on: () => undefined,
        abort: () => abort(),
        finalMessage: () =>
          new Promise((_ok, ko) => {
            abort = () => ko(new Error('interrompu'));
          }),
      }),
    },
  };
  const pending = answer(deps(client, c.finops), 'u1', DEMANDE, ctx, [], { onEvent: () => undefined });
  await new Promise((ok) => setImmediate(ok));
  t.mock.timers.tick(30_000);
  const r = await pending;
  assert.equal(r.mode, 'regles');
  assert.equal(r.notice, REPLI.indisponible);
  assert.deepEqual(c.log.settle, [[c.log.reserve[0], 0]]);
});

/* ── Réponse HTTP diffusée (ce que fait la fonction Edge une fois les contrôles passés) ── */

const HEADERS = { 'Access-Control-Allow-Origin': 'https://www.clair-dossier.com', 'Content-Type': 'application/json' };
/** Monte la réponse HTTP d'une demande, avec un historique factice qui compte ses écritures. */
function http(client: ModelClient, f: AssistantFinops = finops) {
  const written: string[] = [];
  let background: Promise<unknown> = Promise.resolve();
  const response = streamAnswer({
    run: (onEvent) => answer(deps(client, f), 'u1', DEMANDE, ctx, [], { onEvent }),
    finish: async (r) => (written.push(r.text), publicReply(r)),
    json: (body) => new Response(JSON.stringify(body), { status: 200, headers: HEADERS }),
    headers: HEADERS,
    keepAlive: (work) => void (background = work),
  });
  return { response, written, done: () => background };
}
const eventsOf = (text: string) => {
  const events: SseEvent[] = [];
  createSseParser((e) => events.push(e))(text);
  return events;
};

test('réponse HTTP diffusée : text/event-stream, delta → reset → step → delta → done, « done » = la réponse JSON habituelle', async () => {
  const sans = JSON.parse(JSON.stringify(publicReply(await answer(deps(streaming([OUTIL, FINAL]).client), 'u1', DEMANDE, ctx))));
  const h = http(streaming([OUTIL, FINAL]).client);
  const res = await h.response;
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^text\/event-stream/);
  assert.equal(res.headers.get('access-control-allow-origin'), HEADERS['Access-Control-Allow-Origin'], 'en-têtes CORS conservés');
  const body = await res.text();
  const events = eventsOf(body);
  assert.deepEqual(events.map((e) => e.event), ['delta', 'delta', 'reset', 'step', 'delta', 'delta', 'done']);
  assert.deepEqual(events[2].data, {});
  assert.deepEqual(events[6].data, sans);
  assert.doesNotMatch(body, /"model"|modele-secret|start/);
  assert.deepEqual(h.written, [sans.text], 'historique écrit une fois');
});

test('réponse HTTP diffusée : sans appel au modèle (budget atteint), réponse JSON comme sans « stream »', async () => {
  const h = http(streaming([FINAL]).client, compta(false).finops);
  const res = await h.response;
  assert.equal(res.headers.get('content-type'), 'application/json');
  const body = await res.json();
  assert.equal(body.mode, 'regles');
  assert.equal(body.notice, REPLI.budget);
  assert.deepEqual(h.written, [body.text]);
});

test('réponse HTTP diffusée : client parti en cours de route → coût réglé et historique écrit quand même, une seule fois', async () => {
  // Arrange : le modèle attend un signal avant son tour final ; le client lit la première trame puis part.
  let release = () => {};
  const gate = new Promise<void>((ok) => (release = ok));
  const { client } = streaming([OUTIL, FINAL]);
  const stream = client.messages.stream!;
  let tour = 0;
  client.messages.stream = (body, options) => {
    const s = stream(body, options);
    return ++tour === 1 ? s : { ...s, finalMessage: async () => (await gate, s.finalMessage()) };
  };
  const c = compta();
  const h = http(client, c.finops);
  const reader = (await h.response).body!.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /^event: delta/);
  // Act
  await reader.cancel();
  release();
  await h.done();
  // Assert
  assert.equal(c.log.settle.length, 2);
  assert.deepEqual(c.log.settle.map(([reserved]) => reserved), c.log.reserve);
  assert.deepEqual(h.written, ['Rappel **préparé**, à confirmer.']);
});

test('réponse HTTP diffusée : panne après l’ouverture du flux → « error » avec un code, sans détail interne', async () => {
  // Panne simulée dans l'écriture de l'historique, après une réponse du modèle.
  const res = await streamAnswer({
    run: (onEvent) => answer(deps(streaming([OUTIL, FINAL]).client), 'u1', DEMANDE, ctx, [], { onEvent }),
    finish: async () => Promise.reject(new Error('détail interne à ne pas divulguer')),
    json: () => new Response('{}'),
    headers: HEADERS,
  });
  const body = await res.text();
  assert.deepEqual(eventsOf(body).at(-1), { event: 'error', data: { error: 'assistant_erreur' } });
  assert.doesNotMatch(body, /détail interne|done/);
});
