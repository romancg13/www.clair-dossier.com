// Assistant de la recette : aucun moteur d'IA, réponses par règles annoncées « Analyse locale indisponible »,
// isolement, historique privé, registre des consommations passées. Aucun appel réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryKv } from '../recette/server/kv.ts';
import { RecetteStore } from '../recette/server/store.ts';
import { engineDeps } from '../recette/server/engine-deps.ts';
import { handle, type ApiEnv } from '../recette/server/api.ts';
import { Finops, viewToContext } from '../recette/server/assistant.ts';
import { fixture } from './helpers/recette.ts';

test('plafond par compte : un compte épuisé n’en bloque pas un autre, la réservation refusée est rendue', async () => {
  const fin = new Finops(new MemoryKv(), () => new Date('2026-11-25T10:00:00Z'), { globalUsd: 2, perUserUsd: 0.02 });
  assert.equal(await fin.reserve('a', 15_000), true);
  assert.equal(await fin.reserve('a', 15_000), false, 'compte a au plafond');
  assert.equal(await fin.reserve('b', 15_000), true, 'compte b non affecté');
  assert.ok(Math.abs((await fin.overview()).reserve_usd - 0.03) < 1e-9, 'la réservation refusée est rendue au pot global');
});

test('réservations concurrentes : le plafond global n’est jamais dépassé', async () => {
  const fin = new Finops(new MemoryKv(), () => new Date('2026-11-25T10:00:00Z'), { globalUsd: 0.1, perUserUsd: 1 });
  const res = await Promise.all(Array.from({ length: 30 }, (_, i) => fin.reserve(`u${i}`, 10_000)));
  assert.equal(res.filter(Boolean).length, 10);
  assert.equal((await fin.overview()).seuil, '100');
});

/* ── Route : identité, propriété, abonnement, historique privé ── */
function api() {
  const store = new RecetteStore(new MemoryKv());
  const pending: Promise<unknown>[] = [];
  const e = { store, deps: async () => engineDeps(store, { ai: null, config: { consolidateDelayMs: 0 } }), secret: 'secret-de-test-0123456789', workerToken: 'w', cronSecret: 'c', siteUrl: 'http://127.0.0.1', adminPassword: null, aiLabel: 'règles', kickWorker: async () => undefined, waitUntil: (p: Promise<unknown>) => void pending.push(p.catch(() => undefined)), assistant: { finops: new Finops(store.kv, store.now, { globalUsd: 2, perUserUsd: 0.25 }) } } as unknown as ApiEnv;
  const user = () => {
    let cookie = '';
    return async (method: string, path: string, body?: unknown) => {
      const payload = body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body);
      const r = await handle(e, new Request(`https://recette.test${path}`, { method, headers: { 'x-clairdossier': '1', cookie, ...(body instanceof FormData || body === undefined ? {} : { 'content-type': 'application/json' }) }, body: payload }));
      const sc = r.headers.get('set-cookie');
      if (sc) cookie = sc.split(';')[0];
      return r;
    };
  };
  return { e, store, user, settle: async () => { while (pending.length) await pending.shift(); } };
}

test('route : conversation réelle sur une nouvelle pièce déposée, historique privé, isolement A/B, sans abonnement refusé', async () => {
  const { user, settle } = api();
  const a = user(), b = user(), s = user();
  await a('POST', '/api/demo/demarrer', { scenario: 'a' });
  await b('POST', '/api/demo/demarrer', { scenario: 'b' });
  await s('POST', '/api/demo/demarrer', { scenario: 'sans-abonnement' });
  const dA = (await (await a('GET', '/api/dossiers')).json()).dossiers[0].id;
  const form = new FormData();
  for (const n of ['Courrier-bailleur-2026-10-12.pdf', 'Releve-charges-2025.xlsx']) form.append('fichiers', new File([fixture(n)], n));
  assert.equal((await a('POST', `/api/dossiers/${dA}/pieces`, form)).status, 201);
  await settle();
  const r = await a('POST', `/api/dossiers/${dA}/assistant`, { message: 'Résume ce dossier' });
  assert.equal(r.status, 200);
  const rep = (await r.json()).reponse;
  assert.equal(rep.mode, 'regles');
  assert.equal(rep.notice, 'Analyse locale indisponible');
  assert.match(rep.text, /Verdier|3 480|charges/, 'réponse tirée du dossier de A');
  const h = await (await a('GET', `/api/dossiers/${dA}/assistant`)).json();
  assert.equal(h.historique.length, 2);
  // B : le dossier de A est introuvable, lecture comme écriture ; son propre historique est vide.
  assert.equal((await b('GET', `/api/dossiers/${dA}/assistant`)).status, 404);
  assert.equal((await b('POST', `/api/dossiers/${dA}/assistant`, { message: 'Résume' })).status, 404);
  assert.equal((await s('POST', `/api/dossiers/${dA}/assistant`, { message: 'Résume' })).status, 404);
  assert.equal((await a('POST', `/api/dossiers/${dA}/assistant/effacer`)).status, 200);
  assert.equal((await (await a('GET', `/api/dossiers/${dA}/assistant`)).json()).historique.length, 0);
  assert.equal((await a('POST', `/api/dossiers/${dA}/assistant`, { message: '   ' })).status, 400);
});

