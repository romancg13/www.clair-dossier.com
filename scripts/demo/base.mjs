// Base de la démonstration isolée, en mémoire : bouchons Supabase + TOUTES les migrations du dépôt
// + compléments de démonstration + jeu de données fictif. Utilisée par scripts/demo/build-db.mjs
// (image de base du build) et par tests/demo-*.test.ts. À lancer avec « node --import tsx ».
import { PGlite } from '@electric-sql/pglite';
import { STUBS, applyMigrations } from '../../tests/sql/stubs.mjs';
import { DEMO_EXTRAS, memoryFiles } from '../../src/demo/server/index.ts';
import { seedDemo } from '../../src/demo/seed/index.ts';

/**
 * @param {import('../../src/demo/seed/index.ts').SeedStep[]} [steps] étapes du jeu de données (défaut : celles de la démonstration)
 * @returns {Promise<{ db: import('@electric-sql/pglite').PGlite, files: import('../../src/demo/server/core.ts').DemoFiles, ctx: import('../../src/demo/seed/index.ts').SeedCtx, migrations: string[] }>}
 */
export async function buildBase(steps) {
  const db = new PGlite();
  await db.exec(STUBS);
  const migrations = await applyMigrations(db);
  await db.exec(DEMO_EXTRAS);
  const files = memoryFiles();
  const ctx = await seedDemo(db, files, steps);
  await db.query(`insert into demo.meta (key, value) values ('base', $1::jsonb) on conflict (key) do update set value = excluded.value`, [
    JSON.stringify({ migrations: migrations.length, derniere: migrations.at(-1), construit_le: new Date().toISOString() }),
  ]);
  return { db, files, ctx, migrations };
}
