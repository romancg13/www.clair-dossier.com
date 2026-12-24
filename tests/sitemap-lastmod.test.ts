// Dates <lastmod> du sitemap (scripts/lib/lastmod.ts) : un commit sans changement de contenu ne redate pas les pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  COMMITS_SANS_CHANGEMENT_DE_CONTENU,
  MARQUE_IGNORER,
  dateDernierChangementDeContenu,
} from '../scripts/lib/lastmod.ts';

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** Même forme que `git log --format=%x00%H%x09%cI --name-only`. */
const journal = (...commits: Array<[empreinte: string, iso: string, fichiers: string[]]>) =>
  commits.map(([h, iso, fichiers]) => `\0${h}\t${iso}\n\n${fichiers.join('\n')}\n`).join('');

const TECH = { aaa: ['src/pages/Page.tsx', 'src/data/page.ts'] };

test('lastmod : sans commit écarté, la date est celle du commit le plus récent', () => {
  const j = journal(['bbb', '2026-12-05T17:10:45+01:00', ['src/pages/Page.tsx']], ['ccc', '2026-11-04T10:00:00+01:00', ['src/data/page.ts']]);
  assert.equal(dateDernierChangementDeContenu(j, TECH), '2026-12-05');
});

test('lastmod : un commit inscrit pour tous les fichiers qu\'il touche est écarté', () => {
  const j = journal(['aaa', '2026-12-02T19:23:25+01:00', ['src/pages/Page.tsx', 'src/data/page.ts']], ['ccc', '2026-11-04T10:00:00+01:00', ['src/data/page.ts']]);
  assert.equal(dateDernierChangementDeContenu(j, TECH), '2026-11-04');
});

test('lastmod : un commit mixte (un fichier non inscrit) reste compté', () => {
  const j = journal(['aaa', '2026-12-02T19:23:25+01:00', ['src/pages/Page.tsx', 'src/components/Bloc.tsx']], ['ccc', '2026-11-04T10:00:00+01:00', ['src/data/page.ts']]);
  assert.equal(dateDernierChangementDeContenu(j, TECH), '2026-12-02');
});

test('lastmod : une fusion (aucun fichier listé) n\'est jamais écartée ; journal vide → pas de date', () => {
  assert.equal(dateDernierChangementDeContenu(journal(['aaa', '2026-12-05T17:13:31+01:00', []]), TECH), '2026-12-05');
  assert.equal(dateDernierChangementDeContenu('', TECH), undefined);
  assert.equal(dateDernierChangementDeContenu(journal(['aaa', '2026-12-02T19:23:25+01:00', ['src/pages/Page.tsx']]), TECH), undefined);
});

test('lastmod : empreintes complètes, fichiers du dépôt, marque lue par git', () => {
  for (const [empreinte, fichiers] of Object.entries(COMMITS_SANS_CHANGEMENT_DE_CONTENU)) {
    assert.match(empreinte, /^[0-9a-f]{40}$/, 'empreinte complète (40 caractères)');
    assert.ok(fichiers.length > 0);
    for (const f of fichiers) assert.match(f, /^src\/[\w./-]+\.tsx?$/, f);
  }
  assert.equal(MARQUE_IGNORER, 'Sitemap-Lastmod: ignorer');
  const script = lire('scripts/gen-sitemap.ts');
  assert.match(script, /'--invert-grep',\s+`--grep=\$\{MARQUE_IGNORER\}`/, 'les commits marqués sont écartés par git');
  assert.match(script, /'--name-only'/, 'les fichiers touchés sont lus (commits mixtes)');
  assert.match(script, /dateDernierChangementDeContenu\(journal\)/);
});