test('route : l’assistant répond par les règles et le dit ; supervision réservée à l’administration', async () => {
  const { user, settle } = api();
  const a = user();
  await a('POST', '/api/demo/demarrer', { scenario: 'a' });
  const dA = (await (await a('GET', '/api/dossiers')).json()).dossiers[0].id;
  const form = new FormData();
  form.append('fichiers', new File([fixture('Courrier-bailleur-2026-10-12.pdf')], 'Courrier-bailleur-2026-10-12.pdf'));
  await a('POST', `/api/dossiers/${dA}/pieces`, form);
  await settle();
  const rep = (await (await a('POST', `/api/dossiers/${dA}/assistant`, { message: 'Résume ce dossier.' })).json()).reponse;
  assert.equal(rep.mode, 'regles');
  assert.equal(rep.notice, 'Analyse locale indisponible');
  assert.ok(rep.text.length > 20);
  assert.equal((await a('GET', '/api/admin/ia')).status, 404);
});

test('vue de recette → contexte : aucune donnée ajoutée, pièces et dates reprises telles quelles', async () => {
  const { user, store, settle } = api();
  const a = user();
  await a('POST', '/api/demo/demarrer', { scenario: 'a' });
  const dA = (await (await a('GET', '/api/dossiers')).json()).dossiers[0].id;
  const form = new FormData();
  for (const n of ['Courrier-bailleur-2026-10-12.pdf', 'Releve-charges-2025.xlsx', 'Courriel-2026-10-20.eml']) form.append('fichiers', new File([fixture(n)], n));
  await a('POST', `/api/dossiers/${dA}/pieces`, form);
  await settle();
  const v = (await store.getView(dA))!.view as Parameters<typeof viewToContext>[0];
  const c = viewToContext(v, { rights: { owner: true, assistant: true, automations: true }, available: ['resume'] });
  assert.equal(c.analysis!.summary_short, v.tableau.situation);
  assert.equal(c.pieces.length, v.pieces.length);
  assert.equal(c.analysis!.facts.length, v.resume.facts.length);
  assert.equal(c.today, v.dossier.as_of.slice(0, 10));
});

test('planificateur : refusé sans preuve, accepté par la clé dérivée du secret serveur', async () => {
  const { e } = api();
  const call = (q: string, h: Record<string, string> = {}) => handle(e, new Request(`https://recette.test/api/cron${q}`, { headers: h }));
  const { sha } = await import('../recette/server/security.ts');
  assert.equal((await call('')).status, 401);
  assert.equal((await call('?k=0000')).status, 401);
  assert.equal((await call(`?k=${sha('autre:cron')}`)).status, 401);
  assert.equal((await call(`?k=${sha('w:cron')}`)).status, 200);
  assert.equal((await call('', { authorization: 'Bearer c' })).status, 200);
});

