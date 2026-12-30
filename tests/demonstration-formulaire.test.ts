// Demande de démonstration (/rendez-vous/) : aucun envoi tant qu'un champ requis ou l'accord manque ;
// le profil demandé par l'adresse est repris à l'arrivée directe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkDemoDraft } from '../src/lib/contact-demande.ts';
import { validateProspect } from '../supabase/functions/submit-prospect/validate.ts';

const COMPLET = {
  name: 'TEST Dupont',
  email: 'test@example.org',
  organization: '',
  creneaux: 'TEST lundi 10 h',
  message: '',
  consent: true,
};
const page = readFileSync(new URL('../src/pages/RendezVous.tsx', import.meta.url), 'utf8');

test('démonstration : un formulaire vide signale nom, e-mail, disponibilités et accord', () => {
  const erreurs = checkDemoDraft({ name: '', email: '', organization: '', creneaux: '', message: '', consent: false });
  assert.deepEqual(Object.keys(erreurs).sort(), ['consent', 'creneaux', 'email', 'name']);
});

test('démonstration : le contexte est facultatif, mais un texte trop court est signalé avant le refus du serveur', () => {
  assert.deepEqual(checkDemoDraft(COMPLET), {});
  assert.deepEqual(Object.keys(checkDemoDraft({ ...COMPLET, message: 'court' })), ['message']);
  assert.deepEqual(checkDemoDraft({ ...COMPLET, message: 'TEST : dix caractères.' }), {});
  assert.deepEqual(Object.keys(checkDemoDraft({ ...COMPLET, email: 'pas-un-mail' })), ['email']);
});

test('démonstration : ce que la page accepte, le serveur l’accepte aussi', () => {
  const r = validateProspect({
    full_name: COMPLET.name,
    email: COMPLET.email,
    segment: 'artisan',
    topic: 'rendez-vous',
    message: 'Demande de démonstration (30 min).',
    creneaux: COMPLET.creneaux,
    source_page: '/rendez-vous/?segment=artisan',
    elapsed_ms: 5000,
    website: '',
  });
  assert.equal(r.ok, true);
});

test('démonstration : la vérification précède l’envoi, unique', () => {
  const controle = page.indexOf('checkDemoDraft(draft)');
  const arret = page.indexOf('if (firstInvalid) {');
  const envoi = page.indexOf('await submitProspect(');
  assert.ok(controle > 0 && controle < arret && arret < envoi);
  assert.equal(page.split('submitProspect(').length - 1, 1);
  for (const champ of ['creneaux', 'message', 'consent']) assert.ok(page.includes(`errors.${champ} ? '${champ}-erreur'`), champ);
});

test('démonstration : ?segment= est appliqué après montage, valeur de la liste seulement', () => {
  assert.match(page, /useEffect\(\(\) => \{\s*const requested = searchParams\.get\('segment'\);\s*if \(SEGMENT_OPTIONS\.some/);
  assert.match(page, /value=\{segment\}/);
  assert.doesNotMatch(page, /defaultValue=\{/, 'une valeur initiale est perdue à la reprise du HTML pré-rendu');
});

test('démonstration : un nouvel essai garde le même identifiant de demande (pas de doublon)', () => {
  assert.match(page, /const requestId = useRef\(newRequestId\(\)\);/);
  assert.match(page, /request_id: requestId\.current,/);
  assert.doesNotMatch(page, /requestId\.current = /);
});
