// Moteur de démonstration branché sur une VRAIE base : PostgreSQL embarqué (PGlite), toutes les
// migrations rejouées, mêmes bouchons que tests/sql/migrations.pglite.mjs. Vérifie que l'exécuteur
// passe par les fonctions SQL du worker réel (réservation, fin de travail, pièces identiques, quota
// de pages, registre de consommation) et que le jeu de dossiers fictifs est produit par le moteur.
// PGlite n'est pas déclaré dans package.json : absent, ces tests sont ignorés (comme les tests SQL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { creerWorkerDemo, brancherMoteurDemo, MODELE_DEMO, MENTION_DEMO, MENTION_IMAGE, type Fichiers, type Sql } from '../src/demo/engine/index.ts';
import { seedDossiers, calendrier } from '../src/demo/seed/dossiers/index.ts';

const racine = join(import.meta.dirname, '..');
const pglite = await import('@electric-sql/pglite').catch(() => null);
const skip = pglite ? false : 'PGlite absent (npm install --no-save @electric-sql/pglite)';

type Lignes = Record<string, unknown>[];
interface Base {
  /** Requête avec les droits du service (contrat `asService` du socle). */
  sql: Sql;
  /** Requête sans restriction (préparation et vérifications du test). */
  admin: (q: string, p?: unknown[]) => Promise<Lignes>;
  fichiers: Fichiers & { contenu: Map<string, Uint8Array> };
  compte: (email: string) => Promise<string>;
}

