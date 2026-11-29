// Moteur de DÉMONSTRATION — exécuteur de la file de travaux, dans le navigateur.
//
// Même déroulé que supabase/functions/ai-worker/index.ts, sur la base de démonstration et PAR LES
// MÊMES FONCTIONS SQL : ai_claim_jobs (réservation), ai_finish_job (fin de travail), ai_reading_claim
// (pièces identiques), ai_quota_allows_pages (quota de pages) ; le registre de consommation est tenu
// par les déclencheurs de la base (une ligne par lecture et par synthèse, coût 0 ici).
// Seule différence : la lecture et la synthèse sont faites par règles (lecture.ts, synthese.ts), sans
// réseau ni modèle. Les états visibles (en file, en cours, terminé, interrompu) sont ceux de la base.
import { deadlineKey, safeFileName } from '../../../supabase/functions/_shared/ai-pipeline.ts';
import { usableAnalysis, type AnalysisData, type CoverageInfo, type DeadlineRow, type EventOverride, type PieceRef } from '../../../supabase/functions/_shared/analysis-model.ts';
import { MODELE_DEMO, SCHEMA_VERSION, lirePiece, type ExtractionDemo } from './lecture.ts';
import { rendus, type Rendu } from './rendus.ts';
import { synthese, type PieceLue } from './synthese.ts';

/** Requête SQL exécutée avec les droits du service (rôle `service_role`), résultat = lignes. */
export type Sql = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;

/** Stockage des fichiers de la démonstration (chemins du bucket `documents`). */
export interface Fichiers {
  lire(chemin: string): Promise<Uint8Array | null>;
  ecrire(chemin: string, octets: Uint8Array, type: string): Promise<void>;
  supprimer(chemins: string[]): Promise<void>;
}

export interface Delais {
  /** Durée d'une lecture de pièce : le premier résultat arrive 2 à 4 s après le dépôt. */
  lectureMs: number;
  /** Durée de la synthèse et des six documents. */
  syntheseMs: number;
  /** Attente entre la dernière lecture et la synthèse (90 s en service réel). */
  avantSyntheseMs: number;
  /** Intervalle entre deux regards sur la file. */
  sondeMs: number;
}
export const DELAIS_DEMO: Delais = { lectureMs: 1500, syntheseMs: 1500, avantSyntheseMs: 1000, sondeMs: 700 };

export interface OptionsWorker {
  sql: Sql;
  fichiers: Fichiers;
  /**
   * Compte connecté (ou comptes : le sien et ceux dont il est collaborateur). Fourni : seuls LEURS travaux
   * sont traités, et rien sans connexion. Absent : toute la file.
   */
  utilisateur?: () => string | string[] | null | Promise<string | string[] | null>;
  maintenant?: () => Date;
  delais?: Partial<Delais>;
  attendre?: (ms: number) => Promise<void>;
}

type Job = { id: string; dossier_id: string; user_id: string; kind: 'extract' | 'consolidate' | 'render' | 'publish'; document_id: string | null; attempts: number; revision: number | null };
type Dossier = { id: string; user_id: string; title: string | null; typology: string | null };
type Doc = { id: string; dossier_id: string; user_id: string; file_path: string; file_name: string };
type Issue = { fin: 'ok' } | { fin: 'attente'; ms: number } | { fin: 'echec'; message: string };

