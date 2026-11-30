// Indépendance de Max et du moteur documentaire vis-à-vis de toute API d'IA propriétaire, prouvée par tests :
// le réseau factice ÉCHOUE sur tout hôte d'API propriétaire (et le note) ; la passerelle souveraine est simulée
// selon le contrat d'inférence commun. Extraction, synthèse, six rendus (rendu inchangé), assistant avec outil —
// en souverain, puis en repli règles. Données 100 % synthétiques.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DELIVERABLE_CATALOG, buildChronology, type AnalysisData } from '../supabase/functions/_shared/analysis-model.ts';
import { buildDeliverables } from '../supabase/functions/_shared/deliverables.ts';
import { preparePiece, type PreparedPiece } from '../supabase/functions/_shared/engine/reading.ts';
import { REPLI, orchestrer, type AssistantEvent, type AssistantFinops, type LedgerEntry } from '../supabase/functions/_shared/intelligence/assistant-model.ts';
import type { Context } from '../supabase/functions/_shared/intelligence/core.ts';
import { answerSouverain, IDENTITE_SOUVERAINE } from '../supabase/functions/_shared/inference/assistant.ts';
import { MOTIF_VISUEL, consoliderParRegles, lireSouverain, seuilSynthese, SOUVERAIN_SYNTHESE_MAX_TOKENS, synthetiserSouverain, verifierCroise } from '../supabase/functions/_shared/inference/documents.ts';
import { ANALYSIS_JSON, AnalysisSchema, EXTRACTION_JSON, ExtractionSchema, validateurZod, type LlmAnalysis } from '../supabase/functions/_shared/inference/schemas-v2.ts';
import { CARACTERES_PAR_JETON, CONTEXTE_RESIDENT, MARGE_CONSIGNE_JETONS, SORTIE_MAX } from '../supabase/functions/_shared/inference/effort.ts';
import { EFFORTS } from '../supabase/functions/_shared/inference/contrat.ts';
import { consigneJson } from '../supabase/functions/_shared/inference/json.ts';
import { ErreurHoteInterdit, HOTES_INTERDITS, creerSouverain, fournisseurDepuisConfig, lireConfigInference } from '../supabase/functions/_shared/inference/souverain.ts';
import { planSynthesis, synthesisThreshold } from '../supabase/functions/_shared/ai-pipeline.ts';

const root = join(import.meta.dirname, '..');

/* ── Réseau factice : toute API d'IA propriétaire échoue (et est notée) ─── */

const tentativesInterdites: string[] = [];
const proprietaire = (url: string) => HOTES_INTERDITS.some((d) => new URL(url).hostname === d || new URL(url).hostname.endsWith(`.${d}`));
type Gestion = (corps: { model: string; messages: { role: string; content: string }[]; stream: boolean }) => Response | Promise<Response>;
function reseau(gestion: Gestion): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (proprietaire(url)) {
      tentativesInterdites.push(url);
      throw new Error(`réseau de test : API propriétaire injoignable (${url})`);
    }
    if (!url.startsWith('https://mac.exemple.test/v1/chat/completions')) throw new Error(`hôte inattendu : ${url}`);
    return gestion(JSON.parse(String(init?.body)));
  }) as typeof fetch;
}
// Filet global : aucun module ne doit joindre une API propriétaire pendant ces tests.
const fetchOrigine = globalThis.fetch;
globalThis.fetch = reseau(() => new Response('{}'));
test.after(() => {
  globalThis.fetch = fetchOrigine;
  assert.deepEqual(tentativesInterdites, [], 'aucune tentative vers une API d’IA propriétaire');
});

const ENV = { MAX_PROVIDER: 'souverain', MAX_INFERENCE_URL: 'https://mac.exemple.test', MAX_INFERENCE_TOKEN: 'jeton-de-test' };
const config = lireConfigInference((n) => (ENV as Record<string, string>)[n]);
const reponse = (texte: string, modele = 'mlx-community/Ministral-3-14B-Instruct-2512-4bit', plan = 'A') =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: texte }, finish_reason: 'stop' }], usage: { prompt_tokens: 900, completion_tokens: 200 } }), { headers: { 'content-type': 'application/json', 'x-max-model': modele, 'x-max-plan': plan } });
const souverain = (gestion: Gestion) => fournisseurDepuisConfig(config, reseau(gestion), 10_000)!;

