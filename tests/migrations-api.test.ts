// L'API de Supabase refuse un UPDATE ou un DELETE sans WHERE (extension safeupdate), même dans une fonction.
// PostgreSQL embarqué (tests/sql) ne reproduit pas ce refus : contrôle statique.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const sansCondition = (sql: string): string[] =>
  [...sql.replace(/--.*$/gm, '').matchAll(/\b(?:update\s+(?:only\s+)?public\.\w+\b[^;]*?\bset\b[^;]*|delete\s+from\b[^;]*);/gi)]
    .map((m) => m[0].replace(/\s+/g, ' '))
    .filter((r) => !/\bwhere\b/i.test(r));

// Les retours arrière sont exécutés par le propriétaire de la base, hors API : non concernés.
test('migrations : aucune modification sans condition', () => {
  assert.equal(sansCondition('update public.a set b = 1; delete from public.a; update public.a set b = 1 where id;').length, 2);
  const url = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(url).filter((x) => x.endsWith('.sql'))) {
    assert.deepEqual(sansCondition(readFileSync(new URL(f, url), 'utf8')), [], f);
  }
});
