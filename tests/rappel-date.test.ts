import { test } from "node:test";
import assert from "node:assert/strict";
import { heureHorsBornes, parseDate, parseHeure, rappelTitle, runAssistant, toWorkflow, type Context } from "../supabase/functions/_shared/intelligence/core.ts";
import { commandesEcheance } from "../src/lib/commandes-rapides.ts";

test("date d'un rappel : formats français, ISO et en toutes lettres ; date impossible refusée", () => {
  const t = "2026-11-29";
  assert.equal(parseDate("rappel le 15/12/2026 : vérifier le paiement", t), "2026-12-15");
  assert.equal(parseDate("rappel le 15/12", t), "2026-12-15");
  assert.equal(parseDate("2026-12-15 vérifier le paiement de la facture F-2026-077", t), "2026-12-15");
  assert.equal(parseDate("Crée un rappel le 15 décembre 2026 : vérifier", t), "2026-12-15");
  // Sans année : la prochaine occurrence, jamais une date passée (le 29/11/2026, « 1er août » = 2027).
  assert.equal(parseDate("rappel le 1er août", t), "2027-08-01");
  assert.equal(parseDate("rappelle-moi le 15/01 de payer", t), "2027-01-15");
  assert.equal(parseDate("le 3 mars", t), "2027-03-03");
  assert.equal(parseDate("rappel le 29/11", t), "2026-11-29", "aujourd'hui reste cette année");
  assert.equal(parseDate("rappel le 29/02", "2028-03-01"), null, "pas de 29 février l'année suivante : la date sera redemandée");
  assert.equal(parseDate("rappel le 15/12/26", t), "2026-12-15");
  assert.equal(parseDate("rappel le 31/02/2027", t), null);
  assert.equal(parseDate("rappelle-moi de vérifier la facture F-2026-077", t), null);
});

test("objet d'un rappel : sans formule d'appel ni date", () => {
  assert.equal(rappelTitle("Rappelle-moi le 15/12/2026 de vérifier le paiement de la facture F-2026-077"), "Vérifier le paiement de la facture F-2026-077");
  assert.equal(rappelTitle("2026-12-15 vérifier le paiement"), "Vérifier le paiement");
  assert.equal(rappelTitle("Crée un rappel le 15 décembre 2026 : relancer le client"), "Relancer le client");
  assert.equal(rappelTitle("rappel le 15/12"), "Rappel");
});

test("plusieurs dates dans la demande : la PREMIÈRE écrite est retenue, quel que soit son format", () => {
  const t = "2026-11-29";
  // Constat : le titre de l'échéance contient une date en lettres ou ISO — elle prenait le pas sur la date du rappel.
  assert.equal(parseDate("Crée un rappel le 05/01/2027 : préparer l’échéance « Audience du 12 janvier 2027 » du 12/01/2027.", t), "2027-01-05");
  assert.equal(parseDate("Crée un rappel le 24/02/2027 : préparer l’échéance « Contester avant le 3 mars » du 03/03/2027.", t), "2027-02-24");
  assert.equal(parseDate("Crée un rappel le 26/11/2027 : préparer l’échéance « Répondre au courrier du 2026-11-02 » du 03/12/2027.", t), "2027-11-26");
  assert.equal(parseDate("Rappelle-moi le 15/12/2026 de payer la facture du 3 mars", t), "2026-12-15");
  assert.equal(parseDate("Rappelle-moi le 15 décembre 2026 de payer la facture du 03/03/2026", t), "2026-12-15");
  assert.equal(parseDate("2026-12-15 : relire le courrier du 1er août", t), "2026-12-15");
  // Une première date impossible n'est pas remplacée par la suivante : la question sera posée.
  assert.equal(parseDate("rappel le 31/02/2027 pour l'audience du 12 janvier 2027", t), null);
});

test("objet d'un rappel : seule la date retenue est retirée ; « 2 factures » n'est pas une date", () => {
  assert.equal(rappelTitle("Rappelle-moi de payer les 2 factures le 15/12/2026"), "Payer les 2 factures");
  assert.equal(rappelTitle("Rappelle-moi le 1er août de relancer les 3 clients"), "Relancer les 3 clients");
  assert.equal(rappelTitle("Crée un rappel le 05/01/2027 : préparer l’échéance « Audience du 12 janvier 2027 » du 12/01/2027."), "Préparer l’échéance « Audience du 12 janvier 2027 » du 12/01/2027.");
});

const ctx = (): Context => ({
  dossierId: "d1", title: "Dossier", analysis: null, pieces: [], files: [],
  rights: { owner: true, assistant: true, automations: true, ai: true }, today: "2026-11-29",
});

test("bout en bout : la commande rapide « Créer un rappel 7 jours avant » prépare le rappel à J-7, même si le titre contient une date", () => {
  for (const [title, due, attendu] of [
    ["Audience du 12 janvier 2027", "2027-01-12", "2027-01-05"],
    ["Contester avant le 3 mars", "2027-03-03", "2027-02-24"],
    ["Répondre au courrier du 2026-11-02", "2026-12-20", "2026-12-13"],
  ]) {
    const commande = commandesEcheance({ title, due_date: due }, "2026-11-29").find((c) => c.libelle.startsWith("Créer un rappel"));
    assert.ok(commande, title);
    const r = runAssistant(commande.texte, ctx());
    assert.deepEqual(r.confirm?.map((c) => c.id), [`rappel:${attendu}`], commande.texte);
  }
});

test("rappel pour une date passée : la date est redemandée, aucune confirmation vouée au refus", () => {
  const r = runAssistant("Crée un rappel le 01/01/2020 : vérifier le paiement", ctx());
  assert.deepEqual(r.confirm ?? [], []);
  assert.match(r.text, /déjà passé.*Pour quelle date/);
});

test("heure d'une automatisation : « des 15 heures de formation » n'est pas une heure ; heure impossible redemandée", () => {
  assert.equal(parseHeure("prépare un bilan des 15 heures de formation chaque lundi"), null);
  assert.match(toWorkflow("prépare un bilan des 15 heures de formation chaque lundi")?.declencheur ?? "", /chaque lundi à 8 h/);
  assert.equal(parseHeure("chaque jour dès 6 h"), 6);
  assert.equal(parseHeure("chaque jour a 18h"), 18, "« a » sans accent reste accepté");
  assert.deepEqual([heureHorsBornes("tous les jours à 25h"), heureHorsBornes("tous les jours à 18 h"), heureHorsBornes("tous les jours")], [true, false, false]);
  const r = runAssistant("Tous les jours à 25h, prépare le bilan de mes dossiers.", ctx());
  assert.deepEqual(r.confirm ?? [], []);
  assert.match(r.text, /entre 0 h et 23 h/);
});
