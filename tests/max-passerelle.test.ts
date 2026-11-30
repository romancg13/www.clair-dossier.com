/**
 * Passerelle souveraine (scripts/max-souverain/passerelle.mjs) contre de FAUX serveurs mlx_lm locaux.
 * Aucune donnée réelle, aucun modèle chargé, aucun réseau hors 127.0.0.1.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { creerPasserelle, validerDemande, validerRegistre, creerFile } from '../scripts/max-souverain/passerelle.mjs';

const JETON = 'j'.repeat(40);
const SECRET = 'CONTENU-CONFIDENTIEL-4471';

type Comportement = 'ok' | 'erreur500' | 'lent' | 'refus400' | 'diffusion' | 'interminable';
interface Amont { port: number; recus: any[]; comportement: Comportement; relacher: () => void; serveur: http.Server; fermetures: number }

const serveurs: http.Server[] = [];
after(() => { for (const s of serveurs) s.closeAllConnections?.(), s.close(); });

async function faux(comportement: Comportement): Promise<Amont> {
  let relacher = () => {};
  const amont: Amont = { port: 0, recus: [], comportement, relacher: () => relacher(), serveur: null as any, fermetures: 0 };
  amont.serveur = http.createServer((req, res) => {
    if (req.url === '/health') { res.writeHead(200).end('{"status":"ok"}'); return; }
    let t = '';
    req.socket.once('close', () => amont.fermetures++);
    req.on('data', (c) => (t += c));
    req.on('end', async () => {
      const corps = JSON.parse(t);
      amont.recus.push(corps);
      const c = amont.comportement;
      if (c === 'erreur500') { res.writeHead(500).end('{"error":"oom"}'); return; }
      if (c === 'refus400') { res.writeHead(400).end('{"error":"max_tokens"}'); return; }
      if (c === 'lent') await new Promise<void>((ok) => { relacher = ok; });
      if (c === 'interminable') {
        // mlx qui génère : un jeton toutes les 20 ms tant que la connexion vit (comme mlx_lm.server en diffusion).
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const minuterie = setInterval(() => res.write(`data: ${JSON.stringify({ model: 'default_model', choices: [{ index: 0, delta: { content: 'x' } }] })}\n\n`), 20);
        res.on('close', () => clearInterval(minuterie));
        return;
      }
      if (c === 'diffusion') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ model: 'default_model', choices: [{ index: 0, delta: { content: 'Bon' } }] })}\n\n`);
        await new Promise<void>((ok) => { relacher = ok; });
        res.write(`data: ${JSON.stringify({ model: 'default_model', choices: [{ index: 0, delta: { content: 'jour' }, finish_reason: 'stop' }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ model: 'default_model', choices: [], usage: { prompt_tokens: 7, completion_tokens: 2 } })}\n\n`);
        res.end('data: [DONE]\n\n');
        return;
      }
      const texte = corps.messages[0].content.includes('JSON valide') ? '```json\n{"a":1}\n```' : 'réponse';
      if (corps.stream) {
        // Flux SSE comme mlx_lm.server : morceaux de texte, fin, usage, [DONE].
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const part of [texte.slice(0, 3), texte.slice(3)]) res.write(`data: ${JSON.stringify({ id: 'x', model: corps.model, choices: [{ index: 0, delta: { content: part } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ id: 'x', model: corps.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ id: 'x', model: corps.model, choices: [], usage: { prompt_tokens: 11, completion_tokens: 3 } })}\n\n`);
        res.end('data: [DONE]\n\n');
        return;
      }
      const r = JSON.stringify({ id: 'x', object: 'chat.completion', model: corps.model, choices: [{ index: 0, message: { role: 'assistant', content: texte }, finish_reason: 'stop' }], usage: { prompt_tokens: 11, completion_tokens: 3 } });
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(r) }).end(r);
    });
  });
  serveurs.push(amont.serveur);
  await new Promise<void>((ok) => amont.serveur.listen(0, '127.0.0.1', ok));
  amont.port = (amont.serveur.address() as any).port;
  return amont;
}

async function portLibre(): Promise<number> {
  const s = http.createServer();
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  const p = (s.address() as any).port;
  await new Promise<void>((ok) => s.close(() => ok()));
  return p;
}

function registre(ports: Record<string, number>, extra: Record<string, any> = {}) {
  const amonts: any = {};
  for (const [plan, port] of Object.entries(ports)) amonts[plan] = { modele: `reel-${plan}`, url: `http://127.0.0.1:${port}`, contexte_max: 8192, reflexion_commutable: plan === 'B', ...(extra[plan] ?? {}) };
  const plans = Object.keys(ports);
  return {
    version: 'test',
    amonts,
    efforts: {
      'max-minimal': { effort: 'minimal', plans, max_tokens: 100, temperature: 0.1, reflexion: false },
      'max-normal': { effort: 'normal', plans, max_tokens: 200, temperature: 0.2, reflexion: false },
      'max-ultra': { effort: 'ultra', plans, max_tokens: 300, temperature: 0.2, reflexion: false },
      'max-extra': { effort: 'extra', plans, max_tokens: 400, temperature: 0.2, reflexion: true },
    },
  };
}

async function demarrer(ports: Record<string, number>, options: Record<string, any> = {}) {
  const journal: any[] = [];
  const p = creerPasserelle({ registre: registre(ports), jeton: JETON, options: { sondeMs: 0, ...options }, journal: (o: any) => journal.push(o) });
  const port = await p.ecouter(0, '127.0.0.1');
  serveurs.push(p.serveur);
  const base = `http://127.0.0.1:${port}`;
  const appel = (corps: any, entetes: Record<string, string> = {}, signal?: AbortSignal) => fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${JETON}`, 'content-type': 'application/json', ...entetes }, body: typeof corps === 'string' ? corps : JSON.stringify(corps), signal });
  return { p, base, journal, appel };
}

const simple = (extra: Record<string, any> = {}) => ({ model: 'max-normal', messages: [{ role: 'user', content: `Résume : ${SECRET}` }], ...extra });

test('routes : /sante sans authentification au format du contrat (rien de plus), /metriques authentifiée, tout le reste 404', async () => {
  const a = await faux('ok');
  const { base, p } = await demarrer({ A: a.port });
  await p.sonder();
  const s = await (await fetch(`${base}/sante`)).json();
  assert.equal(s.ok, true);
  assert.deepEqual(s.modeles.map((m: any) => m.id), ['max-minimal', 'max-normal', 'max-ultra', 'max-extra']);
  assert.deepEqual(Object.keys(s.modeles[0]).sort(), ['charge', 'effort', 'id']);
  assert.equal(s.modeles[0].charge, true);
  assert.deepEqual(s.file, { en_cours: 0, en_attente: 0 });
  assert.match(s.version, /passerelle-max/);
  assert.deepEqual(Object.keys(s).sort(), ['file', 'modeles', 'ok', 'version'], 'ni métriques ni registre sans authentification');
  assert.equal((await fetch(`${base}/metriques`)).status, 401);
  const m = await (await fetch(`${base}/metriques`, { headers: { authorization: `Bearer ${JETON}` } })).json();
  assert.equal(m.registre, 'test');
  assert.equal(typeof m.metriques.demandes, 'number');
  for (const [methode, chemin] of [['GET', '/v1/chat/completions'], ['POST', '/v1/completions'], ['GET', '/v1/models'], ['GET', '/health'], ['POST', '/sante']]) {
    const r = await fetch(`${base}${chemin}`, { method: methode, headers: { authorization: `Bearer ${JETON}` } });
    assert.equal(r.status, 404, `${methode} ${chemin}`);
  }
});

test('authentification : 401 sans détail, jeton correct accepté, modèle réel dans les en-têtes', async () => {
  const a = await faux('ok');
  const { base, appel } = await demarrer({ A: a.port });
  const sans = await fetch(`${base}/v1/chat/completions`, { method: 'POST', body: JSON.stringify(simple()) });
  assert.equal(sans.status, 401);
  const faux1 = await fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${'k'.repeat(40)}` }, body: JSON.stringify(simple()) });
  assert.equal(faux1.status, 401);
  assert.doesNotMatch(await faux1.text(), /jeton|token|attendu|expected/i);
  const r = await appel(simple());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-max-model'), 'reel-A');
  assert.equal(r.headers.get('x-max-plan'), 'A');
  const o = await r.json();
  assert.equal(o.model, 'max-normal');
  assert.equal(o.choices[0].message.content, 'réponse');
  assert.equal(a.recus.length, 1);
  assert.equal(a.recus[0].model, 'default_model'); // jamais un chemin de modèle transmis à mlx
  assert.equal(a.recus[0].stream, true, 'amont TOUJOURS en diffusion (agrégée ici pour une réponse non diffusée)');
  assert.equal(o.usage.prompt_tokens, 11);
  const embed = await fetch(`${base}/v1/embeddings`, { method: 'POST', headers: { authorization: `Bearer ${JETON}` }, body: '{}' });
  assert.equal(embed.status, 501);
});

test('validation : paramètres inconnus ou dangereux, modèle inconnu, image, corps trop gros', async () => {
  const a = await faux('ok');
  const { appel } = await demarrer({ A: a.port });
  for (const corps of [
    simple({ adapters: '/tmp/x' }),
    simple({ draft_model: 'autre' }),
    simple({ chat_template_kwargs: { enable_thinking: true } }),
    simple({ logit_bias: { 1: 5 } }),
    { ...simple(), model: 'mlx-community/autre' },
    { model: 'max-normal', messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'http://exemple.invalid/a.png' } }] }] },
    { model: 'max-normal', messages: [] },
    simple({ temperature: 9 }),
    simple({ response_format: { type: 'json_schema' } }),
  ]) {
    const r = await appel(corps);
    assert.equal(r.status, 400, JSON.stringify(corps).slice(0, 80));
  }
  assert.equal((await appel('{pas du json')).status, 400);
  const gros = await appel({ model: 'max-normal', messages: [{ role: 'user', content: 'x'.repeat(2 * 1024 * 1024 + 10) }] });
  assert.equal(gros.status, 413);
  assert.equal(a.recus.length, 0);
});

test('corps trop gros sans Content-Length (envoi par morceaux) : 413 et non coupure muette', async () => {
  const a = await faux('ok');
  const { base } = await demarrer({ A: a.port });
  const statut = await new Promise<number>((ok, ko) => {
    const req = http.request(`${base}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${JETON}`, 'transfer-encoding': 'chunked' } }, (res) => { res.resume(); ok(res.statusCode!); });
    req.on('error', ko);
    const morceau = 'x'.repeat(256 * 1024);
    for (let i = 0; i < 9; i++) req.write(morceau);
    req.end();
  });
  assert.equal(statut, 413);
});

test('demande normalisée : plafond de jetons, consigne JSON, réflexion Qwen coupée hors « extra »', () => {
  const r = registre({ A: 1, B: 2 });
  const v: any = validerDemande(simple({ max_tokens: 99999, response_format: { type: 'json_object' } }), r);
  assert.equal(v.amont.max_tokens, 200);
  assert.equal(v.amont.messages[0].role, 'system');
  assert.match(v.amont.messages[0].content, /JSON/);
  assert.match(v.amont.messages[0].content, /Max/); // sinon le gabarit Ministral injecte « Le Chat »
  const avecSysteme: any = validerDemande({ model: 'max-normal', messages: [{ role: 'system', content: 'Consigne métier' }, { role: 'user', content: 'x' }] }, r);
  assert.equal(avecSysteme.amont.messages[0].content, 'Consigne métier');
  assert.equal(validerDemande({ ...simple(), tool_choice: 'required' }, r).erreur?.includes('tool_choice'), true);
  assert.throws(() => validerRegistre({ ...r, amonts: { A: { modele: 'x', url: 'http://10.0.0.2:8801', contexte_max: 10 } } }), /locale/);
});

test('réflexion : enable_thinking=false envoyé à l’amont commutable pour « normal », true pour « extra »', async () => {
  const a = await faux('erreur500');
  const b = await faux('ok');
  const { appel } = await demarrer({ A: a.port, B: b.port });
  assert.equal((await appel(simple())).status, 200);
  assert.equal((await appel({ ...simple(), model: 'max-extra' })).status, 200);
  assert.equal(a.recus[0].chat_template_kwargs, undefined);
  assert.deepEqual(b.recus.map((c) => c.chat_template_kwargs?.enable_thinking), [false, true]);
});

test('bascule A → B → C : erreur 500, port fermé, puis 503 quand tout est hors service', async () => {
  const a = await faux('erreur500');
  const b = await faux('erreur500');
  const c = await faux('ok');
  const { appel, journal } = await demarrer({ A: a.port, B: b.port, C: c.port });
  const r = await appel(simple());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-max-plan'), 'C');
  assert.equal(r.headers.get('x-max-model'), 'reel-C');
  assert.equal(journal.at(-1).bascules, 2);

  const ferme = await portLibre();
  const d = await faux('ok');
  const g2 = await demarrer({ A: ferme, B: d.port });
  const r2 = await g2.appel(simple());
  assert.equal(r2.headers.get('x-max-plan'), 'B');

  const tout = await demarrer({ A: (await faux('erreur500')).port, B: await portLibre() });
  const r3 = await tout.appel(simple());
  assert.equal(r3.status, 503);
  assert.ok(r3.headers.get('retry-after'));
});

test('json_object : les clôtures ```json renvoyées par le modèle sont retirées', async () => {
  const a = await faux('ok');
  const { appel } = await demarrer({ A: a.port });
  const o = await (await appel(simple({ response_format: { type: 'json_object' } }))).json();
  assert.deepEqual(JSON.parse(o.choices[0].message.content), { a: 1 });
});

test('erreur 400 de l’amont : renvoyée sans bascule', async () => {
  const a = await faux('refus400');
  const b = await faux('ok');
  const { appel } = await demarrer({ A: a.port, B: b.port });
  assert.equal((await appel(simple())).status, 400);
  assert.equal(b.recus.length, 0);
});

test('file bornée : concurrence 1, file de 1, la troisième demande reçoit 429 + Retry-After', async () => {
  const a = await faux('lent');
  const { appel, p } = await demarrer({ A: a.port }, { concurrence: 1, fileMax: 1 });
  const premiere = appel(simple());
  while (a.recus.length < 1) await new Promise((ok) => setTimeout(ok, 5));
  const seconde = appel(simple());
  while (p.sante().file.en_attente < 1) await new Promise((ok) => setTimeout(ok, 5));
  const troisieme = await appel(simple());
  assert.equal(troisieme.status, 429);
  assert.ok(Number(troisieme.headers.get('retry-after')) > 0);
  a.relacher();
  assert.equal((await premiere).status, 200);
  while (a.recus.length < 2) await new Promise((ok) => setTimeout(ok, 5));
  a.relacher();
  assert.equal((await seconde).status, 200);
  assert.equal(p.sante().file.en_cours, 0);
});

test('débit par jeton : au-delà de la limite par minute, 429', async () => {
  const a = await faux('ok');
  const { appel } = await demarrer({ A: a.port }, { debitParMinute: 2 });
  assert.equal((await appel(simple())).status, 200);
  assert.equal((await appel(simple())).status, 200);
  const r = await appel(simple());
  assert.equal(r.status, 429);
  assert.ok(r.headers.get('retry-after'));
});

test('diffusion SSE relayée sans mise en tampon, modèle logique, usage retiré si non demandé', async () => {
  const a = await faux('diffusion');
  const { appel, journal } = await demarrer({ A: a.port });
  const r = await appel(simple({ stream: true }));
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /text\/event-stream/);
  assert.equal(r.headers.get('x-max-plan'), 'A');
  const lecteur = r.body!.getReader();
  const dec = new TextDecoder();
  let recu = '';
  while (!recu.includes('Bon')) recu += dec.decode((await lecteur.read()).value);
  assert.ok(!recu.includes('jour'), 'le premier morceau arrive avant que l’amont n’envoie le second');
  a.relacher();
  for (;;) { const { value, done } = await lecteur.read(); if (done) break; recu += dec.decode(value); }
  assert.match(recu, /"model":"max-normal"/);
  assert.doesNotMatch(recu, /default_model/);
  assert.doesNotMatch(recu, /"usage"/);
  assert.match(recu, /data: \[DONE\]/);
  assert.equal(a.recus[0].stream_options.include_usage, true);
  assert.equal(journal.at(-1).jetons_sortie, 2);
});

test('via tunnel Cloudflare (en-tête cf-ray) : diffusion groupée, même format SSE', async () => {
  const a = await faux('diffusion');
  const { appel } = await demarrer({ A: a.port });
  const promesse = appel(simple({ stream: true, stream_options: { include_usage: true } }), { 'cf-ray': 'test' });
  while (a.recus.length < 1) await new Promise((ok) => setTimeout(ok, 5));
  a.relacher();
  const r = await promesse;
  assert.equal(r.headers.get('x-max-diffusion'), 'groupee');
  const t = await r.text();
  assert.match(t, /Bon/);
  assert.match(t, /"usage"/);
  assert.match(t, /\[DONE\]/);
});

test('journal : aucun contenu, aucun jeton — seulement durée, jetons, modèle, plan, statut', async () => {
  const a = await faux('ok');
  const { appel, journal } = await demarrer({ A: a.port });
  await appel(simple());
  await appel(simple({ adapters: SECRET }));
  await fetch(`${(await demarrer({ A: a.port })).base}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${SECRET}${JETON}` }, body: '{}' });
  const tout = JSON.stringify(journal);
  assert.ok(journal.length >= 2);
  assert.ok(!tout.includes(SECRET));
  assert.ok(!tout.includes(JETON));
  assert.ok(!tout.includes('Résume'));
  for (const l of journal) assert.deepEqual(Object.keys(l).sort(), ['bascules', 'duree_ms', 'jetons_entree', 'jetons_sortie', 'modele', 'plan', 'reel', 'route', 'statut', 't']);
  assert.equal(journal[0].jetons_entree, 11);
});

test('arrêt propre : la génération en cours se termine, la file est vidée, plus d’écoute', async () => {
  const a = await faux('lent');
  const { appel, p, base } = await demarrer({ A: a.port }, { concurrence: 1, fileMax: 2 });
  const enCours = appel(simple());
  while (a.recus.length < 1) await new Promise((ok) => setTimeout(ok, 5));
  const enAttente = appel(simple());
  while (p.sante().file.en_attente < 1) await new Promise((ok) => setTimeout(ok, 5));
  const fermeture = p.fermer(5000);
  assert.equal((await enAttente).status, 503);
  a.relacher();
  assert.equal((await enCours).status, 200);
  await fermeture;
  await assert.rejects(fetch(`${base}/sante`));
});

test('file : annulation pendant l’attente libère la place', async () => {
  const f = creerFile(1, 2);
  const liberer = await f.prendre(undefined, 1000);
  const c = new AbortController();
  const attente = f.prendre(c.signal, 1000);
  assert.equal(f.enAttente, 1);
  c.abort();
  await assert.rejects(attente, { code: 'ANNULE' });
  assert.equal(f.enAttente, 0);
  liberer();
  assert.equal(f.enCours, 0);
});

test('DNS rebinding : en-tête Host autre que 127.0.0.1:PORT, localhost:PORT ou l’hôte du tunnel → 421, même pour /sante', async () => {
  const a = await faux('ok');
  const { base, p } = await demarrer({ A: a.port }, { hoteTunnel: 'abc-def.trycloudflare.com' });
  const port = (p.serveur.address() as any).port;
  const avecHote = (hote: string, chemin = '/sante', corps?: string) => new Promise<number>((ok, ko) => {
    const req = http.request(`${base}${chemin}`, { method: corps ? 'POST' : 'GET', headers: { host: hote, authorization: `Bearer ${JETON}`, 'content-type': 'application/json' } }, (res) => { res.resume(); ok(res.statusCode!); });
    req.on('error', ko);
    req.end(corps);
  });
  assert.equal(await avecHote(`127.0.0.1:${port}`), 200);
  assert.equal(await avecHote(`localhost:${port}`), 200);
  assert.equal(await avecHote('ABC-DEF.trycloudflare.com'), 200, 'hôte du tunnel connu');
  for (const h of [`attaquant.exemple:${port}`, 'autre.trycloudflare.com', `127.0.0.1:${port + 1}`, 'localhost']) assert.equal(await avecHote(h), 421, h);
  assert.equal(await avecHote(`rebind.exemple:${port}`, '/v1/chat/completions', JSON.stringify(simple())), 421);
  assert.equal(a.recus.length, 0, 'rien n’atteint le moteur');
  const sansTunnel = await demarrer({ A: a.port });
  const r = await new Promise<number>((ok) => http.get(`${sansTunnel.base}/sante`, { headers: { host: 'abc-def.trycloudflare.com' } }, (res) => { res.resume(); ok(res.statusCode!); }));
  assert.equal(r, 421, 'tunnel inconnu : refusé');
});

test('client parti (réponse NON diffusée) : amont en diffusion, connexion coupée, place gardée jusqu’à la fermeture amont', async () => {
  const a = await faux('interminable');
  const { appel, journal } = await demarrer({ A: a.port }, { concurrence: 1, fileMax: 4 });
  const c = new AbortController();
  const premiere = appel(simple(), {}, c.signal).catch(() => 'abandon');
  while (a.recus.length < 1) await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(a.recus[0].stream, true, 'jamais une génération non diffusée vers mlx (elle continuerait sans client)');
  await new Promise((ok) => setTimeout(ok, 60)); // mlx « génère »
  a.comportement = 'ok';
  c.abort();
  assert.equal(await premiere, 'abandon');
  // La seconde demande n'atteint mlx qu'après la FERMETURE de la connexion amont de la première.
  let fermeesAvantSeconde = -1;
  const surveillance = (async () => { while (a.recus.length < 2) await new Promise((ok) => setTimeout(ok, 1)); fermeesAvantSeconde = a.fermetures; })();
  const seconde = await appel(simple());
  await surveillance;
  assert.equal(seconde.status, 200);
  assert.equal((await seconde.json()).choices[0].message.content, 'réponse');
  assert.ok(fermeesAvantSeconde >= 1, 'connexion amont de la demande abandonnée fermée avant la suivante');
  assert.ok(journal.some((l) => l.statut === 499), 'client parti journalisé');
});

test('demarrer.sh : mlx_lm.server hors ligne (aucun téléchargement de modèle) et en boucle locale seulement', () => {
  const sh = readFileSync('scripts/max-souverain/demarrer.sh', 'utf8');
  const lancement = sh.split('\n').find((l) => l.includes('mlx_lm.server" --model')) ?? '';
  assert.match(lancement, /HF_HUB_OFFLINE=1/);
  assert.match(lancement, /TRANSFORMERS_OFFLINE=1/);
  assert.match(lancement, /--host 127\.0\.0\.1/);
  assert.match(sh, /MAX_HOTE_TUNNEL="\$HOTE_TUNNEL" nohup node/, 'la passerelle connaît l’hôte du tunnel');
  assert.ok(sh.indexOf('cloudflared tunnel') < sh.indexOf('nohup node'), 'tunnel démarré avant la passerelle');
});