async function base(): Promise<Base> {
  const db = new pglite!.PGlite();
  // Bouchons des schémas gérés par Supabase : repris tels quels du banc de tests SQL.
  const bouchons = /const STUBS = `([\s\S]*?)`;/.exec(readFileSync(join(racine, 'tests/sql/migrations.pglite.mjs'), 'utf8'))![1];
  await db.exec(bouchons);
  for (const e of ['prestige.seller@icloud.com', 'j.gomes@avocats-gojuris.fr']) await db.query('insert into auth.users (email, email_confirmed_at) values ($1, now())', [e]);
  const dir = join(racine, 'supabase/migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, f), 'utf8').replace(/create extension if not exists pg_net;/gi, ''));
  await db.exec(`update public.ai_auto_gate set mode = 'ouvert' where id = 1`);
  const admin = async (q: string, p?: unknown[]) => (await db.query(q, p)).rows as Lignes;
  // Une requête à la fois : le rôle du service est posé puis rendu autour de chaque appel.
  let file: Promise<unknown> = Promise.resolve();
  const sql: Sql = <T>(q: string, p?: unknown[]) => {
    const r = file.then(async () => {
      await db.exec(`set role service_role; set request.jwt.claims = '{"role":"service_role"}';`);
      try {
        return (await db.query(q, p)).rows as T[];
      } finally {
        await db.exec('reset role; reset request.jwt.claims;');
      }
    });
    file = r.catch(() => undefined);
    return r;
  };
  const contenu = new Map<string, Uint8Array>();
  const fichiers = {
    contenu,
    lire: async (c: string) => contenu.get(c) ?? null,
    ecrire: async (c: string, o: Uint8Array) => void contenu.set(c, o),
    supprimer: async (cs: string[]) => cs.forEach((c) => contenu.delete(c)),
  };
  const compte = async (email: string) => {
    const [{ id }] = await admin('insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id', [email]);
    await admin(`insert into public.subscriptions (user_id, stripe_subscription_id, plan_id, status, current_period_start, current_period_end)
                 values ($1, $2, 'essentiel', 'active', now() - interval '5 days', now() + interval '25 days')`, [id, `sub_${String(id).slice(0, 8)}`]);
    return String(id);
  };
  return { sql, admin, fichiers, compte };
}

const JOUR = new Date();
const c = calendrier(JOUR);
const nombre = async (b: Base, q: string, p?: unknown[]) => Number((await b.admin(q, p))[0].n);

test('jeu de dossiers fictifs : résultats produits par le moteur, par les écritures du worker réel', { skip }, async () => {
  const b = await base();
  const artisan = await b.compte('artisan@demo.test');
  const t0 = performance.now();
  const semes = await seedDossiers({ sql: b.sql, fichiers: b.fichiers, comptes: { artisan }, aujourdHui: JOUR });
  const duree = performance.now() - t0;
  assert.deepEqual(semes.map((d) => d.etat).sort(), ['analyse', 'analyse', 'archive', 'brouillon', 'en_cours'], 'un profil absent des comptes est ignoré');
  assert.ok(duree < 15_000, `jeu de dossiers d'un profil semé en ${Math.round(duree)} ms`);
  const chantier = semes.find((d) => d.titre.startsWith('Chantier'))!.id;

  // Lectures : six pièces lues par règles, la photo dite « non lue » sans rien inventer.
  const lectures = await b.admin(`select x.status, x.model, x.error, x.cost_cents, d.file_name from public.ai_extractions x join public.dossier_documents d on d.id = x.document_id where x.dossier_id = $1`, [chantier]);
  assert.equal(lectures.filter((l) => l.status === 'ok').length, 6);
  assert.ok(lectures.filter((l) => l.status === 'ok').every((l) => l.model === MODELE_DEMO && Number(l.cost_cents) === 0));
  const photo = lectures.find((l) => String(l.file_name).endsWith('.jpg'))!;
  assert.equal(photo.status, 'unsupported');
  assert.ok(String(photo.error).startsWith(MENTION_IMAGE));

  // Synthèse publiée, au format de ai_analyses, avec la mention de démonstration.
  const [a] = await b.admin('select revision, model, review_status, cost_cents, coverage, data from public.ai_analyses where dossier_id = $1', [chantier]);
  const data = a.data as { summary_short: string; events: unknown[]; deadlines: { date: string }[]; contradictions: unknown[]; reminder_drafts: unknown[] };
  assert.deepEqual([a.revision, a.model, a.review_status, Number(a.cost_cents)], [1, MODELE_DEMO, 'published', 0]);
  assert.ok(data.summary_short.endsWith(MENTION_DEMO));
  assert.ok(data.events.length >= 6 && data.contradictions.length === 1 && data.reminder_drafts.length >= 1);
  assert.deepEqual(a.coverage && (a.coverage as { total: number; extracted: number; unsupported: number; complete: boolean }).complete, true);

  // Échéances : une en retard, une cette semaine, une dans trente jours.
  const echeances = (await b.admin('select due_date::text as d from public.dossier_deadlines where dossier_id = $1 and ai_key is not null order by due_date', [chantier])).map((r) => r.d);
  assert.deepEqual(echeances, [c.iso(-12), c.iso(3), c.iso(30)]);

  // Six documents (treize fichiers) publiés, présents dans le stockage, sous l'espace du titulaire.
  const livrables = await b.admin(`select file_name, file_path, generated_by, ai_revision, review_status, size_bytes from public.dossier_documents where dossier_id = $1 and kind = 'deliverable' and deleted_at is null`, [chantier]);
  assert.equal(livrables.length, 13);
  for (const l of livrables) {
    assert.deepEqual([l.generated_by, l.ai_revision, l.review_status], ['ai', 1, 'approved']);
    assert.ok(String(l.file_path).startsWith(`${artisan}/${chantier}/deliverable-`));
    assert.equal(b.fichiers.contenu.get(String(l.file_path))?.byteLength, Number(l.size_bytes));
  }
  assert.equal(await nombre(b, `select count(*) as n from public.client_notifications where user_id = $1 and dedupe_key = $2`, [artisan, `docs:${chantier}:1`]), 1);
  assert.equal(await nombre(b, `select count(*) as n from public.dossier_events where dossier_id = $1 and type = 'livrables_generes'`, [chantier]), 1);

  // Registre de consommation tenu par la base : une ligne par lecture réussie et par synthèse, coût nul.
  const registre = await b.admin(`select kind, count(*)::int as n, sum(pages)::int as pages, sum(cost_cents)::float as cout from public.ai_usage_ledger where dossier_id = $1 group by kind order by kind`, [chantier]);
  assert.deepEqual(registre, [{ kind: 'lecture', n: 6, pages: 6, cout: 0 }, { kind: 'synthese', n: 1, pages: 0, cout: 0 }]);

  // Brouillon : rien d'analysé. Archivé : clos, avec ses résultats. En cours : travaux en file, aucun résultat encore.
  const id = (etat: string) => semes.find((d) => d.etat === etat)!.id;
  assert.equal(await nombre(b, 'select count(*) as n from public.ai_analyses where dossier_id = $1', [id('brouillon')]), 0);
  assert.equal((await b.admin('select status from public.dossiers where id = $1', [id('brouillon')]))[0].status, 'brouillon');
  assert.equal((await b.admin('select public.dossier_is_closed($1) as clos', [id('archive')]))[0].clos, true);
  assert.equal(await nombre(b, `select count(*) as n from public.ai_analyses where dossier_id = $1 and review_status = 'published'`, [id('archive')]), 1);
  const file = await b.admin(`select kind, status from public.ai_jobs where dossier_id = $1 order by kind`, [id('en_cours')]);
  assert.deepEqual(file, [{ kind: 'consolidate', status: 'queued' }, { kind: 'extract', status: 'queued' }, { kind: 'extract', status: 'queued' }, { kind: 'extract', status: 'queued' }]);
  assert.equal(await nombre(b, 'select count(*) as n from public.ai_extractions where dossier_id = $1', [id('en_cours')]), 0);
  assert.equal(await nombre(b, `select count(*) as n from public.ai_jobs where dossier_id = $1 and status in ('queued', 'running')`, [chantier]), 0, 'aucun travail en double pour un dossier déjà analysé');

  // Rejouable : un second passage ne crée rien.
  assert.deepEqual(await seedDossiers({ sql: b.sql, fichiers: b.fichiers, comptes: { artisan }, aujourdHui: JOUR }), []);

  /* ── File de travaux : progression réelle des états ─────────────────────── */
  const dossier = id('en_cours');
  const worker = creerWorkerDemo({ sql: b.sql, fichiers: b.fichiers, utilisateur: () => artisan, delais: { lectureMs: 0, syntheseMs: 0, avantSyntheseMs: 0 } });
  const etats = async () => (await b.admin(`select kind, status from public.ai_jobs where dossier_id = $1 order by kind, status`, [dossier])).map((j) => `${j.kind}:${j.status}`);

  assert.equal(await creerWorkerDemo({ sql: b.sql, fichiers: b.fichiers, utilisateur: () => null }).vider(), 0, 'sans compte connecté, rien n’est traité');
  assert.equal(await worker.passe(), true);
  assert.deepEqual(await etats(), ['consolidate:queued', 'extract:done', 'extract:queued', 'extract:queued'], 'première lecture terminée, les autres encore en file');
  assert.equal(await nombre(b, 'select count(*) as n from public.ai_extractions where dossier_id = $1', [dossier]), 1, 'premier résultat visible avant la synthèse');
  assert.equal(await nombre(b, 'select count(*) as n from public.ai_analyses where dossier_id = $1', [dossier]), 0);
  await worker.vider();
  assert.deepEqual(await etats(), ['consolidate:done', 'extract:done', 'extract:done', 'extract:done']);
  assert.equal(await nombre(b, `select count(*) as n from public.ai_analyses where dossier_id = $1 and review_status = 'published'`, [dossier]), 1);
  assert.equal(await nombre(b, `select count(*) as n from public.dossier_documents where dossier_id = $1 and kind = 'deliverable' and deleted_at is null`, [dossier]), 13);

  /* ── Nouveau dépôt du visiteur : pièce identique reprise, pages non décomptées, révision 2 ── */
  const pagesAvant = await nombre(b, `select coalesce(sum(pages), 0) as n from public.ai_usage_ledger where user_id = $1`, [artisan]);
  const [origine] = await b.admin(`select id, file_path, file_name from public.dossier_documents where dossier_id = $1 and kind = 'piece' and file_name like '%.pdf' order by created_at limit 1`, [dossier]);
  const copie = `${artisan}/${dossier}/copie.pdf`;
  b.fichiers.contenu.set(copie, b.fichiers.contenu.get(String(origine.file_path))!);
  await b.sql(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'Copie.pdf', 'piece')`, [dossier, artisan, copie]);
  assert.deepEqual(await etats(), ['consolidate:done', 'consolidate:queued', 'extract:done', 'extract:done', 'extract:done', 'extract:queued'], 'la base met elle-même la nouvelle pièce en file');
  await worker.vider();
  const [reprise] = await b.admin(`select x.status, x.reused_from from public.ai_extractions x join public.dossier_documents d on d.id = x.document_id where d.file_path = $1`, [copie]);
  assert.deepEqual([reprise.status, reprise.reused_from], ['ok', origine.id], 'lecture reprise de la pièce identique');
  assert.equal(await nombre(b, `select coalesce(sum(pages), 0) as n from public.ai_usage_ledger where user_id = $1`, [artisan]), pagesAvant, 'aucune page décomptée pour une pièce identique');
  assert.equal(await nombre(b, `select max(revision) as n from public.ai_analyses where dossier_id = $1`, [dossier]), 2);
  assert.equal(await nombre(b, `select count(*) as n from public.dossier_documents where dossier_id = $1 and kind = 'deliverable' and deleted_at is null`, [dossier]), 13, 'la révision précédente est partie à la corbeille');
  assert.equal(await nombre(b, `select count(*) as n from public.dossier_documents where dossier_id = $1 and kind = 'deliverable' and deleted_at is not null`, [dossier]), 13, 'et elle est conservée');

  /* ── Quota de pages de l'offre : atteint, la lecture est refusée et rien n'est écrit ── */
  const [etat] = await b.sql<{ pages_used: number; plan_id: string }>('select pages_used, plan_id from public.ai_quota_state($1)', [artisan]);
  assert.equal(Number(etat.pages_used), pagesAvant, 'le quota lit le registre : chaque page lue est décomptée');
  await b.admin('update public.plan_entitlements set ai_pages_month = $2 where plan_id = $1', [etat.plan_id, etat.pages_used]);
  const refusee = `${artisan}/${dossier}/nouvelle.txt`;
  b.fichiers.contenu.set(refusee, new TextEncoder().encode('Note fictive.\n\nRendez-vous proposé le 12/01/2027.'));
  await b.sql(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, kind) values ($1, $2, $3, 'Nouvelle.txt', 'piece')`, [dossier, artisan, refusee]);
  await worker.passe();
  const [refus] = await b.admin(`select j.status, j.last_error from public.ai_jobs j join public.dossier_documents d on d.id = j.document_id where d.file_path = $1`, [refusee]);
  assert.equal(refus.status, 'failed');
  assert.match(String(refus.last_error), /^BUDGET: pages IA incluses dans l’offre épuisées/);
  assert.equal(await nombre(b, `select count(*) as n from public.ai_extractions x join public.dossier_documents d on d.id = x.document_id where d.file_path = $1`, [refusee]), 0);
});

