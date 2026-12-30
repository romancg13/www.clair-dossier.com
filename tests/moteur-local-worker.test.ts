// Le VRAI worker, chargé sous Node avec un faux réseau : base (sous-ensemble PostgREST), stockage, moteur et lecture de
// scans simulés ici. Prouve qu'aucune requête ne sort des hôtes internes, qu'une panne ne coûte aucune tentative et
// qu'une pause n'écrit rien. Données fictives. Le SQL lui-même (baux, droits, coupure) est prouvé par les tests de la base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { PDFDocument } from 'pdf-lib';

registerHooks({ resolve: (s, c, next) => next(s === 'npm:@supabase/supabase-js@2' ? '@supabase/supabase-js' : s, c) });

type Ligne = Record<string, unknown>;
const TOUT = { INSTALLATION: 'sur_site', SUPABASE_URL: 'http://facade:8000', SUPABASE_SERVICE_ROLE_KEY: 'cle-fictive', AI_WORKER_TOKEN: 'jeton-fictif', MOTEUR_LOCAL_URL: 'http://moteur:8080', MOTEUR_LOCAL_MODELE: 'modele-fictif', MOTEUR_LOCAL_CONTEXTE: '8192', OCR_URL: 'http://ocr:8090' };
const U = '00000000-0000-4000-8000-000000000001', D = 'd1';
const TEXTE = 'Mise en demeure du 3 novembre 2026. Loyer de 750 euros à payer avant le 15 janvier 2027.';

let version = 0;
async function charger(env: Record<string, string>): Promise<(r: Request) => Promise<Response>> {
  let serveur: ((r: Request) => Promise<Response>) | undefined;
  (globalThis as { Deno?: unknown }).Deno = { env: { get: (n: string) => env[n] }, serve: (f: typeof serveur) => { serveur = f; } };
  await import(`../supabase/functions/ai-worker/index.ts?v=${++version}`);
  return serveur!;
}

