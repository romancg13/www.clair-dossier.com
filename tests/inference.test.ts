// Couche d'inférence souveraine : configuration, garde contre les API propriétaires, client OpenAI-compatible
// (reprise, diffusion, échéance), sorties JSON (extraction, réparation), efforts. Données 100 % synthétiques.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ErreurInference, type Fournisseur, type Resultat } from '../supabase/functions/_shared/inference/contrat.ts';
import { ErreurHoteInterdit, baseValide, creerSouverain, garderFetch, hoteInterdit, hotesAutorises, installerGarde, lireConfigInference } from '../supabase/functions/_shared/inference/souverain.ts';
import { completerTableaux, genererJson, premierObjetJson } from '../supabase/functions/_shared/inference/json.ts';
import { effortLecture, effortMaxOffre, effortPourNiveau, effortRetenu, effortSynthese, effortValide } from '../supabase/functions/_shared/inference/effort.ts';
import { extracteurReponse, validerDecision } from '../supabase/functions/_shared/inference/assistant.ts';

const env = (vars: Record<string, string>) => (n: string) => vars[n];
const MOTEURS = { MAX_INFERENCE_URL: 'https://moteur-a.exemple.test/', MAX_INFERENCE_TOKEN: 'jeton-a', MAX_INFERENCE_URL_B: 'https://moteur-b.exemple.test/v1', MAX_INFERENCE_TOKEN_B: 'jeton-b' };

test('configuration : MAX_PROVIDER absent = anthropic (production inchangée) ; valeur inconnue = règles, jamais une API propriétaire', () => {
  assert.equal(lireConfigInference(env({})).fournisseur, 'anthropic');
  assert.equal(lireConfigInference(env({ MAX_PROVIDER: ' Anthropic ' })).fournisseur, 'anthropic');
  assert.deepEqual(lireConfigInference(env({ MAX_PROVIDER: 'regles' })), { fournisseur: 'regles', moteurs: [] });
  const typo = lireConfigInference(env({ MAX_PROVIDER: 'souverin', ...MOTEURS }));
  assert.deepEqual([typo.fournisseur, typo.moteurs.length, typo.inconnu], ['regles', 0, 'souverin']);
  const c = lireConfigInference(env({ MAX_PROVIDER: 'souverain', ...MOTEURS }));
  assert.deepEqual(c.moteurs, [
    { url: 'https://moteur-a.exemple.test', jeton: 'jeton-a', nom: 'principal' },
    { url: 'https://moteur-b.exemple.test', jeton: 'jeton-b', nom: 'secours' },
  ]);
  // Moteur sans jeton, ou adresse refusée : ignoré.
  assert.equal(lireConfigInference(env({ MAX_PROVIDER: 'souverain', MAX_INFERENCE_URL: 'https://moteur-a.exemple.test' })).moteurs.length, 0);
});

test('configuration : adresse du moteur — HTTPS, ou HTTP local seulement ; jamais une API d’IA propriétaire', () => {
  assert.equal(baseValide('http://127.0.0.1:8080/v1/'), 'http://127.0.0.1:8080');
  assert.equal(baseValide('http://localhost:8080'), 'http://localhost:8080');
  for (const u of ['http://moteur.exemple.test', 'https://api.openai.com', 'https://api.anthropic.com/v1', 'https://eu.api.anthropic.com', 'https://user:pw@moteur.exemple.test', 'https://moteur.exemple.test/?k=1', 'ftp://x', 'pas une adresse', '']) {
    assert.equal(baseValide(u), null, u);
  }
});

