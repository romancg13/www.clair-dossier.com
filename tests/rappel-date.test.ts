import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDate, rappelTitle } from "../supabase/functions/_shared/intelligence/core.ts";

test("date d'un rappel : formats français, ISO et en toutes lettres ; date impossible refusée", () => {
  const t = "2026-11-29";
  assert.equal(parseDate("rappel le 15/12/2026 : vérifier le paiement", t), "2026-12-15");
  assert.equal(parseDate("rappel le 15/12", t), "2026-12-15");
  assert.equal(parseDate("2026-12-15 vérifier le paiement de la facture F-2026-077", t), "2026-12-15");
  assert.equal(parseDate("Crée un rappel le 15 décembre 2026 : vérifier", t), "2026-12-15");
  assert.equal(parseDate("rappel le 1er août", t), "2026-08-01");
  assert.equal(parseDate("rappel le 31/02/2027", t), null);
  assert.equal(parseDate("rappelle-moi de vérifier la facture F-2026-077", t), null);
});

test("objet d'un rappel : sans formule d'appel ni date", () => {
  assert.equal(rappelTitle("Rappelle-moi le 15/12/2026 de vérifier le paiement de la facture F-2026-077"), "Vérifier le paiement de la facture F-2026-077");
  assert.equal(rappelTitle("2026-12-15 vérifier le paiement"), "Vérifier le paiement");
  assert.equal(rappelTitle("Crée un rappel le 15 décembre 2026 : relancer le client"), "Relancer le client");
  assert.equal(rappelTitle("rappel le 15/12"), "Rappel");
});
