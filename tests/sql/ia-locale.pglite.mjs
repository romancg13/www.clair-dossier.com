// État courant de la base : TOUTES les migrations, sur PostgreSQL embarqué (PGlite), sous les rôles réels.
//   coupure des envois externes (ancien accord, ancienne tâche, ancien worker, anciens retours arrière),
//   deux entreprises et deux équipes, retrait en cours de session, assistance avant / pendant / après,
//   journal intangible, recherche sous droits, retours arrière qui restent fermés.
// Écarts voulus avec migrations.pglite.mjs (état historique) : l'analyse externe ne s'active plus,
// l'administration de la plateforme ne lit plus le contenu des dossiers.
//   npm install --no-save @electric-sql/pglite && node tests/sql/ia-locale.pglite.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { PGlite } = process.env.PGLITE_MODULE ? await import(pathToFileURL(process.env.PGLITE_MODULE).href) : await import('@electric-sql/pglite');
const lire = (...p) => readFileSync(join(racine, ...p), 'utf8').replace(/create extension if not exists pg_net;/gi, '');
const STUBS = lire('tests', 'sql', 'migrations.pglite.mjs').match(/const STUBS = `([\s\S]*?)`;/)[1];
// MIGRATIONS_SANS=production : écarte les migrations jamais appliquées à la base hébergée (relevé du 30/12/2026).
const JAMAIS_APPLIQUEES = ['20261012120000', '20261103120000', '20261125120000', '20261125130000'];
const MIGRATIONS = readdirSync(join(racine, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql'))
  .filter((f) => process.env.MIGRATIONS_SANS !== 'production' || !JAMAIS_APPLIQUEES.includes(f.slice(0, 14))).sort();
const COUPURE = '20261230100000';

const db = new PGlite();
const q = async (sql, p) => (await db.query(sql, p)).rows;
const un = async (sql, p) => (await q(sql, p))[0];
const maitre = () => db.exec('reset role; reset request.jwt.claims;');
const qui = (id) => db.exec(`set role authenticated; set request.jwt.claims = '${JSON.stringify({ sub: id, role: 'authenticated', aal: 'aal2' })}';`);
const service = () => db.exec(`set role service_role; set request.jwt.claims = '{"role":"service_role"}';`);
let ok = 0;
let ko = 0;
async function test(nom, fn) {
  try { await maitre(); await fn(); ok++; console.log(`  ✔ ${nom}`); }
  catch (e) { ko++; console.log(`  ✖ ${nom}\n      ${String(e.message).split('\n').slice(0, 5).join(' | ')}`); }
  finally { await maitre(); }
}
async function refuse(promesse, motif) {
  const e = await promesse.then(() => null, (x) => x);
  assert.ok(e, 'un refus était attendu');
  if (motif) assert.match(e.message, motif);
}
async function compte(email) {
  await maitre();
  return (await un(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email])).id;
}
async function dossier(titulaire, titre) {
  await maitre();
  return (await un(`insert into public.dossiers (user_id, typology, title, status) values ($1, 'autre', $2, 'transmis') returning id`, [titulaire, titre])).id;
}
async function piece(titulaire, dos, nom) {
  await maitre();
  const id = (await un(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, $4, 'piece') returning id`,
    [dos, titulaire, `${titulaire}/${dos}/${nom}`, nom])).id;
  await q(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${titulaire}/${dos}/${nom}`]);
  return id;
}

// ── Base « comme en production » juste avant la coupure ──────────────────────
await db.exec(STUBS);
// Comme sur Supabase : les droits de table existent, c'est la RLS qui décide.
await db.exec('grant select, insert, update, delete on storage.objects to authenticated, service_role');
const SUPPORT = await compte('prestige.seller@icloud.com'); // compte d'exploitation prévu par la migration initiale
for (const f of MIGRATIONS.filter((f) => f < COUPURE)) await db.exec(lire('supabase', 'migrations', f));
await q(`insert into public.app_admins (user_id, role) values ($1, 'super_admin') on conflict do nothing`, [SUPPORT]);
await db.exec(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);
const ANCIEN = await compte('ancien-accord@test.fr');
const REFUS = await compte('ancien-refus@test.fr');
await q(`insert into public.ai_account_settings (user_id, enabled_at, terms_version) values ($1, now(), 'ancienne')`, [ANCIEN]);
await q(`insert into public.ai_account_settings (user_id, disabled_at, terms_version) values ($1, now(), 'ancienne')`, [REFUS]);
const dAncien = await dossier(ANCIEN, 'Dossier ancien accord');
await q(`insert into public.dossier_ai_settings (dossier_id, user_id, enabled_at, enabled_by, terms_version) values ($1, $2, now(), $2, 'ancienne')
  on conflict (dossier_id) do update set enabled_at = now(), enabled_by = excluded.enabled_by`, [dAncien, ANCIEN]);
