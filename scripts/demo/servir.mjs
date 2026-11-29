#!/usr/bin/env node
/**
 * Sert dist/ en local COMME l'hébergement statique de la démonstration (Vercel) : fichiers, index.html
 * des dossiers (les coquilles /compte, /demonstration…), la réécriture de vercel.json
 * (/compte/dossier/:id → /compte/index.html), 404.html sinon. « vite preview » renverrait la page
 * d'accueil prérendue sur ces routes (erreur d'hydratation React n° 418).
 *
 *   node scripts/demo/servir.mjs [--port=4317] [--dir=dist]
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (nom, defaut) => process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3) ?? defaut;
const racine = resolve(fileURLToPath(new URL('../..', import.meta.url)), arg('dir', 'dist'));
const port = Number(arg('port', '4317'));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.md': 'text/markdown; charset=utf-8', '.pdf': 'application/pdf', '.zip': 'application/zip',
};

function fichier(chemin) {
  const p = normalize(join(racine, chemin));
  if (!p.startsWith(racine)) return null;
  if (existsSync(p) && statSync(p).isFile()) return p;
  const index = join(p, 'index.html');
  return existsSync(index) ? index : null;
}

createServer((req, res) => {
  const chemin = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  const trouve = fichier(chemin) ?? (/^\/compte\/dossier\/[^/]+\/?$/.test(chemin) ? fichier('/compte/index.html') : null);
  const p = trouve ?? join(racine, '404.html');
  res.writeHead(trouve ? 200 : 404, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'content-length': statSync(p).size, 'x-robots-tag': 'noindex, nofollow' });
  if (req.method === 'HEAD') res.end();
  else createReadStream(p).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Démonstration servie sur http://localhost:${port}/demonstration (dossier ${racine})`));