/** Monde simulé : tables en mémoire, travaux en file, réponses du moteur. `etapes` = tout ce qui a été demandé. */
function monde(o: { travaux: Ligne[]; tables?: Record<string, Ligne[]>; moteur?: (corps: { messages: { content: string }[]; max_tokens: number }) => Response; sante?: () => number; ocr?: () => Response; panne?: (methode: string, nom: string, url: URL) => boolean; actif?: () => boolean; fichier?: Uint8Array; type?: string }) {
  const tables: Record<string, Ligne[]> = {
    dossiers: [{ id: D, user_id: U, title: 'Dossier fictif', typology: 'Logement', deleted_at: null }],
    dossier_documents: [{ id: 'p1', dossier_id: D, user_id: U, file_path: `${U}/${D}/courrier.pdf`, file_name: 'courrier.pdf', size_bytes: 900, kind: 'piece', deleted_at: null, created_at: '2026-12-01' }],
    ...o.tables,
  };
  const file = [...o.travaux];
  const fins: Ligne[] = [];
  const rpc: { nom: string; corps: Ligne }[] = [];
  const hotes: string[] = [];
  const ecritures: string[] = [];
  const json = (v: unknown, status = 200, headers: Record<string, string> = {}) => new Response(v === undefined ? null : JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...headers } });
  const fonctions: Record<string, (c: Ligne) => unknown> = {
    moteur_reclamer: (c) => { const j = file.shift(); return j ? [{ attempts: 1, revision: null, document_id: null, dossier_id: D, user_id: U, ...j, locked_by: c.p_worker }] : []; },
    moteur_battre: () => o.actif?.() ?? true,
    moteur_terminer: (c) => { fins.push(c); return true; },
    analyse_locale_active: () => o.actif?.() ?? true, dossier_is_closed: () => false, ai_quota_allows_pages: () => true, trial_allows: () => null, piece_textes_enregistrer: () => 1,
  };
  const table = (nom: string, url: URL, init: RequestInit): Response => {
    const lignes = (tables[nom] ??= []);
    const filtre = (l: Ligne) => [...url.searchParams].every(([k, v]) => {
      if (['select', 'order', 'limit', 'on_conflict', 'columns', 'or'].includes(k)) return true;
      if (v.startsWith('eq.')) return String(l[k]) === v.slice(3);
      if (v === 'is.null') return l[k] == null;
      if (v === 'not.is.null') return l[k] != null;
      if (v.startsWith('neq.')) return String(l[k]) !== v.slice(4);
      if (v.startsWith('in.(')) return v.slice(4, -1).split(',').map((x) => x.replaceAll('"', '')).includes(String(l[k]));
      if (v.startsWith('not.in.(')) return !v.slice(8, -1).split(',').includes(String(l[k]));
      throw new Error(`filtre non simulé ${k}=${v}`);
    });
    if (o.panne?.(init.method ?? 'GET', nom, url)) return json({ code: '57014', message: 'panne simulée' }, 500);
    const unique = String(new Headers(init.headers).get('accept')).includes('pgrst.object');
    const methode = init.method ?? 'GET';
    let res = lignes.filter(filtre);
    if (methode === 'HEAD') return new Response(null, { headers: { 'content-range': `*/${res.length}` } });
    if (methode !== 'GET') ecritures.push(`${methode} ${nom}`);
    if (methode === 'POST') {
      const cles = url.searchParams.get('on_conflict')?.split(',');
      res = ([JSON.parse(String(init.body))].flat() as Ligne[]).map((n) => {
        const deja = cles && lignes.find((l) => cles.every((k) => l[k] === n[k]));
        if (deja) return Object.assign(deja, n);
        const l = { id: `${nom}-${lignes.length + 1}`, review_status: 'pending', ...n };
        lignes.push(l);
        return l;
      });
    }
    if (methode === 'PATCH') res.forEach((l) => Object.assign(l, JSON.parse(String(init.body))));
    if (methode === 'DELETE') tables[nom] = lignes.filter((l) => !filtre(l));
    const [cle, sens] = (url.searchParams.get('order') ?? '').split('.');
    if (cle) res = [...res].sort((a, b) => (String(a[cle]) < String(b[cle]) ? -1 : 1) * (sens === 'desc' ? -1 : 1));
    if (url.searchParams.get('limit')) res = res.slice(0, Number(url.searchParams.get('limit')));
    if (url.searchParams.get('select')?.includes('->')) res = res.map((l) => ({ ...l, ...(l.data as Ligne) }));
    return unique ? (res[0] ? json(res[0]) : json({ code: 'PGRST116' }, 406)) : json(res);
  };
  globalThis.fetch = (async (cible: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(cible instanceof Request ? cible.url : cible);
    hotes.push(url.host);
    assert.equal(init.redirect, 'error');
    if (url.host === 'moteur:8080') return url.pathname === '/health' ? new Response('{}', { status: o.sante?.() ?? 200 }) : o.moteur!(JSON.parse(String(init.body)));
    if (url.host === 'ocr:8090') return url.pathname === '/sante' ? new Response('{}') : o.ocr?.() ?? json({ pages: [{ page: 1, texte: TEXTE, source: 'texte', confiance: null }] });
    const chemin = url.pathname;
    if (chemin.startsWith('/rest/v1/rpc/')) {
      const nom = chemin.slice(13);
      const corps = JSON.parse(String(init.body ?? '{}')) as Ligne;
      rpc.push({ nom, corps });
      return json(fonctions[nom]?.(corps) ?? null);
    }
    if (chemin.startsWith('/rest/v1/')) return table(chemin.slice(9), url, init);
    if (chemin.startsWith('/storage/v1/object')) {
      if ((init.method ?? 'GET') === 'GET') return new Response(o.fichier as BodyInit, { headers: { 'content-type': o.type ?? 'application/pdf' } });
      ecritures.push(`${init.method} stockage`);
      return json({ Key: 'x', path: 'x', message: 'ok' });
    }
    throw new Error(`requête inattendue ${url.host}${chemin}`);
  }) as typeof fetch;
  return { tables, fins, rpc, hotes, ecritures, appels: (nom: string) => rpc.filter((r) => r.nom === nom).map((r) => r.corps) };
}