test('confirmation : un rappel devient une vraie échéance (une seule fois) ; une automatisation devient une fiche persistante exécutée par le planificateur', async () => {
  const { e, store, user } = api();
  const a = user(), b = user();
  await a('POST', '/api/demo/demarrer', { scenario: 'a' });
  await b('POST', '/api/demo/demarrer', { scenario: 'b' });
  const dA = (await (await a('GET', '/api/dossiers')).json()).dossiers[0].id;
  const rappel = { id: 'rappel:2099-03-12', kind: 'rappel', title: 'Rappel du 12/03/2099', detail: 'Vérifier le virement' };
  const r1 = await a('POST', '/api/automatisations', { action: rappel, dossier: dA });
  assert.equal(r1.status, 201);
  assert.match((await r1.json()).message, /12\/03\/2099/);
  assert.equal((await a('POST', '/api/automatisations', { action: rappel, dossier: dA })).status, 200, 'rejeu sans doublon');
  assert.equal((await store.listDeadlines(dA)).filter((d) => d.title === 'Vérifier le virement').length, 1);
  // B ne peut pas créer de rappel dans le dossier de A ; une date passée est refusée.
  assert.equal((await b('POST', '/api/automatisations', { action: rappel, dossier: dA })).status, 404);
  assert.equal((await a('POST', '/api/automatisations', { action: { ...rappel, id: 'rappel:2001-01-01' }, dossier: dA })).status, 400);
  // Automatisation en langage naturel → fiche réelle, visible du seul titulaire.
  const auto = await a('POST', '/api/automatisations', { texte: 'Chaque vendredi, analyse mes nouveaux documents, prépare un bilan et indique les actions nécessaires.' });
  assert.equal(auto.status, 201);
  const fiche = await auto.json();
  assert.match(fiche.message, /Enregistré/);
  assert.equal((await (await a('GET', '/api/automatisations')).json()).automatisations.length, 1);
  assert.equal((await (await b('GET', '/api/automatisations')).json()).automatisations.length, 0);
  // Le planificateur (navigateur fermé) répond et rend son rapport ; rien n'est dû avant vendredi.
  const { sha } = await import('../recette/server/security.ts');
  const tick = await (await handle(e, new Request(`https://recette.test/api/cron?k=${sha('w:cron')}`))).json();
  assert.equal(tick.ok, true);
  assert.ok(tick.automatisations && typeof tick.automatisations.executees === 'number');
});

test('coupe-circuit et pilotage par la route : réservé à l’administration, mémoire et centre d’actions isolés', async () => {
  const { reglerCoupeCircuit } = await import('../recette/server/pilotage.ts');
  const { sha } = await import('../recette/server/security.ts');
  const { e, user, store, settle } = api();
  const a = user(), b = user();
  await a('POST', '/api/demo/demarrer', { scenario: 'a' });
  await b('POST', '/api/demo/demarrer', { scenario: 'b' });
  // Un client ne voit ni ne règle le coupe-circuit.
  assert.equal((await a('GET', '/api/admin/coupe-circuit')).status, 404);
  assert.equal((await a('POST', '/api/admin/coupe-circuit', { ia: true })).status, 404);
  // Préférence du titulaire : invisible pour un autre compte.
  assert.equal((await a('POST', '/api/memoire', { texte: 'Signer « C. Roche »' })).status, 201);
  assert.equal((await a('POST', '/api/memoire', { texte: '  ' })).status, 400);
  assert.equal((await (await b('GET', '/api/memoire')).json()).preferences.length, 0);
  // Suppression de la préférence par son titulaire uniquement.
  const id = (await (await a('GET', '/api/memoire')).json()).preferences[0].id;
  assert.equal((await b('DELETE', `/api/memoire/${id}`)).status, 200);
  assert.equal((await (await a('GET', '/api/memoire')).json()).preferences.length, 1, 'B ne supprime pas la préférence de A');
  await a('DELETE', `/api/memoire/${id}`);
  assert.equal((await (await a('GET', '/api/memoire')).json()).preferences.length, 0);
  // Centre d'actions et planificateur : réponses propres au compte, sans passage enregistré au départ.
  assert.deepEqual((await (await a('GET', '/api/actions')).json()).priorites, []);
  assert.equal((await (await a('GET', '/api/planificateur')).json()).dernier_passage, null);
  // Coupe-circuit des automatisations : le passage est noté, rien n'est exécuté.
  await reglerCoupeCircuit(store, { ia: false, automatisations: true });
  const tick = await (await handle(e, new Request(`https://recette.test/api/cron?k=${sha('w:cron')}`, { headers: { 'user-agent': 'vercel-cron/1.0' } }))).json();
  assert.equal(tick.automatisations, null);
  const p = await (await a('GET', '/api/planificateur')).json();
  assert.equal(p.suspendu, true);
  assert.equal(p.dernier_passage_planifie.executees, null);
  await settle();
});