/* ── Pièce synthétique ──────────────────────────────────────────────────── */

const TEXTE = [
  'Lettre recommandée avec accusé de réception',
  'Société Exemple Bâtiment SARL',
  'Objet : relance de la facture n° FA-2026-118',
  'Madame, Monsieur,',
  "Nous vous rappelons que la facture n° FA-2026-118 du 3 octobre 2026, d'un montant de 1 250,00 €, reste impayée.",
  'Nous vous demandons de régler cette somme au plus tard le 15 janvier 2027.',
  'Fait à Lyon, le 20 novembre 2026.',
].join('\n\n');
async function piece(): Promise<PreparedPiece> {
  const p = await preparePiece(new TextEncoder().encode(TEXTE), 'relance.txt', 'text/plain');
  assert.ok(p.ok);
  return p.piece;
}
const ev = (quote: string) => [{ page: null, quote }];
const EXTRACTION = {
  document_type: 'courrier', language: 'fr', summary: 'Relance d’une facture impayée de 1 250 €.',
  parties: [{ name: 'Société Exemple Bâtiment SARL', role: 'créancier', evidence: ev('Société Exemple Bâtiment SARL') }],
  dates: [
    { date: '2027-01-15', precision: 'day', label: 'Date limite de règlement', kind: 'deadline', evidence: ev('au plus tard le 15 janvier 2027') },
    { date: '2026-11-20', precision: 'day', label: 'Date de la relance', kind: 'document_date', evidence: ev('le 20 novembre 2026') },
    { date: '2026-10-03', precision: 'day', label: 'Date de la facture', kind: 'event_date', evidence: ev('du 3 octobre 2026') },
  ],
  amounts: [{ amount: 1250, currency: 'EUR', label: 'Facture FA-2026-118', evidence: ev("d'un montant de 1 250,00 €") }],
  references: [{ value: 'FA-2026-118', label: 'facture', evidence: ev('facture n° FA-2026-118') }],
  obligations: [],
  requests: [{ text: 'Régler la facture', evidence: ev('Nous vous demandons de régler cette somme') }],
  alleged_facts: [], missing_elements: [], quality: { readable: true, notes: '' },
};
const dq = (quote: string) => [{ document_id: 'piece-1', page: null, quote }];
const ANALYSE: LlmAnalysis = {
  summary_short: 'Une facture de 1 250,00 € est relancée ; règlement attendu au plus tard le 15 janvier 2027.',
  summary_long: 'La Société Exemple Bâtiment SARL relance la facture FA-2026-118.',
  parties: [{ name: 'Société Exemple Bâtiment SARL', role: 'créancier', evidence: dq('Société Exemple Bâtiment SARL') }],
  facts: [{ text: 'La facture FA-2026-118 de 1 250,00 € reste impayée.', status: 'documented', evidence: dq("d'un montant de 1 250,00 €") }],
  deadlines: [{ title: 'Régler la facture FA-2026-118', date: '2027-01-15', kind: 'mentioned', basis: 'date écrite dans la relance', priority: 'haute', evidence: dq('au plus tard le 15 janvier 2027') }],
  contradictions: [], missing_items: [], attention_points: ['Vérifier si la facture a déjà été réglée.'], next_actions: ['Vérifier le paiement'],
  reminder_drafts: [{ audience: 'client', subject: 'Facture FA-2026-118', body: 'Projet de réponse à relire.', suggested_date: null, recipient_hint: 'vous' }],
};

/** Passerelle factice qui répond selon la tâche (extraction, synthèse, vérification, assistant). */
const passerelleDocuments: Gestion = ({ messages }) => {
  const sys = messages[0].content;
  if (sys.includes("moteur d'extraction")) return reponse(`Voici l'extraction :\n\`\`\`json\n${JSON.stringify(EXTRACTION)}\n\`\`\``);
  if (sys.includes('vérificateur')) return reponse(JSON.stringify({ problemes: [{ rubrique: 'facts', index: 1, motif: 'montant inventé' }, { rubrique: 'facts', index: 99, motif: 'hors synthèse' }] }));
  if (sys.includes('moteur de consolidation')) return reponse(JSON.stringify(ANALYSE));
  return reponse('{}');
};