const pAncien = await piece(ANCIEN, dAncien, 'ancienne.pdf');
await q('delete from public.ai_jobs');
const [jFile, jVol] = await q(`insert into public.ai_jobs (dossier_id, user_id, kind, document_id, status, locked_by, lease_until) values
  ($1, $2, 'extract', $3, 'queued', null, null), ($1, $2, 'consolidate', null, 'running', 'ancien-worker', now() + interval '8 minutes') returning id`, [dAncien, ANCIEN, pAncien]);
await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, schema_version, model, data) values ($1, $2, $3, 'ok', '2', 'modele-externe', '{"resume":"historique"}')`, [dAncien, ANCIEN, pAncien]);
const avant = await un(`select (select count(*)::int from public.ai_extractions) x, (select count(*)::int from public.ai_jobs) j, (select count(*)::int from public.ai_account_settings) a`);

for (const f of MIGRATIONS.filter((f) => f >= COUPURE)) await db.exec(lire('supabase', 'migrations', f));
for (const f of MIGRATIONS.filter((f) => f >= COUPURE)) await db.exec(lire('supabase', 'migrations', f)); // rejeu complet
console.log(`Migrations : ${MIGRATIONS.length}, dont ${MIGRATIONS.filter((f) => f >= COUPURE).length} rejouées deux fois\n`);

console.log('Coupure (offre hébergée)');
await test('historique intact : lectures, travaux et accords conservés', async () => {
  assert.deepEqual(await un(`select (select count(*)::int from public.ai_extractions) x, (select count(*)::int from public.ai_jobs) j, (select count(*)::int from public.ai_account_settings) a`), avant);
  assert.ok((await un('select enabled_at from public.ai_account_settings where user_id = $1', [ANCIEN])).enabled_at);
});
await test('ancienne tâche en attente et tâche en vol : mises à l’écart, état d’origine gardé', async () => {
  const r = await q('select status, last_error from public.ai_jobs where id in ($1, $2)', [jFile.id, jVol.id]);
  assert.ok(r.every((x) => x.status === 'cancelled' && /COUPURE_IA_EXTERNE \(état précédent : (queued|running)\)/.test(x.last_error)));
});
await test('ancien worker : ne reçoit rien, ne peut ni reprendre ni enregistrer', async () => {
  await service();
  assert.equal((await q(`select * from public.ai_claim_jobs('ancien-worker', 20)`)).length, 0);
  await refuse(q(`update public.ai_jobs set status = 'queued' where id = $1`, [jFile.id]), /ANALYSE_LOCALE_ABSENTE/);
  await refuse(q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, schema_version, model, data) values ($1, $2, $3, 'ok', '2', 'modele-externe', '{}')`, [dAncien, ANCIEN, pAncien]), /RESULTAT_EXTERNE_REFUSE/);
  await refuse(q(`insert into public.ai_analyses (dossier_id, user_id, revision, schema_version, data) values ($1, $2, 9, '2', '{}')`, [dAncien, ANCIEN]), /RESULTAT_EXTERNE_REFUSE/);
});
await test('ancien accord : dépôt d’une pièce accepté, aucun travail créé', async () => {
  await qui(ANCIEN);
  await q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'neuve.pdf', 'piece')`, [dAncien, ANCIEN, `${ANCIEN}/${dAncien}/neuve.pdf`]);
  await maitre();
  assert.equal((await un(`select count(*)::int n from public.ai_jobs where status in ('queued', 'running')`)).n, 0);
  assert.equal((await un(`select count(*)::int n from public.dossier_documents where file_name = 'neuve.pdf'`)).n, 1);
});
for (const [nom, id] of [['ancien accord', ANCIEN], ['ancien refus', REFUS], ['compte neuf', await compte('neuf@test.fr')]]) {
  await test(`${nom} : aucune sollicitation possible, aucun accord enregistrable`, async () => {
    await qui(id);
    assert.equal((await un('select * from public.my_ai_account()'))?.gate_allows ?? false, false);
    await refuse(q(`select public.accept_ai_account('x')`), /ANALYSE_FERMEE/);
    await refuse(q(`select public.enable_ai_processing($1, 'x')`, [dAncien]), /ANALYSE_FERMEE/);
  });
}
await test('interrupteur : fermé, non réouvrable, même par la console ; assistant externe sans budget', async () => {
  await qui(SUPPORT);
  await refuse(q(`select public.ai_admin_set_auto_gate('ouvert')`), /ANALYSE_FERMEE/);
  await service();
  assert.equal((await un('select public.assistant_reserve($1, 1, 1000000, 1000000) r', [ANCIEN])).r, false);
  await refuse(q(`update public.installation set mode = 'sur_site'`), /permission denied/);
  await refuse(q(`select public.installation_passer_sur_site('x')`), /permission denied/);
});
await test('anciens retours arrière rejoués : la coupure tient', async () => {
  for (const f of ['20261125140000', '20261128120000', '20261130120000', '20261130130000', '20261130160000']) {
    const nom = readdirSync(join(racine, 'supabase', 'rollback')).find((x) => x.startsWith(f));
    if (!nom) continue;
    await db.exec('begin');
    try {
      await db.exec(lire('supabase', 'rollback', nom));
      await q(`insert into public.ai_jobs (dossier_id, user_id, kind, status) values ($1, $2, 'consolidate', 'queued')`, [dAncien, ANCIEN]);
      assert.equal((await un(`select count(*)::int n from public.ai_jobs where status in ('queued', 'running') and kind <> 'render'`)).n, 0, nom);
    } finally { await db.exec('rollback'); }
  }
});

await test('console hébergée : suivi sans contenu, étape numérique modifiable et remise en automatique', async () => {
  await maitre();
  await q('update public.dossiers set submitted_at = now() where id = $1', [dAncien]);
  await qui(SUPPORT);
  const suivi = async () => (await q('select * from public.admin_dossiers_suivi()')).find((x) => x.id === dAncien);
  await q(`select public.admin_dossier_suivre($1, null, '2', true, true)`, [dAncien]);
  const r = await suivi();
  assert.deepEqual([r.current_step, r.taken_by], ['2', SUPPORT]);
  assert.ok(!JSON.stringify(r).includes('Dossier ancien accord'));
  await q(`select public.admin_dossier_suivre($1, null, '')`, [dAncien]);
  assert.equal((await suivi()).current_step, null);
  await qui(REFUS);
  await refuse(q(`select public.admin_dossier_suivre($1, null, '2')`, [dAncien]), /FORBIDDEN/);
  assert.equal((await q('select * from public.admin_dossiers_suivi()')).length, 0);
});

console.log('Installation sur site');
await q(`select public.installation_passer_sur_site('essai')`);
await test('passage sur site : aucune réanalyse rétroactive', async () => {
  assert.equal((await un(`select count(*)::int n from public.ai_jobs where status in ('queued', 'running')`)).n, 0);
});
const moteur = (sql, p) => service().then(() => q(sql, p));
const T1 = await compte('direction@entreprise-un.test');
const T2 = await compte('direction@entreprise-deux.test');
const M1 = await compte('equipe-a@entreprise-un.test');
const M2 = await compte('equipe-b@entreprise-un.test');
const d1 = await dossier(T1, 'Litige Alpha');
const d1b = await dossier(T1, 'Bail Beta');
const d2 = await dossier(T2, 'Affaire Gamma');
const p1 = await piece(T1, d1, 'contrat.pdf');
const p1b = await piece(T1, d1b, 'bail.pdf');
const p2 = await piece(T2, d2, 'secret.pdf');
await test('moteur : prend le travail local, enregistre avec le lieu « local »', async () => {
  const j = await moteur(`select * from public.moteur_reclamer('worker-essai', 10)`);
  const t = j.find((x) => x.document_id === p1);
  assert.ok(t, 'le dépôt sur site met la lecture en file');
  assert.equal((await un('select public.moteur_battre($1, $2) b', [t.id, 'worker-essai'])).b, true);
  assert.equal((await un('select public.moteur_battre($1, $2) b', [t.id, 'autre-worker'])).b, false);
  await refuse(q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, schema_version, model, data) values ($1, $2, $3, 'ok', '2', 'x', '{}')`, [d1, T1, p1]), /RESULTAT_EXTERNE_REFUSE/);
  await q(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, schema_version, model, data, lieu_traitement) values ($1, $2, $3, 'ok', '2', 'local', '{"resume":"Alpha"}', 'local')`, [d1, T1, p1]);
  assert.equal((await un(`select public.moteur_terminer($1, 'worker-essai', 'moteur', 'saturé') r`, [t.id])).r, true);
  const e = await un('select status, attempts from public.ai_jobs where id = $1', [t.id]);
  assert.deepEqual([e.status, e.attempts], ['queued', 0], 'panne du moteur : la tentative n’est pas perdue');
});
await test('pause du compte : plus rien n’est pris, un travail en cours s’arrête ; reprise sans consentement', async () => {
  await maitre();
  await q(`update public.ai_jobs set run_after = now() - interval '1 minute' where status = 'queued'`);
  const j = await moteur(`select * from public.moteur_reclamer('worker-essai', 10)`);
  const t = j.find((x) => x.user_id === T1);
  assert.ok(t);
  await qui(T1);
  await q('select public.analyse_compte_regler($1, false)', [T1]);
  await service();
  assert.equal((await un('select public.moteur_battre($1, $2) b', [t.id, 'worker-essai'])).b, false);
  await maitre();
  await q(`update public.ai_jobs set run_after = now() - interval '1 minute' where status = 'queued'`);
  assert.equal((await moteur(`select * from public.moteur_reclamer('worker-essai', 10)`)).filter((x) => x.user_id === T1).length, 0);
  await qui(T1);
  await q('select public.analyse_compte_regler($1, true)', [T1]);
  assert.equal((await un('select public.mon_analyse(null) a')).a.compte_active, true);
});
await test('état affiché : « indisponible » sans signal récent, « pret » après un signal réel', async () => {
  await qui(T1);
  assert.equal((await un('select public.moteur_etat() e')).e.etat, 'indisponible');
  await service();
  await q(`select public.moteur_signaler('pret', 'modele local', true)`);
  await qui(T1);
  assert.equal((await un('select public.moteur_etat() e')).e.etat, 'pret');
});
await test('désactivation antérieure respectée sur site', async () => {
  await maitre();
  const d = await dossier(REFUS, 'Refus conservé');
  assert.equal((await un('select public.analyse_locale_active($1) a', [d])).a, false);
});

console.log('Équipes et droits');
await qui(T1);
const ORG = (await un(`select public.organisation_enregistrer('Entreprise Un') id`)).id;
const mb1 = (await un('select public.organisation_inviter($1, $2) id', [ORG, 'equipe-a@entreprise-un.test'])).id;
const mb2 = (await un('select public.organisation_inviter($1, $2) id', [ORG, 'equipe-b@entreprise-un.test'])).id;
await qui(M1); await q('select public.organisation_repondre($1, true)', [mb1]);
await qui(M2); await q('select public.organisation_repondre($1, true)', [mb2]);
await qui(T1);
const eqA = (await un(`select public.equipe_enregistrer($1, null, 'Équipe A', 1) id`, [ORG])).id;
const eqB = (await un(`select public.equipe_enregistrer($1, null, 'Équipe B', 3) id`, [ORG])).id;
await q('select public.equipe_membre_regler($1, $2, true)', [eqA, mb1]);
await q('select public.equipe_membre_regler($1, $2, true)', [eqB, mb2]);
await service();
await q(`select public.piece_textes_enregistrer($1, $2)`, [p1, JSON.stringify([{ page: 1, texte: 'Préambule du contrat.' }, { page: 2, texte: 'L’échéance de paiement du loyer est fixée au 15 mars 2027.' }])]);
await q(`select public.piece_textes_enregistrer($1, $2)`, [p2, JSON.stringify([{ page: 1, texte: 'Échéance secrète de paiement.' }])]);
const vus = async () => ({
  dossiers: (await q('select id from public.dossiers')).map((x) => x.id),
  pieces: (await q('select id from public.dossier_documents')).map((x) => x.id),
  lectures: (await q('select dossier_id from public.ai_extractions')).length,
  recherche: (await q(`select document_id, page, extrait from public.rechercher_pieces('Quelle est l''échéance de paiement ?')`)),
});
await test('refus par défaut : un membre sans droit ne voit ni titre, ni pièce, ni extrait', async () => {
  await qui(M1);
  const v = await vus();
  assert.deepEqual([v.dossiers.length, v.pieces.length, v.lectures, v.recherche.length], [0, 0, 0, 0]);
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.autorise, false);
});
await test('droit « consulter » donné à l’équipe A : effectif aussitôt, limité au dossier et au geste', async () => {
  await qui(T1);
  await q(`select public.dossier_droits_regler($1, $2, null, '{consulter}')`, [d1, eqA]);
  await qui(M1);
  const v = await vus();
  assert.deepEqual(v.dossiers, [d1]);
  assert.deepEqual(v.pieces, [p1]);
  assert.deepEqual(v.recherche.map((r) => [r.document_id, r.page]), [[p1, 2]]);
  assert.match(v.recherche[0].extrait, /échéance de paiement/);
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.autorise, true);
  assert.equal((await un(`select public.piece_ouvrir($1, 'original') r`, [p1])).r.autorise, false, 'télécharger est un droit distinct');
  assert.equal((await q('select name from storage.objects')).length, 0, 'aucun lien signé possible : lecture directe fermée');
  await refuse(q(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'x.pdf', 'piece')`, [d1, T1, `${T1}/${d1}/x.pdf`]), /row-level security/);
  assert.equal((await q(`update public.dossiers set title = 'modifié' where id = $1 returning id`, [d1])).length, 0);
  await refuse(q('select public.dossier_droits_regler($1, $2, null, $3)', [d1, eqB, ['consulter']]), /FORBIDDEN/);
});
await test('équipe B et autre entreprise : rien', async () => {
  for (const id of [M2, T2]) {
    await qui(id);
    const v = await vus();
    assert.ok(!v.dossiers.includes(d1) && !v.pieces.includes(p1) && !v.recherche.some((r) => r.document_id === p1));
    assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.autorise, false);
  }
});
await test('ajout, modification, téléchargement, suppression : chacun son droit', async () => {
  await qui(T1);
  await q(`select public.dossier_droits_regler($1, $2, null, '{consulter,ajouter,telecharger}')`, [d1, eqA]);
  await qui(M1);
  const n = await un(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'note.pdf', 'piece') returning id, user_id`, [d1, M1, `${T1}/${d1}/note.pdf`]);
  assert.equal(n.user_id, T1, 'la pièce appartient à l’entreprise');
  assert.equal((await un(`select public.piece_ouvrir($1, 'original') r`, [p1])).r.autorise, true);
  await q(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${T1}/${d1}/note.pdf`]);
  await refuse(q(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${T1}/${d1b}/intrus.pdf`]), /row-level security/);
  await q(`update public.dossier_documents set deleted_at = now() where id = $1`, [n.id]).catch(() => []);
  await maitre();
  assert.equal((await un('select deleted_at from public.dossier_documents where id = $1', [n.id])).deleted_at, null);
});
await test('retrait en cours de session : refus dès la requête suivante, partout', async () => {
  await qui(M1);
  assert.equal((await vus()).dossiers.length, 1);
  await qui(T1);
  await q('select public.organisation_retirer($1)', [mb1]);
  await qui(M1);
  const v = await vus();
  assert.deepEqual([v.dossiers.length, v.pieces.length, v.lectures, v.recherche.length], [0, 0, 0, 0]);
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.autorise, false);
  assert.equal((await un('select public.assistance_consulter_dossier($1) r', [d1])).r.autorise, false);
});
await test('corbeille : la pièce sort de la recherche aussitôt', async () => {
  await maitre();
  await db.exec('begin');
  await q('update public.dossier_documents set deleted_at = now() where id = $1', [p1]);
  await qui(T1);
  assert.equal((await q(`select * from public.rechercher_pieces('échéance paiement')`)).length, 0);
  await db.exec('rollback');
});

console.log('Assistance');
const consulter = async (d) => { await qui(SUPPORT); return (await un('select public.assistance_consulter_dossier($1) r', [d])).r; };
const traces = async (action) => { await maitre(); return q('select * from public.journal_acces where titulaire_id = $1 and action = $2 order by rang', [T1, action]); };
await test('avant tout accord : le support ne voit rien, et sa tentative est tracée', async () => {
  await qui(SUPPORT);
  const v = await vus();
  assert.deepEqual([v.dossiers.length, v.pieces.length, v.lectures, v.recherche.length], [0, 0, 0, 0]);
  assert.equal((await q('select name from storage.objects')).length, 0);
  assert.deepEqual(await consulter(d1), { autorise: false, motif: 'ACCES_REFUSE' });
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.autorise, false);
  const t = await traces('dossier_consulte');
  assert.deepEqual([t.at(-1).resultat, t.at(-1).acteur_type, t.at(-1).ressource_id], ['refuse', 'support', d1]);
  assert.equal((await traces('piece_consultee')).at(-1).resultat, 'refuse');
});
let acces;
await test('demande puis accord du client : périmètre et durée fixés par le client', async () => {
  await qui(SUPPORT);
  acces = (await un(`select public.assistance_demander($1, 'Anomalie d''affichage signalée', 60) id`, [T1])).id;
  await refuse(q('select public.assistance_decider($1, true, $2)', [acces, [d1]]), /FORBIDDEN/);
  await qui(T2);
  await refuse(q('select public.assistance_decider($1, true, $2)', [acces, [d1]]), /FORBIDDEN/);
  await qui(T1);
  await refuse(q('select public.assistance_decider($1, true)', [acces]), /PERIMETRE_REQUIS/);
  await refuse(q('select public.assistance_decider($1, true, $2)', [acces, [d2]]), /PERIMETRE_INVALIDE/);
  await refuse(q('select public.assistance_decider($1, true, $2, 600)', [acces, [d1]]), /DUREE_INVALIDE/);
  await q('select public.assistance_decider($1, true, $2, 30)', [acces, [d1]]);
});
await test('pendant : consultation limitée au dossier accordé, sans original ni lecture directe', async () => {
  const r = await consulter(d1);
  assert.equal(r.autorise, true);
  assert.equal(r.dossier.intitule, 'Litige Alpha');
  assert.ok(r.pieces.every((x) => !('chemin' in x) && !JSON.stringify(x).includes(T1)));
  assert.equal((await consulter(d1b)).autorise, false);
  assert.equal((await consulter(d2)).autorise, false);
  await qui(SUPPORT);
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.role, 'support');
  assert.equal((await un(`select public.piece_ouvrir($1, 'original') r`, [p1])).r.autorise, false);
  assert.equal((await q('select id from public.dossiers')).length, 0);
  assert.equal((await q('select name from storage.objects')).length, 0);
  assert.equal((await traces('dossier_consulte')).filter((x) => x.resultat === 'accorde' && x.acces_id === acces).length, 1);
});
await test('livrable non relu : invisible du support, du membre et du titulaire, même par identifiant', async () => {
  await maitre();
  await db.exec('begin');
  await q(`update public.dossier_documents set kind = 'deliverable', review_status = 'pending' where id = $1`, [p1]);
  assert.ok(!(await consulter(d1)).pieces.some((x) => x.id === p1));
  for (const [id, usage] of [[SUPPORT, 'page'], [T1, 'page'], [T1, 'original']]) {
    await qui(id);
    assert.equal((await un('select public.piece_ouvrir($1, $2) r', [p1, usage])).r.autorise, false);
  }
  await db.exec('rollback');
});
await test('annuaire du support : réservé aux clients ayant un dossier, sans adresse e-mail', async () => {
  await qui(T1);
  const l = await q('select * from public.assistance_intervenants($1)', [T1]);
  assert.ok(l.length > 0 && !JSON.stringify(l).includes('@'));
  const sansDossier = await compte('sans-dossier@test.fr');
  await qui(sansDossier);
  assert.equal((await q('select * from public.assistance_intervenants($1)', [sansDossier])).length, 0);
});
await test('trace impossible : la consultation est refusée', async () => {
  await maitre();
  await db.exec('begin');
  await db.exec(`create function public.panne() returns trigger language plpgsql as $f$ begin raise exception 'PANNE'; end $f$;
    create trigger panne before insert on public.journal_acces for each row execute function public.panne();`);
  await refuse(consulter(d1), /PANNE/);
  await db.exec('rollback');
});
await test('révocation en session ouverte : refus dès la requête suivante', async () => {
  await qui(T1);
  await q('select public.assistance_revoquer($1)', [acces]);
  assert.equal((await consulter(d1)).autorise, false);
  assert.equal((await un('select public.assistance_verifier($1) r', [d1])).r.autorise, false);
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.autorise, false);
  assert.equal((await traces('assistance_revoquee')).length, 1);
});
await test('expiration automatique : refus à l’heure dite, trace système, prolongation = nouvel accord', async () => {
  await qui(T1);
  const a = (await un(`select public.assistance_accorder($1, $2, 'Contrôle après correction', 5, $3) id`, [T1, SUPPORT, [d1]])).id;
  assert.equal((await consulter(d1)).autorise, true);
  await maitre();
  await q(`update public.assistance_acces set expire_at = now() - interval '1 second' where id = $1`, [a]);
  assert.equal((await consulter(d1)).autorise, false);
  await maitre();
  assert.equal((await un('select statut from public.assistance_acces where id = $1', [a])).statut, 'expiree');
  assert.equal((await traces('assistance_expiree')).at(-1).acteur_type, 'systeme');
  await qui(T1);
  await refuse(q('select public.assistance_decider($1, true, $2)', [a, [d1]]), /DEMANDE_CLOSE/);
});
await test('aucun raccourci : ni clé de service, ni auto-accord, ni compte retiré du support', async () => {
  await service();
  await refuse(q(`insert into public.assistance_acces (titulaire_id, intervenant_id, motif, dossiers, duree_minutes, statut, decide_par, expire_at) values ($1, $2, 'détournement de clé', $3, 60, 'accordee', $2, now() + interval '1 hour')`, [T1, SUPPORT, [d1]]), /permission denied/);
  await qui(SUPPORT);
  await refuse(q(`select public.assistance_accorder($1, $2, 'Je me sers tout seul', 60, $3)`, [T1, SUPPORT, [d1]]), /FORBIDDEN/);
  await qui(T1);
  await q(`select public.assistance_accorder($1, $2, 'Nouvel accord valable', 30, $3)`, [T1, SUPPORT, [d1]]);
  await maitre();
  await db.exec('begin');
  await q('delete from public.app_admins where user_id = $1', [SUPPORT]);
  assert.equal((await consulter(d1)).autorise, false);
  await db.exec('rollback');
});

console.log('Constats de la revue du 30/12/2026');
await test('compte de plateforme sans accord : n’écrit ni pièce, ni échéance, ni événement chez un client', async () => {
  await qui(SUPPORT);
  for (const [table, colonnes, valeurs] of [
    ['dossier_documents', 'file_path, file_name, kind', `'${SUPPORT}/x/faux.pdf', 'faux.pdf', 'deliverable'`],
    ['dossier_deadlines', 'title, due_date', `'fausse échéance', '2027-01-01'`],
    ['dossier_events', 'type, label', `'dossier_cloture', 'fausse clôture'`],
  ]) await refuse(q(`insert into public.${table} (dossier_id, user_id, ${colonnes}) values ($1, $2, ${valeurs})`, [d1, SUPPORT]), /row-level security/);
});
await test('accord sur un dossier : une ligne qui vise le fichier d’un autre dossier ne s’ouvre pas', async () => {
  await maitre();
  await db.exec('begin');
  const piege = (await un(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'piege.pdf', 'piece') returning id`,
    [d1, T1, `${T1}/${d1b}/secret.pdf`])).id;
  await qui(SUPPORT);
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [p1])).r.autorise, true);
  assert.equal((await un(`select public.piece_ouvrir($1, 'page') r`, [piege])).r.autorise, false);
  await db.exec('rollback');
});
await test('« modifier » sans « ajouter » : clôture et renommage tracés dans l’activité ; « consulter » seul : refus', async () => {
  const m = await compte('modifie-seulement@test.fr');
  await maitre();
  await db.exec('begin');
  const mb = (await un(`insert into public.organisation_membres (organisation_id, user_id, email, role, statut) values ($1, $2, 'modifie-seulement@test.fr', 'membre', 'actif') returning id`, [ORG, m])).id;
  const activite = () => q(`insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, 'statut', 'Dossier clôturé') returning id`, [d1, T1]);
  await qui(T1);
  await q(`select public.dossier_droits_regler($1, null, $2, '{consulter,modifier}')`, [d1, mb]);
  await qui(m);
  assert.equal((await q(`update public.dossiers set title = 'Litige Alpha' where id = $1 returning id`, [d1])).length, 1);
  assert.equal((await activite()).length, 1);
  await qui(T1);
  await q(`select public.dossier_droits_regler($1, null, $2, '{consulter}')`, [d1, mb]);
  await qui(m);
  await refuse(activite(), /row-level security/);
  await db.exec('rollback');
});
await test('collaborateur qui peut créer : pour l’organisation s’il le demande, pour lui sinon, jamais pour une autre', async () => {
  const client = await compte('client-et-membre@test.fr');
  await maitre();
  await db.exec('begin');
  await q(`insert into public.organisation_membres (organisation_id, user_id, email, role, statut, peut_creer)
    select id, $1, 'client-et-membre@test.fr', 'membre', 'actif', true from public.organisations where titulaire_id = $2`, [client, T1]);
  await qui(client);
  const creer = (id, titre) => un(`insert into public.dossiers (user_id, typology, title, status) values ($1, 'autre', $2, 'brouillon') returning id, user_id`, [id, titre]);
  assert.equal((await creer(client, 'Mon divorce')).user_id, client);
  const pourOrg = await creer(T1, 'Dossier de la société');
  assert.equal(pourOrg.user_id, T1);
  assert.equal((await q('select id from public.dossiers where id = $1', [pourOrg.id])).length, 1, 'son créateur le retrouve');
  await refuse(creer(T2, 'Intrus'), /row-level security/);
  await db.exec('rollback');
});
await test('départ d’un collaborateur : références vidées, le titulaire restaure le dossier', async () => {
  await db.exec('begin');
  const parti = await compte('parti@test.fr');
  const d = await dossier(T1, 'Dossier du départ');
  await maitre();
  await db.exec('alter table public.dossiers disable trigger user');
  await q('update public.dossiers set created_by = $1, deleted_by = $1, deleted_at = now() where id = $2', [parti, d]);
  await db.exec('alter table public.dossiers enable trigger user');
  await q('delete from auth.users where id = $1', [parti]);
  const r = await un('select created_by, deleted_by, deleted_at from public.dossiers where id = $1', [d]);
  assert.deepEqual([r.created_by, r.deleted_by], [null, null]);
  assert.ok(r.deleted_at);
  await qui(T1);
  await q('update public.dossiers set deleted_at = null where id = $1', [d]);
  assert.equal((await un('select deleted_at from public.dossiers where id = $1', [d])).deleted_at, null);
  await db.exec('rollback');
});
await test('interrupteur : une clé de service ou une ancienne migration ne le rouvre pas', async () => {
  await service();
  await q(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);
  await maitre();
  assert.equal((await un('select mode from public.ai_auto_gate where id = 1')).mode, 'ferme');
});
await test('recherche : ligatures, accents, formes françaises, dossier à la corbeille', async () => {
  const cherche = async (question) => { await qui(T1); return (await q('select document_id from public.rechercher_pieces($1)', [question])).length; };
  await service();
  await q('select public.piece_textes_enregistrer($1, $2)', [p1, JSON.stringify([{ page: 1, texte: 'La mise en œuvre du salarié licencié et résilie\u0301.' }])]);
  for (const mot of ['oeuvre', 'œuvre', 'licenciée', 'licencié', 'resilié']) assert.equal(await cherche(mot), 1, mot);
  await maitre();
  await db.exec('begin');
  await db.exec('alter table public.dossiers disable trigger user');
  await q('update public.dossiers set deleted_at = now() where id = $1', [d1]);
  assert.equal(await cherche('oeuvre'), 0);
  await db.exec('rollback');
});

