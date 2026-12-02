import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readFlag } from './src/lib/flag-parse';
import { withCsp } from './scripts/lib/csp';

// SPA fallback: GitHub Pages serves 404.html on unknown routes — copy index.html
// so BrowserRouter routes survive direct loads / refresh.
function spaFallback(): Plugin {
  return {
    name: 'spa-fallback',
    closeBundle() {
      const dist = resolve(__dirname, 'dist');
      copyFileSync(resolve(dist, 'index.html'), resolve(dist, '404.html'));
    },
  };
}

// Lien court /v (campagne Village de la Justice) : GitHub Pages sert dist/v.html
// sur /v. Seules des valeurs PUBLIQUES y sont injectées (clé Supabase anon, domaine
// Plausible) ; sans elles, la page redirige sans compter.
function shortlinkPage(): Plugin {
  let env: Record<string, string> = {};
  return {
    name: 'shortlink-page',
    apply: 'build',
    configResolved(config) {
      env = config.env;
    },
    closeBundle() {
      const safe = (v: string | undefined) => (v && /^[\w.:/-]+$/.test(v) ? v : '');
      const gabarit = readFileSync(resolve(__dirname, 'src/shortlink/v.html'), 'utf-8')
        .replaceAll('__SUPABASE_URL__', safe(env.VITE_SUPABASE_URL))
        .replaceAll('__SUPABASE_ANON_KEY__', safe(env.VITE_SUPABASE_ANON_KEY))
        .replaceAll('__PLAUSIBLE_DOMAIN__', safe(env.VITE_PLAUSIBLE_DOMAIN));
      // Empreinte calculée APRÈS substitution : c'est le script réellement servi qui est autorisé.
      const html = withCsp(gabarit, env);
      const dist = resolve(__dirname, 'dist');
      writeFileSync(resolve(dist, 'v.html'), html);
      mkdirSync(resolve(dist, 'v'), { recursive: true });
      writeFileSync(resolve(dist, 'v', 'index.html'), html); // /v/ (barre finale)
    },
  };
}

// Politique de sécurité du contenu (scripts/lib/csp.ts) : balise <meta> posée au BUILD seulement —
// jamais en développement, où Vite injecte ses propres scripts en ligne. « post » : la politique
// est calculée sur le HTML final (scripts en ligne réellement présents).
function cspMeta(): Plugin {
  let env: Record<string, string> = {};
  return {
    name: 'csp-meta',
    apply: 'build',
    configResolved(config) {
      env = config.env;
    },
    transformIndexHtml: { order: 'post', handler: (html) => withCsp(html, env) },
  };
}

// Feuille Tailwind : src/index.css exclut le code sous drapeau (« @source not … » suivi
// du nom du drapeau en commentaire). Dans un build où ce drapeau vaut « 1 », l'exclusion
// est retirée avant Tailwind : la recette garde toutes ses classes, la production aucune.
function sourcesSousDrapeau(): Plugin {
  let env: Record<string, string> = {};
  return {
    name: 'sources-sous-drapeau',
    enforce: 'pre',
    configResolved(config) {
      env = config.env;
    },
    transform(code, id) {
      if (!/[\\/]src[\\/]index\.css(\?|$)/.test(id)) return null;
      const out = code.replace(/^@source not "[^"]+";[ \t]*\/\* (VITE_\w+) \*\/[ \t]*$/gm, (ligne, drapeau: string) =>
        env[drapeau] === '1' ? '' : ligne,
      );
      return { code: out, map: null };
    },
  };
}

// Use VITE_BASE_PATH at build time (set by Pages workflow). Empty default for local dev.
const base = process.env.VITE_BASE_PATH ?? '/';

export default defineConfig({
  // Le dossier statique s'appelle "public/" (CNAME, favicon, mirrors .md, brochure).
  // Un commit l'avait pointé vers "publique/" (dossier inexistant) → assets + CNAME
  // perdus au build. On réaligne sur le dossier réellement présent dans le dépôt.
  publicDir: 'public',
  base,
  // Flags injectés comme littéraux (voir src/lib/flags.ts) — branche inactive éliminée du bundle.
  define: {
    __HOME_CINEMATIC__: JSON.stringify(readFlag(process.env.VITE_HOME_CINEMATIC, true)),
    __CINEMATICS__: JSON.stringify(readFlag(process.env.VITE_CINEMATICS, true)),
    // Horloge du build : le HTML prérendu affiche les campagnes (src/data/campagnes.ts) en cours à cet instant.
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [react(), sourcesSousDrapeau(), tailwindcss(), cspMeta(), spaFallback(), shortlinkPage()],
  build: {
    target: 'es2022',
    sourcemap: false,
    cssCodeSplit: true,
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // L'assistant de préchargement de Vite (module virtuel), partagé par tous les imports
          // dynamiques, vit dans un petit chunk à lui (1 ko) :
          // - dans le chunk React, l'entrée minimale (src/main.tsx) tirerait React avant le
          //   premier affichage ;
          // - dans le chunk d'entrée, chaque import dynamique hériterait de la feuille d'entrée
          //   (déjà en ligne dans chaque page, scripts/prerender.ts) et la re-téléchargerait en <link>.
          if (id.includes('vite/preload-helper')) return 'preload';
          if (id.includes('node_modules')) {
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('/scheduler/')) return 'react';
            // Couche 3D (Phase 4b) : chunk dédié, importé dynamiquement après le LCP.
            if (id.includes('/three/') || id.includes('@react-three/') || id.includes('three-stdlib') || id.includes('/maath/')) return 'three';
            if (id.includes('motion')) return 'motion';
            if (id.includes('react-router')) return 'router';
            if (id.includes('@supabase')) return 'supabase';
            if (id.includes('@fontsource')) return 'fonts';
          }
        },
      },
    },
  },
  optimizeDeps: { include: ['react', 'react-dom', 'motion'] },
  server: { port: 5173, strictPort: false },
});