const OK: Issue = { fin: 'ok' };
const BUCKET_REVUE = 'ai-review/';
const UTC = `'YYYY-MM-DD"T"HH24:MI:SS"Z"'`;
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const jour = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function sha256(octets: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(octets)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function creerWorkerDemo(o: OptionsWorker) {
  const { sql, fichiers } = o;
  const delais = { ...DELAIS_DEMO, ...o.delais };
  const maintenant = o.maintenant ?? (() => new Date());
  const attendre = o.attendre ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const moi = `demo-${crypto.randomUUID().slice(0, 8)}`;
  const un = async <T>(q: string, p?: unknown[]): Promise<T | null> => (await sql<T>(q, p))[0] ?? null;

  /* ── File : mêmes fonctions et mêmes écritures que le worker réel ───────── */

  const finir = (job: Job, ok: boolean, erreur?: string) => sql('select public.ai_finish_job($1, $2, $3)', [job.id, ok, erreur ?? null]);
  /** Rend le travail à la file sans consommer d'essai (lectures encore en cours, pièce identique en lecture). */
  const remettre = (job: Job, ms: number) =>
    sql(`update public.ai_jobs set status = 'queued', lease_until = null, locked_by = null, updated_at = now(),
                attempts = greatest(0, attempts - 1), run_after = now() + make_interval(secs => $2::double precision / 1000)
          where id = $1 and status = 'running'`, [job.id, ms]);

  /** Dossier traitable : existant, non supprimé, analyse activée, non clôturé. */
  const traitable = (dossierId: string) =>
    un<Dossier>(`select d.id, d.user_id, d.title, d.typology from public.dossiers d
                   join public.dossier_ai_settings s on s.dossier_id = d.id and s.enabled_at is not null
                  where d.id = $1 and d.deleted_at is null and not public.dossier_is_closed(d.id)`, [dossierId]);

  /* ── Lecture d'une pièce ────────────────────────────────────────────────── */

  const ecrireLecture = (doc: Doc, x: { status: 'ok' | 'unsupported'; model: string | null; pages: number | null; data: unknown; error: string | null; sha: string | null; reprise: string | null }) =>
    sql(`insert into public.ai_extractions (dossier_id, user_id, document_id, status, model, schema_version, pages, data, input_tokens, output_tokens, cost_cents, error, created_at, content_sha256, reused_from)
         values ($1, $2, $3, $4, $5, $6, $7, $8::text::jsonb, 0, 0, 0, $9, now(), $10, $11)
         on conflict (document_id) do update set dossier_id = excluded.dossier_id, status = excluded.status, model = excluded.model, schema_version = excluded.schema_version,
           pages = excluded.pages, data = excluded.data, input_tokens = 0, output_tokens = 0, cost_cents = 0, error = excluded.error, created_at = excluded.created_at,
           content_sha256 = excluded.content_sha256, reused_from = excluded.reused_from`,
      [doc.dossier_id, doc.user_id, doc.id, x.status, x.model, SCHEMA_VERSION, x.pages, x.data === null ? null : JSON.stringify(x.data), x.error, x.sha, x.reprise]);

  async function lireDocument(doc: Doc, job?: Job): Promise<Issue> {
    const nonLue = async (motif: string, data: unknown = null, pages: number | null = null): Promise<Issue> => {
      await ecrireLecture(doc, { status: 'unsupported', model: null, pages, data, error: motif, sha: null, reprise: null });
      return OK;
    };
    // Jamais un chemin hors de l'espace du titulaire de la ligne.
    if (!doc.file_path.startsWith(`${doc.user_id}/`)) return nonLue('Chemin de fichier hors de l’espace du titulaire');
    const octets = await fichiers.lire(doc.file_path);
    if (!octets) return { fin: 'echec', message: 'téléchargement : fichier introuvable' };
    const sha = await sha256(octets);
    // Réservation de l'empreinte pour CE compte : de deux pièces identiques, une seule est lue.
    const detenteur = (await un<{ h: string | null }>('select public.ai_reading_claim($1, $2, $3) as h', [doc.user_id, sha, doc.id]))?.h ?? null;
    try {
      // Pièce identique déjà lue dans ce compte : lecture reprise telle quelle, aucune page décomptée.
      const jumelle = await un<{ document_id: string; data: unknown; pages: number | null; model: string | null }>(
        `select document_id, data, pages, model from public.ai_extractions
          where user_id = $1 and content_sha256 = $2 and status = 'ok' and schema_version = $3 and document_id <> $4
          order by created_at desc limit 1`, [doc.user_id, sha, SCHEMA_VERSION, doc.id]);
      if (jumelle) {
        await ecrireLecture(doc, { status: 'ok', model: jumelle.model, pages: jumelle.pages, data: json(jumelle.data), error: null, sha, reprise: jumelle.document_id });
        return OK;
      }
      if (detenteur && detenteur !== doc.id) return { fin: 'attente', ms: 2000 };
      const lecture = await lirePiece(doc.file_name, null, octets);
      if (lecture.status !== 'ok') return nonLue(lecture.error ?? 'Pièce non lisible', lecture.data, lecture.pages);
      // Quota de l'offre, vérifié avec le nombre RÉEL de pages ; rien n'est écrit ni décompté en cas de refus.
      const quota = await un<{ ok: boolean | null }>('select public.ai_quota_allows_pages($1, $2) as ok', [doc.user_id, lecture.pages ?? 1]);
      if (quota?.ok === false) return { fin: 'echec', message: 'BUDGET: pages IA incluses dans l’offre épuisées pour ce mois — traitement suspendu, documents et résultats conservés' };
      if (job) {
        const refus = (await un<{ r: string | null }>('select public.trial_allows($1, $2) as r', [job.id, lecture.pages ?? 1]))?.r;
        if (refus) return { fin: 'echec', message: `BUDGET: essai gratuit (${refus}) — traitement suspendu, documents et résultats conservés` };
      }
      await ecrireLecture(doc, { status: 'ok', model: MODELE_DEMO, pages: lecture.pages, data: lecture.data, error: null, sha, reprise: null });
      return OK;
    } finally {
      if (detenteur === doc.id) await sql('delete from public.ai_reading_claims where user_id = $1 and content_sha256 = $2 and document_id = $3', [doc.user_id, sha, doc.id]);
    }
  }

  /* ── Synthèse, échéances, six documents, notification ───────────────────── */

  type Ligne = { id: string; file_name: string; created_at: string; status: PieceLue['status']; pages: number | null; data: unknown; error: string | null };
  const pieces = (dossierId: string) =>
    sql<Ligne>(`select d.id, d.file_name, to_char(d.created_at at time zone 'UTC', ${UTC}) as created_at, x.status, x.pages, x.data, x.error
                  from public.dossier_documents d left join public.ai_extractions x on x.document_id = d.id
                 where d.dossier_id = $1 and d.kind = 'piece' and d.deleted_at is null order by d.created_at, d.id`, [dossierId]);

  async function majEcheances(d: Dossier, a: AnalysisData): Promise<void> {
    const figees = new Set((await sql<{ ai_key: string }>('select ai_key from public.dossier_deadlines where dossier_id = $1 and ai_key is not null and user_edited', [d.id])).map((r) => r.ai_key));
    for (const e of a.deadlines) {
      if (!e.date || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
      const cle = deadlineKey(e.title, e.date);
      if (figees.has(cle)) continue; // correction humaine : jamais écrasée
      const origine = e.kind === 'mentioned' ? 'Date mentionnée dans une pièce' : e.kind === 'computed' ? 'Date calculée' : 'Hypothèse à confirmer';
      await sql(`insert into public.dossier_deadlines (dossier_id, user_id, ai_key, title, due_date, priority, description) values ($1, $2, $3, $4, $5::date, $6, $7)
                 on conflict (dossier_id, ai_key) do update set title = excluded.title, due_date = excluded.due_date, priority = excluded.priority, description = excluded.description`,
        [d.id, d.user_id, cle, e.title.slice(0, 200), e.date, e.priority, `${origine} — ${e.basis}`.slice(0, 1000)]);
    }
  }

  /** Dépôt des fichiers d'une révision : visibles (`approved`) ou en attente de relecture (`pending`). */
  async function publier(d: Dossier, fichiersRendus: Rendu[], revision: number, statut: 'approved' | 'pending'): Promise<void> {
    const prefixe = statut === 'pending' ? BUCKET_REVUE : '';
    const horodatage = maintenant().getTime();
    const chemins = fichiersRendus.map((f) => `${prefixe}${d.user_id}/${d.id}/deliverable-${horodatage}-${safeFileName(f.nom)}`);
    const ids: string[] = [];
    try {
      for (const [i, f] of fichiersRendus.entries()) await fichiers.ecrire(chemins[i], f.octets, f.type);
      for (const [i, f] of fichiersRendus.entries()) {
        const ligne = await un<{ id: string }>(
          `insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, size_bytes, kind, generated_by, ai_revision, review_status)
           values ($1, $2, $3, $4, $5, 'deliverable', 'ai', $6, $7) returning id`, [d.id, d.user_id, chemins[i], f.nom, f.octets.byteLength, revision, statut]);
        ids.push(ligne!.id);
      }
    } catch (e) {
      // Aucun fichier orphelin : ce qui n'a pas de ligne est retiré, le travail sera repris.
      await fichiers.supprimer(chemins.slice(ids.length));
      throw e;
    }
    // Les versions précédentes de même visibilité partent à la corbeille (conservées) ; un document déposé à la main n'est jamais touché.
    await sql(`update public.dossier_documents set deleted_at = now()
                where dossier_id = $1 and generated_by = 'ai' and deleted_at is null and id <> all($2::uuid[])
                  and ${statut === 'approved' ? `(review_status is null or review_status = 'approved')` : `(review_status = 'pending' and ai_revision = ${Number(revision)})`}`, [d.id, ids]);
  }

  async function rendre(d: Dossier, revision: number, analyse: AnalysisData, cov: CoverageInfo, refs: PieceRef[], statut: 'approved' | 'pending'): Promise<void> {
    const corrections = (await sql<Omit<EventOverride, 'author'> & { author_role: string }>(
      `select event_key, retained_date, label, hidden, reason, author_role, to_char(created_at at time zone 'UTC', ${UTC}) as created_at
         from public.ai_event_overrides where dossier_id = $1 order by created_at`, [d.id])).map((c) => ({ ...c, author: c.author_role === 'equipe' ? 'Équipe ClairDossier' : 'Titulaire du dossier' }));
    const echeances = await sql<DeadlineRow>('select ai_key, title, due_date::text as due_date, due_time::text as due_time, priority, done, user_edited, description from public.dossier_deadlines where dossier_id = $1', [d.id]);
    const out = await rendus(analyse, { title: d.title ?? 'Dossier', revision, generatedAt: maintenant(), coverage: cov, pieces: refs, overrides: corrections, deadlineRows: echeances });
    await publier(d, out, revision, statut);
  }

  const evenement = (d: Dossier, type: string, label: string) => sql('insert into public.dossier_events (dossier_id, user_id, type, label) values ($1, $2, $3, $4)', [d.id, d.user_id, type, label]);

  /** Notification dans l'espace, sans contenu, une seule par révision. Aucun e-mail n'est envoyé par la démonstration. */
  async function notifier(d: Dossier, revision: number): Promise<void> {
    await sql(`insert into public.client_notifications (user_id, kind, title, body, link, dedupe_key) values ($1, 'documents', 'Vos documents sont prêts', $2, $3, $4)
               on conflict (user_id, dedupe_key) do nothing`,
      [d.user_id, "De nouveaux documents sont disponibles pour l'un de vos dossiers.", `/compte/dossier/${d.id}`, `docs:${d.id}:${revision}`]);
    await sql(`insert into public.ai_notifications (dossier_id, user_id, kind, revision, status) values ($1, $2, 'client_livrables_disponibles', $3, 'not_configured')
               on conflict (dossier_id, kind, revision) do nothing`, [d.id, d.user_id, revision]);
  }

  async function consoliderDossier(d: Dossier, modeImpose?: 'auto' | 'manual'): Promise<Issue> {
    const lignes = await pieces(d.id);
    if (lignes.some((l) => l.status === null)) {
      const ouverts = await un('select 1 as x from public.ai_jobs where dossier_id = $1 and kind = \'extract\' and status in (\'queued\', \'running\') limit 1', [d.id]);
      if (ouverts) return { fin: 'attente', ms: delais.avantSyntheseMs }; // lectures encore en cours
    }
    const s = synthese(
      lignes.map((l) => ({ document_id: l.id, file_name: l.file_name, status: l.status, pages: l.pages, data: l.data === null ? null : json<ExtractionDemo>(l.data), error: l.error })),
      { title: d.title, typology: d.typology, today: jour(maintenant()), generatedAt: maintenant().toISOString() },
    );
    const revision = ((await un<{ r: number | null }>('select max(revision) as r from public.ai_analyses where dossier_id = $1', [d.id]))?.r ?? 0) + 1;
    await sql(`insert into public.ai_analyses (dossier_id, user_id, revision, model, schema_version, coverage, data, input_tokens, output_tokens, cost_cents)
               values ($1, $2, $3, $4, $5, $6::text::jsonb, $7::text::jsonb, 0, 0, 0)`, [d.id, d.user_id, revision, s.model, SCHEMA_VERSION, JSON.stringify(s.coverage), JSON.stringify(s.data)]);
    const analyse = usableAnalysis(s.data);
    if (!analyse) return OK; // aucune pièce exploitable : la ligne décrit la couverture, rien à rendre
    const mode = modeImpose ?? ((await un<{ review_mode: string }>('select review_mode from public.dossier_ai_settings where dossier_id = $1', [d.id]))?.review_mode === 'auto' ? 'auto' : 'manual');
    const refs = lignes.map((l) => ({ id: l.id, file_name: l.file_name, created_at: l.created_at }));
    if (mode === 'auto') {
      await majEcheances(d, analyse);
      await rendre(d, revision, analyse, s.coverage, refs, 'approved');
      await sql(`update public.ai_analyses set review_status = 'published', published_at = now() where dossier_id = $1 and revision = $2`, [d.id, revision]);
      await evenement(d, 'livrables_generes', `Livrables disponibles — révision ${revision}${s.coverage.complete ? '' : ' (analyse partielle)'}`);
      await notifier(d, revision);
    } else {
      // Relecture : documents rendus mais invisibles du client jusqu'à l'approbation ; aucune notification.
      await rendre(d, revision, analyse, s.coverage, refs, 'pending');
      await evenement(d, 'analyse_en_relecture', `Documents en cours de vérification par l'équipe ClairDossier — révision ${revision}`);
    }
    return OK;
  }

  /** Rendu seul, après une correction de la chronologie. */
  async function rendreDernier(d: Dossier): Promise<Issue> {
    const a = await un<{ revision: number; coverage: unknown; data: unknown; review_status: string }>('select revision, coverage, data, review_status from public.ai_analyses where dossier_id = $1 order by revision desc limit 1', [d.id]);
    const analyse = a && usableAnalysis(json(a.data));
    if (!a || !analyse || a.review_status === 'rejected') return OK;
    const refs = (await pieces(d.id)).map((l) => ({ id: l.id, file_name: l.file_name, created_at: l.created_at }));
    await rendre(d, a.revision, analyse, json<CoverageInfo>(a.coverage), refs, a.review_status === 'published' ? 'approved' : 'pending');
    await evenement(d, 'livrables_mis_a_jour', `Livrables mis à jour après correction — révision ${a.revision}`);
    return OK;
  }

  /** Publication d'une révision approuvée par l'administration. */
  async function publierRevision(job: Job): Promise<Issue> {
    const d = await un<Dossier>('select id, user_id, title, typology from public.dossiers where id = $1 and deleted_at is null', [job.dossier_id]);
    if (!d || job.revision === null) return OK;
    const a = await un<{ review_status: string; coverage: unknown; data: unknown }>('select review_status, coverage, data from public.ai_analyses where dossier_id = $1 and revision = $2', [d.id, job.revision]);
    if (!a || a.review_status !== 'approved') return OK; // rejetée ou déjà publiée entre-temps
    const attente = await sql<{ id: string; file_path: string }>(`select id, file_path from public.dossier_documents where dossier_id = $1 and ai_revision = $2 and review_status = 'pending' and deleted_at is null`, [d.id, job.revision]);
    for (const doc of attente) {
      const cible = doc.file_path.startsWith(BUCKET_REVUE) ? doc.file_path.slice(BUCKET_REVUE.length) : doc.file_path;
      if (cible !== doc.file_path) {
        const octets = await fichiers.lire(doc.file_path);
        if (!octets) throw new Error(`déplacement ${doc.file_path} : fichier introuvable`);
        await fichiers.ecrire(cible, octets, '');
        await fichiers.supprimer([doc.file_path]);
      }
      await sql(`update public.dossier_documents set file_path = $2, review_status = 'approved' where id = $1`, [doc.id, cible]);
    }
    await sql(`update public.dossier_documents set deleted_at = now()
                where dossier_id = $1 and generated_by = 'ai' and deleted_at is null and id <> all($2::uuid[])
                  and review_status <> 'pending' and review_status <> 'rejected' and (ai_revision is null or ai_revision <> $3)`, [d.id, attente.map((x) => x.id), job.revision]);
    const analyse = usableAnalysis(json(a.data));
    if (analyse) await majEcheances(d, analyse);
    await sql(`update public.ai_analyses set review_status = 'published', published_at = now() where dossier_id = $1 and revision = $2`, [d.id, job.revision]);
    await evenement(d, 'livrables_generes', `Livrables disponibles — révision ${job.revision}${json<CoverageInfo>(a.coverage)?.complete ? '' : ' (analyse partielle)'}`);
    await notifier(d, job.revision);
    return OK;
  }

  /* ── Boucle ─────────────────────────────────────────────────────────────── */

  async function executer(job: Job): Promise<Issue> {
    if (job.kind === 'publish') return publierRevision(job);
    if (job.kind === 'extract') {
      const doc = await un<Doc & { kind: string; deleted_at: unknown }>('select id, dossier_id, user_id, file_path, file_name, kind, deleted_at from public.dossier_documents where id = $1', [job.document_id]);
      if (!doc || doc.kind !== 'piece' || doc.deleted_at || !(await traitable(doc.dossier_id))) return OK;
      await attendre(delais.lectureMs);
      const issue = await lireDocument(doc, job);
      // Dernière lecture du dossier : la synthèse (temporisée à 90 s par la base) est avancée, sans changer son état.
      if (issue.fin !== 'attente') {
        await sql(`update public.ai_jobs set run_after = now() + make_interval(secs => $2::double precision / 1000), updated_at = now()
                    where dossier_id = $1 and kind = 'consolidate' and status = 'queued' and run_after > now() + make_interval(secs => $2::double precision / 1000)
                      and not exists (select 1 from public.ai_jobs x where x.dossier_id = $1 and x.kind = 'extract' and x.status in ('queued', 'running') and x.id <> $3)`,
          [doc.dossier_id, delais.avantSyntheseMs, job.id]);
      }
      return issue;
    }
    const d = await traitable(job.dossier_id);
    if (!d) return OK;
    if (job.kind === 'render') return rendreDernier(d);
    await attendre(delais.syntheseMs);
    return consoliderDossier(d);
  }

  /** Prend UN travail prêt et le mène à son terme. Renvoie false s'il n'y avait rien à faire. */
  async function passe(): Promise<boolean> {
    const comptes = o.utilisateur ? [(await o.utilisateur()) ?? []].flat() : null;
    if (comptes && !comptes.length) return false;
    if (comptes && !(await un(`select 1 as x from public.ai_jobs where user_id = any($1::uuid[]) and ((status = 'queued' and run_after <= now()) or (status = 'running' and lease_until < now())) limit 1`, [comptes]))) return false;
    const job = await un<Job>('select * from public.ai_claim_jobs($1, 1)', [moi]);
    if (!job) return false;
    if (comptes && !comptes.includes(job.user_id)) {
      await remettre(job, 30_000); // travail d'un autre compte de démonstration : il attendra sa propre visite
      return true;
    }
    try {
      const issue = await executer(job);
      if (issue.fin === 'ok') await finir(job, true);
      else if (issue.fin === 'attente') await remettre(job, issue.ms);
      else await finir(job, false, issue.message);
    } catch (e) {
      await finir(job, false, e instanceof Error ? e.message : String(e));
    }
    return true;
  }

  let enCours: Promise<number> | null = null;
  /** Traite les travaux prêts, l'un après l'autre. Un seul passage à la fois. */
  function vider(max = 200): Promise<number> {
    enCours ??= (async () => {
      let n = 0;
      while (n < max && (await passe())) n++;
      return n;
    })().finally(() => (enCours = null));
    return enCours;
  }

  /**
   * Regarde la file à intervalle court tant que la page est ouverte. Renvoie la fonction d'arrêt.
   * Au démarrage, un travail resté « en cours » d'une visite précédente est rendu à la file par
   * ai_claim_jobs (bail expiré), avec son motif réel : « traitement interrompu ».
   */
  // ponytail: un seul onglet supposé ; deux onglets ouverts peuvent reprendre le travail l'un de l'autre (résultat identique, révision en double possible).
  function demarrer(): () => void {
    let actif = true;
    void (async () => {
      await sql(`update public.ai_jobs set lease_until = now() - interval '1 second' where status = 'running' and locked_by like 'demo-%' and locked_by <> $1`, [moi]).catch(() => undefined);
      while (actif) {
        await vider().catch((e) => console.warn('Démonstration : file de travaux en erreur', e));
        await new Promise((r) => setTimeout(r, delais.sondeMs));
      }
    })();
    return () => {
      actif = false;
    };
  }

  /** Lecture et synthèse immédiates d'un dossier, hors file (jeu de dossiers fictifs). */
  async function analyserDossier(dossierId: string, mode: 'auto' | 'manual' = 'auto'): Promise<void> {
    const d = await un<Dossier>('select id, user_id, title, typology from public.dossiers where id = $1', [dossierId]);
    if (!d) throw new Error(`dossier introuvable : ${dossierId}`);
    const docs = await sql<Doc>(`select id, dossier_id, user_id, file_path, file_name from public.dossier_documents where dossier_id = $1 and kind = 'piece' and deleted_at is null order by created_at, id`, [dossierId]);
    for (const doc of docs) {
      const issue = await lireDocument(doc);
      if (issue.fin === 'echec') throw new Error(issue.message);
    }
    const issue = await consoliderDossier(d, mode);
    if (issue.fin === 'echec') throw new Error(issue.message);
  }

  return { id: moi, passe, vider, demarrer, analyserDossier };
}

export type WorkerDemo = ReturnType<typeof creerWorkerDemo>;

/* ── Branchement sur le socle de démonstration (src/demo/runtime.ts) ──────── */

/** Ce que le moteur attend du socle. Les noms de méthodes du stockage sont tolérés (lecture, écriture, suppression). */
export interface SocleDemo {
  asService: (sql: string, params?: unknown[]) => Promise<unknown>;
  demoFiles: Record<string, unknown>;
  registerDemoWorker?: (fn: () => Promise<unknown>) => unknown;
}

/** Résultat d'une requête → lignes (tableau direct ou objet `{ rows }`). */
export const adapterSql = (asService: SocleDemo['asService']): Sql => async <T>(q: string, p?: unknown[]) => {
  const r = await asService(q, p);
  return (Array.isArray(r) ? r : ((r as { rows?: unknown[] } | null)?.rows ?? [])) as T[];
};

async function octetsDe(v: unknown): Promise<Uint8Array | null> {
  if (v == null) return null;
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (typeof Blob !== 'undefined' && v instanceof Blob) return new Uint8Array(await v.arrayBuffer());
  const o = v as { bytes?: unknown; octets?: unknown; data?: unknown; error?: unknown };
  return o.error ? null : octetsDe(o.bytes ?? o.octets ?? o.data ?? null);
}

/** Stockage du socle → interface du moteur, quel que soit le nom donné aux trois opérations. */
export function adapterFichiers(depot: Record<string, unknown>): Fichiers {
  const methode = (...noms: string[]) => {
    const nom = noms.find((n) => typeof depot[n] === 'function');
    if (!nom) throw new Error(`Stockage de démonstration : aucune méthode parmi ${noms.join(', ')}`);
    return (depot[nom] as (...a: unknown[]) => unknown).bind(depot);
  };
  const lire = methode('lire', 'get', 'read', 'download');
  const ecrire = methode('ecrire', 'put', 'write', 'upload', 'set');
  const supprimer = methode('supprimer', 'remove', 'delete', 'del');
  return {
    lire: async (chemin) => octetsDe(await lire(chemin)),
    ecrire: async (chemin, octets, type) => void (await ecrire(chemin, octets, type)),
    supprimer: async (chemins) => void (await supprimer(chemins)),
  };
}

/**
 * Branche le moteur sur le socle : `brancherMoteurDemo({ asService, demoFiles, registerDemoWorker })`.
 * Si le socle expose registerDemoWorker, il décide quand appeler le moteur ; sinon, appeler `demarrer()`.
 */
export function brancherMoteurDemo(socle: SocleDemo, o: Omit<OptionsWorker, 'sql' | 'fichiers'> = {}): WorkerDemo {
  const worker = creerWorkerDemo({ ...o, sql: adapterSql(socle.asService), fichiers: adapterFichiers(socle.demoFiles) });
  socle.registerDemoWorker?.(() => worker.vider());
  return worker;
}