console.log('Journal');
await test('intangible, vérifiable, lisible par le client seulement, sans contenu', async () => {
  await refuse(q(`update public.journal_acces set resultat = 'refuse'`), /JOURNAL_INTANGIBLE/);
  await refuse(q('delete from public.journal_acces'), /JOURNAL_INTANGIBLE/);
  await service();
  await refuse(q(`update public.journal_acces set resultat = 'refuse'`), /permission denied/);
  await refuse(q(`select public.journal_ecrire($1, 'systeme', 'faux', 'dossier', null, 'information')`, [T1]), /permission denied/);
  await qui(SUPPORT);
  assert.equal((await q('select rang from public.journal_acces')).length, 0);
  await qui(T1);
  const v = (await un('select public.journal_verifier($1) v', [T1])).v;
  assert.ok(v.intact && v.lignes > 15);
  const texte = JSON.stringify(await q('select * from public.journal_acces'));
  assert.doesNotMatch(texte, /Litige Alpha|contrat\.pdf|loyer/);
});
await test('altération par le propriétaire de la base : détectée', async () => {
  await db.exec('begin');
  await db.exec('alter table public.journal_acces disable trigger user');
  await q(`update public.journal_acces set resultat = 'accorde' where titulaire_id = $1 and rang = 3`, [T1]);
  await qui(T1);
  assert.equal((await un('select public.journal_verifier($1) v', [T1])).v.intact, false);
  await db.exec('rollback');
});