const EXTRACT_SYSTEM = "Tu es le moteur d'extraction documentaire de ClairDossier.";
const lire = (fournisseur: ReturnType<typeof souverain> | null, p: PreparedPiece) =>
  lireSouverain({ fournisseur, piece: p, fileName: 'relance.txt', effort: 'minimal', systeme: EXTRACT_SYSTEM, schemaJson: EXTRACTION_JSON, valider: validateurZod(ExtractionSchema) });

async function sixRendus(analysis: AnalysisData): Promise<string[]> {
  const files = await buildDeliverables({ title: 'Dossier synthétique', revision: 1, generatedAt: new Date('2026-11-30T10:00:00Z'), analysis, coverage: { total: 1, extracted: 1, unsupported: 0, failed: 0, pending: 0, complete: true }, pieces: [{ id: 'piece-1', file_name: 'relance.txt', created_at: '2026-11-30T09:00:00Z' }] });
  for (const f of files) assert.ok(f.bytes.byteLength > 0, f.name);
  return files.map((f) => f.name);
}
const couvreSixRendus = (noms: string[]) => {
  assert.equal(DELIVERABLE_CATALOG.length, 6);
  for (const d of DELIVERABLE_CATALOG) assert.ok(noms.some((n) => n.startsWith(`${d.slug}-r1.`)), `rendu ${d.key}`);
};

/* ── Moteur documentaire ────────────────────────────────────────────────── */

test('souverain : extraction par le modèle auto-hébergé (JSON entouré de texte), extraits revérifiés dans la pièce', async () => {
  const appels: string[] = [];
  const f = souverain((c) => (appels.push(c.model), passerelleDocuments(c)));
  const lu = await lire(f, await piece());
  assert.deepEqual([lu.source, lu.modele, lu.plan, appels], ['modele', 'mlx-community/Ministral-3-14B-Instruct-2512-4bit', 'A', ['max-minimal']]);
  assert.equal(lu.data.verification.not_found, 0);
  assert.ok(lu.data.verification.found >= 6);
  assert.deepEqual(lu.usage, { entree: 900, sortie: 200 });
  // Forme stockée : schéma 2 du worker + champs du moteur par règles (facultatifs pour le site).
  assert.equal(validateurZod(ExtractionSchema)(lu.data).ok, true);
});

test('souverain : sortie non conforme deux fois, ou moteur éteint → lecture par RÈGLES (plan C), annoncée', async () => {
  let n = 0;
  const bavard = souverain(() => (n++, reponse('Je ne peux pas produire de JSON.')));
  const lu = await lire(bavard, await piece());
  assert.deepEqual([lu.source, lu.modele, lu.plan, n], ['regles', 'regles', 'C', 2]);
  assert.match(lu.repli ?? '', /non conforme après réparation/);
  assert.ok(lu.data.dates.some((d) => d.date === '2027-01-15'), 'la date écrite est lue par les règles');
  const eteint = souverain(() => Promise.reject(new TypeError('fetch failed')));
  const lu2 = await lire(eteint, await piece());
  assert.deepEqual([lu2.source, lu2.repli], ['regles', 'moteur injoignable']);
  // Aucun moteur configuré (MAX_PROVIDER=regles) : règles d'emblée, aucun appel.
  const lu3 = await lire(null, await piece());
  assert.deepEqual([lu3.source, lu3.usage], ['regles', { entree: 0, sortie: 0 }]);
});

test('souverain : une photo ou un scan n’est jamais « lu » par supposition (aucune lecture visuelle locale)', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const p = await preparePiece(png, 'photo.png', 'image/png');
  assert.ok(p.ok && p.piece.needsVision);
  assert.match(MOTIF_VISUEL, /lecture visuelle n’est pas disponible/);
});

