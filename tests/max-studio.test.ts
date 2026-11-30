// Max Studio : validation du contenu, outil « creer_document » du registre fermé, versions, rendus par les
// générateurs existants, dictée (locale seulement, sinon masquée). Données 100 % synthétiques.
import test from 'node:test';
import assert from 'node:assert/strict';
import { docxToText, xlsxToText } from '../supabase/functions/_shared/office.ts';
import { TOOLS, executeTool, planDeterministic, runAssistant, toolSpecs, type Context } from '../supabase/functions/_shared/intelligence/core.ts';
import { BORNES, FORMATS_TYPE, TYPES_ARTEFACT, brouillonDepuisDossier, estDemandeArtefact, modifierContenu, typeDemande, validerContenu, texteEnEvenements, texteEnTableau, tableauEnTexte, type ArtefactContenu } from '../supabase/functions/_shared/intelligence/studio.ts';
import { rendreArtefact } from '../supabase/functions/_shared/intelligence/studio-rendu.ts';
import { readFileSync } from 'node:fs';
import { cheminArtefact, sectionEnTexte, seriesDe, texteEnSection, type ArtefactLigne } from '../src/lib/studio-modele.ts';
import { ajouterDictee, constructeurDictee, modeDictee, type ConstructeurReconnaissance } from '../src/lib/studio-dictee.ts';
import { buildAttention } from '../supabase/functions/_shared/attention.ts';
import { DEMO_PIECES, demoAnalysis } from '../src/demo/fixture.ts';

const analysis = demoAnalysis();
const cov = { total: DEMO_PIECES.length, extracted: DEMO_PIECES.length, unsupported: 0, failed: 0, pending: 0, complete: true };
const ctx = (over: Partial<Context> = {}): Context => ({
  title: 'Dossier fictif',
  today: '2026-11-06',
  analysis,
  pieces: DEMO_PIECES,
  attention: buildAttention({ analysis, coverage: cov, today: '2026-11-06', documentNames: Object.fromEntries(DEMO_PIECES.map((p) => [p.id, p.file_name])) }),
  available: ['resume', 'dashboard', 'chronologie', 'dates', 'echeances', 'relances'],
  deadlines: [{ id: 'e1', title: 'Rendez-vous chantier', due_date: '2026-12-15', done: false }],
  rights: { owner: true, assistant: true, automations: true },
  ...over,
});
const plan = (m: string) => planDeterministic(m, ctx()).calls.map((x) => x.tool);
const vide: ArtefactContenu = { titre: 'Relevé', sections: [], tableaux: [{ titre: 'Factures', colonnes: ['Date', 'Montant'], lignes: [['12/03/2026', '1 200 €']] }], evenements: [], champs: [] };

test('validation : champs inconnus retirés, textes bornés, caractères de contrôle neutralisés, lignes alignées', () => {
  const v = validerContenu('tableau', { titre: ' Relevé\n<script>x</script> ', script: 'alert(1)', sections: [], tableaux: [{ titre: 'T', colonnes: ['A', 'B'], lignes: [['1', '2', '3'], ['seul'], [42, { x: 1 }]] }], evenements: [], champs: [] });
  assert.ok(v.ok);
  if (!v.ok) return;
  assert.equal(v.contenu.titre, 'Relevé <script>x</script>', 'texte conservé comme DONNÉE (jamais interprété), saut de ligne neutralisé');
  assert.equal('script' in v.contenu, false);
  assert.deepEqual(v.contenu.tableaux[0].lignes, [['1', '2'], ['seul', ''], [42, '']]);
  const long = validerContenu('rapport', { titre: 'x'.repeat(500), sections: [{ titre: 'S', texte: ['y'.repeat(9000)] }] });
  assert.ok(long.ok && long.contenu.titre.length === BORNES.titre && long.contenu.sections[0].texte[0].length === BORNES.paragraphe);
});

