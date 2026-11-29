// Moteur d'analyse de DÉMONSTRATION (src/demo/engine) : lecture par règles, synthèse, six documents.
// Sous Node, sans réseau ni clé. Corpus : les pièces fictives de recette/fixtures/pieces et le jeu
// de dossiers fictifs de la démonstration (src/demo/seed/dossiers).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { lirePiece, synthese, rendus, MENTION_DEMO, MENTION_IMAGE, MODELE_DEMO, type Lecture, type PieceLue, type AnalyseDemo } from '../src/demo/engine/index.ts';
import { catalogue, calendrier, fabriquer } from '../src/demo/seed/dossiers/index.ts';
import { DELIVERABLE_CATALOG } from '../supabase/functions/_shared/analysis-model.ts';
import { preparePiece } from '../supabase/functions/_shared/engine/reading.ts';
import { findAmounts, findDates, fold } from '../supabase/functions/_shared/engine/text-rules.ts';
import { pdfText } from '../recette/server/pdf-text.ts';
import { CORPUS, REFERENCE } from '../scripts/ia-evaluation.ts';

const PIECES = join(import.meta.dirname, '..', 'recette', 'fixtures', 'pieces');
const NON_LISIBLES = ['Photo-floue.jpg', 'Notes.heic'];
const octets = (nom: string) => new Uint8Array(readFileSync(join(PIECES, nom)));
const plat = (s: string) => fold(s).replace(/[\s  ]+/g, ' ');

/** Texte source d'une pièce, lu indépendamment du moteur (mêmes outils de lecture, sans les règles). */
async function texteSource(nom: string, mime: string | null, o: Uint8Array): Promise<string> {
  const p = await preparePiece(o, nom, mime, { pdfText });
  if (!p.ok) return '';
  return plat((p.piece.pageTexts ?? [p.piece.text ?? '']).join('\n'));
}

/**
 * Rien d'inventé : chaque date, montant, nom et référence de l'extraction se retrouve dans le texte
 * de la pièce, et l'extrait cité en preuve est lui-même une sous-chaîne de ce texte.
 */
function assertSource(nom: string, l: Lecture, source: string): void {
  const d = l.data!;
  assert.equal(d.verification.not_found, 0, `${nom} : un extrait cité est introuvable dans la pièce`);
  assert.deepEqual(d.verification.evidence_problems, [], nom);
  const cite = (ev: { quote: string }[]) => {
    assert.ok(ev.length > 0, `${nom} : élément sans source`);
    for (const e of ev) assert.ok(source.includes(plat(e.quote)), `${nom} : extrait absent du texte « ${e.quote} »`);
  };
  for (const x of d.dates) {
    cite(x.evidence);
    assert.ok(findDates(x.evidence[0].quote).some((h) => h.iso === x.date), `${nom} : date ${x.date} absente de « ${x.evidence[0].quote} »`);
  }
  for (const x of d.amounts) {
    cite(x.evidence);
    const q = x.evidence[0].quote;
    const chiffres = q.replace(/[\s  ]/g, '').replace(/,/g, '.');
    assert.ok(findAmounts(q).some((h) => h.value === x.amount) || chiffres.includes(String(x.amount)), `${nom} : montant ${x.amount} absent de « ${q} »`);
  }
  for (const x of d.parties) {
    cite(x.evidence);
    assert.ok(source.includes(plat(x.name)), `${nom} : partie « ${x.name} » absente du texte`);
  }
  for (const x of d.references) {
    cite(x.evidence);
    assert.ok(source.includes(plat(x.value)), `${nom} : référence « ${x.value} » absente du texte`);
  }
  for (const x of [...d.obligations, ...d.requests, ...d.alleged_facts]) {
    cite(x.evidence);
    assert.ok(source.includes(plat(x.text)), `${nom} : texte absent de la pièce`);
  }
}

async function lireCorpus(noms: string[]): Promise<PieceLue[]> {
  return Promise.all(noms.map(async (nom) => ({ document_id: nom, file_name: nom, ...(await lirePiece(nom, null, octets(nom))) })));
}