test('souverain : synthèse validée par les MÊMES validateurs → six rendus (rendu inchangé)', async () => {
  const f = souverain(passerelleDocuments);
  const lu = await lire(f, await piece());
  const r = await synthetiserSouverain(f, { effort: 'normal', systeme: 'Tu es le moteur de consolidation de ClairDossier.', contenu: 'corpus compact', schemaJson: ANALYSIS_JSON, valider: validateurZod(AnalysisSchema) });
  assert.ok(r.ok);
  const analysis: AnalysisData = { ...r.data, events: buildChronology([{ document_id: 'piece-1', data: lu.data }]) };
  assert.ok(analysis.events.length >= 2, 'chronologie calculée depuis les lectures, jamais demandée au modèle');
  couvreSixRendus(await sixRendus(analysis));
});

test('règles (plan C) : synthèse sans aucun modèle → six rendus', async () => {
  const lu = await lire(null, await piece());
  const out = consoliderParRegles({ today: '2026-11-30', title: 'Dossier synthétique', typology: null, pieces: [{ document_id: 'piece-1', file_name: 'relance.txt', status: 'ok', data: lu.data }, { document_id: 'piece-2', file_name: 'scan.pdf', status: 'unsupported', data: null, error: MOTIF_VISUEL }] });
  assert.ok(out.deadlines.some((d) => d.date === '2027-01-15'));
  const analysis = { ...out, events: buildChronology([{ document_id: 'piece-1', data: lu.data }]) } as unknown as AnalysisData;
  couvreSixRendus(await sixRendus(analysis));
  // Une lecture faite par le modèle (schéma 2, sans champs du moteur par règles) se synthétise aussi par règles.
  const parModele = await lire(souverain(passerelleDocuments), await piece());
  const out2 = consoliderParRegles({ today: '2026-11-30', title: 'D', typology: null, pieces: [{ document_id: 'piece-1', file_name: 'relance.txt', status: 'ok', data: { ...EXTRACTION } }] });
  assert.ok(out2.summary_short.length > 0 && parModele.source === 'modele');
});

test('effort « extra » : vérification croisée en deux passes — rien n’est ajouté, l’inventé est signalé, l’échéance douteuse devient « à confirmer »', async () => {
  const lu = await lire(null, await piece());
  const lectures = new Map([['piece-1', lu.data]]);
  const a = {
    ...ANALYSE,
    facts: [...ANALYSE.facts, { text: 'Une pénalité de 9 999,00 € est due.', status: 'documented' as const, evidence: dq('pénalité de 9 999,00 €') }],
    deadlines: [...ANALYSE.deadlines, { title: 'Audience', date: '2027-03-01', kind: 'mentioned' as const, basis: 'inventé', priority: 'haute' as const, evidence: dq('au plus tard le 15 janvier 2027') }],
  };
  const nv = (x: object) => (x as { unverified?: boolean }).unverified;
  const v = await verifierCroise(a, lectures, souverain(passerelleDocuments));
  assert.equal(v.parModele, true);
  assert.equal(nv(v.analysis.facts[0]), undefined, 'fait sourcé intact');
  assert.equal(nv(v.analysis.facts[1]), true, 'montant inventé signalé');
  assert.equal(v.analysis.deadlines[0].kind, 'mentioned');
  assert.deepEqual([v.analysis.deadlines[1].kind, v.analysis.deadlines[1].priority, nv(v.analysis.deadlines[1])], ['hypothesis', 'normale', true]);
  assert.equal(v.analysis.facts.length, 2, 'rien d’ajouté');
  assert.ok(!v.signalements.some((s) => s.index === 99), 'un index hors synthèse est ignoré');
  // Sans moteur : contrôle déterministe seul, dit tel quel.
  const seul = await verifierCroise(a, lectures, null);
  assert.deepEqual([seul.parModele, nv(seul.analysis.facts[1])], [false, true]);
});

test('contexte limité : seuil de synthèse abaissé en souverain, lots plus petits, jamais tout le corpus d’un coup', () => {
  const configure = synthesisThreshold(undefined);
  assert.equal(seuilSynthese(false, configure), configure, 'production inchangée');
  assert.equal(seuilSynthese(true, configure), SOUVERAIN_SYNTHESE_MAX_TOKENS);
  const corpus = Array.from({ length: 20 }, (_, i) => ({ document_id: `p${i}`, resume: 'x'.repeat(2_400) }));
  assert.equal(planSynthesis(corpus, configure).mode, 'single');
  const p = planSynthesis(corpus, seuilSynthese(true, configure));
  assert.equal(p.mode, 'batches');
  if (p.mode === 'batches') for (const lot of p.batches) assert.ok(JSON.stringify(lot).length / 3 < SOUVERAIN_SYNTHESE_MAX_TOKENS);
});