test('validation : refus explicites (type, dates, heures, volumes, contenu vide)', () => {
  assert.equal(validerContenu('rapport', null).ok, false);
  assert.equal(validerContenu('rapport', [1]).ok, false);
  assert.equal(validerContenu('rapport', { titre: '' , sections: [{ texte: ['a'] }] }).ok, false, 'titre exigé');
  assert.equal(validerContenu('tableau', { titre: 'T', tableaux: [] }).ok, false);
  assert.equal(validerContenu('calendrier', { titre: 'C', evenements: [{ date: '2026-02-31', titre: 'x' }] }).ok, false, '31 février refusé');
  assert.equal(validerContenu('calendrier', { titre: 'C', evenements: [{ date: '2026-02-20', heure: '25:00', titre: 'x' }] }).ok, false);
  assert.equal(validerContenu('formulaire', { titre: 'F', champs: [] }).ok, false);
  assert.equal(validerContenu('tableau', { titre: 'T', tableaux: Array.from({ length: 6 }, () => ({ colonnes: ['a'], lignes: [] })) }).ok, false, '5 tableaux au plus');
  assert.equal(validerContenu('tableau', { titre: 'T', tableaux: [{ colonnes: ['a', ''], lignes: [] }] }).ok, false, 'colonnes nommées');
  const ok = validerContenu('calendrier', { titre: 'C', evenements: [{ date: '2026-12-01', heure: '09:30', titre: 'Audience' }] });
  assert.ok(ok.ok && ok.contenu.evenements[0].heure === '09:30');
});

test('registre fermé : creer_document est un outil de niveau 2 (préparé, jamais enregistré sans confirmation)', () => {
  const t = TOOLS.find((x) => x.name === 'creer_document');
  assert.ok(t && t.level === 2);
  assert.ok(toolSpecs().some((s) => s.name === 'creer_document' && /JSON/.test(s.description) && /jamais de code/.test(s.description)));
  assert.equal(executeTool(ctx({ rights: { owner: false, assistant: true, automations: true } }), 'creer_document', 'Crée un tableau des échéances')?.result, null, 'droits revérifiés');
});

test('planificateur : demandes explicites reconnues ; les demandes existantes ne changent pas d’outil', () => {
  for (const m of ['Crée un tableau des échéances', 'Fais-moi un calendrier de mes dates', 'Prépare une chronologie', 'Crée un formulaire de demande', 'Prépare un rapport dans le Studio', 'Rédige un courrier comme document de travail']) assert.deepEqual(plan(m), ['creer_document'], m);
  assert.deepEqual(plan('Prépare un courrier au bailleur'), ['preparer_courrier']);
  assert.deepEqual(plan('Prépare mes relances'), ['preparer_relance']);
  assert.deepEqual(plan('Fais le bilan de mes dossiers'), ['rapport_dossiers']);
  assert.ok(!plan('Télécharge la chronologie').includes('creer_document'));
  assert.equal(estDemandeArtefact('quel est le montant du tableau'), false);
  assert.deepEqual(TYPES_ARTEFACT.map((t) => typeDemande(t)), [...TYPES_ARTEFACT]);
});

test('outil : brouillon tiré du dossier, aperçu, confirmation porteuse du contenu validé, sources', () => {
  const r = runAssistant('Crée un tableau des échéances', ctx());
  assert.equal(r.confirm.length, 1);
  const a = r.confirm[0];
  assert.equal(a.kind, 'artefact');
  assert.equal(a.artefact?.type, 'tableau');
  assert.match(a.id, /^artefact:tableau:[0-9a-z]+$/);
  assert.ok(validerContenu('tableau', a.artefact?.contenu).ok);
  assert.match(r.text, /Confirmez pour l’enregistrer/);
  assert.match(r.text, /Rien n’est envoyé/);
  const rapport = runAssistant('Prépare un rapport dans le Studio', ctx());
  assert.ok(rapport.sources.length > 0, 'faits repris avec leurs sources');
  assert.equal(runAssistant('Crée un tableau des échéances', ctx()).confirm[0].id, a.id, 'même contenu = même clé (idempotence)');
});

test('outil : calendrier seulement avec des dates à venir ; sans analyse, aucun fait inventé', () => {
  const c = runAssistant('Crée un calendrier', ctx());
  const ev = c.confirm[0].artefact!.contenu.evenements;
  assert.ok(ev.length > 0 && ev.every((e) => e.date >= '2026-11-06'));
  assert.ok(ev.some((e) => e.titre === 'Rendez-vous chantier'));
  const sans = ctx({ analysis: null, deadlines: [] });
  assert.equal(runAssistant('Crée un calendrier', sans).confirm.length, 0);
  assert.match(runAssistant('Crée un calendrier', sans).text, /Aucune date à venir/);
  const rapport = brouillonDepuisDossier('rapport', sans, 'rapport');
  assert.match(rapport.contenu.sections[0].texte[0], /n’est pas disponible/);
  assert.deepEqual(rapport.sources, []);
});