test('garde : aucune requête ne part vers une API d’IA propriétaire (fetch injecté et fetch global)', async () => {
  const vus: string[] = [];
  const f = (async (input: RequestInfo | URL) => {
    vus.push(String(input));
    return new Response('{}');
  }) as typeof fetch;
  const garde = garderFetch(f);
  for (const u of ['https://api.anthropic.com/v1/messages', 'https://API.OPENAI.COM/v1/chat/completions', 'https://x.api.anthropic.com/', 'https://claude.ai/', new URL('https://api.mistral.ai/v1'), new Request('https://api.openai.com/v1/embeddings')]) {
    await assert.rejects(garde(u as RequestInfo), ErreurHoteInterdit);
  }
  assert.equal(vus.length, 0, 'rien n’est parti');
  assert.ok(hoteInterdit('pas une adresse'));
  assert.equal(hoteInterdit('https://anthropic.com.exemple.test/'), false, 'suffixe exact seulement');
  await garde('https://moteur-a.exemple.test/v1/chat/completions');
  assert.equal(vus.length, 1);
  // Installation sur un objet global (comme dans les fonctions Edge) : idempotente.
  const g = { fetch: f };
  installerGarde(g);
  installerGarde(g);
  await assert.rejects(g.fetch('https://api.openai.com/v1/models'), ErreurHoteInterdit);
  await g.fetch('https://projet.supabase.co/rest/v1/x');
  assert.equal(vus.length, 2);
});

test('garde souveraine : LISTE BLANCHE — Supabase, moteurs, vecteurs, e-mail si configuré ; tout autre hôte refusé avant envoi', async () => {
  const vus: string[] = [];
  const f = (async (input: RequestInfo | URL) => (vus.push(String(input)), new Response('{}'))) as typeof fetch;
  const env = (o: Record<string, string>) => (n: string) => o[n];
  const liste = hotesAutorises(env({
    SUPABASE_URL: 'https://projet.supabase.co', MAX_INFERENCE_URL: 'https://mac.exemple.test', MAX_INFERENCE_URL_B: 'https://gpu.exemple.test/v1',
    MAX_EMBEDDINGS_URL: 'https://api.openai.com/v1', RESEND_API_KEY: 're_test',
  }));
  assert.deepEqual(liste.sort(), ['api.resend.com', 'gpu.exemple.test', 'mac.exemple.test', 'projet.supabase.co'], 'un hôte propriétaire n’entre jamais dans la liste');
  assert.ok(!hotesAutorises(env({ SUPABASE_URL: 'https://projet.supabase.co' })).includes('api.resend.com'), 'e-mail non configuré : non autorisé');
  const g = { fetch: f };
  installerGarde(g, liste);
  for (const u of ['https://projet.supabase.co/rest/v1/x', 'https://mac.exemple.test/v1/chat/completions', 'https://gpu.exemple.test:8443/v1/x', 'https://api.resend.com/emails']) await g.fetch(u);
  for (const u of ['https://exfiltration.exemple.test/', 'https://projet.supabase.co.exemple.test/', 'https://api.openai.com/v1/embeddings', 'pas une adresse']) {
    await assert.rejects(g.fetch(u), ErreurHoteInterdit, u);
  }
  assert.equal(vus.length, 4, 'rien n’est parti hors liste');
});