test('branchement sur le socle : résultats { rows }, stockage aux noms libres, relecture interrompue reprise', { skip }, async () => {
  const b = await base();
  const pme = await b.compte('pme@demo.test');
  const autre = await b.compte('cabinet@demo.test');
  const depot = { get: async (c: string) => ({ data: b.fichiers.contenu.get(c) ?? null }), put: b.fichiers.ecrire, remove: b.fichiers.supprimer };
  const socle = { asService: async (q: string, p?: unknown[]) => ({ rows: await b.sql(q, p) }), demoFiles: depot };
  const semes = await seedDossiers({ ...socle, comptes: { pme, cabinet: autre }, aujourdHui: JOUR });
  assert.equal(semes.filter((d) => d.profil === 'pme').length, 5);
  assert.equal(semes.filter((d) => d.profil === 'cabinet').length, 3);
  const dossier = semes.find((d) => d.etat === 'en_cours')!.id;

  let enregistre: (() => Promise<unknown>) | null = null;
  const worker = brancherMoteurDemo({ ...socle, registerDemoWorker: (fn) => (enregistre = fn) }, { utilisateur: () => pme, delais: { lectureMs: 0, syntheseMs: 0, avantSyntheseMs: 0 } });
  assert.ok(enregistre, 'le moteur se déclare auprès du socle');

  // Visite interrompue pendant une lecture : le travail reste « en cours », puis le bail expire.
  await b.sql(`select * from public.ai_claim_jobs('demo-ancien', 1)`);
  await b.admin(`update public.ai_jobs set lease_until = now() - interval '1 second' where status = 'running'`);
  await worker.passe();
  const [repris] = await b.admin(`select status, attempts, last_error from public.ai_jobs where dossier_id = $1 and attempts = 2`, [dossier]);
  assert.equal(repris.status, 'done', 'travail interrompu repris et terminé');
  await (enregistre as unknown as () => Promise<unknown>)();
  assert.equal(Number((await b.admin(`select count(*) as n from public.ai_jobs where dossier_id = $1 and status = 'done'`, [dossier]))[0].n), 4);
  const [a] = await b.admin(`select data from public.ai_analyses where dossier_id = $1 and review_status = 'published'`, [dossier]);
  assert.ok((a.data as { summary_short: string }).summary_short.includes('Réponse attendue avant le'));
});
