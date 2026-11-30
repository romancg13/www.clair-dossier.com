// Suppression du compte côté serveur (supabase/functions/delete-account → _shared/account-erase.ts) :
// le compte n'est supprimé que si TOUS ses fichiers l'ont été. Rejoué avec un faux bucket, sans réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIST_PAGE, eraseAccount, listAll, purgeAccountFiles, type BucketApi } from '../supabase/functions/_shared/account-erase.ts';

type Pannes = { list?: (prefix: string) => boolean; remove?: boolean };

/** Faux bucket : chemins complets des fichiers ; « dossiers » déduits des chemins, comme le stockage réel. */
function fauxBucket(fichiers: string[], pannes: Pannes = {}) {
  const restants = new Set(fichiers);
  const appels = { list: 0, remove: 0 };
  const bucket: BucketApi = {
    async list(prefix, { limit, offset }) {
      appels.list++;
      if (pannes.list?.(prefix)) return { data: null, error: { message: 'stockage indisponible' } };
      const noms = new Map<string, boolean>(); // nom → est un fichier
      for (const chemin of restants) {
        if (!chemin.startsWith(`${prefix}/`)) continue;
        const reste = chemin.slice(prefix.length + 1).split('/');
        noms.set(reste[0], reste.length === 1);
      }
      const page = [...noms].sort().slice(offset, offset + limit);
      return { data: page.map(([name, fichier]) => ({ name, id: fichier ? `id-${name}` : null, metadata: fichier ? { size: 1 } : null })), error: null };
    },
    async remove(paths) {
      appels.remove++;
      if (pannes.remove) return { error: { message: 'retrait refusé' } };
      for (const p of paths) restants.delete(p);
      return { error: null };
    },
  };
  return { bucket, restants, appels };
}

const U = 'u1';
const FICHIERS = [`${U}/d1/a.pdf`, `${U}/d1/b.pdf`, `ai-review/${U}/d1/c.pdf`, 'u2/d9/autre-compte.pdf', 'ai-review/u2/d9/autre.pdf'];

/** Suppression du compte : compte le nombre d'appels, échoue sur demande. */
function compte(echec = false) {
  const etat = { appels: 0 };
  const supprimer = async () => {
    etat.appels++;
    return { error: echec ? { message: 'refus' } : null };
  };
  return { etat, supprimer };
}

test('parcours normal : fichiers du titulaire et livrables en attente retirés, puis compte supprimé ; rien d’un autre compte', async () => {
  const { bucket, restants } = fauxBucket(FICHIERS);
  const c = compte();
  let annexes = 0;
  const issue = await eraseAccount({ bucket, userId: U, beforeUser: async () => { annexes++; }, deleteUser: c.supprimer });
  assert.equal(issue, 'deleted');
  assert.deepEqual([...restants].sort(), ['ai-review/u2/d9/autre.pdf', 'u2/d9/autre-compte.pdf']);
  assert.deepEqual([c.etat.appels, annexes], [1, 1]);
});

test('liste en erreur : le compte N’EST PAS supprimé, les fichiers restent, réponse storage_failed', async () => {
  for (const enPanne of [(p: string) => p === U, (p: string) => p === `${U}/d1`, (p: string) => p === `ai-review/${U}`]) {
    const { bucket, restants } = fauxBucket(FICHIERS, { list: enPanne });
    const c = compte();
    const journal: string[] = [];
    assert.equal(await eraseAccount({ bucket, userId: U, deleteUser: c.supprimer, log: (m) => journal.push(m) }), 'storage_failed');
    assert.equal(c.etat.appels, 0, 'aucune suppression de compte après une erreur de stockage');
    assert.equal(restants.size, FICHIERS.length);
    assert.match(journal.join(' '), /erreur stockage/);
  }
});

test('retrait en erreur : le compte N’EST PAS supprimé ; un second appel termine', async () => {
  const pannes: Pannes = { remove: true };
  const { bucket, restants } = fauxBucket(FICHIERS, pannes);
  const c = compte();
  assert.equal(await eraseAccount({ bucket, userId: U, deleteUser: c.supprimer }), 'storage_failed');
  assert.equal(c.etat.appels, 0);
  assert.equal(restants.size, FICHIERS.length);
  pannes.remove = false;
  assert.equal(await eraseAccount({ bucket, userId: U, deleteUser: c.supprimer }), 'deleted');
  assert.equal(c.etat.appels, 1);
  assert.equal([...restants].some((p) => p.includes(U)), false);
});

test('suppression du compte en échec : delete_failed (fichiers déjà retirés, nouvel essai possible)', async () => {
  const { bucket, restants } = fauxBucket(FICHIERS);
  assert.equal(await eraseAccount({ bucket, userId: U, deleteUser: compte(true).supprimer }), 'delete_failed');
  assert.equal([...restants].some((p) => p.includes(U)), false);
});