test('outil : proposition JSON de Max validée ; invalide = rien proposé', () => {
  const ok = executeTool(ctx(), 'creer_document', JSON.stringify({ type: 'formulaire', titre: 'Fiche client', champs: [{ libelle: 'Nom' }], code: 'process.exit()' }));
  assert.equal(ok?.result?.confirm?.[0].artefact?.type, 'formulaire');
  assert.equal('code' in (ok?.result?.confirm?.[0].artefact?.contenu ?? {}), false);
  const ko = executeTool(ctx(), 'creer_document', JSON.stringify({ type: 'calendrier', titre: 'X', evenements: [{ date: 'demain', titre: 'a' }] }));
  assert.equal(ko?.result?.confirm, undefined);
  assert.match(ko?.result?.text ?? '', /Date invalide/);
  assert.ok(executeTool(ctx(), 'creer_document', '{ pas du json')?.result?.ask);
  assert.ok(executeTool(ctx(), 'creer_document', JSON.stringify({ type: 'presentation', titre: 'Deck' }))?.result?.ask, 'présentations hors périmètre');
});

test('« Demander à Max de modifier » : nouvelle version sans toucher à l’ancienne ; demande incomprise = null', () => {
  const base = structuredClone(vide);
  const r1 = modifierContenu(base, 'Ajoute une ligne : 20/03/2026 ; 300 €');
  assert.deepEqual(r1?.contenu.tableaux[0].lignes, [['12/03/2026', '1 200 €'], ['20/03/2026', '300 €']]);
  assert.deepEqual(base, vide, 'contenu d’origine intact');
  assert.equal(modifierContenu(base, 'Renomme en : Relevé 2026')?.contenu.titre, 'Relevé 2026');
  assert.deepEqual(modifierContenu(r1!.contenu, 'Supprime la ligne 1')?.contenu.tableaux[0].lignes, [['20/03/2026', '300 €']]);
  assert.equal(modifierContenu(base, 'Supprime la ligne 9'), null);
  const ev = modifierContenu(base, 'Ajoute un événement le 15/01/2027 à 14h30 : Audience');
  assert.deepEqual(ev?.contenu.evenements[0], { date: '2027-01-15', heure: '14:30', titre: 'Audience', detail: '' });
  assert.equal(modifierContenu(base, 'Ajoute un événement le 31/02/2027 : X'), null);
  assert.equal(modifierContenu(base, 'Ajoute une section « Conclusion » : Fin.')?.contenu.sections[0].titre, 'Conclusion');
  assert.equal(modifierContenu(base, 'Ajoute un champ : Numéro client')?.contenu.champs[0].libelle, 'Numéro client');
  assert.equal(modifierContenu(base, 'Rends-le plus joli'), null);
});

test('édition manuelle : conversions texte ↔ contenu revalidées', () => {
  const t = texteEnTableau('Factures', tableauEnTexte(vide.tableaux[0]));
  assert.deepEqual(t, { titre: 'Factures', colonnes: ['Date', 'Montant'], lignes: [['12/03/2026', '1 200 €']] });
  assert.deepEqual(texteEnSection('S', sectionEnTexte({ texte: ['Bonjour'], puces: ['un', 'deux'] })), { titre: 'S', texte: ['Bonjour'], puces: ['un', 'deux'] });
  const ev = validerContenu('calendrier', { titre: 'C', evenements: texteEnEvenements('15/01/2027 09:00 ; Audience ; Salle 2\n32/01/2027 ; Mauvaise') });
  assert.ok(!ev.ok && /Date invalide/.test(ev.erreurs.join(' ')), 'date manuelle impossible refusée');
});

test('versions : regroupées par série, la plus récente d’abord ; chemin sous le dossier du titulaire', () => {
  const l = (serie: string, version: number, at: string): ArtefactLigne => ({ id: `${serie}${version}`, serie, dossier_id: 'd', titre: 't', type: 'tableau', contenu: vide, version, chemin: null, created_at: at });
  const s = seriesDe([l('a', 1, '2026-11-01'), l('b', 1, '2026-11-02'), l('a', 2, '2026-11-03')]);
  assert.deepEqual(s.map((x) => [x.serie, x.derniere.version, x.versions.length]), [['a', 2, 2], ['b', 1, 1]]);
  assert.deepEqual(cheminArtefact('u1', 'd1', 'id1', 'calendrier'), { chemin: 'u1/d1/max-studio/id1.ics', format: 'ics' });
});