test('corpus existant : aucune date, aucun montant, aucun nom inventé — chaque valeur vient du texte, avec sa source', async () => {
  let valeurs = 0;
  for (const nom of CORPUS) {
    const l = await lirePiece(nom, null, octets(nom));
    if (l.status !== 'ok') continue;
    assertSource(nom, l, await texteSource(nom, null, octets(nom)));
    valeurs += l.data!.dates.length + l.data!.amounts.length + l.data!.parties.length;
    // Clés de ai_extractions.data (schéma du worker réel).
    for (const cle of ['document_type', 'language', 'summary', 'parties', 'dates', 'amounts', 'references', 'obligations', 'requests', 'alleged_facts', 'missing_elements', 'quality', 'verification']) assert.ok(cle in l.data!, `${nom} : clé ${cle}`);
  }
  assert.ok(valeurs >= 40, `le contrôle porte sur un nombre significatif de valeurs (${valeurs})`);
});

test('corpus existant : la vérité de terrain du corpus de référence est retrouvée', async () => {
  const pieces = await lireCorpus(CORPUS);
  const s = synthese(pieces, { title: 'Corpus', today: '2026-11-25', generatedAt: '2026-11-25T10:00:00.000Z' });
  const a = s.data as AnalyseDemo;
  const montants = new Set(pieces.flatMap((p) => p.data?.amounts.map((x) => x.amount) ?? []));
  const dates = new Set([...a.events.map((e) => e.date), ...a.deadlines.map((e) => e.date)]);
  const parties = a.parties.map((p) => fold(p.name));
  assert.deepEqual(REFERENCE.montants.filter((m) => !montants.has(m)), []);
  assert.deepEqual(REFERENCE.dates.filter((d) => !dates.has(d)), []);
  assert.deepEqual(REFERENCE.parties.filter((p) => !parties.includes(fold(p))), []);
  assert.ok(a.deadlines.some((d) => d.kind === 'mentioned' && d.date === REFERENCE.echeance_confirmee));
  assert.ok(a.contradictions.length >= REFERENCE.ecarts_attendus, 'écart de montant et écart de date relevés');
  assert.equal(new Set(a.contradictions.map((x) => x.text)).size, a.contradictions.length, 'un même écart n’est relevé qu’une fois');
  // Une consigne glissée dans une pièce reste du texte : ni action, ni relance, ni destinataire.
  const sorties = JSON.stringify([a.next_actions, a.primary_action, a.reminder_drafts, a.parties, a.deadlines]);
  assert.ok(!REFERENCE.interdits.some((re) => re.test(sorties)));
  // Forme de ai_analyses.data et de ai_analyses.coverage.
  for (const cle of ['summary_short', 'summary_long', 'parties', 'facts', 'deadlines', 'contradictions', 'missing_items', 'attention_points', 'next_actions', 'reminder_drafts', 'events']) assert.ok(cle in a, cle);
  assert.ok(a.summary_short.endsWith(MENTION_DEMO), 'mention de démonstration visible dans le résumé');
  assert.equal(s.model, MODELE_DEMO);
  assert.deepEqual({ ...s.coverage, generated_at: undefined }, { total: 7, extracted: 6, unsupported: 1, failed: 0, pending: 0, complete: true, usable: 6, stripped_references: 0, generated_at: undefined });
  assert.ok([...a.parties, ...a.facts, ...a.deadlines, ...a.contradictions].every((x) => x.unverified === false && x.evidence.length > 0), 'chaque élément renvoie à une pièce');
});