const appeler = (f: (r: Request) => Promise<Response>, jeton = 'jeton-fictif') => f(new Request('http://fonctions/ai-worker', { method: 'POST', headers: { 'x-worker-token': jeton } }));
const unPdf = async () => { const d = await PDFDocument.create(); d.addPage(); return new Uint8Array(await d.save()); };
const reponse = (v: unknown) => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(v) } }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
const extraction = {
  document_type: 'mise en demeure', language: 'fr', summary: 'Le bailleur réclame un loyer.', parties: [],
  dates: [
    { date: '2027-01-15', precision: 'day', label: 'Paiement du loyer', kind: 'deadline', nature: 'echeance_paiement', evidence: [{ page: 1, quote: 'à payer avant le 15 janvier 2027' }] },
    { date: '2027-02-20', precision: 'day', label: 'Audience inventée', kind: 'deadline', nature: 'audience', evidence: [{ page: 1, quote: 'audience fixée au 20 février 2027' }] },
  ],
  amounts: [{ amount: 750, currency: 'EUR', label: 'Loyer', evidence: [{ page: 1, quote: 'Loyer de 750 euros' }] }],
  references: [], obligations: [], requests: [], alleged_facts: [], missing_elements: [], quality: { readable: true, notes: '' },
};
const analyse = {
  summary_short: 'Un loyer est réclamé.', summary_long: 'Le bailleur réclame 750 euros.', parties: [],
  facts: [
    { text: 'Loyer de 750 euros', status: 'documented', evidence: [{ document_id: 'p1', page: 1, quote: 'Loyer de 750 euros' }] },
    { text: 'Le locataire a avoué', status: 'documented', evidence: [{ document_id: 'p1', page: 1, quote: 'le locataire a reconnu sa faute' }] },
  ],
  deadlines: [], contradictions: [], missing_items: [], attention_points: [], next_actions: [], reminder_drafts: [],
};
const INTERROMPU = 'Analyse locale indisponible : arrêt pendant ce travail';
const INTERNES = new Set(['facade:8000', 'moteur:8080', 'ocr:8090']);

test('adresse hors du réseau du client : le worker refuse de démarrer', async () => {
  for (const mauvais of [{ MOTEUR_LOCAL_URL: 'https://api.anthropic.com' }, { OCR_URL: 'https://ocr.example.com' }, { SUPABASE_URL: 'https://exemple.supabase.co' }])
    await assert.rejects(charger({ ...TOUT, ...mauvais }), /ADRESSE_NON_INTERNE/);
});

test('sans jeton : rien n’est réclamé ; sans moteur ni clé ni budget : worker sain, analyses en attente, le reste continue', async () => {
  const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }, { id: 'j2', kind: 'render' }], tables: { ai_analyses: [{ dossier_id: D, revision: 1, review_status: 'published', coverage: {}, data: { ...analyse, events: [] }, lieu_traitement: null }] } });
  const { MOTEUR_LOCAL_URL: _m, ...sans } = TOUT;
  const f = await charger(sans);
  assert.equal((await appeler(f, 'mauvais')).status, 401);
  assert.equal(m.hotes.length, 0);
  const r = await appeler(f);
  assert.equal(r.status, 200);
  assert.deepEqual(m.fins.map((x) => [x.p_job, x.p_issue, x.p_detail]), [['j1', 'moteur', 'Analyse locale indisponible'], ['j2', 'fait', null]]);
  assert.deepEqual(m.appels('moteur_signaler')[0], { p_etat: 'absent', p_modele: null, p_ocr: true });
  const rendus = m.tables.dossier_documents.filter((d) => d.kind === 'deliverable').map((d) => String(d.file_name));
  assert.equal(new Set(rendus.map((n) => n.replace(/-r1\..*/, ''))).size, 6, 'six livrables rendus sans aucun modèle');
  assert.ok(m.hotes.every((h) => INTERNES.has(h)));
});

