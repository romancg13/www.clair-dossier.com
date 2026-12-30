// Une adresse avec ancre mène à l'ancre, même quand la page est chargée à la
// demande ; un fragment qui n'est pas une ancre (jeton) est ignoré.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorId, scrollToAnchor } from '../src/lib/ancre.ts';

const vrai = (globalThis as { document?: unknown }).document;
afterEach(() => {
  (globalThis as { document?: unknown }).document = vrai;
});

test('anchorId : ancres du site acceptées, jetons et fragments mal formés ignorés', () => {
  for (const id of ['exemple', 'demonstration', 'sur-devis', 'formule-business-pme-20', 'dpa']) assert.equal(anchorId(`#${id}`), id);
  for (const h of ['', '#', '#access_token=abc&type=recovery', '#mail=ok', '#%E0%A4%A', '#<b>', '#1er']) assert.equal(anchorId(h), null, h);
});

test('scrollToAnchor : attend que la page chargée à la demande affiche l’élément', async () => {
  let presente = false;
  let defilements = 0;
  (globalThis as { document?: unknown }).document = {
    getElementById: (id: string) => (presente && id === 'exemple' ? { scrollIntoView: () => (defilements += 1) } : null),
  };
  scrollToAnchor('exemple', 20, 5);
  assert.equal(defilements, 0);
  presente = true;
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(defilements, 1);
});

test('scrollToAnchor : une annulation (changement de page) arrête la recherche', async () => {
  let recherches = 0;
  (globalThis as { document?: unknown }).document = {
    getElementById: () => {
      recherches += 1;
      return null;
    },
  };
  const annuler = scrollToAnchor('absente', 20, 5);
  annuler();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(recherches, 1);
});

test('scrollToAnchor : recadre pendant que la page se stabilise, s’arrête au premier geste du visiteur', async () => {
  let defilements = 0;
  const ecouteurs = new Map<string, () => void>();
  const g = globalThis as { document?: unknown; window?: unknown };
  const fenetre = g.window;
  g.document = { getElementById: () => ({ scrollIntoView: () => (defilements += 1) }) };
  g.window = {
    addEventListener: (type: string, f: () => void) => ecouteurs.set(type, f),
    removeEventListener: (type: string) => ecouteurs.delete(type),
  };
  try {
    scrollToAnchor('exemple', 1, 5, [5, 10]);
    assert.equal(defilements, 1);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(defilements, 3, 'deux recadrages');
    assert.equal(ecouteurs.size, 0, 'écouteurs retirés');

    defilements = 0;
    scrollToAnchor('exemple', 1, 5, [15, 30]);
    ecouteurs.get('wheel')?.();
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(defilements, 1, 'le visiteur a repris la main');
    assert.equal(ecouteurs.size, 0);
  } finally {
    g.window = fenetre;
  }
});