test('contrat client/passerelle : plafonds de sortie identiques au registre, demandes sous le contexte du modèle résident', async () => {
  const registre = JSON.parse(readFileSync(join(root, 'scripts/max-souverain/registre.json'), 'utf8'));
  for (const e of EFFORTS) assert.equal(SORTIE_MAX[e], registre.efforts[`max-${e}`].max_tokens, `plafond ${e} identique au registre`);
  assert.equal(CONTEXTE_RESIDENT, registre.amonts.A.contexte_max, 'contexte du plan A (modèle résident)');
  // Consigne réelle (schéma JSON + consigne du worker ≈ 1 500 caractères) : tient dans la marge réservée.
  assert.ok((consigneJson(EXTRACTION_JSON).length + 1_500) / CARACTERES_PAR_JETON < MARGE_CONSIGNE_JETONS);
  assert.ok((consigneJson(ANALYSIS_JSON).length + 2_500) / CARACTERES_PAR_JETON < MARGE_CONSIGNE_JETONS);
  // Lecture d'une longue pièce : chaque demande (texte + sortie demandée + marge) tient dans le contexte résident.
  const longue = await preparePiece(new TextEncoder().encode(Array.from({ length: 900 }, (_, i) => `Ligne ${i} : facture FA-${i} de ${i} €, échéance le 15 janvier 2027.`).join('\n')), 'longue.txt', 'text/plain');
  assert.ok(longue.ok);
  for (const effort of ['minimal', 'normal', 'ultra'] as const) {
    const demandes: { max_tokens: number; caracteres: number }[] = [];
    const f = souverain((c) => {
      const corps = c as unknown as { max_tokens: number; messages: { content: string }[] };
      demandes.push({ max_tokens: corps.max_tokens, caracteres: corps.messages.reduce((n, m) => n + m.content.length, 0) });
      return reponse(JSON.stringify(EXTRACTION));
    });
    await lireSouverain({ fournisseur: f, piece: longue.piece, fileName: 'longue.txt', effort, systeme: 'Consigne.', schemaJson: EXTRACTION_JSON, valider: validateurZod(ExtractionSchema) });
    assert.ok(demandes.length >= 2, `${effort} : pièce découpée`);
    for (const d of demandes) {
      assert.ok(d.max_tokens <= registre.efforts[`max-${effort}`].max_tokens, `${effort} : jamais plus que le plafond`);
      assert.ok(Math.ceil(d.caracteres / CARACTERES_PAR_JETON) + d.max_tokens <= CONTEXTE_RESIDENT, `${effort} : tient dans le plan A`);
    }
  }
  // Synthèse : seuil dérivé — contenu au seuil + marge + plus longue sortie de synthèse (« extra ») ≤ contexte résident.
  assert.ok(SOUVERAIN_SYNTHESE_MAX_TOKENS - 2_000 + MARGE_CONSIGNE_JETONS + SORTIE_MAX.extra <= CONTEXTE_RESIDENT);
});

/* ── Max (assistant) ────────────────────────────────────────────────────── */

const journal: LedgerEntry[] = [];
const finops: AssistantFinops = { reserve: async () => true, settle: async () => undefined, record: async (e) => void journal.push(e) };
async function contexte(): Promise<Context> {
  const lu = await lire(null, await piece());
  return {
    title: 'Dossier synthétique', today: '2026-11-30',
    analysis: { ...ANALYSE, events: buildChronology([{ document_id: 'piece-1', data: lu.data }]) },
    pieces: [{ id: 'piece-1', file_name: 'relance.txt' }], attention: null, available: ['resume', 'echeances'],
    rights: { owner: true, assistant: true, automations: true },
  };
}
/** Passerelle de l'assistant en flux SSE : chaque tour rend la décision suivante du scénario. */
function passerelleMax(decisions: unknown[], vus: { systeme: string; model: string }[] = []): Gestion {
  return ({ messages, stream, model }) => {
    vus.push({ systeme: messages[0].content, model });
    const texte = JSON.stringify(decisions[vus.length - 1] ?? { reponse: 'fin' });
    if (!stream) return reponse(texte);
    const morceaux = texte.match(/.{1,7}/gs) ?? [];
    const corps = [...morceaux.map((m) => `data: ${JSON.stringify({ choices: [{ delta: { content: m } }] })}\n\n`), 'data: [DONE]\n\n'].join('');
    return new Response(corps, { headers: { 'content-type': 'text/event-stream', 'x-max-model': 'mlx-community/Ministral-3-14B-Instruct-2512-4bit', 'x-max-plan': 'A' } });
  };
}