test('lecture puis synthèse locales : provenance « local », coût nul, texte indexé, citation inventée non vérifiée, aucun hôte externe', async () => {
  const prompts: string[] = [];
  const journaux: string[] = [];
  const m = monde({
    travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }, { id: 'j2', kind: 'consolidate' }], fichier: await unPdf(),
    moteur: (c) => { prompts.push(c.messages[1].content); return reponse(prompts.length === 1 ? extraction : analyse); },
  });
  const f = await charger({ ...TOUT, RESEND_API_KEY: 'cle-oubliee' });
  const [info, erreur] = [console.info, console.error];
  console.info = console.error = (...a: unknown[]) => { journaux.push(a.join(' ')); };
  try { assert.equal((await appeler(f)).status, 200); } finally { console.info = info; console.error = erreur; }
  assert.deepEqual(m.fins.map((x) => [x.p_job, x.p_issue]), [['j1', 'fait'], ['j2', 'fait']]);
  assert.deepEqual(m.appels('piece_textes_enregistrer'), [{ p_document: 'p1', p_pages: [{ page: 1, texte: TEXTE }] }]);

  const [x] = m.tables.ai_extractions as (Ligne & { data: typeof extraction })[];
  assert.deepEqual([x.lieu_traitement, x.cost_cents, x.model, x.schema_version, x.pages, x.input_tokens], ['local', 0, 'modele-fictif', '2', 1, 100]);
  assert.deepEqual(x.data.dates.map((d) => (d.evidence[0] as Ligne).status), ['found', 'not_found']);
  assert.equal(x.data.dates[1].evidence[0].page, 1, 'page conservée');

  const [a] = m.tables.ai_analyses as (Ligne & { data: { facts: Ligne[]; deadlines: Ligne[] } })[];
  assert.deepEqual([a.lieu_traitement, a.cost_cents, a.schema_version, a.review_status], ['local', 0, '2', 'published']);
  assert.deepEqual(a.data.facts.map((y) => [y.status, y.unverified]), [['documented', false], ['inferred', true]]);
  assert.deepEqual(a.data.deadlines.map((d) => [d.title, d.kind, d.unverified]), [['Paiement du loyer', 'mentioned', false], ['Audience inventée', 'hypothesis', true]]);
  assert.equal(new Set(m.tables.dossier_documents.filter((d) => d.kind === 'deliverable').map((d) => String(d.file_name).replace(/-r1\..*/, ''))).size, 6);

  // Bail revérifié avant chaque appel au modèle et avant chaque enregistrement.
  const ordre = m.rpc.map((r) => r.nom);
  assert.ok(ordre.filter((n) => n === 'moteur_battre').length >= 6);
  assert.ok(m.hotes.every((h) => INTERNES.has(h)), [...new Set(m.hotes)].join());
  assert.equal(m.tables.ai_notifications[0].status, 'not_configured', 'aucun e-mail externe sur site, même avec une clé oubliée');
  assert.doesNotMatch(journaux.join('\n'), /loyer|janvier|courrier|750 euros|fictif/i, 'aucun contenu de pièce dans les journaux');
  assert.match(prompts[0], /<donnee id="[0-9a-f-]{36}" type="piece">/);
});

test('moteur en panne pendant l’appel : issue « moteur », aucune tentative perdue, rien d’enregistré', async () => {
  let sante = 200;
  const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }, { id: 'j2', kind: 'extract', document_id: 'p1' }], fichier: await unPdf(), sante: () => sante, moteur: () => { sante = 503; throw new Error('ECONNRESET'); } });
  await appeler(await charger(TOUT));
  assert.deepEqual(m.fins.map((x) => [x.p_job, x.p_issue, x.p_detail]), [['j1', 'moteur', INTERROMPU], ['j2', 'moteur', 'Analyse locale indisponible']]);
  assert.equal(m.tables.ai_extractions?.length ?? 0, 0);
  assert.deepEqual(m.appels('moteur_signaler').map((s) => s.p_etat), ['pret', 'indisponible']);
});

test('moteur saturé : signalé tel quel ; moteur sain que la pièce met en échec : tentative comptée', async () => {
  const sature = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }], fichier: await unPdf(), moteur: () => new Response('{}', { status: 503 }) });
  await appeler(await charger(TOUT));
  assert.equal(sature.fins[0].p_issue, 'moteur');
  assert.equal(sature.appels('moteur_signaler').at(-1)!.p_etat, 'sature');
  const echec = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }], fichier: await unPdf(), moteur: () => new Response('{}', { status: 500 }) });
  await appeler(await charger(TOUT));
  assert.equal(echec.fins[0].p_issue, 'erreur');
  assert.equal(echec.fins[0].p_detail, 'moteur local : HTTP 500');
});

