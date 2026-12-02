import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Garde du chemin critique mobile (docs/homepage/SUIVI_ULTRATECH.md, « Performance finale ») :
// toute régression ici remet ~180 ko de JavaScript (et le SDK Supabase) avant le premier affichage.
const lire = (chemin: string) => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf-8');
const importsStatiques = (source: string) => [...source.matchAll(/^import\s+(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/gm)].map((m) => m[1]);

test('entrée minimale : src/main.tsx n’importe que la feuille et charge le démarrage à la demande, après le FCP', () => {
  const main = lire('src/main.tsx');
  assert.deepEqual(importsStatiques(main), ['./index.css']);
  assert.match(main, /import\('\.\/boot'\)/);
  assert.match(main, /first-contentful-paint/);
  assert.ok(!/createRoot|hydrateRoot/.test(main), 'le rendu React vit dans src/boot.tsx');
  assert.match(lire('src/boot.tsx'), /hydrateRoot\(container, app\)/);
});

test('SDK Supabase hors du paquet initial : le consentement IA de RequireAuth est chargé à la demande', () => {
  const guard = lire('src/components/RequireAuth.tsx');
  assert.ok(!importsStatiques(guard).some((s) => /AiAccountConsent|supabase|ai-account/.test(s)));
  assert.match(guard, /lazy\(\(\) => import\('\.\/account\/AiAccountConsent'\)/);
});

test('assistant de préchargement de Vite dans son propre chunk (ni React ni entrée avant le premier affichage)', () => {
  assert.match(lire('vite.config.ts'), /vite\/preload-helper'\)\) return 'preload'/);
});