console.log('Retours arrière (ordre inverse) : toujours fermés');
await test('assistance, équipes, recherche et moteur local retirés sans rien rouvrir ni effacer', async () => {
  await maitre();
  const n = await un('select (select count(*)::int from public.journal_acces) j, (select count(*)::int from public.dossiers) d, (select count(*)::int from public.dossier_droits) r');
  for (const f of ['20261230130000_recherche_locale', '20261230120000_assistance_controlee', '20261230110000_equipes_droits_journal', '20261230100000_coupure_ia_externe']) await db.exec(lire('supabase', 'rollback', `${f}.down.sql`));
  assert.equal((await consulter(d1)).autorise, false);
  await qui(M2);
  assert.equal((await q('select id from public.dossiers')).length, 0);
  await qui(T1);
  assert.equal((await q('select id from public.dossiers')).length, 2, 'le titulaire garde ses dossiers');
  await refuse(q(`select public.accept_ai_account('x')`), /ANALYSE_FERMEE/);
  await service();
  assert.equal((await q(`select * from public.moteur_reclamer('worker-essai', 10)`)).filter((x) => ['extract', 'consolidate'].includes(x.kind)).length, 0);
  await maitre();
  const m = await un('select (select count(*)::int from public.journal_acces) j, (select count(*)::int from public.dossiers) d, (select count(*)::int from public.dossier_droits) r');
  assert.ok(m.j >= n.j && m.d === n.d && m.r === n.r);
  for (const f of MIGRATIONS.filter((f) => f >= COUPURE)) await db.exec(lire('supabase', 'migrations', f)); // réinstallation possible
});

console.log(`\n${ok} réussis, ${ko} échoués`);
process.exit(ko ? 1 : 0);