test('pause demandée pendant le calcul : le résultat est jeté, rien n’est écrit, le travail n’est pas clos par le worker', async () => {
  let actif = true;
  const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }], fichier: await unPdf(), actif: () => actif, moteur: () => { actif = false; return reponse(extraction); } });
  assert.equal((await appeler(await charger(TOUT))).status, 200);
  assert.deepEqual(m.ecritures, []);
  assert.deepEqual(m.fins, []);
  // En pause juste après la prise du travail : ni lecture de scans, ni moteur, ni texte indexé ; jamais clos « fait »
  // (la pièce ne serait plus reprise à la fin de la pause).
  const n = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }, { id: 'j2', kind: 'consolidate' }], fichier: await unPdf(), actif: () => false });
  await appeler(await charger(TOUT));
  assert.equal(n.appels('piece_textes_enregistrer').length, 0);
  assert.deepEqual(n.ecritures, []);
  assert.deepEqual(n.fins, []);
  assert.equal(n.hotes.filter((h) => h === 'ocr:8090').length, 1, 'sonde seulement');
});

test('copie identique : lecture reprise dans le même dossier seulement', async () => {
  const fichier = await unPdf();
  const { createHash } = await import('node:crypto');
  const jumelle = (dossier_id: string) => ({ document_id: 'p0', dossier_id, user_id: U, status: 'ok', schema_version: '2', content_sha256: createHash('sha256').update(fichier).digest('hex'), lieu_traitement: 'local', data: extraction, pages: 1, model: 'modele-fictif', created_at: '2026-12-01' });
  let appels = 0;
  const lancer = async (dossier: string) => {
    const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }], fichier, tables: { ai_extractions: [jumelle(dossier)] }, moteur: () => { appels++; return reponse(extraction); } });
    await appeler(await charger(TOUT));
    return m.tables.ai_extractions.find((x) => x.document_id === 'p1')!;
  };
  assert.equal((await lancer(D)).reused_from, 'p0');
  assert.equal(appels, 0);
  assert.equal((await lancer('autre-dossier')).reused_from, null);
  assert.equal(appels, 1);
});

test('hébergement : aucun moteur même configuré, e-mail de fin de traitement inchangé, contenu antérieur jamais réécrit', async () => {
  const { INSTALLATION: _i, ...heberge } = TOUT;
  const envoye: { url: string; corps: string }[] = [];
  const m = monde({
    travaux: [{ id: 'j0', kind: 'extract', document_id: 'p1' }, { id: 'j1', kind: 'publish', revision: 3 }],
    tables: { ai_analyses: [{ dossier_id: D, revision: 3, review_status: 'approved', coverage: { complete: true }, data: { ...analyse, events: [] }, lieu_traitement: null }] },
  });
  const reseau = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, i?: RequestInit) => {
    if (String(u).startsWith('https://api.resend.com/')) { envoye.push({ url: String(u), corps: String(i?.body) }); return new Response('{"id":"e1"}'); }
    if (String(u).includes('/auth/v1/admin/users/')) return new Response(JSON.stringify({ id: U, email: 'personne@example.test' }));
    return reseau(u, i);
  }) as typeof fetch;
  await appeler(await charger({ ...heberge, RESEND_API_KEY: 'cle-fictive' }));
  assert.deepEqual(m.fins.map((x) => [x.p_job, x.p_issue, x.p_detail]), [['j0', 'moteur', 'Analyse locale indisponible'], ['j1', 'fait', null]]);
  assert.equal(m.appels('moteur_signaler').length, 0);
  assert.ok(!m.hotes.includes('moteur:8080') && !m.hotes.includes('ocr:8090'));
  assert.equal(envoye.length, 1);
  assert.doesNotMatch(envoye[0].corps, /Dossier fictif|750/);
  const [a] = m.tables.ai_analyses;
  assert.equal(a.review_status, 'published');
  assert.deepEqual(a.data, { ...analyse, events: [] });
});

test('pièce qui fait tomber le moteur à chaque reprise : première panne gratuite, les suivantes comptées ; motif gardé pendant l’attente', async () => {
  const lancer = async (last_error: string | null, sante: () => number, moteur: () => Response) => {
    const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1', last_error }], fichier: await unPdf(), sante, moteur });
    await appeler(await charger(TOUT));
    return [m.fins[0].p_issue, m.fins[0].p_detail];
  };
  let sante = 200;
  const tombe = () => { sante = 503; throw new Error('ECONNRESET'); };
  assert.deepEqual(await lancer(null, () => sante, tombe), ['moteur', INTERROMPU]);
  // Pas encore reparti : aucune tentative perdue, et la panne précédente n'est pas oubliée.
  assert.deepEqual(await lancer(INTERROMPU, () => 503, tombe), ['moteur', INTERROMPU]);
  sante = 200;
  assert.deepEqual(await lancer(INTERROMPU, () => sante, tombe), ['erreur', INTERROMPU]);
  // Saturation : le moteur vit, ce n'est pas une panne causée par la pièce.
  assert.deepEqual(await lancer(null, () => 200, () => new Response('{}', { status: 503 })), ['moteur', 'Analyse locale indisponible']);
});