type Appel = { url: string; init: RequestInit; corps: Record<string, unknown> };
function passerelle(rep: (a: Appel, n: number) => Response | Promise<Response>) {
  const appels: Appel[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const a = { url: String(input), init: init ?? {}, corps: JSON.parse(String(init?.body ?? '{}')) };
    appels.push(a);
    return rep(a, appels.length);
  }) as typeof fetch;
  return { f, appels };
}
const json = (corps: unknown, headers: Record<string, string> = {}, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json', ...headers } });
const choix = (texte: string, fin = 'stop') => ({ choices: [{ message: { role: 'assistant', content: texte }, finish_reason: fin }], usage: { prompt_tokens: 120, completion_tokens: 30 } });
const moteurs = lireConfigInference(env({ MAX_PROVIDER: 'souverain', ...MOTEURS })).moteurs;

test('client souverain : contrat OpenAI-compatible, modèle LOGIQUE envoyé, modèle réel et plan lus dans les en-têtes', async () => {
  const { f, appels } = passerelle(() => json(choix('bonjour'), { 'x-max-model': 'mlx-community/Ministral-3-14B-Instruct-2512-4bit', 'x-max-plan': 'A' }));
  const r = await creerSouverain({ moteurs, fetch: f, delaiMs: 5_000 }).generer({ effort: 'ultra', systeme: 'sys', messages: [{ role: 'user', content: 'q' }], maxTokens: 50, json: true });
  assert.equal(appels.length, 1);
  assert.equal(appels[0].url, 'https://moteur-a.exemple.test/v1/chat/completions');
  assert.equal((appels[0].init.headers as Record<string, string>).Authorization, 'Bearer jeton-a');
  assert.deepEqual([appels[0].corps.model, appels[0].corps.max_tokens, appels[0].corps.stream, appels[0].corps.response_format], ['max-ultra', 50, false, { type: 'json_object' }]);
  assert.deepEqual((appels[0].corps.messages as { role: string }[]).map((m) => m.role), ['system', 'user']);
  assert.deepEqual([r.texte, r.modele, r.plan, r.moteur, r.usage, r.coupe], ['bonjour', 'mlx-community/Ministral-3-14B-Instruct-2512-4bit', 'A', 'principal', { entree: 120, sortie: 30 }, false]);
});

test('client souverain : moteur principal en panne → moteur de secours ; les deux en panne → ErreurInference (sans détail)', async () => {
  const p = passerelle((a) => (a.url.includes('moteur-a') ? new Response('détail interne', { status: 503 }) : json(choix('ok'))));
  const r = await creerSouverain({ moteurs, fetch: p.f, delaiMs: 5_000 }).generer({ effort: 'normal', systeme: 's', messages: [], maxTokens: 10 });
  assert.deepEqual([r.moteur, r.plan, (p.appels[1].init.headers as Record<string, string>).Authorization], ['secours', 'B', 'Bearer jeton-b']);
  const ko = passerelle(() => Promise.reject(new TypeError('fetch failed')));
  await assert.rejects(creerSouverain({ moteurs, fetch: ko.f, delaiMs: 5_000 }).generer({ effort: 'normal', systeme: 's', messages: [], maxTokens: 10 }), (e: unknown) => e instanceof ErreurInference && e.message === 'moteur injoignable');
  assert.equal(ko.appels.length, 2);
  // Échéance dépassée : aucun appel (la fonction serait coupée) ; l'appelant passe aux règles.
  const rien = passerelle(() => json(choix('x')));
  await assert.rejects(creerSouverain({ moteurs, fetch: rien.f, delaiMs: 5_000 }).generer({ effort: 'normal', systeme: 's', messages: [], maxTokens: 10, echeance: Date.now() - 1 }), ErreurInference);
  assert.equal(rien.appels.length, 0);
});

test('client souverain : réponse diffusée (SSE OpenAI) — morceaux transmis, usage estimé, coupure signalée ; reprise annoncée', async () => {
  const sse = (morceaux: string[], fin: string) => {
    const lignes = [...morceaux.map((m) => `data: ${JSON.stringify({ choices: [{ delta: { content: m } }] })}\n\n`), `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: fin }] })}\n\n`, 'data: [DONE]\n\n'];
    const brut = lignes.join('');
    // Coupé au milieu d'une trame : l'analyseur doit recoller.
    return new Response(new ReadableStream({ start(c) { const enc = new TextEncoder(); c.enqueue(enc.encode(brut.slice(0, 17))); c.enqueue(enc.encode(brut.slice(17))); c.close(); } }), { headers: { 'content-type': 'text/event-stream', 'x-max-model': 'qwen3-8b', 'x-max-plan': 'B' } });
  };
  const recus: string[] = [];
  const { f, appels } = passerelle(() => sse(['Bon', 'jour'], 'length'));
  const r = await creerSouverain({ moteurs, fetch: f, delaiMs: 5_000 }).generer({ effort: 'minimal', systeme: 's', messages: [{ role: 'user', content: 'q' }], maxTokens: 10, onTexte: (t) => recus.push(t) });
  assert.deepEqual(recus, ['Bon', 'jour']);
  assert.equal(appels[0].corps.stream, true);
  assert.deepEqual([r.texte, r.modele, r.plan, r.coupe], ['Bonjour', 'qwen3-8b', 'B', true]);
  assert.ok(r.usage.entree > 0 && r.usage.sortie > 0);
  // Moteur principal coupé APRÈS avoir diffusé : le texte parti est annoncé abandonné avant le secours.
  let reprises = 0;
  let n = 0;
  const coupe = passerelle((a) =>
    a.url.includes('moteur-a')
      ? new Response(new ReadableStream({ pull(c) { if (n++ === 0) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Bo' } }] })}\n\n`)); else c.error(new Error('coupure')); } }))
      : sse(['Salut'], 'stop'),
  );
  const flux: string[] = [];
  const r2 = await creerSouverain({ moteurs, fetch: coupe.f, delaiMs: 5_000 }).generer({ effort: 'minimal', systeme: 's', messages: [], maxTokens: 10, onTexte: (t) => flux.push(t), onReprise: () => reprises++ });
  assert.deepEqual([flux, reprises, r2.texte, r2.moteur], [['Bo', 'Salut'], 1, 'Salut', 'secours']);
});

test('JSON : premier objet lisible (bloc ```json, texte autour, accolades dans les chaînes), sinon null', () => {
  assert.deepEqual(premierObjetJson('Voici :\n```json\n{"a": 1, "b": "x}y{"}\n```\nmerci'), { a: 1, b: 'x}y{' });
  assert.deepEqual(premierObjetJson('{mal formé} puis {"ok": true}'), { ok: true });
  assert.deepEqual(premierObjetJson('{"a": {"b": "\\"}"}}'), { a: { b: '"}' } });
  assert.equal(premierObjetJson('[1, 2]'), null);
  assert.equal(premierObjetJson('aucun objet'), null);
  assert.deepEqual(completerTableaux({ a: 1 }, { properties: { a: { type: 'number' }, l: { type: 'array' }, s: { type: 'string' } } }), { a: 1, l: [] });
});

/** Fournisseur factice : rend les textes dans l'ordre. */
function scenario(textes: (string | Error | { texte: string; coupe: boolean })[]): Fournisseur & { demandes: unknown[] } {
  const demandes: unknown[] = [];
  return {
    nom: 'souverain',
    demandes,
    async generer(d) {
      demandes.push(d);
      const t = textes[demandes.length - 1];
      if (t instanceof Error) throw t;
      const base: Resultat = { texte: '', modele: 'qwen3-8b', plan: 'B', moteur: 'principal', coupe: false, dureeMs: 7, usage: { entree: 10, sortie: 5 } };
      return typeof t === 'string' ? { ...base, texte: t } : { ...base, ...t };
    },
  };
}
const nombre = (d: unknown) => (typeof (d as { n?: unknown }).n === 'number' ? { ok: true as const, data: d as { n: number } } : { ok: false as const, error: 'n : nombre attendu' });

test('JSON : sortie invalide → UNE réparation avec l’erreur exacte ; deux échecs → échec rendu (usage compté), jamais une exception', async () => {
  const f = scenario(['pas de json', '{"n": 3}']);
  const r = await genererJson(f, { effort: 'normal', systeme: 'S', messages: [{ role: 'user', content: 'q' }], maxTokens: 10 }, { type: 'object' }, nombre);
  assert.deepEqual(r, { ok: true, data: { n: 3 }, modele: 'qwen3-8b', plan: 'B', usage: { entree: 20, sortie: 10 }, dureeMs: 14, essais: 2 });
  const second = f.demandes[1] as { messages: { role: string; content: string }[]; systeme: string; json: boolean };
  assert.match(second.messages.at(-1)!.content, /aucun objet JSON lisible/);
  assert.match(second.systeme, /FORMAT DE SORTIE OBLIGATOIRE/);
  assert.equal(second.json, true);
  const ko = await genererJson(scenario(['{"n": "x"}', '{"n": "y"}']), { effort: 'normal', systeme: 'S', messages: [], maxTokens: 10 }, {}, nombre);
  assert.deepEqual([ko.ok, ko.essais, ko.usage.entree], [false, 2, 20]);
  assert.match((ko as { erreur: string }).erreur, /n : nombre attendu/);
  // Sortie coupée : aucune réparation (la même demande serait coupée de même).
  const coupe = scenario([{ texte: '{"n": ', coupe: true }]);
  const rc = await genererJson(coupe, { effort: 'normal', systeme: 'S', messages: [], maxTokens: 10 }, {}, nombre);
  assert.deepEqual([rc.ok, coupe.demandes.length], [false, 1]);
  // Moteur injoignable : échec rendu, durée conservée.
  const panne = await genererJson(scenario([new ErreurInference('moteur injoignable', null, 30)]), { effort: 'normal', systeme: 'S', messages: [], maxTokens: 10 }, {}, nombre);
  assert.deepEqual([panne.ok, panne.dureeMs], [false, 30]);
  // La garde n'est jamais avalée.
  await assert.rejects(genererJson(scenario([new ErreurHoteInterdit('api.openai.com')]), { effort: 'normal', systeme: 'S', messages: [], maxTokens: 10 }, {}, nombre), ErreurHoteInterdit);
});

test('efforts : routage par règles, choix du client borné par l’offre, jamais au-delà', () => {
  assert.deepEqual(['simple', 'courant', 'avance'].map((t) => effortPourNiveau(t as 'simple')), ['minimal', 'normal', 'ultra']);
  assert.deepEqual([effortMaxOffre(null), effortMaxOffre('essentiel'), effortMaxOffre('entrepreneur'), effortMaxOffre('business-pme-50'), effortMaxOffre('inconnue')], ['normal', 'normal', 'ultra', 'extra', 'normal']);
  assert.equal(effortRetenu('normal', 'extra', 'ultra'), 'ultra', 'borné par l’offre');
  assert.equal(effortRetenu('ultra', 'minimal', 'extra'), 'minimal', 'le client peut demander moins');
  assert.equal(effortRetenu('ultra', null, 'normal'), 'normal', 'routage automatique borné aussi');
  assert.deepEqual([effortValide('extra'), effortValide('max'), effortValide(3)], ['extra', null, null]);
  assert.equal(effortLecture({ simple: true, fileName: 'contrat.pdf', pages: 2 }), 'minimal');
  assert.equal(effortLecture({ simple: false, fileName: 'Bail commercial.pdf', pages: 12 }), 'ultra');
  assert.equal(effortLecture({ simple: false, fileName: 'releve.pdf', pages: 12, extrait: 'Relevé de compte' }), 'normal');
  assert.deepEqual([effortSynthese({ pieces: 3, lots: 0 }), effortSynthese({ pieces: 9, lots: 0 }), effortSynthese({ pieces: 300, lots: 4 })], ['normal', 'ultra', 'extra']);
});

test('assistant : décision validée contre le registre fermé ; « reponse » diffusée au fil de l’eau sans le JSON brut', () => {
  const v = validerDecision(['etat', 'echeances']);
  assert.deepEqual(v({ reponse: ' Voici. ' }), { ok: true, data: { reponse: 'Voici.' } });
  assert.deepEqual(v({ outil: 'etat', arguments: { requete: 'où en est' } }), { ok: true, data: { outil: 'etat', requete: 'où en est' } });
  assert.deepEqual(v({ outil: 'echeances' }), { ok: true, data: { outil: 'echeances', requete: null } });
  const inconnu = v({ outil: 'supprimer_dossier', requete: 'x' });
  assert.equal(inconnu.ok, false);
  assert.match((inconnu as { error: string }).error, /outils permis : etat, echeances/);
  assert.equal(v({ reponse: '' }).ok, false);
  const morceaux: string[] = [];
  const lire = extracteurReponse((t) => morceaux.push(t));
  for (const c of ['{"rep', 'onse": "Lig', 'ne 1\\', 'nL\\u00e9', 'a \\"cité\\"', '" , "x": 1}']) lire(c);
  assert.equal(morceaux.join(''), 'Ligne 1\nLéa "cité"');
  const rien: string[] = [];
  const outil = extracteurReponse((t) => rien.push(t));
  outil('{"outil": "etat", "requete": "\\"reponse\\": \\"piège\\""}');
  assert.deepEqual(rien, []);
});
