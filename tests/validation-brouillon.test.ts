// La consigne « validez ce dossier pour lancer la lecture de vos pièces » (migration 20261201160000)
// doit correspondre à une action réelle, sur le site comme dans l'application mobile, et un refus
// pour plafond atteint doit être dit en clair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSubmissionError } from '../packages/core/src/index.ts';

const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8');

test('site : un brouillon se valide depuis la page du dossier (titulaire seulement), refus de plafond affiché', () => {
  const page = lire('../src/pages/DossierDetail.tsx');
  assert.match(page, /async function handleValidate\(\)[\s\S]{0,400}\.update\(\{ status: "transmis" \}\)/);
  assert.match(page, /parseSubmissionError\(error\)\?\.message \?\? "Votre dossier n'a pas pu être validé/);
  assert.match(page, /dossier\.status === "brouillon" && dossier\.user_id === user\?\.id && \(/);
  assert.match(page, /Valider ce dossier/);
});

test('mobile : un brouillon se valide sans passer par un envoi, refus de plafond affiché', () => {
  const ecran = lire('../mobile/app/dossier/[id].tsx');
  assert.match(ecran, /const validate = \(\) =>\s*updateStatus\.mutate\(\s*\{ id: dossierId, status: 'transmis' \},\s*\{\s*onError:/);
  assert.match(ecran, /parseSubmissionError\(e\)\?\.message/);
  assert.match(ecran, /data\.status === 'brouillon' && \([\s\S]{0,120}label="Valider ce dossier"/);
  // L'envoi d'une synthèse valide toujours le brouillon, par le même chemin (erreur affichée).
  assert.match(ecran, /if \(dossier\.data\.status === 'brouillon'\) validate\(\);/);
});

test('le refus de la base pour plafond atteint devient un message lisible', () => {
  const refus = parseSubmissionError({ message: 'DOSSIER_QUOTA_EXCEEDED', details: '{"limit":5,"used":5,"period_end":"2026-12-25T00:00:00Z"}' });
  assert.equal(refus?.kind, 'quota');
  assert.match(refus?.message ?? '', /limite de dossiers incluse dans votre abonnement/);
});

test('la consigne de l’historique nomme l’action qui existe', () => {
  assert.match(lire('../supabase/migrations/20261201160000_plafonds_offres.sql'), /validez ce dossier pour lancer la lecture de vos pièces/);
});
