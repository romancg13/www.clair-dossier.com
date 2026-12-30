// Aucun code exécutable du dépôt ne peut joindre une IA externe : ni adresse, ni bibliothèque, ni clé lue.
// Analyse statique (aucun réseau). Les textes d'information peuvent NOMMER un fournisseur ; ils ne peuvent ni
// contenir son adresse d'API, ni charger sa bibliothèque, ni lire sa clé. Les migrations (historique) et les tests
// ne sont pas parcourus : ils ne s'exécutent ni en production, ni en recette, ni par script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const DOSSIERS = ['src', 'supabase/functions', 'recette', 'scripts', 'packages', 'mobile', 'deploy', '.github', 'public'];
const FICHIERS = ['package.json', 'package-lock.json', 'vite.config.ts', 'index.html', 'vercel.json', 'netlify.toml'];
const IGNORES = new Set(['node_modules', 'dist', '.expo', '.git', 'ios', 'android', '.vercel', '__pycache__']);
const EXTENSIONS = /\.(?:[cm]?[jt]sx?|json|lock|ya?ml|toml|py|sh|html|conf|env|sql)$|(?:^|\/)(?:Dockerfile|Caddyfile)[^/]*$/;

const FOURNISSEURS = 'ANTHROPIC|CLAUDE|OPENAI|AZURE_OPENAI|MISTRAL|GEMINI|GOOGLE_(?:GENERATIVE_)?AI|COHERE|GROQ|OPENROUTER|TOGETHER|PERPLEXITY|DEEPSEEK|XAI|HUGGINGFACE|HF|REPLICATE|AI_GATEWAY';
const REGLES: [string, RegExp][] = [
  ['adresse d’une IA externe', /(?:api\.anthropic\.com|ai-gateway\.vercel\.sh|gateway\.ai\.cloudflare\.com|api\.openai\.com|openai\.azure\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|bedrock[a-z-]*\.[a-z0-9-]+\.amazonaws\.com|api\.mistral\.ai|openrouter\.ai|api\.groq\.com|api\.cohere\.(?:ai|com)|api\.together\.(?:xyz|ai)|api\.perplexity\.ai|api\.deepseek\.com|api\.x\.ai|api-inference\.huggingface\.co|router\.huggingface\.co|api\.replicate\.com|api\.fireworks\.ai)/i],
  ['bibliothèque d’IA externe', /["'`/](?:npm:|jsr:|node_modules\/)?(?:@anthropic-ai\/|@ai-sdk\/|@mistralai\/|@google\/(?:genai|generative-ai)|@azure\/openai|@aws-sdk\/client-bedrock|@huggingface\/inference|@langchain\/|(?:openai|groq-sdk|cohere-ai|langchain|replicate)(?=["'`@]))|(?:from\s*|import\s*\(?\s*|require\(\s*)["'`](?:npm:)?ai["'`@/]|node_modules\/ai"|"ai"\s*:\s*"[\^~]?\d/],
  ['bibliothèque d’IA externe (Python)', /^\s*(?:from|import)\s+(?:anthropic|openai|mistralai|cohere|groq|google\.genai|google\.generativeai|langchain\w*)\b/m],
  ['clé d’une IA externe', new RegExp(`\\b(?:VITE_|EXPO_PUBLIC_)?(?:${FOURNISSEURS})_(?:API_KEY|KEY|TOKEN|AUTH_TOKEN|BASE_URL|API_TOKEN)\\b`)],
];

/** Retire les commentaires sans toucher aux chaînes (« https:// » reste lu). En cas de doute, le texte est GARDÉ. */
function sansCommentaires(chemin: string, texte: string): string {
  if (/\.[cm]?[jt]sx?$/.test(chemin)) return texte.replace(/^\s*\/\*[\s\S]*?\*\//gm, ' ').replace(/^\s*\/\/.*$/gm, ' ');
  if (/\.(?:ya?ml|toml|py|sh|conf|env)$|Dockerfile|Caddyfile/.test(chemin)) return texte.replace(/^\s*#.*$/gm, ' ');
  return texte;
}
const constats = (chemin: string, texte: string): string[] => {
  const code = sansCommentaires(chemin, texte);
  return REGLES.flatMap(([nom, re]) => {
    const m = re.exec(code);
    return m ? [`${chemin} : ${nom} (${m[0].trim()})`] : [];
  });
};

function* parcourir(dossier: string): Generator<string> {
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    // Fichiers « .env » : secrets locaux, jamais lus ici ni suivis par Git.
    if (IGNORES.has(e.name) || e.name.startsWith('.env')) continue;
    const p = join(dossier, e.name);
    if (e.isDirectory()) yield* parcourir(p);
    else if (e.isFile() && EXTENSIONS.test(p)) yield p;
  }
}

test('aucune adresse, bibliothèque ni clé d’IA externe dans le code exécutable', () => {
  const chemins = [...DOSSIERS.map((d) => join(RACINE, d)).filter(existsSync).flatMap((d) => [...parcourir(d)]), ...FICHIERS.map((f) => join(RACINE, f)).filter(existsSync)];
  assert.ok(chemins.length > 300, `parcours trop court : ${chemins.length} fichiers`);
  assert.deepEqual(chemins.flatMap((p) => constats(relative(RACINE, p), readFileSync(p, 'utf8'))), []);
});

test('la garde détecte bien ce qu’elle doit refuser, et laisse passer le reste', () => {
  const interdits: [string, string][] = [
    ['a.ts', "await fetch('https://api.anthropic.com/v1/messages')"],
    ['a.ts', "const base = `https://ai-gateway.vercel.sh`; // passerelle"],
    ['a.ts', "import Anthropic from 'npm:@anthropic-ai/sdk@1.1.0';"],
    ['a.ts', "const { default: X } = await import('openai');"],
    ['a.ts', "import { generateText } from 'ai';"],
    ['a.ts', "Deno.env.get('ANTHROPIC_API_KEY')"],
    ['a.mjs', 'process.env.MISTRAL_API_KEY'],
    ['package.json', '{"dependencies":{"@anthropic-ai/sdk":"1.1.0"}}'],
    ['package-lock.json', '{"node_modules/openai":{}}'],
    ['package.json', '{"ai": "^5.0.0"}'],
    ['a.py', 'import openai\n'],
    ['compose.yml', 'environment:\n  OPENAI_API_KEY: x'],
  ];
  for (const [chemin, code] of interdits) assert.notDeepEqual(constats(chemin, code), [], code);
  const permis: [string, string][] = [
    ['a.ts', '// ancien accès : https://api.anthropic.com\nexport {};'],
    ['a.ts', "const texte = 'Aucune pièce n’est transmise à Anthropic, OpenAI ou Mistral.';"],
    ['a.ts', "fetch(new URL('/v1/chat/completions', moteur.url), { redirect: 'error' })"],
    ['a.ts', "const chemin = 'supabase/functions/ai-worker'; const auteur = 'ai';"],
  ];
  for (const [chemin, code] of permis) assert.deepEqual(constats(chemin, code), [], code);
});