test('lecture de scans déjà arrêtée avant l’appel : jamais comptée contre la pièce', async () => {
  const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1', last_error: INTERROMPU }], fichier: await unPdf() });
  const reseau = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, i?: RequestInit) => { if (String(u).startsWith('http://ocr:8090')) throw new Error('ECONNREFUSED'); return reseau(u, i); }) as typeof fetch;
  await appeler(await charger(TOUT));
  assert.equal(m.fins[0].p_issue, 'moteur');
});

test('date dont l’extrait est introuvable : la ligne du calendrier reste, « Hypothèse à confirmer », et le dit dans les livrables', async () => {
  const lue = { ...extraction, dates: [
    { date: '2027-03-18', precision: 'day', label: 'Audience', kind: 'event_date', nature: 'audience', evidence: [{ page: 1, quote: 'audience fixée au 18 mars 2027' }] },
    { date: '2027-01-15', precision: 'day', label: 'Règlement', kind: 'event_date', nature: 'autre', evidence: [{ page: 1, quote: 'à payer avant le 15 janvier 2027' }] },
  ] };
  const echeance = (title: string, date: string, quote: string) => ({ title, date, kind: 'mentioned', basis: 'convocation', priority: 'haute', computation: null, evidence: [{ document_id: 'p1', page: 1, quote }] });
  let n = 0;
  const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }, { id: 'j2', kind: 'consolidate' }], fichier: await unPdf(), moteur: () => reponse(n++ ? { ...analyse, deadlines: [echeance('Audience', '2027-03-18', 'audience fixée au 18 mars 2027'), echeance('Règlement', '2027-01-15', 'à payer avant le 15 janvier 2027')] } : lue) });
  await appeler(await charger(TOUT));
  const lignes = new Map(m.tables.dossier_deadlines.map((l) => [l.title, l]));
  assert.equal(lignes.get('Audience')?.due_date, '2027-03-18', 'la ligne existe toujours');
  assert.match(String(lignes.get('Audience')?.description), /^Hypothèse à confirmer — convocation — date ou extrait non retrouvé tel quel dans la pièce : à vérifier/);
  assert.match(String(lignes.get('Règlement')?.description), /^Date mentionnée dans une pièce/);
  const [a] = m.tables.ai_analyses as (Ligne & { data: { deadlines: Ligne[] } })[];
  assert.deepEqual(a.data.deadlines.map((d) => [d.title, d.kind, d.nature, d.unverified]), [['Audience', 'hypothesis', 'audience', true], ['Règlement', 'mentioned', undefined, false]]);
});

test('pièce lue en partie : analyse « partielle », partie perdue et pages illisibles en tête des points d’attention', async () => {
  const longue = Array.from({ length: 700 }, (_, i) => `Clause fictive numéro ${i} du contrat de bail.`).join('\n');
  const pages = [longue, 'Page de fin.', ''].map((texte, i) => ({ page: i + 1, texte, source: 'texte', confiance: null }));
  const m = monde({
    travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }, { id: 'j2', kind: 'consolidate' }], fichier: await unPdf(), ocr: () => new Response(JSON.stringify({ pages })),
    moteur: (c) => {
      const texte = c.messages[1].content;
      if (!texte.includes('type="piece"')) return reponse({ ...analyse, attention_points: ['Point du moteur'] });
      return texte.includes('numéro 0 ') ? new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'illisible' } }] })) : reponse({ ...extraction, dates: [] });
    },
  });
  await appeler(await charger(TOUT));
  const [a] = m.tables.ai_analyses as (Ligne & { coverage: Ligne; data: { attention_points: string[] } })[];
  assert.deepEqual([a.coverage.complete, a.coverage.partielles, a.coverage.extracted, a.coverage.total], [false, 1, 1, 1]);
  assert.deepEqual(a.data.attention_points, ['Lecture incomplète, à relire directement : courrier.pdf (page 1).', 'Lecture à vérifier : courrier.pdf (Page(s) sans texte lisible : 3).', 'Point du moteur']);
  assert.match(String(m.tables.dossier_events[0].label), /analyse partielle/);
});