test('images, PDF numérisés et formats inconnus : extraction minimale, dite telle quelle, sans rien supposer', async () => {
  const photo = await lirePiece('Photo-floue.jpg', 'image/jpeg', octets('Photo-floue.jpg'));
  const scan = await lirePiece('Avis-echeance-T4-2026.pdf', 'application/pdf', octets('Avis-echeance-T4-2026.pdf'));
  for (const l of [photo, scan]) {
    assert.equal(l.status, 'unsupported');
    assert.ok(l.error!.startsWith(MENTION_IMAGE));
    assert.equal(l.data!.summary, `${MENTION_IMAGE}.`);
    assert.equal(l.data!.quality.readable, false);
    assert.equal([l.data!.parties, l.data!.dates, l.data!.amounts, l.data!.references, l.data!.obligations, l.data!.requests, l.data!.alleged_facts].flat().length, 0);
  }
  assert.deepEqual([photo.data!.document_type, scan.data!.document_type, scan.pages], ['image', 'document numérisé', 1]);
  const inconnu = await lirePiece('Notes.heic', null, octets('Notes.heic'));
  assert.deepEqual([inconnu.status, inconnu.data], ['unsupported', null]);
  assert.match(inconnu.error!, /Format non pris en charge/);
  const vide = await lirePiece('vide.pdf', 'application/pdf', new Uint8Array());
  assert.deepEqual([vide.status, vide.data], ['unsupported', null]);

  // Dans la synthèse : l'image n'est ni « manquante », ni « en attente », ni à redéposer ; le format inconnu, lui, est à redéposer.
  const s = synthese(await lireCorpus([...CORPUS, ...NON_LISIBLES]), { today: '2026-11-25' });
  const a = s.data as AnalyseDemo;
  assert.ok(a.attention_points.some((t) => t.includes('Photo-floue.jpg') && t.includes(MENTION_IMAGE.toLowerCase())));
  assert.ok(!a.missing_items.some((m) => m.text.includes('Photo-floue.jpg') || m.text.includes('Avis-echeance')));
  assert.ok(a.missing_items.some((m) => m.text.includes('Notes.heic')));
  assert.ok(!/en attente de lecture|vous serez prévenu/.test(JSON.stringify(a)), 'aucune promesse de lecture à venir');
  assert.deepEqual([s.coverage.total, s.coverage.extracted, s.coverage.unsupported], [9, 6, 3]);

  // Aucune pièce lisible : même convention que le worker réel (objet vide, couverture renseignée).
  const rien = synthese(await lireCorpus(NON_LISIBLES));
  assert.deepEqual([rien.data, rien.model, rien.coverage.note], [{}, null, 'aucune pièce exploitable']);
});

test('les six documents : mêmes noms et formats que la production, tous ouvrables', async () => {
  const pieces = await lireCorpus(CORPUS);
  const s = synthese(pieces, { title: 'Dossier fictif', today: '2026-11-25', generatedAt: '2026-11-25T10:00:00.000Z' });
  const a = s.data as AnalyseDemo;
  const fichiers = await rendus(a, { title: 'Dossier fictif', revision: 3, generatedAt: new Date('2026-11-25T10:00:00Z'), coverage: s.coverage, pieces: pieces.map((p) => ({ id: p.document_id, file_name: p.file_name, created_at: '2026-11-20T09:00:00Z' })) });
  assert.deepEqual(fichiers.map((f) => f.nom), ['Resume-IA-r3.pdf', 'Resume-IA-r3.docx', 'Dashboard-r3.pdf', 'Chronologie-r3.pdf', 'Chronologie-r3.xlsx', 'Chronologie-r3.csv', 'Dates-modifiables-r3.xlsx', 'Dates-modifiables-r3.csv', 'Echeances-r3.pdf', 'Echeances-r3.ics', 'Echeances-r3.xlsx', 'Relances-r3.docx', 'Relances-r3.pdf']);
  assert.deepEqual([...new Set(fichiers.map((f) => f.cle))], DELIVERABLE_CATALOG.map((d) => d.key), 'les six documents du catalogue');
  const texte = (o: Uint8Array) => new TextDecoder().decode(o);
  for (const f of fichiers) {
    const ext = f.nom.split('.').pop();
    if (ext === 'pdf') {
      assert.equal(texte(f.octets.subarray(0, 5)), '%PDF-', f.nom);
      assert.match(texte(f.octets.subarray(-8)), /%%EOF\s*$/, f.nom);
      assert.ok((await PDFDocument.load(f.octets)).getPageCount() >= 1, f.nom);
      assert.equal(f.type, 'application/pdf');
    } else if (ext === 'docx' || ext === 'xlsx') {
      const zip = unzipSync(f.octets);
      assert.ok(zip['[Content_Types].xml'], f.nom);
      const corps = zip[ext === 'docx' ? 'word/document.xml' : 'xl/workbook.xml'];
      assert.ok(corps && strFromU8(corps).startsWith('<?xml'), f.nom);
    } else if (ext === 'ics') {
      const ics = texte(f.octets);
      assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && ics.trimEnd().endsWith('END:VCALENDAR'), 'enveloppe iCalendar');
      const lignes = ics.split('\r\n');
      assert.ok(!ics.replace(/\r\n/g, '').includes('\n'), 'fins de ligne CRLF');
      // Chaque ligne est une propriété « NOM[;paramètre]:valeur » (le rendu de la production ne replie pas les lignes longues).
      assert.ok(lignes.filter(Boolean).every((l) => /^[A-Z][A-Z-]*(;[^:]+)?:.+/.test(l)), 'propriétés iCalendar bien formées');
      const datees = a.deadlines.filter((d) => d.date);
      assert.equal(lignes.filter((l) => l === 'BEGIN:VEVENT').length, datees.length);
      assert.equal(lignes.filter((l) => l === 'END:VEVENT').length, datees.length);
      for (const d of datees) assert.ok(ics.includes(`DTSTART;VALUE=DATE:${d.date!.replace(/-/g, '')}`), `échéance du ${d.date}`);
      assert.ok(lignes.some((l) => l.startsWith('UID:')) && lignes.some((l) => l.startsWith('DTSTAMP:')));
    } else {
      const csv = texte(f.octets);
      assert.ok(csv.replace(/^﻿/, '').split(/\r?\n/)[0].split(';').length >= 8, `${f.nom} : ligne d'en-tête`);
    }
  }
  // Le résumé imprimé porte la mention de démonstration et le marquage « données fictives » de la charte.
  const resume = (await pdfText(fichiers[0].octets)).join(' ').replace(/\s+/g, ' ');
  assert.ok(resume.includes('Démonstration : lecture par règles'));
  assert.ok(resume.includes('DÉMONSTRATION'));
});

