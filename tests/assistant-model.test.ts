// ClairDossier Intelligence avec le moteur local : adresse interne obligatoire, références vérifiées, panne sans
// bascule, flux sans détail d'erreur. Moteur SIMULÉ (aucun réseau), extraits 100 % fictifs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTROUVABLE, MOTEUR_ABSENT, MOTEUR_OCCUPE, codeEchec, diffuser, moteurLocal, moteurPret, parLesRegles, repondreLocalement, type Extrait, type MoteurLocal } from '../supabase/functions/_shared/intelligence/assistant-model.ts';
import { urlInterne } from '../supabase/functions/_shared/inference/hote.ts';
import { createSseParser, type SseEvent } from '../supabase/functions/_shared/intelligence/sse.ts';

const env = (o: Record<string, string>) => (n: string) => o[n];
const MOTEUR: MoteurLocal = { url: new URL('http://moteur:8080'), modele: 'essai', contexte: 4096 };
const extrait = (over: Partial<Extrait> = {}): Extrait => ({ document_id: 'p1', dossier_id: 'd1', page: 2, extrait: 'Le bailleur réclame la somme de 3 480,00 € au titre de la régularisation.', score: 1, ...over });
const NOMS = new Map([['p1', 'courrier-fictif.pdf'], ['p2', 'bail-fictif.pdf']]);

type Appel = { url: string; init: RequestInit; corps: { messages: { role: string; content: string }[] } };
/** Moteur simulé : rend `sortie` et garde chaque appel reçu. */
function moteur(sortie: unknown, statut = 200) {
  const appels: Appel[] = [];
  const faux = (async (url: URL | string, init: RequestInit = {}) => {
    appels.push({ url: String(url), init, corps: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ choices: [{ message: { content: typeof sortie === 'string' ? sortie : JSON.stringify(sortie) } }], usage: { prompt_tokens: 120, completion_tokens: 30 } }), { status: statut });
  }) as typeof fetch;
  return { appels, faux };
}
const demander = (faux: typeof fetch, extraits: Extrait[] = [extrait()], preferences?: string[]) =>
  repondreLocalement({ moteur: MOTEUR, question: 'Quel montant est réclamé ?', dossierId: 'd1', aujourdhui: '2026-12-30', extraits, noms: NOMS, preferences, balise: 'B', fetch: faux });

test('adresse du moteur : seul un hôte du réseau du client est accepté', () => {
  for (const u of ['http://moteur:8080', 'http://ocr.internal:8090', 'http://ia.lan', 'http://127.0.0.1:8080', 'http://10.1.2.3', 'http://172.16.0.4', 'http://192.168.1.9', 'http://[::1]:8080', 'http://[fd00::1]']) assert.ok(urlInterne(u), u);
  for (const u of [undefined, '', 'moteur', 'ftp://moteur', 'https://api.anthropic.com', 'https://exemple.fr', 'http://8.8.8.8', 'http://172.32.0.1', 'http://1.10.0.1', 'http://moteur:secret@exemple.fr', 'http://user:pass@moteur', 'http://[2001:db8::1]', 'http://[::ffff:8.8.8.8]', 'http://moteur.local.exemple.fr', 'http://134744072', 'http://169.254.169.254']) {
    assert.throws(() => urlInterne(u), /ADRESSE_/, String(u));
  }
});

test('moteur : seulement sur une installation du client ; une ancienne clé d’IA externe est sans effet', () => {
  const complet = { INSTALLATION: 'sur_site', MOTEUR_LOCAL_URL: 'http://moteur:8080', MOTEUR_LOCAL_CONTEXTE: '8192' };
  assert.equal(moteurLocal(env(complet))?.contexte, 8192);
  assert.equal(moteurLocal(env({ ...complet, INSTALLATION: '' })), null, 'instance hébergée');
  assert.equal(moteurLocal(env({ ...complet, MOTEUR_LOCAL_URL: '' })), null, 'aucune adresse par défaut');
  assert.equal(moteurLocal(env({ ...complet, MOTEUR_LOCAL_URL: 'https://api.anthropic.com' })), null, 'adresse externe');
  assert.equal(moteurLocal(env({ ANTHROPIC_API_KEY: 'cle-fictive', ASSISTANT_BUDGET_MICRO_USD_GLOBAL_MONTH: '1' })), null);
});