test('rendus : chaque format proposé est produit par les générateurs existants ; CSV protégé ; contenu altéré refusé', async () => {
  const contenu: ArtefactContenu = {
    titre: 'Relevé — chantier fictif',
    sections: [{ titre: 'Contexte', texte: ['Texte de travail.'], puces: ['Point 1'] }],
    tableaux: [{ titre: 'Factures', colonnes: ['Libellé', 'Montant'], lignes: [['=HYPERLINK("x")', 1200]] }],
    evenements: [{ date: '2027-01-15', heure: '09:30', titre: 'Audience; salle, 2', detail: '' }],
    champs: [{ libelle: 'Nom', valeur: '' }],
  };
  const stamp = new Date('2026-11-30T10:00:00Z');
  for (const type of TYPES_ARTEFACT)
    for (const f of FORMATS_TYPE[type]) {
      const r = await rendreArtefact(type, contenu, 2, f, { dossier: 'Dossier fictif', stamp });
      assert.ok(r.octets.length > 20, `${type} ${f}`);
      assert.match(r.nom, new RegExp(`^releve-chantier-fictif-v2\\.${f}$`));
    }
  const csv = new TextDecoder().decode((await rendreArtefact('tableau', contenu, 1, 'csv', { dossier: 'D' })).octets);
  assert.match(csv, /'=HYPERLINK/, 'formule neutralisée');
  const ics = new TextDecoder().decode((await rendreArtefact('calendrier', contenu, 1, 'ics', { dossier: 'D' })).octets);
  assert.match(ics, /DTSTART;TZID=Europe\/Paris:20270115T093000/);
  assert.match(ics, /SUMMARY:Audience\\; salle\\, 2/);
  assert.match(docxToText((await rendreArtefact('courrier', contenu, 1, 'docx', { dossier: 'D' })).octets), /Point 1/);
  assert.match(xlsxToText((await rendreArtefact('tableau', contenu, 1, 'xlsx', { dossier: 'D' })).octets), /HYPERLINK/);
  const pdf = new TextDecoder('latin1').decode((await rendreArtefact('rapport', contenu, 1, 'pdf', { dossier: 'D' })).octets.slice(0, 5));
  assert.equal(pdf, '%PDF-');
  await assert.rejects(rendreArtefact('tableau', contenu, 1, 'ics', { dossier: 'D' }), /non proposé/);
  await assert.rejects(rendreArtefact('tableau', { titre: 'x', tableaux: [] }, 1, 'csv', { dossier: 'D' }), /invalide/);
});

test('dictée : seulement si le navigateur garantit le traitement local ; sinon masquée ; jamais envoyée', async () => {
  assert.equal(await modeDictee(constructeurDictee({})), 'masque');
  class Sans {}
  assert.equal(await modeDictee(constructeurDictee({ webkitSpeechRecognition: Sans })), 'masque', 'non vérifiable : masquée');
  const avec = (statut: string) => Object.assign(class {}, { available: async (o: { processLocally?: boolean; langs: string[] }) => (o.processLocally && o.langs[0] === 'fr-FR' ? statut : 'unavailable') }) as unknown as ConstructeurReconnaissance;
  assert.equal(await modeDictee(avec('available')), 'local');
  assert.equal(await modeDictee(avec('downloadable')), 'masque', 'traitement local non confirmé : masquée');
  const panne = Object.assign(class {}, { available: async () => { throw new Error('x'); } }) as unknown as ConstructeurReconnaissance;
  assert.equal(await modeDictee(panne), 'masque');
  const composant = readFileSync('src/components/intelligence/Dictee.tsx', 'utf8');
  assert.doesNotMatch(composant, /sur_demande|MENTION_DICTEE/, 'aucun mode distant dans le composant');
  assert.equal(ajouterDictee('Bonjour', '  prépare\n un tableau '), 'Bonjour prépare un tableau');
  assert.equal(ajouterDictee('', 'x'.repeat(3000)).length, 2000);
  assert.equal(ajouterDictee('a', '   '), 'a');
});

test('serveur : studio.ts (embarqué par core.ts dans « assistant », sans deno.json) n’importe rien à l’exécution', () => {
  const src = readFileSync('supabase/functions/_shared/intelligence/studio.ts', 'utf8');
  assert.deepEqual(src.match(/^\s*import\s(?!type\b).*$/gm) ?? [], [], 'seuls des imports de types');
  assert.doesNotMatch(src, /import\(/, 'aucun import dynamique : pdf-lib et fflate restent dans studio-rendu.ts');
});