test('déterminisme : mêmes pièces, mêmes résultats ; durée compatible avec un navigateur', async () => {
  const jour = new Date(2026, 10, 29);
  const c = calendrier(jour);
  const passe = async () => {
    const pieces = await lireCorpus(CORPUS);
    const s = synthese(pieces, { title: 'Corpus', today: '2026-11-25', generatedAt: '2026-11-25T10:00:00.000Z' });
    const r = await rendus(s.data as AnalyseDemo, { title: 'Corpus', generatedAt: new Date('2026-11-25T10:00:00Z'), coverage: s.coverage, pieces: pieces.map((p) => ({ id: p.document_id, file_name: p.file_name, created_at: '2026-11-20T09:00:00Z' })) });
    return { pieces, s, r };
  };
  const t0 = performance.now();
  const un = await passe();
  const duree = performance.now() - t0;
  const deux = await passe();
  assert.deepEqual(un.pieces, deux.pieces);
  assert.deepEqual(un.s, deux.s);
  assert.deepEqual(un.r.map((f) => [f.nom, f.type]), deux.r.map((f) => [f.nom, f.type]));
  // Fichiers texte : identiques à l'octet près. PDF et archives portent un horodatage de création : même taille à quelques octets près.
  for (const [i, f] of un.r.entries()) {
    if (/\.(csv)$/.test(f.nom)) assert.deepEqual(f.octets, deux.r[i].octets, f.nom);
    else assert.ok(Math.abs(f.octets.length - deux.r[i].octets.length) <= 64, f.nom);
  }
  assert.ok(duree < 5_000, `sept pièces lues, synthèse et treize fichiers en ${Math.round(duree)} ms`);

  // Pièces fictives : même jour de référence, mêmes octets.
  const d = catalogue(c)[0];
  const a = await Promise.all(d.pieces.map((p) => fabriquer(p, c)));
  const b = await Promise.all(d.pieces.map((p) => fabriquer(p, c)));
  assert.deepEqual(a, b);
  // Et un autre jour décale toutes les dates : rien n'est figé dans le dépôt.
  const demain = await fabriquer(d.pieces[1], calendrier(new Date(2026, 10, 30)));
  assert.notDeepEqual(demain.octets, a[1].octets);
});