test('disponibilité : prêt seulement si /health répond 200, sans suivre de redirection', async () => {
  const vus: RequestInit[] = [];
  const repond = (s: number) => (async (_u: unknown, i: RequestInit) => (vus.push(i), new Response('{}', { status: s }))) as unknown as typeof fetch;
  assert.equal(await moteurPret(MOTEUR, repond(200)), true);
  assert.equal(await moteurPret(MOTEUR, repond(503)), false, 'modèle en cours de chargement');
  assert.equal(await moteurPret(MOTEUR, (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch), false);
  assert.ok(vus.every((i) => i.redirect === 'error'));
});

test('réponse : référence vérifiée dans l’extrait désigné, pièce et page rendues', async () => {
  const m = moteur({ trouve: true, citations: [{ extrait: 1, citation: 'réclame la somme de 3 480,00 €' }], reponse: 'Le bailleur réclame 3 480,00 €.' });
  const r = await demander(m.faux, [extrait()], ['Signer « C. Roche »']);
  assert.equal(r.reponse.mode, 'local');
  assert.equal(r.reponse.text, 'Le bailleur réclame 3 480,00 €.');
  assert.deepEqual(r.reponse.sources, [{ label: 'courrier-fictif.pdf p.2', document_id: 'p1', page: 2 }]);
  assert.match(r.reponse.notice ?? '', /à vérifier/);
  assert.deepEqual(r.jetons, { entree: 120, sortie: 30 });
  assert.equal(m.appels[0].url, 'http://moteur:8080/v1/chat/completions');
  assert.equal(m.appels[0].init.redirect, 'error', 'aucune redirection suivie');
  assert.match(m.appels[0].corps.messages[1].content, /C\. Roche/);
});

test('références inventées ou absentes : la réponse n’est jamais rendue', async () => {
  const cas: [string, unknown][] = [
    ['citation absente de l’extrait', { trouve: true, citations: [{ extrait: 1, citation: 'réclame la somme de 9 999,00 €' }], reponse: '9 999 €.' }],
    ['numéro d’extrait inconnu', { trouve: true, citations: [{ extrait: 7, citation: 'réclame la somme de 3 480,00 €' }], reponse: '3 480 €.' }],
    ['aucune citation', { trouve: true, citations: [], reponse: '3 480 €.' }],
    ['non trouvé', { trouve: false, citations: [], reponse: 'Je pense que…' }],
  ];
  for (const [nom, sortie] of cas) {
    const r = await demander(moteur(sortie).faux);
    assert.equal(r.reponse.text, INTROUVABLE, nom);
    assert.deepEqual(r.reponse.sources, [], nom);
  }
});

test('extraits : un autre dossier ou une pièce non visible n’atteint jamais le moteur ; sans extrait, aucun appel', async () => {
  const m = moteur({ trouve: false, citations: [], reponse: '' });
  await demander(m.faux, [extrait(), extrait({ dossier_id: 'd2', extrait: 'SECRET AUTRE DOSSIER' }), extrait({ document_id: 'inconnue', extrait: 'SECRET PIÈCE MASQUÉE' })]);
  assert.doesNotMatch(JSON.stringify(m.appels[0].corps), /SECRET/);
  const vide = moteur({});
  const r = await demander(vide.faux, [extrait({ dossier_id: 'd2' })]);
  assert.equal(r.reponse.text, INTROUVABLE);
  assert.equal(vide.appels.length, 0);
});

test('extraits : bornés par le contexte du moteur', async () => {
  const m = moteur({ trouve: false, citations: [], reponse: '' });
  await demander(m.faux, Array.from({ length: 40 }, (_, i) => extrait({ page: i + 1, extrait: 'x'.repeat(1200) })));
  assert.ok(m.appels[0].corps.messages[1].content.length < (4096 - 700) * 2.5);
});

test('moteur en panne ou sortie illisible : erreur, jamais une réponse ni un second service', async () => {
  const panne = moteur({}, 500);
  await assert.rejects(demander(panne.faux), new RegExp(MOTEUR_ABSENT));
  assert.equal(panne.appels.length, 1);
  await assert.rejects(demander(moteur('pas du JSON').faux));
});

test('citation trop courte ou valeur absente des extraits : les extraits sont donnés, jamais la phrase rédigée', async () => {
  const bail = extrait({ document_id: 'p2', page: 1, extrait: 'Le loyer est de 500 euros. Départ le 18 mars 2027. Bailleur : Roche.' });
  const essai = async (citation: string, phrase: string) => (await demander(moteur({ trouve: true, citations: [{ extrait: 1, citation }], reponse: phrase }).faux, [bail])).reponse;
  const refusees: [string, string][] = [
    ['loyer', 'Le loyer est de 900 euros.'],
    ['Le loyer est de 500 euros', 'Le loyer est de 900 euros.'],
    ['Départ le 18 mars 2027', 'Le départ est prévu le 19/03/2027.'],
    ['Roche', 'Le bailleur a renoncé au loyer.'],
  ];
  for (const [citation, phrase] of refusees) {
    const r = await essai(citation, phrase);
    assert.ok(!r.text.includes(phrase), phrase);
    assert.match(r.text, /Le loyer est de 500 euros\. Départ le 18 mars 2027/, 'l’extrait est rendu tel quel');
    assert.deepEqual(r.sources.map((s) => s.label), ['bail-fictif.pdf p.1']);
    assert.match(r.notice ?? '', /extraits/);
  }
  for (const [citation, phrase] of [['500 euros', 'Le loyer est de 500,00 €.'], ['Départ le 18 mars 2027', 'Le départ est prévu le 18/03/2027.']]) assert.equal((await essai(citation, phrase)).text, phrase);
});

test('pièce sans pages (Word, tableur, e-mail) : aucun numéro de page, ni affiché ni donné au moteur', async () => {
  const noms = new Map([['p1', 'bail-fictif.DOCX'], ['p2', 'photo-fictive.JPG'], ['p3', 'sans-extension']]);
  const m = moteur({ trouve: true, citations: [1, 2, 3, 4].map((n) => ({ extrait: n, citation: 'réclame la somme' })), reponse: 'Une somme est réclamée.' });
  const extraits = [extrait({ page: 3 }), extrait({ page: 4 }), extrait({ document_id: 'p2', page: 1 }), extrait({ document_id: 'p3', page: 2 })];
  const r = await repondreLocalement({ moteur: MOTEUR, question: 'Que réclame-t-on ?', dossierId: 'd1', aujourdhui: '2026-12-30', extraits, noms, balise: 'B', fetch: m.faux });
  assert.deepEqual(r.reponse.sources, [
    { label: 'bail-fictif.DOCX', document_id: 'p1', page: null },
    { label: 'photo-fictive.JPG p.1', document_id: 'p2', page: 1 },
    { label: 'sans-extension', document_id: 'p3', page: null },
  ]);
  const renomme = await repondreLocalement({ moteur: MOTEUR, question: 'Que réclame-t-on ?', dossierId: 'd1', aujourdhui: '2026-12-30', extraits, noms, fichiers: new Map([['p3', 't/d/1-bail.pdf']]), balise: 'B', fetch: m.faux });
  assert.equal(renomme.reponse.sources.find((s) => s.document_id === 'p3')?.label, 'sans-extension p.2', 'PDF renommé sans extension : sa page reste citée');
  const envoye = m.appels[0].corps.messages[1].content;
  assert.match(envoye, /« bail-fictif\.DOCX »\n/);
  assert.match(envoye, /« photo-fictive\.JPG », page 1\n/);
});

test('moteur occupé (délai dépassé) distingué du moteur absent', async () => {
  const lent = (async () => { throw new DOMException('délai', 'TimeoutError'); }) as unknown as typeof fetch;
  assert.equal(await demander(lent).then(() => '', codeEchec), MOTEUR_OCCUPE);
  assert.equal(await demander(moteur({}, 500).faux).then(() => '', codeEchec), MOTEUR_ABSENT);
  assert.equal(codeEchec(new Error('connexion refusée http://moteur:8080')), MOTEUR_ABSENT);
  assert.equal(codeEchec(new Error('dossier_not_found')), 'dossier_not_found');
  assert.equal(codeEchec(new Error(MOTEUR_OCCUPE)), MOTEUR_OCCUPE, 'code déjà traduit, conservé');
});

test('règles : refus, brouillons et documents restent sans moteur ; une question de fond part à la recherche', () => {
  for (const q of ['Supprime ce dossier', 'Rédige une relance', 'Résume ce dossier']) assert.equal(parLesRegles(q), true, q);
  for (const q of ['Quel montant est réclamé par le bailleur ?', 'Quand le bail a-t-il été signé ?']) assert.equal(parLesRegles(q), false, q);
});

async function lire(r: Response): Promise<SseEvent[]> {
  const evts: SseEvent[] = [];
  createSseParser((e) => evts.push(e))(await r.text());
  return evts;
}

test('flux : étape puis réponse complète ; en erreur, un code seul sans détail', async () => {
  const ok = diffuser({ etape: 'Recherche', travail: async () => ({ reply: { text: 'ok' } }), headers: { 'X-Essai': '1' } });
  assert.match(ok.headers.get('content-type')!, /text\/event-stream/);
  assert.equal(ok.headers.get('x-essai'), '1');
  assert.deepEqual(await lire(ok), [{ event: 'step', data: { label: 'Recherche' } }, { event: 'done', data: { reply: { text: 'ok' } } }]);
  const ko = async (message: string) => (await lire(diffuser({ etape: 'E', travail: async () => { throw new Error(message); }, headers: {} }))).at(-1);
  assert.deepEqual(await ko('connexion refusée http://moteur:8080 jeton=abc'), { event: 'error', data: { error: MOTEUR_ABSENT } });
  assert.deepEqual(await ko(MOTEUR_OCCUPE), { event: 'error', data: { error: MOTEUR_OCCUPE } });
  assert.deepEqual(await ko('dossier_not_found'), { event: 'error', data: { error: 'dossier_not_found' } }, 'droit retiré pendant la rédaction');
});

test('flux : battement pendant l’attente ; client parti, le travail va à son terme', async () => {
  const lent = diffuser({ etape: 'E', travail: () => new Promise((r) => setTimeout(() => r({ reply: 1 }), 40)), headers: {}, battementMs: 5 });
  assert.match(await lent.text(), /: attente\n\n/);
  let fini = false;
  let garde: Promise<unknown> | undefined;
  const parti = diffuser({ etape: 'E', travail: async () => { await new Promise((r) => setTimeout(r, 10)); fini = true; }, headers: {}, keepAlive: (p) => (garde = p) });
  await parti.body!.cancel();
  await garde;
  assert.equal(fini, true);
});
