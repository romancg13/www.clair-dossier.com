#!/usr/bin/env node
/**
 * Image de base de la démonstration isolée (docs/recette/DEMO.md), construite À LA COMPILATION :
 * base PGlite + bouchons Supabase + toutes les migrations du dépôt + comptes et données fictifs,
 * écrite sous forme d'archive dans le dossier de sortie du build de démonstration.
 *
 *   node --import tsx scripts/demo/build-db.mjs [--out=dist/demo]
 *
 * Sortie : base-<version>.bin (archive gzip du répertoire de données), fichiers-<version>.zip (pièces
 * fictives, s'il y en a), pglite-<version>/ (moteur PostgreSQL WebAssembly), manifeste.json.
 * Jamais dans public/ ni dans le dépôt : refus sinon.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { zipSync } from 'fflate';
import { buildBase } from './base.mjs';

const racine = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** @returns {Promise<{ version: string, dossier: string, octets: { base: number, fichiers: number, moteur_wasm: number, moteur_donnees: number }, comptes: number, migrations: number, ms: number }>} */
export async function buildDemoDb(out = 'dist/demo') {
  const dossier = resolve(racine, out);
  const rel = relative(racine, dossier);
  if (rel.startsWith('..') || !/^(dist|\.vercel)(\/|\\|$)/.test(rel)) {
    throw new Error(`build-db : sortie refusée (${rel}) — l'image de base ne va que dans le dossier de sortie du build (dist/…), jamais dans public/ ni dans le dépôt.`);
  }
  const t0 = Date.now();
  const { db, files, ctx, migrations } = await buildBase();
  const archive = new Uint8Array(await (await db.dumpDataDir('gzip')).arrayBuffer());
  const version = createHash('sha256').update(archive).digest('hex').slice(0, 12);

  const pieces = {};
  for (const k of await files.keys()) pieces[k] = new Uint8Array(await (await files.get(k)).arrayBuffer());
  const zip = Object.keys(pieces).length ? zipSync(pieces) : null;
  await db.close();

  mkdirSync(dossier, { recursive: true });
  for (const f of readdirSync(dossier)) if (/^(base-|fichiers-|pglite-|manifeste\.json$)/.test(f)) rmSync(join(dossier, f), { recursive: true });
  writeFileSync(join(dossier, `base-${version}.bin`), archive);
  if (zip) writeFileSync(join(dossier, `fichiers-${version}.zip`), zip);

  // Moteur PostgreSQL (PGlite) : copié tel quel à côté de l'image et chargé par son adresse, jamais par
  // l'empaqueteur du site — le build de production n'en contient donc aucune trace, par construction.
  const paquet = join(racine, 'node_modules', '@electric-sql', 'pglite');
  const moteur = `pglite-${JSON.parse(readFileSync(join(paquet, 'package.json'), 'utf8')).version}`;
  mkdirSync(join(dossier, moteur, 'fs'), { recursive: true });
  for (const f of readdirSync(join(paquet, 'dist'))) {
    if (/^(index\.js|chunk-.*\.js|pglite\.wasm|initdb\.wasm)$/.test(f)) copyFileSync(join(paquet, 'dist', f), join(dossier, moteur, f));
  }
  for (const f of readdirSync(join(paquet, 'dist', 'fs'))) if (f.endsWith('.js')) copyFileSync(join(paquet, 'dist', 'fs', f), join(dossier, moteur, 'fs', f));
  // Fichiers du moteur (6 Mo) : compressés ici, car tous les hébergeurs ne compressent pas ce type de fichier.
  const donnees = gzipSync(readFileSync(join(paquet, 'dist', 'pglite.data')), { level: 9 });
  writeFileSync(join(dossier, moteur, 'pglite.data.bin'), donnees);

  // Relais d'ouverture des pièces (liens « signés » de la démonstration) : page statique de même origine.
  for (const f of ['fichier.html', 'fichier.js']) copyFileSync(join(racine, 'scripts', 'demo', 'relais', f), join(dossier, f));

  const manifeste = {
    version,
    base: `demo/base-${version}.bin`,
    fichiers: zip ? `demo/fichiers-${version}.zip` : null,
    moteur: { module: `demo/${moteur}/index.js`, donnees: `demo/${moteur}/pglite.data.bin` },
    octets: { base: archive.length, fichiers: zip?.length ?? 0, moteur_wasm: statSync(join(dossier, moteur, 'pglite.wasm')).size, moteur_donnees: donnees.length },
    migrations: migrations.length,
    derniere_migration: migrations.at(-1),
    comptes: Object.keys(ctx.ids).length,
    construit_le: new Date().toISOString(),
  };
  writeFileSync(join(dossier, 'manifeste.json'), JSON.stringify(manifeste, null, 2));
  return { version, dossier, octets: manifeste.octets, comptes: manifeste.comptes, migrations: migrations.length, ms: Date.now() - t0 };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
  const r = await buildDemoDb(out);
  const mo = (n) => `${(n / 1048576).toFixed(2)} Mo`;
  console.log(
    `build-db : image ${r.version} — ${r.migrations} migrations, ${r.comptes} comptes fictifs, ${r.ms} ms → ${relative(racine, r.dossier)}${sep}\n` +
      `build-db : poids — image de base ${mo(r.octets.base)} (gzip), pièces ${mo(r.octets.fichiers)}, moteur WebAssembly ${mo(r.octets.moteur_wasm)} (brut, compressé par l'hébergeur), fichiers du moteur ${mo(r.octets.moteur_donnees)} (gzip)`,
  );
}