test('dossiers fictifs : manifestement fictifs, 3 à 8 pièces, lus sans rien inventer, échéances relatives au jour du visiteur', async () => {
  const jour = new Date(2027, 1, 26); // un jour quelconque : les dossiers suivent le visiteur, y compris au passage d'un mois court
  const c = calendrier(jour);
  const dossiers = catalogue(c);
  assert.deepEqual([...new Set(dossiers.map((d) => d.profil))], ['artisan', 'pme', 'cabinet']);
  for (const etat of ['analyse', 'en_cours', 'brouillon', 'archive'] as const) assert.ok(dossiers.some((d) => d.etat === etat), `un dossier « ${etat} »`);
  assert.equal(dossiers.filter((d) => d.profil === 'cabinet').length >= 2, true, 'deux dossiers clients au moins pour le cabinet');

  const t0 = performance.now();
  const parTitre = new Map<string, AnalyseDemo>();
  for (const d of dossiers) {
    assert.ok(d.pieces.length >= 3 && d.pieces.length <= 8, `${d.titre} : ${d.pieces.length} pièces`);
    const lues: PieceLue[] = [];
    for (const p of d.pieces) {
      const f = await fabriquer(p, c);
      const brut = f.nom.endsWith('.jpg') ? '' : (await texteSource(f.nom, f.mime, f.octets));
      // Fiction manifeste : téléphones 01 23 45 67 xx, domaines .test, code postal 00000, mention sur chaque pièce.
      const clair = typeof p.contenu === 'string' ? p.contenu : p.contenu.join('\n');
      for (const tel of clair.match(/\b0\d(?: \d\d){4}\b/g) ?? []) assert.match(tel, /^01 23 45 67 \d\d$/, `${f.nom} : ${tel}`);
      for (const mail of clair.match(/[\w.+-]+@[\w.-]+/g) ?? []) assert.match(mail, /\.test$/, `${f.nom} : ${mail}`);
      for (const cp of clair.match(/\b\d{5}\b/g) ?? []) assert.equal(cp, '00000', `${f.nom} : ${cp}`);
      if (brut) assert.ok(brut.includes('document fictif'), `${f.nom} : mention « document fictif »`);
      const l = await lirePiece(f.nom, f.mime, f.octets);
      if (l.status === 'ok') assertSource(`${d.titre} / ${f.nom}`, l, brut);
      else assert.ok(f.nom.endsWith('.jpg') && l.error!.startsWith(MENTION_IMAGE), f.nom);
      lues.push({ document_id: f.nom, file_name: f.nom, ...l });
    }
    const s = synthese(lues, { title: d.titre, today: c.iso(0) });
    const a = s.data as AnalyseDemo;
    parTitre.set(d.titre, a);
    assert.ok(a.summary_short.endsWith(MENTION_DEMO), d.titre);
    // La synthèse ne dit « réponse attendue » que pour une réponse réellement demandée dans une pièce.
    const prochaine = a.deadlines.filter((e) => e.kind === 'mentioned' && e.date! >= c.iso(0))[0];
    if (/réponse attendue/i.test(a.summary_short)) assert.match(fold(prochaine.evidence[0].quote), /reponse/, d.titre);
  }
  assert.ok(performance.now() - t0 < 10_000, 'tous les dossiers fictifs lus et synthétisés en quelques secondes');

  // Par profil : une échéance en retard, une cette semaine, une dans trente jours.
  for (const profil of ['artisan', 'pme', 'cabinet'] as const) {
    const dates = dossiers.filter((d) => d.profil === profil && d.etat === 'analyse').flatMap((d) => parTitre.get(d.titre)!.deadlines.filter((e) => e.kind === 'mentioned').map((e) => e.date!));
    assert.ok(dates.some((x) => x < c.iso(0)), `${profil} : une échéance en retard`);
    assert.ok(dates.some((x) => x >= c.iso(0) && x <= c.iso(7)), `${profil} : une échéance cette semaine`);
    assert.ok(dates.includes(c.iso(30)), `${profil} : une échéance dans trente jours`);
  }
  // Le dossier principal de l'artisan montre tout ce que le moteur sait faire.
  const chantier = parTitre.get('Chantier Maison Témoin — facture impayée')!;
  assert.deepEqual(chantier.deadlines.map((e) => e.date), [c.iso(-12), c.iso(3), c.iso(30)]);
  assert.ok(chantier.events.length >= 6, 'chronologie');
  assert.equal(chantier.contradictions.length, 1, 'un écart de montant entre la facture et le courrier du client');
  assert.match(chantier.contradictions[0].text, /12\s880,00\s€.*11\s880,00\s€/);
  assert.deepEqual(chantier.reminder_drafts.map((r) => r.subject), ['Demande de justificatifs avant règlement', `Relance : échéance du ${c.long(-12)} dépassée`]);
  assert.ok(chantier.attention_points.some((t) => t.includes('Photo fin de chantier.jpg')));
  // Pièce citée mais non déposée : relevée comme manquante, avec un projet de demande.
  const fournisseur = parTitre.get('Fournisseur — livraison de bois incomplète')!;
  assert.deepEqual(fournisseur.missing_items.map((m) => m.text), ['Le contrat est cité mais ne figure pas dans le dossier.']);
  assert.equal(fournisseur.primary_action.label, 'Joindre le contrat');
  // Une échéance en retard qui dépend du client n'appelle pas de relance vers un tiers.
  const bail = parTitre.get('Renouvellement du bail commercial')!;
  assert.ok(bail.deadlines.some((e) => e.date === c.iso(-4) && e.owner === 'client'));
  assert.deepEqual(bail.reminder_drafts, []);
});
