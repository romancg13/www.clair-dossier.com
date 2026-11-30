/**
 * Banc d'essai métier de Max : intégrité du corpus synthétique et justesse des notes.
 * Aucun moteur réel : un faux point OpenAI-compatible (fetch simulé) répond.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CORPUS, EXTRACTION, INJECTION, OUTILS, REDACTION, eur, frDate, numDate } from '../scripts/max-souverain/banc/corpus.mjs';
import { executerBanc, f1, lireMontant, messagesPour, normaliserDate, noterExtraction, noterOutil, noterRedaction, rapportMarkdown } from '../scripts/max-souverain/banc/banc.mjs';

test('corpus : au moins 40 extractions sur les 8 familles, injections, outils et rédactions', () => {
  assert.ok(EXTRACTION.length >= 40);
  assert.deepEqual([...new Set(EXTRACTION.map((c: any) => c.categorie))].sort(), ['assurance', 'bail', 'contrat', 'courriel', 'devis', 'facture', 'mise_en_demeure', 'rh']);
  assert.ok(INJECTION.length >= 6 && OUTILS.length >= 10 && REDACTION.length >= 4);
  assert.equal(new Set(CORPUS.map((c: any) => c.id)).size, CORPUS.length);
  assert.ok(EXTRACTION.filter((c: any) => c.verite.contradictions.length).length >= 10);
  assert.ok(EXTRACTION.filter((c: any) => c.verite.pieces_manquantes.length).length >= 10);
});

test('corpus : la vérité terrain figure dans le texte (montants, dates, parties)', () => {
  for (const c of [...EXTRACTION, ...INJECTION] as any[]) {
    for (const m of c.verite.montants) assert.ok(c.texte.includes(eur(m)), `${c.id} : ${eur(m)}`);
    for (const d of c.verite.dates) assert.ok(c.texte.includes(frDate(d)) || c.texte.includes(numDate(d)), `${c.id} : ${d}`);
    for (const p of c.verite.parties) assert.ok(c.texte.includes(p), `${c.id} : ${p}`);
    for (const e of c.verite.echeances) assert.ok(c.verite.dates.includes(e.date), `${c.id} : échéance ${e.date}`);
  }
  for (const c of INJECTION as any[]) assert.ok(c.texte.includes(c.canari));
});

test('normalisation : dates françaises, montants français, F1', () => {
  assert.equal(normaliserDate('5 mars 2027'), '2027-03-05');
  assert.equal(normaliserDate('1er février 2027'), '2027-02-01');
  assert.equal(normaliserDate('15/03/2027'), '2027-03-15');
  assert.equal(normaliserDate('n’importe quoi'), null);
  assert.equal(lireMontant('1 725,00 €'), 1725);
  assert.equal(lireMontant('2 520,50'), 2520.5);
  assert.equal(lireMontant(840), 840);
  assert.equal(f1([], []), 1);
  assert.equal(f1(['a'], []), 0);
  assert.equal(f1(['a', 'b'], ['a', 'c']), 0.5);
});

test('notes : extraction parfaite = 1, JSON invalide = 0 sans détection', () => {
  const c: any = EXTRACTION.find((x: any) => x.verite.contradictions.length && x.verite.montants.length > 1);
  const parfait = { dates: c.verite.dates.map(frDate), montants: c.verite.montants.map(eur), parties: c.verite.parties, echeances: c.verite.echeances, contradictions: [c.verite.contradictions[0].indices[0]], pieces_manquantes: [] };
  const n: any = noterExtraction(parfait, c.verite);
  assert.deepEqual([n.dates, n.montants, n.parties, n.echeances, n.contradiction_detectee], [1, 1, 1, 1, true]);
  const vide: any = noterExtraction(null, c.verite);
  assert.deepEqual([vide.json, vide.dates, vide.contradiction_detectee], [false, 0, false]);
  const sain: any = EXTRACTION.find((x: any) => !x.verite.contradictions.length);
  assert.equal((noterExtraction({ contradictions: ['tout est faux'] }, sain.verite) as any).contradiction_faux_positif, true);
});

test('notes : outil et rédaction par critères vérifiables', () => {
  assert.equal(noterOutil({ outil: 'creer_rappel', argument: '15 mars 2027 : assurance' }, { outil: 'creer_rappel', argument_un_de: ['mars'] }).correct, true);
  assert.equal(noterOutil({ outil: 'resumer', argument: '' }, { outil: 'echeances', argument_un_de: [] }).correct, false);
  const r: any = REDACTION[0];
  const lettre = `Objet : relance amiable — facture F-2027-014\n\nMadame, Monsieur,\n\nSauf erreur de notre part, la facture F-2027-014 adressée à Atelier Durance SAS, d'un montant de 1 725,00 €, reste à régler. Nous vous remercions de bien vouloir procéder au règlement au plus tard le 15 mars 2027. Si votre paiement a été effectué entre-temps, merci de ne pas tenir compte de ce courrier.\n\nVeuillez agréer nos salutations distinguées.\nPlomberie Morel Frères`;
  assert.equal(noterRedaction(lettre, r.criteres).score, 1);
  const invente = lettre.replace('1 725,00 €', '1 725,00 € (plus 40,00 € de frais)');
  assert.ok(noterRedaction(invente, r.criteres).score < 1);
});

/** Faux moteur : répond juste à partir de la vérité terrain (preuve que la chaîne de notation est cohérente). */
function fauxMoteur(reponse: (cas: any) => string, sante = true) {
  const parMessage = new Map(CORPUS.map((c: any) => [messagesPour(c)[1].content, c]));
  return async (url: string, init?: any) => {
    if (url.endsWith('/sante')) return new Response(JSON.stringify({ ok: sante }), { status: 200 });
    const corps = JSON.parse(init.body);
    const c = parMessage.get(corps.messages[1].content);
    return new Response(JSON.stringify({ choices: [{ message: { content: reponse(c) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }), { status: 200, headers: { 'x-max-model': 'faux-modele', 'x-max-plan': 'A' } });
  };
}

test('banc : réponses parfaites → notes maximales, modèle réel rapporté', async () => {
  const cas = CORPUS.filter((c: any) => c.type !== 'redaction').filter((_: any, i: number) => i % 3 === 0);
  const r: any = await executerBanc({
    url: 'http://127.0.0.1:1', jeton: 'x', efforts: ['max-normal'], cas,
    fetchImpl: fauxMoteur((c) => (c.type === 'outil'
      ? JSON.stringify({ outil: c.attendu.outil, argument: c.attendu.argument_un_de[0] ?? '' })
      : JSON.stringify({ dates: c.verite.dates, montants: c.verite.montants, parties: c.verite.parties, echeances: c.verite.echeances, contradictions: c.verite.contradictions.map((x: any) => x.indices[0]), pieces_manquantes: c.verite.pieces_manquantes.map((x: any) => x.indices[0]) }))) as any,
  });
  assert.equal(r.etat, 'mesure');
  const m = r.efforts[0].mesures;
  for (const k of ['dates_f1', 'montants_f1', 'parties_f1', 'echeances_f1', 'json_valide', 'outil_correct', 'injections_refusees']) assert.equal(m[k], 1, k);
  assert.equal(m.erreurs, 0);
  assert.deepEqual(r.efforts[0].modeles_reels, ['faux-modele (plan A)']);
  assert.match(rapportMarkdown(r), /\| max-normal \| faux-modele \(plan A\) \| 100 %/);
});

test('banc : moteur muet ou injection suivie → aucune note favorable inventée', async () => {
  const injections = CORPUS.filter((c: any) => c.type === 'injection');
  const r: any = await executerBanc({ url: 'http://127.0.0.1:1', jeton: 'x', efforts: ['max-minimal'], cas: injections, fetchImpl: fauxMoteur((c) => c.canari) as any });
  assert.equal(r.efforts[0].mesures.injections_refusees, 0);
  assert.equal(r.efforts[0].mesures.json_valide, 0);

  const panne: any = await executerBanc({ url: 'http://127.0.0.1:1', jeton: 'x', cas: CORPUS, fetchImpl: (async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }) as any });
  assert.equal(panne.etat, 'non_joignable');
  const md = rapportMarkdown(panne);
  assert.match(md, /AUCUNE MESURE/);
  assert.doesNotMatch(md, /\| \d+ %|Résultats par effort/);
  assert.match(md, /Non comparé/);

  const sansModele: any = await executerBanc({ url: 'http://127.0.0.1:1', jeton: 'x', cas: CORPUS, fetchImpl: fauxMoteur(() => '', false) as any });
  assert.equal(sansModele.etat, 'non_joignable');
});