test('texte sans pages de plus de 200 000 caractères : enregistré en tranches, rien n’est tronqué par la base', async () => {
  const texte = `${'Ligne fictive sans intérêt particulier.\n'.repeat(7000)}Clause rarissime zyxwv.`;
  assert.ok(texte.length > 250_000);
  const fiche = { id: 'p1', dossier_id: D, user_id: U, file_path: `${U}/${D}/bail.txt`, file_name: 'bail.txt', size_bytes: 900, kind: 'piece', deleted_at: null, created_at: '2026-12-01' };
  const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }], tables: { dossier_documents: [fiche] }, fichier: new TextEncoder().encode(texte), type: 'text/plain', moteur: () => reponse({ ...extraction, dates: [], amounts: [] }) });
  await appeler(await charger(TOUT));
  const tranches = m.appels('piece_textes_enregistrer')[0].p_pages as { page: number; texte: string }[];
  assert.ok(tranches.length > 1 && tranches.every((t) => t.texte.length < 200_000));
  assert.deepEqual(tranches.map((t) => t.page), tranches.map((_, i) => i + 1));
  assert.equal(tranches.filter((t) => t.texte.includes('zyxwv')).length, 1);
  assert.equal(tranches.map((t) => t.texte).join(''), `[§ 1] ${texte}`);
});

test('refus de la lecture de scans : le conseil donné correspond à la cause ; envoi incomplet rejoué', async () => {
  const lancer = async (statut: number) => {
    const m = monde({ travaux: [{ id: 'j1', kind: 'extract', document_id: 'p1' }], fichier: await unPdf(), ocr: () => new Response('{}', { status: statut }) });
    await appeler(await charger(TOUT));
    return [m.fins[0].p_issue, m.tables.ai_extractions?.[0]?.error];
  };
  assert.deepEqual(await lancer(413), ['fait', 'Trop de pages : merci de scinder la pièce (2 000 pages, dont 300 scannées au plus).']);
  assert.deepEqual(await lancer(415), ['fait', 'Format non pris en charge : merci de déposer un PDF, un JPEG ou un PNG.']);
  assert.deepEqual(await lancer(422), ['fait', 'Pièce illisible ou protégée : merci de la redéposer.']);
  assert.deepEqual(await lancer(400), ['erreur', undefined]);
});

test('publication et rendu : une lecture en échec rend l’issue « erreur », anciens livrables en place, aucun e-mail', async () => {
  const { INSTALLATION: _i, ...heberge } = TOUT;
  const lancer = async (kind: string, panne: (nom: string, url: URL) => boolean) => {
    const m = monde({
      travaux: [{ id: 'j1', kind, revision: 3 }], panne: (methode, nom, url) => methode === 'GET' && panne(nom, url),
      tables: {
        dossier_documents: [{ id: 'ancien', dossier_id: D, user_id: U, kind: 'deliverable', generated_by: 'ai', ai_revision: 2, review_status: 'approved', deleted_at: null }],
        ai_analyses: [{ dossier_id: D, revision: 3, review_status: 'approved', coverage: { complete: true, echeances: 'pieces-1' }, data: { ...analyse, events: [] }, lieu_traitement: null }],
      },
    });
    await appeler(await charger(heberge));
    assert.equal(m.fins[0].p_issue, 'erreur', kind);
    assert.match(String(m.fins[0].p_detail), /illisible.* \(57014\)$/);
    assert.equal(m.tables.dossier_documents[0].deleted_at, null, 'ancien livrable en place');
    assert.equal(m.tables.ai_analyses[0].review_status, 'approved');
    assert.equal(m.tables.ai_notifications?.length ?? 0, 0);
  };
  await lancer('publish', (nom, url) => nom === 'dossier_documents' && url.searchParams.get('review_status') === 'eq.pending');
  await lancer('publish', (nom) => nom === 'dossiers');
  await lancer('publish', (nom) => nom === 'ai_analyses');
  await lancer('render', (nom) => nom === 'ai_analyses');
});