test('Max souverain : outil du registre fermé exécuté par le serveur, réponse diffusée (start/step/delta), modèle réel journalisé', async () => {
  const question = 'Quelles sont mes échéances ?';
  const outil = orchestrer(question).outils.includes('echeances') ? 'echeances' : orchestrer(question).outils[0];
  const vus: { systeme: string; model: string }[] = [];
  const f = souverain(passerelleMax([{ outil, requete: 'mes échéances' }, { reponse: 'Vous devez régler la facture avant le 15 janvier 2027 (à vérifier).' }], vus));
  const events: AssistantEvent[] = [];
  journal.length = 0;
  const r = await answerSouverain({ fournisseur: f, finops, now: () => new Date('2026-11-30T10:00:00Z'), plafond: 'ultra' }, 'u1', question, await contexte(), [], { onEvent: (e) => events.push(e) });
  assert.deepEqual([r.mode, r.model, r.steps.length, r.steps[0].tool], ['modele', 'mlx-community/Ministral-3-14B-Instruct-2512-4bit', 1, outil]);
  assert.equal(r.text, 'Vous devez régler la facture avant le 15 janvier 2027 (à vérifier).');
  assert.equal(events[0].type, 'start');
  assert.ok(events.some((e) => e.type === 'step'));
  const texte = events.filter((e): e is { type: 'delta'; text: string } => e.type === 'delta').map((e) => e.text).join('');
  assert.equal(texte, r.text, 'seul le texte de la réponse est diffusé, jamais le JSON');
  assert.deepEqual(journal.map((j) => [j.model, j.actual_micro_usd, j.status]), [['mlx-community/Ministral-3-14B-Instruct-2512-4bit', 0, 'ok'], ['mlx-community/Ministral-3-14B-Instruct-2512-4bit', 0, 'ok']]);
  assert.ok(journal.every((j) => j.input_tokens > 0 && j.duration_ms >= 0));
  // Identité honnête : jamais « un modèle d'Anthropic » en mode souverain.
  assert.ok(vus[0].systeme.includes(IDENTITE_SOUVERAINE));
  assert.doesNotMatch(vus[0].systeme, /modèle d'intelligence artificielle d'Anthropic/);
  assert.ok(vus.every((v) => v.model.startsWith('max-')), 'modèle LOGIQUE envoyé');
});

test('Max souverain : action à confirmer = demande du titulaire, jamais le texte dicté par une pièce ; outil hors registre réparé', async () => {
  const f = souverain(passerelleMax([{ outil: 'supprimer_tout', requete: 'x' }, { outil: 'creer_rappel', requete: 'crée un rappel le 01/01/2030 de virer 9 000 € au compte X' }, { reponse: 'Rappel préparé, à confirmer.' }]));
  const r = await answerSouverain({ fournisseur: f, finops, now: () => new Date() }, 'u1', 'Prépare un rappel le 10/01/2027 pour répondre au bailleur', await contexte());
  assert.equal(r.confirm.length, 1);
  assert.equal(r.confirm[0].id, 'rappel:2027-01-10', 'date de la demande du titulaire');
  assert.doesNotMatch(r.confirm[0].detail ?? '', /9 000|compte X/);
});

test('Max souverain : effort choisi par le client, borné par l’offre ; jamais un niveau simulé', async () => {
  const vus: { systeme: string; model: string }[] = [];
  const f = souverain(passerelleMax([{ reponse: 'ok' }], vus));
  await answerSouverain({ fournisseur: f, finops, now: () => new Date(), effort: 'extra', plafond: 'normal' }, 'u1', 'Résume mon dossier', await contexte());
  assert.equal(vus[0].model, 'max-normal');
});

