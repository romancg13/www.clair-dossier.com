// Texte agrandi à 200 % : la barre et le pied de page passent en version étroite
// au lieu de déborder. Ordre des titres : le pied de page ne saute pas de niveau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const barre = lire('src/components/Nav.tsx');
const pied = lire('src/components/Footer.tsx');

test('texte agrandi : la version large de la barre et du pied de page dépend aussi de la place en rem', () => {
  for (const [nom, src] of [['barre', barre], ['pied de page', pied]] as const) {
    assert.match(src, /@container/, `${nom} : largeur du conteneur non mesurée`);
    assert.doesNotMatch(src, /\blg:(flex|hidden|grid-cols-|col-span-)/, `${nom} : bascule sur la seule largeur de la fenêtre`);
  }
  // Liens, boutons, bouton du menu et panneau : les quatre basculent ensemble.
  assert.equal(barre.split('lg:@min-[63rem]:').length - 1, 4);
  assert.match(lire('src/components/Logo.tsx'), /h-\[36px\] w-auto sm:h-\[44px\]/);
  assert.match(lire('src/index.css'), /overflow-wrap: break-word;/);
});

test('titres : les rubriques du pied de page suivent le titre principal sans sauter de niveau', () => {
  assert.doesNotMatch(pied, /<h[3-6]/);
  assert.ok((pied.match(/<h2/g) ?? []).length >= 2);
});