test('plus de 1000 entrées dans un dossier : liste paginée, rien n’est oublié', async () => {
  const beaucoup = Array.from({ length: 2 * LIST_PAGE + 300 }, (_, i) => `${U}/d1/f${String(i).padStart(5, '0')}.pdf`);
  const { bucket, restants, appels } = fauxBucket([...beaucoup, `${U}/d2/seul.pdf`]);
  assert.equal((await listAll(bucket, U)).length, beaucoup.length + 1);
  assert.equal(await purgeAccountFiles(bucket, U), beaucoup.length + 1);
  assert.equal(restants.size, 0);
  assert.ok(appels.remove >= 23, 'retrait par lots de 100');
  // Un dossier de exactement 1000 entrées : une page de plus est demandée, sans erreur.
  const pile = fauxBucket(Array.from({ length: LIST_PAGE }, (_, i) => `${U}/d1/f${i}.pdf`));
  assert.equal((await listAll(pile.bucket, U)).length, LIST_PAGE);
});

test('arborescence profonde : parcourue en entier ; au-delà de la borne, erreur plutôt qu’un oubli silencieux', async () => {
  const profond = `${U}/d1/a/b/c/d/e/f.pdf`;
  assert.deepEqual(await listAll(fauxBucket([profond]).bucket, U), [profond]);
  const sansFond = `${U}/${Array.from({ length: 40 }, (_, i) => `n${i}`).join('/')}/x.pdf`;
  const { bucket } = fauxBucket([sansFond]);
  const c = compte();
  assert.equal(await eraseAccount({ bucket, userId: U, deleteUser: c.supprimer }), 'storage_failed');
  assert.equal(c.etat.appels, 0);
});

test('fonction serveur : toute issue autre que « deleted » répond 500, sans annoncer la suppression', () => {
  const src = readFileSync(new URL('../supabase/functions/delete-account/index.ts', import.meta.url), 'utf8');
  assert.match(src, /if \(outcome !== 'deleted'\) \{\s*return new Response\(JSON\.stringify\(\{ error: outcome \}\), \{ status: 500, headers \}\);/);
  assert.ok(src.indexOf("if (outcome !== 'deleted')") < src.indexOf('JSON.stringify({ deleted: true })'));
  // Plus aucune liste ni retrait fait à la main dans la fonction : tout passe par eraseAccount.
  assert.doesNotMatch(src, /\.storage\.from\(BUCKET\)\.(list|remove)\(/);
});

/* ── Max Studio (20261204130000) : copies <compte>/<dossier>/max-studio/… ─────────────────────────── */

test('effacement du compte : les copies Max Studio de chaque dossier sont retirées (préfixe du compte listé en entier)', async () => {
  const studio = [`${U}/d1/max-studio/a1.xlsx`, `${U}/d2/max-studio/b2.docx`, `${U}/d2/max-studio/c3.pdf`];
  const { bucket, restants } = fauxBucket([...FICHIERS, ...studio]);
  assert.equal(await eraseAccount({ bucket, userId: U, deleteUser: compte().supprimer }), 'deleted');
  for (const f of studio) assert.ok(!restants.has(f), f);
});

test('suppression définitive d’un dossier (console) : pièces ET copies Max Studio, listées avant la cascade ; liste en panne = rien', async () => {
  const { fichiersDuDossier } = await import('../src/lib/studio-modele.ts');
  const { bucket } = fauxBucket([`${U}/d1/a.pdf`, `${U}/d1/max-studio/s1.xlsx`, `${U}/d1/max-studio/s2.pdf`, `${U}/d2/max-studio/autre.pdf`]);
  assert.deepEqual((await fichiersDuDossier(bucket, U, 'd1', [`${U}/d1/a.pdf`])).sort(), [`${U}/d1/a.pdf`, `${U}/d1/max-studio/s1.xlsx`, `${U}/d1/max-studio/s2.pdf`]);
  assert.deepEqual(await fichiersDuDossier(bucket, U, 'd3', []), [], 'dossier sans copie Studio');
  const panne = fauxBucket([`${U}/d1/max-studio/s1.xlsx`], { list: () => true });
  await assert.rejects(fichiersDuDossier(panne.bucket, U, 'd1', []), /liste impossible/);
  // La console passe par cette liste avant de supprimer la ligne du dossier.
  const src = readFileSync('src/pages/AdminConsole.tsx', 'utf8');
  const i = src.indexOf('async function hardDeleteDossier');
  assert.ok(src.indexOf('fichiersDuDossier(', i) > i && src.indexOf('fichiersDuDossier(', i) < src.indexOf('.from("dossiers").delete()', i));
});
