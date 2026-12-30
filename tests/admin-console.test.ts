// Console d'administration : suivi sans contenu de dossier, repli en lecture seule tant que la migration manque.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLONNES_REPLI, chargerSuivi, dossiersValides, intakeBucket } from '../src/components/admin/suivi.ts';

const lire = (chemin: string) => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf8');
const LIGNE = {
  id: 'abcdef12-0000-4000-8000-000000000001', user_id: 'u1', status: 'transmis', created_at: '2026-12-01T10:00:00Z',
  submitted_at: '2026-12-02T10:00:00Z', deleted_at: null, current_step: 2, admin_seen_at: null, taken_at: null, pieces: 3,
};
const interdit = () => { throw new Error('repli inattendu'); };

test('suivi : référence neutre, et un champ de contenu reçu par erreur est écarté', async () => {
  const s = await chargerSuivi({
    suivi: async () => ({ data: [{ ...LIGNE, title: 'Affaire Fictive', typology: 'prudhommes', answers: { q: 1 } }], error: null }),
    repli: interdit,
  });
  assert.equal(s.lectureSeule, false);
  assert.equal(s.dossiers[0].reference, 'Dossier ABCDEF12');
  assert.equal(s.dossiers[0].pieces, 3);
  assert.equal(s.dossiers[0].current_step, '2');
  assert.doesNotMatch(JSON.stringify(s), /Fictive|prudhommes|answers|title/);
});

test('suivi : fonction absente (PGRST202) → repli en lecture seule, nombre de pièces inconnu', async () => {
  const { pieces: _pieces, current_step: _etape, ...repli } = LIGNE;
  const s = await chargerSuivi({
    suivi: async () => ({ data: null, error: { code: 'PGRST202' } }),
    repli: async () => ({ data: [repli], error: null }),
  });
  assert.equal(s.lectureSeule, true);
  assert.equal(s.erreur, false);
  assert.equal(s.dossiers[0].pieces, null);
  assert.deepEqual(COLONNES_REPLI.split(','), ['id', 'user_id', 'status', 'created_at', 'submitted_at', 'deleted_at', 'admin_seen_at', 'taken_at']);
});

test('suivi : un refus du serveur n\'ouvre pas la lecture directe', async () => {
  const s = await chargerSuivi({ suivi: async () => ({ data: null, error: { code: '42501', message: 'FORBIDDEN' } }), repli: interdit });
  assert.deepEqual(s, { dossiers: [], lectureSeule: false, erreur: true });
});

test('file de suivi : validés et présents, du plus récent au plus ancien, bien classés', async () => {
  const { dossiers } = await chargerSuivi({
    suivi: async () => ({
      data: [LIGNE, { ...LIGNE, id: 'b', submitted_at: '2026-12-05T10:00:00Z' }, { ...LIGNE, id: 'c', submitted_at: null }, { ...LIGNE, id: 'd', deleted_at: '2026-12-06T10:00:00Z' }],
      error: null,
    }),
    repli: interdit,
  });
  assert.deepEqual(dossiersValides(dossiers).map((d) => d.id), ['b', LIGNE.id]);
  assert.equal(intakeBucket({ status: 'transmis', admin_seen_at: null }), 'nouveau');
  assert.equal(intakeBucket({ status: 'transmis', admin_seen_at: '2026-12-06T10:00:00Z' }), 'a-traiter');
  assert.equal(intakeBucket({ status: 'valide', admin_seen_at: null }), 'termine');
});

test('la console ne lit, n\'ouvre et n\'écrit aucun contenu de dossier', () => {
  for (const chemin of ['src/pages/AdminConsole.tsx', 'src/components/admin/AdminAutomation.tsx']) {
    const source = lire(chemin);
    for (const motif of [/dossier_documents/, /file_name|file_path/, /signDocument|createSignedUrl|\.storage\b/, /\/compte\/dossier\//, /\btypology\b|\banswers\b/, /\bd\.title\b/, /hardDelete|restoreDossier|trashDossier/]) {
      assert.doesNotMatch(source, motif, `${chemin} : ${motif}`);
    }
  }
  const console_ = lire('src/pages/AdminConsole.tsx');
  // Seule lecture directe de « dossiers » : le repli aux colonnes neutres.
  assert.deepEqual(console_.match(/from\("dossiers"\)[^\n]*/g)?.length, 1);
  assert.match(console_, /from\("dossiers"\)\.select\(COLONNES_REPLI\)/);
  assert.match(console_, /rpc\("admin_dossier_suivre"/);
  assert.doesNotMatch(lire('src/components/admin/AdminAutomation.tsx'), /from\("dossiers"\)/);
});