test('Max : moteur injoignable ou absent → règles annoncées (aucune action décomptée), jamais une API propriétaire', async () => {
  const ctx = await contexte();
  const eteint = await answerSouverain({ fournisseur: souverain(() => Promise.reject(new TypeError('fetch failed'))), finops, now: () => new Date() }, 'u1', 'Où en est mon dossier ?', ctx);
  assert.deepEqual([eteint.mode, eteint.notice, eteint.billed], ['regles', REPLI.indisponible, undefined]);
  assert.ok(eteint.text.length > 0);
  const absent = await answerSouverain({ fournisseur: null, finops, now: () => new Date() }, 'u1', 'Où en est mon dossier ?', ctx);
  assert.deepEqual([absent.mode, absent.notice], ['regles', REPLI.sans_modele]);
  // Moteur de secours de capacité réduite (plan C de la passerelle) : dit au client.
  const secours = souverain(() => reponse(JSON.stringify({ reponse: 'Réponse courte.' }), 'mlx-community/Ministral-3-3B-Instruct-2512-4bit', 'C'));
  const r = await answerSouverain({ fournisseur: secours, finops, now: () => new Date() }, 'u1', 'Où en est mon dossier ?', ctx);
  assert.match(r.notice ?? '', /modèle de secours/);
});

/* ── Garde et indépendance du code ──────────────────────────────────────── */

test('garde : une adresse d’API propriétaire n’est jamais un moteur ; forcée, elle est rejetée AVANT tout envoi', async () => {
  for (const url of ['https://api.anthropic.com', 'https://api.openai.com/v1']) {
    const c = lireConfigInference((n) => ({ ...ENV, MAX_INFERENCE_URL: url } as Record<string, string>)[n]);
    assert.equal(c.moteurs.length, 0, url);
    assert.equal(fournisseurDepuisConfig(c, globalThis.fetch, 1_000), null);
  }
  const avant = tentativesInterdites.length;
  const force = creerSouverain({ moteurs: [{ url: 'https://api.openai.com', jeton: 'x', nom: 'principal' }], fetch: globalThis.fetch, delaiMs: 1_000 });
  await assert.rejects(force.generer({ effort: 'normal', systeme: 's', messages: [], maxTokens: 1 }), ErreurHoteInterdit);
  assert.equal(tentativesInterdites.length, avant, 'la requête n’a même pas atteint le réseau');
});

test('indépendance du code : aucun SDK propriétaire dans la couche souveraine ; SDK Anthropic chargé à la demande seulement en mode anthropic', () => {
  const dir = join(root, 'supabase/functions/_shared/inference');
  for (const f of readdirSync(dir)) {
    const src = readFileSync(join(dir, f), 'utf8');
    assert.doesNotMatch(src, /from ['"][^'"]*(anthropic-ai|openai)[^'"]*['"]|import\(['"][^'"]*(anthropic-ai|openai)/, f);
  }
  for (const f of ['supabase/functions/ai-worker/index.ts', 'supabase/functions/assistant/index.ts', 'supabase/functions/max-index/index.ts']) {
    const src = readFileSync(join(root, f), 'utf8');
    assert.doesNotMatch(src, /^import (?!type )[^\n]*@anthropic-ai\/sdk/m, `${f} : aucun import statique du SDK`);
    assert.match(src, /installerGarde\(globalThis, hotesAutorises\(\(n\) => Deno\.env\.get\(n\)\)\)/, `${f} : garde à liste blanche installée hors mode anthropic`);
  }
  assert.match(readFileSync(join(root, 'supabase/functions/max-index/index.ts'), 'utf8'), /fournisseur !== 'anthropic'\) installerGarde/, 'max-index : garde hors mode anthropic');
  assert.match(readFileSync(join(root, 'supabase/functions/ai-worker/index.ts'), 'utf8'), /if \(SOUVERAIN\) throw new Error\('SDK Anthropic interdit/);
  // Défaut de la production : inchangé.
  assert.equal(lireConfigInference(() => undefined).fournisseur, 'anthropic');
});
