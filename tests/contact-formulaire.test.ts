// Formulaire de contact : rien ne part vers WhatsApp tant que les champs requis
// et l'accord manquent ; l'ouverture ne remplace jamais la page du site quand
// l'onglet s'est ouvert ; le motif demandé par l'adresse vient d'une liste fermée.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTACT_TOPICS, checkContactDraft, montrerChamp, topicFromSearch } from '../src/lib/contact-demande.ts';
import { openWhatsApp } from '../src/lib/whatsapp.ts';
import { validateProspect } from '../supabase/functions/submit-prospect/validate.ts';

const COMPLET = {
  name: 'TEST Dupont',
  email: 'test@example.org',
  organization: '',
  message: 'TEST : message de contrôle.',
  consent: true,
};

test('contact : un formulaire vide signale les quatre champs requis', () => {
  const erreurs = checkContactDraft({ name: '', email: '', organization: '', message: '', consent: false });
  assert.deepEqual(Object.keys(erreurs).sort(), ['consent', 'email', 'message', 'name']);
});

test('contact : chaque champ fautif est signalé seul, un formulaire complet passe', () => {
  assert.deepEqual(checkContactDraft(COMPLET), {});
  assert.deepEqual(Object.keys(checkContactDraft({ ...COMPLET, name: 'T' })), ['name']);
  assert.deepEqual(Object.keys(checkContactDraft({ ...COMPLET, email: 'test@' })), ['email']);
  assert.deepEqual(Object.keys(checkContactDraft({ ...COMPLET, message: 'court' })), ['message']);
  assert.deepEqual(Object.keys(checkContactDraft({ ...COMPLET, organization: 'x'.repeat(161) })), ['organization']);
  assert.deepEqual(Object.keys(checkContactDraft({ ...COMPLET, consent: false })), ['consent']);
});

test('contact : ce que le formulaire accepte, le serveur l’accepte aussi', () => {
  const r = validateProspect({
    full_name: COMPLET.name,
    email: COMPLET.email,
    segment: 'autre',
    topic: 'demo',
    message: COMPLET.message,
    source_page: '/contact/',
    elapsed_ms: 5000,
    website: '',
  });
  assert.equal(r.ok, true);
});

test('contact : motif lu dans l’adresse, liste fermée', () => {
  const lire = (q: string) => topicFromSearch(new URLSearchParams(q));
  for (const t of CONTACT_TOPICS) assert.equal(lire(`topic=${t}`), t);
  assert.equal(lire('plan=sur-mesure'), 'commercial');
  assert.equal(lire('topic=presse&plan=sur-mesure'), 'presse');
  for (const q of ['', 'topic=', 'topic=%3Cscript%3E', 'topic=__proto__', 'plan=premium']) assert.equal(lire(q), null, q);
});

test('contact : la page vérifie avant d’ouvrir WhatsApp, une seule fois par envoi', () => {
  const src = readFileSync(new URL('../src/pages/Contact.tsx', import.meta.url), 'utf8');
  const controle = src.indexOf('showErrors(form, checkContactDraft(draft))');
  const verrou = src.indexOf('opening.current = true');
  const ouverture = src.indexOf('openWhatsApp(text)');
  assert.ok(controle > 0 && controle < verrou && verrou < ouverture);
  assert.equal(src.split('openWhatsApp(').length - 1, 1);
});

const vraieFenetre = (globalThis as { window?: unknown }).window;
afterEach(() => {
  (globalThis as { window?: unknown }).window = vraieFenetre;
});

test('openWhatsApp : onglet ouvert → la page du site ne bouge pas et le lien est coupé', () => {
  const onglet = { opener: 'site' as unknown };
  const appels: unknown[][] = [];
  const fenetre = {
    open: (...a: unknown[]) => {
      appels.push(a);
      // Comportement réel des navigateurs : « noopener » fait toujours renvoyer null.
      return /noopener|noreferrer/.test(String(a[2] ?? '')) ? null : onglet;
    },
    location: { href: 'http://localhost/contact/' },
  };
  (globalThis as { window?: unknown }).window = fenetre;
  openWhatsApp('TEST');
  assert.equal(appels.length, 1);
  assert.equal(onglet.opener, null);
  assert.equal(fenetre.location.href, 'http://localhost/contact/');
});

test('openWhatsApp : ouverture bloquée → navigation dans l’onglet courant', () => {
  const fenetre = { open: () => null, location: { href: 'http://localhost/contact/' } };
  (globalThis as { window?: unknown }).window = fenetre;
  openWhatsApp('TEST é&+');
  assert.match(fenetre.location.href, /^https:\/\/wa\.me\/\d+\?text=TEST%20%C3%A9%26%2B$/);
});

test('champ fautif : focus sans défilement du navigateur, puis champ amené au milieu de l’écran', () => {
  const appels: unknown[] = [];
  const champ = { focus: (o: unknown) => appels.push(['focus', o]), scrollIntoView: (o: unknown) => appels.push(['centrer', o]) };
  const form = { querySelector: (s: string) => (s === '[name="email"]' ? champ : null) } as unknown as HTMLFormElement;
  montrerChamp(form, 'email');
  assert.deepEqual(appels, [['focus', { preventScroll: true }], ['centrer', { block: 'center' }]]);
  montrerChamp(form, 'absent');
  assert.equal(appels.length, 2);
  for (const page of ['Contact', 'RendezVous']) assert.match(readFileSync(new URL(`../src/pages/${page}.tsx`, import.meta.url), 'utf8'), /montrerChamp\(form, firstInvalid\)/);
});

// Tarifs (page gelée) garde ses délais tant que le propriétaire n'a pas donné d'instruction écrite.
test('contact, sécurité : aucun délai de réponse chiffré tant que rien ne le mesure', () => {
  for (const f of ['src/pages/Contact.tsx', 'src/pages/Security.tsx', 'public/contact.md', 'public/index.md', 'public/securite.md']) {
    const texte = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');
    assert.doesNotMatch(texte, /dans l['’]heure|sous (?:1|24|48) h/, f);
  }
});
