#!/usr/bin/env node
// Indexe la base de connaissances versionnée (docs/max/connaissances/*.md) dans le RAG de Max (docs/max/RAG.md).
// Envoie les fichiers à la fonction Edge « max-index » du projet de RECETTE, qui les découpe, calcule les vecteurs
// localement (gte-small dans l'Edge Runtime) et remplace les passages « connaissance » de chaque fichier.
//
//   RECETTE_REF=<projet de recette> AI_WORKER_TOKEN=<jeton serveur> node scripts/max/indexer-connaissances.mjs
//
// Refus explicite des projets de production (scripts/recette-hebergee/lib.mjs). Le jeton n'est jamais affiché.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifierRef } from '../recette-hebergee/lib.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'max', 'connaissances');
const ref = verifierRef(process.env.RECETTE_REF);
const jeton = process.env.AI_WORKER_TOKEN ?? '';
if (!jeton) throw new Error('AI_WORKER_TOKEN absent (même valeur que le secret de la fonction max-index).');

const fichiers = readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((nom) => ({ nom, texte: readFileSync(join(dir, nom), 'utf8') }));
const r = await fetch(`https://${ref}.supabase.co/functions/v1/max-index`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-worker-token': jeton },
  body: JSON.stringify({ action: 'connaissances', fichiers }),
});
const bilan = await r.json().catch(() => ({}));
console.log(`max-index : HTTP ${r.status}`, JSON.stringify(bilan));
if (!r.ok) process.exit(1);
