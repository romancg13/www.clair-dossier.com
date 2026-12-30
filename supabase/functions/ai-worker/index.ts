// Edge Function: ai-worker — moteur documentaire (migrations 20261023120000 et 20261230100000).
//
// Vide la file `ai_jobs`, un travail à la fois, tant que le budget de temps de l'invocation le permet. Invoquée en
// boucle (pg_cron hébergé, conteneur « ordonnanceur » sur site) ; n'accepte AUCUNE entrée utilisateur : le corps de la
// requête est ignoré, seul l'état en base compte. Le nombre de travaux en cours est borné en base (moteur_reclamer).
//
//   extract      : une pièce → texte des pages (service de lecture local pour PDF, scans et images ; extracteurs
//                  internes pour DOCX/XLSX/CSV/courriels) → piece_textes (recherche) → extraction structurée par le
//                  moteur LOCAL, chaque citation comparée au texte réel de la page → ai_extractions.
//   consolidate  : chronologie DÉTERMINISTE (aucune date inventée) + synthèse par le moteur LOCAL sur un corpus compact
//                  (jamais les pièces brutes) → ai_analyses (révision N) → rendu → notification.
//   render       : rendu seul (après une correction humaine), sans modèle.
//   publish      : publication d'une révision APPROUVÉE (migration 20261102120000) : fichiers déplacés hors du
//                  préfixe ai-review/, statuts basculés, notification.
//   rendu        : échéances synchronisées sans écraser les corrections humaines, six livrables PDF/DOCX/XLSX/CSV/ICS.
//                  Mode de relecture du dossier : 'manual' = livrables en attente, invisibles du client jusqu'à
//                  approbation ; 'auto' = publiés immédiatement (versions précédentes à la corbeille).
//
// AUCUN service d'IA externe : ni SDK, ni clé, ni repli. extract et consolidate n'existent que dans une installation sur
// site dotée d'un moteur ; sinon le travail attend (« Analyse locale indisponible ») et le reste continue. Le worker ne
// joint que Supabase, le moteur et la lecture de scans (adresses internes vérifiées au démarrage) ; seule exception,
// hors installation sur site : l'e-mail de fin de traitement (Resend), sans contenu de dossier.
//
// Contenu des pièces = DONNÉE non fiable (aucun outil exposé au modèle, sortie à schéma strict revalidée, références
// vérifiées ici). Pause, clôture ou suppression pendant un calcul : le travail s'arrête sans rien enregistrer.
//
// Configuration serveur (jamais côté client) :
//   INSTALLATION=sur_site            — installation chez le client : analyse locale permise, aucun appel externe
//   MOTEUR_LOCAL_URL / _MODELE / _CONTEXTE — moteur local (hôte interne), libellé affiché, jetons par requête
//   OCR_URL                          — lecture des PDF, scans et images (hôte interne)
//   AI_ENGINE_PAUSED                 — « 1 » : arrêt d'urgence serveur (rien n'est réclamé)
//   RESEND_API_KEY                   — e-mail client (facultatif ; ignorée sur site)
//   AI_WORKER_TOKEN                  — OBLIGATOIRE : l'en-tête x-worker-token est exigé
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY — sur site, SUPABASE_URL est la façade interne
// Dépendances épinglées (deno.json + deno.lock).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkEvidence, coverage, safeFileName, type Evidence } from '../_shared/ai-pipeline.ts';
import { buildChronology, buildDeliverables, type AnalysisData, type AnalysisDeadline, type CoverageInfo, type DeadlineRow, type EventOverride, type OutFile, type PieceRef } from '../_shared/deliverables.ts';
import { aiDeadlineRows, carryAliases, deadlinesFromExtractions, mergeDeadlines, planDeadlineRows, projectDeadlineRows, type ExistingDeadline } from '../_shared/echeances.ts';
import { preparePiece, type PreparedPiece } from '../_shared/engine/reading.ts';
import { findDates } from '../_shared/engine/text-rules.ts';
import { isRealDay } from '../_shared/delais.ts';
import { urlInterne } from '../_shared/inference/hote.ts';
import { lirePiece, signalements, tranches, type LectureVerifiee } from '../_shared/inference/lecture.ts';
import { ErreurMoteur, fetchInterne, generer, lirePages, moteurDepuis, moteurPret, ocrPret, type Appeler } from '../_shared/inference/moteur.ts';
import { SCHEMA_VERSION, type Citation, type Extraction } from '../_shared/inference/schemas.ts';
import { compact, controler, synthetiser, SYNTHESE_SYSTEME, SYNTHESE_VERSION } from '../_shared/inference/synthese.ts';

const env = (nom: string): string | undefined => Deno.env.get(nom) || undefined;
const SUR_SITE = env('INSTALLATION') === 'sur_site';
const SUPABASE_URL = env('SUPABASE_URL') ?? '';
const SERVICE_ROLE = env('SUPABASE_SERVICE_ROLE_KEY') ?? '';
// Adresses contrôlées au démarrage : une adresse hors du réseau du client arrête la fonction ici, avant tout travail.
if (SUR_SITE) urlInterne(SUPABASE_URL);
const MOTEUR_CONFIGURE = moteurDepuis(env);
const OCR_CONFIGURE = env('OCR_URL') ? urlInterne(env('OCR_URL')) : null;
/** L'analyse n'existe que chez le client ; ailleurs la base la refuse aussi (coupure_ai_resultats). */
const MOTEUR = SUR_SITE ? MOTEUR_CONFIGURE : null;
const OCR = SUR_SITE ? OCR_CONFIGURE : null;
const PAUSED = env('AI_ENGINE_PAUSED') === '1';
// Sur site, aucun e-mail ne passe par un service externe, même si une clé est restée dans la configuration.
const RESEND_API_KEY = SUR_SITE ? '' : env('RESEND_API_KEY') ?? '';
const RESEND = 'https://api.resend.com';
const FROM = 'ClairDossier <noreply@clair-dossier.com>';
/** Seul `fetch` du worker : toute autre origine est refusée, redirections comprises. */
const appel = fetchInterne([SUPABASE_URL ? new URL(SUPABASE_URL).origin : '', MOTEUR?.url.origin ?? '', OCR?.origin ?? '', RESEND_API_KEY ? RESEND : ''].filter(Boolean), (...a) => fetch(...a));
// Jeton partagé OBLIGATOIRE : chaque appel le présente dans l'en-tête x-worker-token. Sans lui le worker refuse tout :
// la clé anon publique ne suffit jamais à déclencher un traitement.
const WORKER_TOKEN = env('AI_WORKER_TOKEN') ?? '';
const SITE = 'https://www.clair-dossier.com';
const BUCKET = 'documents';
const MAX_FILE_BYTES = 30 * 1024 * 1024;
// Plus aucun travail réclamé au-delà ; le travail en cours va à son terme (bail prolongé par moteur_battre).
const TIME_BUDGET_MS = 60_000;
/** Bail de 8 min en base : prolongé chaque minute pendant un calcul, qui s'arrête si l'analyse est mise en pause. */
const BATTEMENT_MS = 60_000;
// Premier résultat plus tôt : sans analyse encore, une synthèse partielle part dès ce nombre de pièces lues.
const EARLY_SYNTHESIS_MIN_PIECES = 20;
/** Affiché tel quel quand le moteur manque : jamais de repli vers un autre service. */
const INDISPONIBLE = 'Analyse locale indisponible';
/** Le service répondait et s'est arrêté pendant l'appel : à la deuxième fois, la tentative compte (une pièce peut en être la cause). */
const INTERROMPU = `${INDISPONIBLE} : arrêt pendant ce travail`;
/** Refus de la lecture de scans : le conseil dépend de la cause (un fichier trop long redéposé tel quel échouerait encore). */
const REFUS_LECTURE = {
  413: 'Trop de pages : merci de scinder la pièce (2 000 pages, dont 300 scannées au plus).',
  415: 'Format non pris en charge : merci de déposer un PDF, un JPEG ou un PNG.',
} as const;
/** Date du jour, dans le CONTENU des requêtes (jamais le prompt système ni une empreinte) : échéance passée ou à venir. */
// Jour de Paris, comme les rendus (rendus/view.ts parisDay) : jamais un décalage d'un jour la nuit.
const dateDuJour = () => `Date du jour : ${new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date())}.`;

const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false }, global: { fetch: appel } });

/* ── Utilitaires ─────────────────────────────────────────────────────────── */

type Job = { id: string; dossier_id: string; user_id: string; kind: 'extract' | 'consolidate' | 'render' | 'publish'; document_id: string | null; attempts: number; revision: number | null; locked_by: string | null; last_error: string | null };
type ReviewMode = 'manual' | 'auto';
/** Préfixe de stockage des livrables en attente : hors des dossiers du titulaire (policies « premier dossier = uid »). */
const REVIEW_PREFIX = 'ai-review/';

/**
 * Mode de relecture du dossier ; 'manual' en cas de doute. Sur site, un dossier sans réglage est en 'auto' : il n'y a
 * pas d'équipe ClairDossier pour approuver, la vérification est celle de la personne (« à vérifier »).
 */
async function reviewMode(dossierId: string): Promise<ReviewMode> {
  const { data, error } = await db.from('dossier_ai_settings').select('review_mode').eq('dossier_id', dossierId).maybeSingle();
  if (error) return 'manual';
  if (!data) return SUR_SITE ? 'auto' : 'manual';
  return (data as { review_mode?: string }).review_mode === 'auto' ? 'auto' : 'manual';
}

/* ── Protocole de la file (moteur_*) ─────────────────────────────────────── */

type Issue = 'fait' | 'erreur' | 'definitif' | 'moteur';
/** Pause, clôture ou reprise par un autre worker : la base a déjà remis le travail en file, rien ne doit être écrit. */
class ArretDemande extends Error {}

async function terminer(job: Job, issue: Issue, detail?: string): Promise<void> {
  await db.rpc('moteur_terminer', { p_job: job.id, p_worker: job.locked_by, p_issue: issue, p_detail: detail?.slice(0, 500) ?? null });
}

/** Fin d'un travail. Refus « BUDGET: » (pages de l'offre, essai) : définitif, repris par la base au renouvellement. */
async function finish(job: Job, ok: boolean, error?: string): Promise<void> {
  await terminer(job, ok ? 'fait' : error?.startsWith('BUDGET:') ? 'definitif' : 'erreur', error);
}

/** Rend le travail à la file pour une minute, sans perdre de tentative (lectures encore ouvertes, moteur absent). */
async function requeue(job: Job, motif?: string): Promise<void> {
  // Une panne déjà survenue pendant ce travail n'est pas oubliée en attendant que le service reparte.
  if (job.last_error === INTERROMPU) motif = INTERROMPU;
  await terminer(job, 'moteur', motif);
}

/** À appeler avant chaque appel au modèle et avant chaque enregistrement : prolonge le bail, ou arrête le travail. */
async function tenir(job: Job): Promise<void> {
  const { data, error } = await db.rpc('moteur_battre', { p_job: job.id, p_worker: job.locked_by });
  if (error) throw new Error(`bail illisible (${error.code})`);
  if (data !== true) throw new ArretDemande();
}

/** Dossier devenu non traitable depuis la prise du travail : en pause, la base le remet en file (jamais clos « fait »). */
async function sansObjet(job: Job): Promise<void> {
  await tenir(job);
  await finish(job, true);
}

/** Exécute un calcul long en gardant le bail ; une pause demandée entre-temps coupe le calcul dans la minute. */
async function pendant<T>(job: Job, calcul: (signal: AbortSignal) => Promise<T>): Promise<T> {
  await tenir(job);
  const arret = new AbortController();
  const battement = setInterval(() => {
    // Base injoignable un instant : battement suivant ; le bail couvre plusieurs battements manqués.
    void Promise.all([tenir(job), signaler()]).catch((e) => { if (e instanceof ArretDemande) arret.abort(); });
  }, BATTEMENT_MS);
  try {
    return await calcul(arret.signal);
  } catch (e) {
    throw arret.signal.aborted ? new ArretDemande() : e;
  } finally {
    clearInterval(battement);
  }
}

type Etat = { moteur: 'absent' | 'pret' | 'sature' | 'indisponible'; ocr: boolean };

/** État réel, constaté en interrogeant le moteur et la lecture de scans, puis signalé à la base (affiché au client). */
async function signaler(sature = false): Promise<Etat> {
  const [pret, ocr] = await Promise.all([MOTEUR ? moteurPret(MOTEUR, appel) : false, OCR ? ocrPret(OCR, appel) : false]);
  const etat: Etat = { moteur: !MOTEUR ? 'absent' : sature ? 'sature' : pret ? 'pret' : 'indisponible', ocr };
  if (SUR_SITE) await db.rpc('moteur_signaler', { p_etat: etat.moteur, p_modele: MOTEUR?.modele ?? null, p_ocr: ocr });
  return etat;
}

/** Appels au modèle d'un travail, avec le décompte des jetons (coût toujours nul : le calcul est chez le client). */
function appelsDe(job: Job): { appeler: Appeler; jetons: () => { input_tokens: number; output_tokens: number } } {
  let [entree, sortie] = [0, 0];
  return {
    appeler: async (d) => {
      const s = await pendant(job, (signal) => generer(MOTEUR!, appel, d, signal));
      entree += s.entree;
      sortie += s.sortie;
      return s;
    },
    jetons: () => ({ input_tokens: entree, output_tokens: sortie }),
  };
}

/**
 * Essai prospect (migration 20261125) : motif de refus, ou null si le travail est
 * permis — ce qui est TOUJOURS le cas d'un dossier hors essai (abonnés : inchangé).
 * Fonction absente (migration non appliquée) = aucun essai n'existe : non concerné.
 * Toute autre erreur de lecture : nouvelle tentative, jamais d'appel au modèle à l'aveugle.
 */
async function trialRefusal(job: Job, pages: number | null): Promise<string | null> {
  const r = await db.rpc('trial_allows', { p_job: job.id, p_pages: pages });
  if (r.error) return r.error.code === 'PGRST202' ? null : 'ILLISIBLE';
  return typeof r.data === 'string' && r.data ? r.data : null;
}

/** Applique le refus d'essai : true = travail clos, l'appelant s'arrête. */
async function stoppedByTrial(job: Job, pages: number | null): Promise<boolean> {
  const reason = await trialRefusal(job, pages);
  if (!reason) return false;
  await finish(job, false, reason === 'ILLISIBLE'
    ? 'essai : contrôle illisible — nouvelle tentative'
    : `BUDGET: essai gratuit (${reason}) — traitement suspendu, documents et résultats conservés`);
  return true;
}

/** Dossier traitable : existant, non supprimé, non clôturé ; pour une lecture ou une synthèse, analyse locale active. */
async function processable(dossierId: string, analyse: boolean): Promise<{ id: string; user_id: string; title: string | null; typology: string | null } | null> {
  const [{ data: d, error }, { data: active, error: activeError }, { data: closed, error: closedError }] = await Promise.all([
    db.from('dossiers').select('id,user_id,title,typology,deleted_at').eq('id', dossierId).maybeSingle(),
    analyse ? db.rpc('analyse_locale_active', { p_dossier: dossierId }) : { data: true, error: null },
    db.rpc('dossier_is_closed', { p_dossier: dossierId }),
  ]);
  const illisible = error ?? activeError ?? closedError;
  if (illisible) throw new Error(`dossier illisible (${illisible.code})`);
  if (!d || d.deleted_at) return null;
  if (active !== true) return null;
  return closed === true ? null : d;
}

/* ── Lecture d'une pièce ────────────────────────────────────────────────── */

/** Empreinte SHA-256 (hexadécimale) du contenu d'une pièce. */
async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Postgres refuse le caractère nul ; un extracteur peut en laisser. */
const propre = (t: string): string => t.replaceAll('\u0000', '');
/** Confiance moyenne de reconnaissance sous laquelle une page est signalée à relire. */
const CONFIANCE_FAIBLE = 60;

/** Texte réel de la pièce, page par page si elle en a. Rien n'est envoyé hors de l'installation. */
async function documentContent(bytes: Uint8Array, fileName: string, mime: string | null, job: Job): Promise<{ piece: PreparedPiece; notes: string[] } | { unsupported: string }> {
  const lu = await preparePiece(bytes, fileName, mime);
  if (!lu.ok) return { unsupported: lu.reason };
  if (!lu.piece.needsVision) return { piece: { ...lu.piece, text: propre(lu.piece.text ?? '') }, notes: [] };
  if (!OCR) throw new ErreurMoteur('ocr', null);
  const pages = await pendant(job, (signal) => lirePages(OCR, appel, bytes, lu.piece.mime, signal));
  if (typeof pages === 'number') return { unsupported: REFUS_LECTURE[pages] };
  if (!pages) return { unsupported: 'Pièce illisible ou protégée : merci de la redéposer.' };
  const nombre = Math.max(lu.piece.pages ?? 1, ...pages.map((p) => p.page));
  const textes = new Map(pages.map((p) => [p.page, propre(p.texte)]));
  const pageTexts = Array.from({ length: nombre }, (_, i) => textes.get(i + 1) ?? '');
  const vides = pageTexts.flatMap((t, i) => (t.trim() ? [] : [i + 1]));
  if (vides.length === nombre) return { unsupported: 'Aucun texte lisible dans cette pièce.' };
  const faibles = pages.filter((p) => p.confiance !== null && p.confiance < CONFIANCE_FAIBLE && p.texte.trim()).map((p) => p.page);
  return {
    piece: { ...lu.piece, pages: nombre, pageTexts, needsVision: false },
    notes: [...(vides.length ? [`Page(s) sans texte lisible : ${vides.join(', ')}`] : []), ...(faibles.length ? [`Page(s) difficiles à lire, à vérifier : ${faibles.join(', ')}`] : [])],
  };
}

async function runExtract(job: Job): Promise<void> {
  const { data: doc, error: docError } = await db.from('dossier_documents').select('id,dossier_id,user_id,file_path,file_name,size_bytes,kind,deleted_at').eq('id', job.document_id!).maybeSingle();
  if (docError) throw new Error(`pièce illisible en base (${docError.code})`);
  if (!doc || doc.kind !== 'piece' || doc.deleted_at) return finish(job, true);
  if (!(await processable(doc.dossier_id, true))) return sansObjet(job);
  const unsupported = async (reason: string) => {
    await tenir(job);
    const { error } = await db.from('ai_extractions').upsert({ dossier_id: doc.dossier_id, user_id: doc.user_id, document_id: doc.id, status: 'unsupported', error: reason, data: null, schema_version: SCHEMA_VERSION, cost_cents: 0, lieu_traitement: 'local', created_at: new Date().toISOString() }, { onConflict: 'document_id' });
    if (error) throw new Error(`enregistrement lecture : ${error.code}`);
    await finish(job, true);
  };
  if ((doc.size_bytes ?? 0) > MAX_FILE_BYTES) return unsupported('Fichier trop volumineux (> 30 Mo)');
  // Défense en profondeur : le worker lit hors RLS Storage, il ne suit donc
  // jamais un chemin situé hors de l'espace du titulaire de la ligne.
  if (!doc.file_path.startsWith(`${doc.user_id}/`)) return unsupported('Chemin de fichier hors de l’espace du titulaire');
  // Quota déjà épuisé (vrai quel que soit le nombre de pages) : pause AVANT téléchargement, empreinte et conversion.
  const q1 = await db.rpc('ai_quota_allows_pages', { p_user: doc.user_id, p_pages: 1 });
  if (q1.data === false) return finish(job, false, 'BUDGET: pages IA incluses dans l’offre épuisées pour ce mois — traitement suspendu, documents et résultats conservés');
  const dl = await db.storage.from(BUCKET).download(doc.file_path);
  if (dl.error || !dl.data) return finish(job, false, `téléchargement : ${dl.error?.message ?? 'vide'}`);
  // size_bytes est déclarée par le client : la limite s'applique à la taille RÉELLE du fichier
  // stocké, avant toute lecture en mémoire ou conversion.
  if (dl.data.size > MAX_FILE_BYTES) return unsupported('Fichier trop volumineux (> 30 Mo)');
  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  // Pièce identique déjà lue dans CE DOSSIER (même contenu, octet pour octet) : sa lecture est reprise telle quelle,
  // aucune page décomptée. Jamais de rapprochement entre dossiers : leurs droits d'accès diffèrent.
  const sha = await sha256Hex(bytes);
  const twin = await db.from('ai_extractions').select('document_id,data,pages,model')
    .eq('dossier_id', doc.dossier_id).eq('lieu_traitement', 'local').eq('content_sha256', sha).eq('status', 'ok').eq('schema_version', SCHEMA_VERSION)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  // reused_from remis à vide : une pièce d'abord reprise d'une jumelle puis réellement relue est une vraie lecture.
  const fingerprint = twin.error ? {} : { content_sha256: sha, reused_from: null };
  const source = twin.data as { document_id: string; data: unknown; pages: number | null; model: string | null } | null;
  // Pièce déjà lue elle-même (même contenu, même schéma : bail expiré, relance) : ni relue ni recomptée.
  if (source?.document_id === doc.id) return finish(job, true);
  const prepared = await documentContent(bytes, doc.file_name, dl.data.type || null, job);
  if ('unsupported' in prepared) return unsupported(prepared.unsupported);
  const { piece } = prepared;
  // Texte des pages pour la recherche : écrit avant la lecture, une pièce lue est donc toujours cherchable.
  // Pièce sans pages (Word, tableur, courriel) : `page` est alors un numéro de tranche, jamais une page à citer.
  await tenir(job);
  const textes = await db.rpc('piece_textes_enregistrer', { p_document: doc.id, p_pages: (piece.pageTexts ?? tranches(piece.text ?? '')).map((texte, i) => ({ page: i + 1, texte })) });
  if (textes.error) throw new Error(`texte des pages : ${textes.error.code}`);
  if (source) {
    const reuse = await db.from('ai_extractions').upsert({
      dossier_id: doc.dossier_id, user_id: doc.user_id, document_id: doc.id, status: 'ok', model: source.model,
      schema_version: SCHEMA_VERSION, pages: source.pages, data: source.data, input_tokens: 0, output_tokens: 0, cost_cents: 0, lieu_traitement: 'local',
      error: null, created_at: new Date().toISOString(), content_sha256: sha, reused_from: source.document_id,
    }, { onConflict: 'document_id' });
    if (!reuse.error) return finish(job, true);
  }
  // Quota de l'offre (pages du mois — migration 20261118, configuration serveur unique) : vérifié avec le nombre RÉEL de
  // pages avant tout appel au modèle ; rien n'est consommé en cas de refus. Préfixe BUDGET: = état « pause ».
  const quota = await db.rpc('ai_quota_allows_pages', { p_user: doc.user_id, p_pages: piece.pages ?? 1 });
  if (quota.error) return finish(job, false, 'BUDGET: quota de l’offre illisible (migration 20261118 manquante ?) — pause par prudence');
  if (quota.data === false) return finish(job, false, 'BUDGET: pages IA incluses dans l’offre épuisées pour ce mois — traitement suspendu, documents et résultats conservés');
  if (await stoppedByTrial(job, piece.pages ?? 1)) return;
  const { appeler, jetons } = appelsDe(job);
  const { donnees } = await lirePiece(piece, { nom: doc.file_name, dateDuJour: dateDuJour(), contexte: MOTEUR!.contexte, appeler, notes: prepared.notes, balise: crypto.randomUUID() });
  await tenir(job);
  const { error } = await db.from('ai_extractions').upsert({
    dossier_id: doc.dossier_id, user_id: doc.user_id, document_id: doc.id, status: 'ok', model: MOTEUR!.modele,
    schema_version: SCHEMA_VERSION, pages: piece.pages, data: donnees, ...jetons(), cost_cents: 0, lieu_traitement: 'local',
    error: null, created_at: new Date().toISOString(),
    ...fingerprint,
  }, { onConflict: 'document_id' });
  if (error) throw new Error(`enregistrement lecture : ${error.code}`);
  await finish(job, true);
}

/* ── Consolidation ──────────────────────────────────────────────────────── */

/** Lecture enregistrée ; `verification` est incomplète ou absente des lectures anciennes. */
type Lecture = Extraction & { verification?: Partial<LectureVerifiee['donnees']['verification']> };
type ExtractionRow = { document_id: string; status: string; pages: number | null; content_sha256?: string | null; data: Lecture | null };

/** Version de la chaîne d'échéances inscrite dans la couverture : une révision plus ancienne est mise à niveau sans appel au modèle. */
const ECHEANCES_VERSION = 'pieces-1';

/**
 * Lecture locale : l'extrait doit être dans la pièce ET contenir la date. Lecture antérieure (citation sans statut) :
 * règle d'origine, une référence valable suffit.
 */
const prouve = (e: Pick<Citation, 'quote' | 'status'>, date: string | null): boolean => e.status === undefined || (e.status === 'found' && (!date || findDates(e.quote).some((h) => h.iso === date)));
const DOUTE = ' — date ou extrait non retrouvé tel quel dans la pièce : à vérifier';

/** Échéances écrites dans les pièces, références vérifiées comme celles de la synthèse. */
function pieceDeadlines(usable: PieceRef[], byDoc: Map<string, ExtractionRow>, names: Map<string, string>): AnalysisDeadline[] {
  const known = new Set(usable.map((p) => p.id));
  const pages = new Map(usable.map((p) => [p.id, byDoc.get(p.id)?.pages ?? null]));
  const statuts = new Map(usable.flatMap((p) => (byDoc.get(p.id)?.data?.dates ?? []).flatMap((d) => d.evidence.map((e) => [`${p.id}|${e.page}|${e.quote}`, e.status] as const))));
  return deadlinesFromExtractions(usable.map((p) => ({ document_id: p.id, sha: byDoc.get(p.id)!.content_sha256, data: byDoc.get(p.id)!.data })), names).map((d) => {
    const evidence = d.evidence.filter((e) => checkEvidence([e], known, pages).ok).map((e) => ({ ...e, status: statuts.get(`${e.document_id}|${e.page}|${e.quote}`) }));
    // Non prouvée : la ligne reste, « à confirmer ».
    const prouvee = evidence.some((e) => prouve(e, d.date));
    const douteuse = !prouvee && evidence.length > 0;
    return { ...d, evidence, unverified: !prouvee, ...(douteuse ? { kind: 'hypothesis' as const, basis: `${d.basis}${DOUTE}` } : {}) };
  });
}

/**
 * Même règle pour une date « mentionnée » reprise par la synthèse seule : si aucun extrait retrouvé ne la contient, elle
 * reste une ligne du calendrier (une vraie audience peut être écrite sans son année), mais « à confirmer ». La nature
 * posée ici est ce qui garde la ligne (isCalendarDeadline).
 */
function confirmerDates(deadlines: AnalysisDeadline[], byDoc: Map<string, ExtractionRow>): AnalysisDeadline[] {
  return deadlines.map((d) => {
    if (d.kind !== 'mentioned' || d.nature || !d.date || !isRealDay(d.date)) return d;
    const lues = d.evidence.flatMap((e) => (byDoc.get(e.document_id)?.data?.dates ?? []).filter((x) => x.date === d.date));
    if ([...(d.evidence as Citation[]), ...lues.flatMap((x) => x.evidence)].some((e) => prouve(e, d.date))) return d;
    return { ...d, kind: 'hypothesis' as const, nature: lues.find((x) => x.nature)?.nature ?? 'autre', unverified: true, basis: `${d.basis}${DOUTE}` };
  });
}

/** « pièce|date » de toutes les dates relevées : une date que le modèle dit écrite doit s'y trouver. */
function writtenDates(usable: PieceRef[], byDoc: Map<string, ExtractionRow>): Set<string> {
  return new Set(usable.flatMap((p) => (byDoc.get(p.id)?.data?.dates ?? []).map((d) => `${p.id}|${d.date}`)));
}

/**
 * Révision antérieure à la chaîne d'échéances (cd47944), publiée ou rendue en relecture : échéances refaites à partir des
 * lectures déjà faites, comme la mise à niveau de runConsolidate, sans appel au modèle (aucune date du modèle non lue ni
 * recalculée ne devient une ligne). Lecture en échec : erreur, jamais une liste vide qui purgerait les lignes.
 */
async function chainDeadlines(dossierId: string, cov: { echeances?: string } | null, data: AnalysisData): Promise<AnalysisData> {
  if (cov?.echeances === ECHEANCES_VERSION || !data?.deadlines) return data;
  const [{ data: pieces, error: pError }, { data: readings, error: xError }] = await Promise.all([
    db.from('dossier_documents').select('id,file_name,created_at').eq('dossier_id', dossierId).eq('kind', 'piece').is('deleted_at', null).order('created_at'),
    db.from('ai_extractions').select('document_id,status,pages,content_sha256,data').eq('dossier_id', dossierId).eq('status', 'ok'),
  ]);
  if (pError || xError) throw new Error(`échéances : lectures illisibles (${(pError ?? xError)!.code})`);
  const live = (pieces ?? []) as PieceRef[];
  const byDoc = new Map(((readings ?? []) as ExtractionRow[]).map((e): [string, ExtractionRow] => [e.document_id, e]));
  const usable = live.filter((p) => byDoc.get(p.id)?.data);
  const names = new Map(live.map((p) => [p.id, p.file_name]));
  const proposed = data.model_deadlines ?? data.deadlines;
  return { ...data, model_deadlines: proposed, deadlines: confirmerDates(mergeDeadlines(proposed, pieceDeadlines(usable, byDoc, names), writtenDates(usable, byDoc)), byDoc) };
}

async function loadPieces(dossierId: string): Promise<PieceRef[]> {
  const { data, error } = await db.from('dossier_documents').select('id,file_name,created_at').eq('dossier_id', dossierId).eq('kind', 'piece').is('deleted_at', null).order('created_at');
  // En échec : erreur (travail rejoué), jamais une liste vide lue comme « aucune pièce ».
  if (error) throw new Error(`pièces illisibles (${error.code})`);
  return (data ?? []) as PieceRef[];
}

async function runConsolidate(job: Job): Promise<void> {
  const dossier = await processable(job.dossier_id, true);
  if (!dossier) return sansObjet(job);
  if (await stoppedByTrial(job, null)) return;

  // Lectures ouvertes comptées AVANT tout chargement : un passage d'attente ne relit aucune lecture.
  const [open, { data: latest, error: latestError }] = await Promise.all([
    openReadings(dossier.id),
    db.from('ai_analyses').select('revision,review_status,coverage,lieu_traitement').eq('dossier_id', dossier.id).order('revision', { ascending: false }).limit(1).maybeSingle(),
  ]);
  // Lecture en échec : erreur avant tout calcul (travail rejoué), jamais une révision vide ni un numéro réutilisé.
  if (latestError) throw new Error(`synthèse : révision précédente illisible (${latestError.code})`);
  if (open > 0 && latest) return requeue(job); // une analyse existe : on attend la fin des lectures
  const revision = ((latest?.revision as number | undefined) ?? 0) + 1;
  const live = await loadPieces(dossier.id);
  const { data: states, error: statesError } = await db.from('ai_extractions').select('document_id,status,pages,content_sha256').eq('dossier_id', dossier.id);
  if (statesError) throw new Error(`synthèse : états des lectures illisibles (${statesError.code})`);
  const stateOf = new Map(((states ?? []) as Omit<ExtractionRow, 'data'>[]).map((e) => [e.document_id, e]));
  const lectures = coverage(live.map((p) => (stateOf.get(p.id)?.status as 'ok' | 'unsupported' | 'error' | undefined) ?? null));
  const ready = live.filter((p) => stateOf.get(p.id)?.status === 'ok');
  // Aucune analyse encore : première analyse PARTIELLE dès EARLY_SYNTHESIS_MIN_PIECES pièces lues, sinon on attend.
  // Dossier d'essai : jamais d'anticipation (la première analyse livrée clôt l'essai, la synthèse finale serait refusée).
  if (open > 0 && (ready.length < EARLY_SYNTHESIS_MIN_PIECES || await trialDossier(dossier.id))) return requeue(job);
  // Fin réussie : travail clos, puis nouvelle consolidation si les pièces ont bougé ou si des lectures étaient ouvertes (followUp).
  const done = async () => { await finish(job, true); await followUp(dossier.id, live, open); };
  // Contenu des lectures chargé seulement maintenant, pour les pièces exploitables.
  const { data: texts, error: textsError } = await db.from('ai_extractions').select('document_id,data').eq('dossier_id', dossier.id).eq('status', 'ok');
  if (textsError) throw new Error(`synthèse : lectures illisibles (${textsError.code})`);
  const textOf = new Map(((texts ?? []) as { document_id: string; data: Lecture | null }[]).map((e) => [e.document_id, e.data]));
  const byDoc = new Map([...stateOf].map(([id, e]): [string, ExtractionRow] => [id, { ...e, data: textOf.get(id) ?? null }]));
  const usable = ready.filter((p) => byDoc.get(p.id)?.data);
  // Pièce dont une partie n'a pas été analysée : l'analyse n'est pas complète, et la personne sait quoi relire.
  const partielles = usable.filter((p) => byDoc.get(p.id)!.data!.verification?.non_analyse?.length).length;
  const cov = { ...lectures, partielles, complete: lectures.complete && !partielles };
  if (usable.length === 0) {
    await tenir(job);
    const { error } = await db.from('ai_analyses').insert({ dossier_id: dossier.id, user_id: dossier.user_id, revision, model: null, schema_version: SCHEMA_VERSION, coverage: { ...cov, note: 'aucune pièce exploitable' }, data: {}, cost_cents: 0, lieu_traitement: 'local' });
    if (error) throw new Error(`enregistrement analyse : ${error.code}`);
    return done();
  }

  const names = new Map(live.map((p) => [p.id, p.file_name]));
  const aSignaler = signalements(usable.map((p) => ({ nom: names.get(p.id)!, verification: byDoc.get(p.id)!.data!.verification })));
  const corpus = usable.map((p) => compact(byDoc.get(p.id)!, names.get(p.id)!));
  // Pièces en attente de lecture hors du décompte (dites à part, hors empreinte) : une pièce en pause ne relance rien.
  const entete = `Dossier : « ${dossier.title ?? 'sans titre'} » (typologie : ${dossier.typology ?? 'non renseignée'}). Pièces exploitables : ${usable.length}/${live.length - cov.pending}.`;
  // Empreinte de ce qui est envoyé, sans la date du jour ni la balise : même corpus déjà analysé = aucun nouvel appel.
  const envoiSha = await sha256Hex(new TextEncoder().encode([MOTEUR!.modele, SCHEMA_VERSION, SYNTHESE_VERSION, SYNTHESE_SYSTEME, entete, JSON.stringify(corpus)].join('\n')));
  // Pages à relire : jamais envoyées au modèle, mais affichées ; une relecture qui les change refait donc l'analyse.
  const corpusSha = aSignaler.length ? await sha256Hex(new TextEncoder().encode([envoiSha, ...aSignaler].join('\n'))) : envoiSha;
  // Liste des pièces citée par les rendus (retirées, déposées en pause) : hors empreinte du corpus, suivie à part.
  const piecesSha = await sha256Hex(new TextEncoder().encode(live.map((p) => p.id).join()));
  const prev = latest?.coverage as { corpus_sha256?: string; pieces_sha256?: string; echeances?: string } | null | undefined;
  if (latest && latest.review_status !== 'rejected' && prev?.corpus_sha256 === corpusSha) {
    const mode = await reviewMode(dossier.id);
    // Déjà publiée, approuvée ou en relecture (rendu complet : événement de relecture inscrit).
    const delivered = latest.review_status !== 'pending' || (mode === 'manual' && await inReview(dossier.id, latest.revision));
    // Mode manuel : une révision approuvée ou publiée a été validée par une personne, jamais réécrite sans relecture
    // (ses échéances suivront à la prochaine synthèse, qui passera en relecture).
    // Résultat antérieur au moteur local : conservé tel quel (la base refuse toute réécriture).
    const upgrade = latest.lieu_traitement === 'local' && prev?.echeances !== ECHEANCES_VERSION && (mode === 'auto' || latest.review_status === 'pending');
    if (delivered && prev?.pieces_sha256 === piecesSha && !upgrade) return done();
    const { data: kept } = await db.from('ai_analyses').select('data,coverage').eq('dossier_id', dossier.id).eq('revision', latest.revision).maybeSingle();
    if (kept) {
      const covRow = { ...(kept.coverage as CoverageInfo), ...cov, lectures_en_cours: open, pieces_sha256: piecesSha, ...(upgrade ? { echeances: ECHEANCES_VERSION } : {}) };
      // Révision antérieure à la chaîne d'échéances : mise à niveau à partir des lectures déjà faites, sans appel au modèle.
      const old = kept.data as AnalysisData;
      const proposed = old.model_deadlines ?? old.deadlines ?? [];
      const data: AnalysisData = upgrade ? { ...old, model_deadlines: proposed, deadlines: confirmerDates(mergeDeadlines(proposed, pieceDeadlines(usable, byDoc, names), writtenDates(usable, byDoc)), byDoc) } : old;
      await tenir(job);
      if (upgrade && latest.review_status === 'published') await upsertDeadlines(dossier.id, dossier.user_id, data);
      // Déjà livrée : rendus seuls refaits sur la liste à jour (comme runRender), sans appel ni nouvelle publication.
      if (delivered) await render(dossier, latest.revision, data, covRow, live, latest.review_status === 'published' ? 'approved' : 'pending');
      // Enregistrée mais ni rendue ni publiée (échec après l'enregistrement) : rendue telle quelle, sans nouvel appel.
      else await deliver(dossier, latest.revision, data, covRow, live, mode);
      await db.from('ai_analyses').update(upgrade ? { coverage: covRow, data } : { coverage: covRow }).eq('dossier_id', dossier.id).eq('revision', latest.revision);
      return done();
    }
  }
  // Alias de la révision précédente repris : un écart ou une correction sous une ancienne clé reste respecté.
  // Lus avant le calcul ; en échec, la synthèse est rejouée (sinon les alias seraient perdus).
  const { data: before, error: beforeError } = latest
    ? await db.from('ai_analyses').select('deadlines:data->deadlines,model_deadlines:data->model_deadlines').eq('dossier_id', dossier.id).eq('revision', latest.revision).maybeSingle()
    : { data: null, error: null };
  if (beforeError) throw new Error(`synthèse : révision précédente illisible (${beforeError.code})`);
  const { appeler, jetons } = appelsDe(job);
  const out = await synthetiser(corpus, { entete, dateDuJour: `${dateDuJour()} Pièces en attente de lecture : ${cov.pending}.`, contexte: MOTEUR!.contexte, appeler, balise: crypto.randomUUID() });

  // Vérification déterministe : preuve hors dossier retirée et comptée, citation comparée à celles des lectures.
  const ctx = { known: new Set(usable.map((p) => p.id)), pages: new Map(usable.map((p) => [p.id, byDoc.get(p.id)?.pages ?? null])), lectures: byDoc };
  let stripped = 0;
  const clean = <T extends { evidence: Evidence[] }>(items: T[], nom?: (x: T) => string) => {
    const r = controler(items, { ...ctx, nom });
    stripped += r.retirees;
    return r.items;
  };
  const modelDeadlines = clean(out.deadlines);
  const fromPieces = pieceDeadlines(usable, byDoc, names);
  const reunie: AnalysisData = {
    ...out, attention_points: [...aSignaler, ...out.attention_points],
    parties: clean(out.parties, (p) => p.name), contradictions: clean(out.contradictions),
    // Un fait n'est « documenté » que si son extrait est retrouvé dans une pièce ; sinon il est présenté comme déduit.
    facts: clean(out.facts).map((f) => (f.status === 'documented' && f.unverified ? { ...f, status: 'inferred' as const } : f)),
    // Échéances : toutes celles écrites dans les pièces (sans modèle), plus les calculées / hypothèses de la synthèse.
    model_deadlines: modelDeadlines, deadlines: carryAliases(mergeDeadlines(modelDeadlines, fromPieces, writtenDates(usable, byDoc)), before as { deadlines?: AnalysisDeadline[]; model_deadlines?: AnalysisDeadline[] } | null, fromPieces),
    events: buildChronology(usable.map((p) => ({ document_id: p.id, data: byDoc.get(p.id)!.data }))),
  };
  const analysis: AnalysisData = { ...reunie, deadlines: confirmerDates(reunie.deadlines, byDoc) };
  const coverageRow: CoverageInfo & { usable: number; generated_at: string; corpus_sha256: string; lectures_en_cours: number; pieces_sha256: string; echeances: string } = { ...cov, usable: usable.length, stripped_references: stripped, generated_at: new Date().toISOString(), corpus_sha256: corpusSha, lectures_en_cours: open, pieces_sha256: piecesSha, echeances: ECHEANCES_VERSION };
  await tenir(job);
  const ins = await db.from('ai_analyses').insert({
    dossier_id: dossier.id, user_id: dossier.user_id, revision, model: MOTEUR!.modele, schema_version: SCHEMA_VERSION, coverage: coverageRow, data: analysis,
    ...jetons(), cost_cents: 0, lieu_traitement: 'local',
  });
  if (ins.error) throw new Error(`enregistrement analyse : ${ins.error.code}`);

  await deliver(dossier, revision, analysis, coverageRow, live, await reviewMode(dossier.id));
  return done();
}

/** Dossier rattaché à un essai gratuit. Table absente (migration non appliquée) : aucun essai ; autre erreur : prudence. */
async function trialDossier(dossierId: string): Promise<boolean> {
  const { count, error } = await db.from('trial_slots').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId);
  if (error) return error.code !== 'PGRST205' && error.code !== '42P01';
  return (count ?? 0) > 0;
}

/** Lectures de pièces encore ouvertes (en file ou en cours) pour ce dossier : un décompte, aucune ligne chargée. */
async function openReadings(dossierId: string): Promise<number> {
  const { count } = await db.from('ai_jobs').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId).eq('kind', 'extract').in('status', ['queued', 'running']);
  return count ?? 0;
}

/**
 * Après une synthèse (travail déjà clos, sinon l'index des travaux ouverts ignorerait l'ajout) : une pièce déposée
 * ou retirée pendant l'appel, ou des lectures encore ouvertes (analyse partielle), appellent une nouvelle
 * consolidation, de même que des lectures ouvertes au DÉPART (closes pendant l'appel, aucune consolidation en file
 * pour les reprendre). Jamais sinon : des pièces seulement en pause BUDGET ne relancent rien.
 */
async function followUp(dossierId: string, before: PieceRef[], openAtStart: number): Promise<void> {
  const [after, open] = await Promise.all([loadPieces(dossierId).catch(() => [] as PieceRef[]), openReadings(dossierId)]);
  const changed = after.map((p) => p.id).join() !== before.map((p) => p.id).join();
  if (openAtStart > 0 || open > 0 || changed) {
    // Aucun temps mort seulement quand des lectures se sont closes pendant l'appel, liste des pièces inchangée.
    // Pièces déposées ou retirées : 90 s de regroupement (chaque retrait suivant repousse la synthèse, faite une fois).
    await db.rpc('ai_enqueue', { p_dossier: dossierId, p_kind: 'consolidate', p_document: null, p_delay: open > 0 || changed ? '90 seconds' : '0 seconds' });
  }
}

const relectureLabel = (revision: number) => `Documents en cours de vérification par l'équipe ClairDossier — révision ${revision}`;

/**
 * Révision en relecture (mode manuel) : son événement n'est inscrit qu'APRÈS le rendu complet. Des livrables
 * en attente seuls ne suffisent pas (rendu interrompu en cours d'enregistrement : quelques fichiers seulement).
 */
async function inReview(dossierId: string, revision: number): Promise<boolean> {
  const { count } = await db.from('dossier_events').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId).eq('type', 'analyse_en_relecture').eq('label', relectureLabel(revision));
  return (count ?? 0) > 0;
}

/** Révision enregistrée : publiée tout de suite (mode auto) ou rendue en attente de relecture (mode manuel). */
async function deliver(dossier: { id: string; user_id: string; title: string | null }, revision: number, analysis: AnalysisData, coverageRow: CoverageInfo & { lectures_en_cours?: number }, live: PieceRef[], mode: ReviewMode): Promise<void> {
  if (mode === 'auto') {
    await upsertDeadlines(dossier.id, dossier.user_id, analysis);
    await render(dossier, revision, analysis, coverageRow, live, 'approved');
    await db.from('ai_analyses').update({ review_status: 'published', published_at: new Date().toISOString() }).eq('dossier_id', dossier.id).eq('revision', revision);
    await db.from('dossier_events').insert({ dossier_id: dossier.id, user_id: dossier.user_id, type: 'livrables_generes', label: `Livrables disponibles — révision ${revision}${coverageRow.complete ? '' : ' (analyse partielle)'}` });
    await notifyClient(dossier.user_id, dossier.id, dossier.title ?? 'votre dossier', revision, coverageRow.complete, Boolean(coverageRow.lectures_en_cours));
  } else {
    // Relecture : livrables rendus mais INVISIBLES du client (statut pending, préfixe ai-review/) ;
    // les échéances ne sont synchronisées qu'à la publication. Aucun e-mail.
    await render(dossier, revision, analysis, coverageRow, live, 'pending');
    await db.from('dossier_events').insert({ dossier_id: dossier.id, user_id: dossier.user_id, type: 'analyse_en_relecture', label: relectureLabel(revision) });
  }
}

/** Publication d'une révision approuvée par l'administration (travail 'publish'). */
async function runPublish(job: Job): Promise<void> {
  // Lecture en échec : erreur (travail rejoué), jamais une publication close « faite » sans livrable visible.
  const { data: d, error: dError } = await db.from('dossiers').select('id,user_id,title,deleted_at').eq('id', job.dossier_id).maybeSingle();
  if (dError) throw new Error(`publication : dossier illisible (${dError.code})`);
  if (!d || d.deleted_at || job.revision === null) return finish(job, true);
  const { data: a, error: aError } = await db.from('ai_analyses').select('revision,review_status,coverage,data,lieu_traitement').eq('dossier_id', d.id).eq('revision', job.revision).maybeSingle();
  if (aError) throw new Error(`publication : analyse illisible (${aError.code})`);
  if (!a || a.review_status !== 'approved') return finish(job, true); // rejetée ou déjà publiée entre-temps
  // Lignes d'échéances d'abord : en échec (erreur, travail rejoué), rien n'est encore exposé au client.
  // Révision antérieure à la chaîne : lignes refaites depuis les lectures (livrables relus inchangés).
  const analysis = await chainDeadlines(d.id, a.coverage as { echeances?: string } | null, a.data as AnalysisData);
  // Résultat antérieur au moteur local : la base refuse toute réécriture de son contenu, seul son statut change.
  const chained = analysis !== a.data && a.lieu_traitement === 'local';
  await tenir(job);
  if (analysis?.deadlines) await upsertDeadlines(d.id, d.user_id, analysis);
  const { data: pending, error: pendingError } = await db.from('dossier_documents').select('id,file_path').eq('dossier_id', d.id).eq('ai_revision', job.revision).eq('review_status', 'pending').is('deleted_at', null);
  // Lue vide par erreur, la liste enverrait les livrables publiés à la corbeille sans rien mettre à leur place.
  if (pendingError) throw new Error(`publication : livrables illisibles (${pendingError.code})`);
  const ids: string[] = [];
  for (const doc of (pending ?? []) as { id: string; file_path: string }[]) {
    const target = doc.file_path.startsWith(REVIEW_PREFIX) ? doc.file_path.slice(REVIEW_PREFIX.length) : doc.file_path;
    if (target !== doc.file_path) {
      const mv = await db.storage.from(BUCKET).move(doc.file_path, target);
      if (mv.error) throw new Error(`déplacement ${doc.file_path} : ${mv.error.message}`);
    }
    const up = await db.from('dossier_documents').update({ file_path: target, review_status: 'approved' }).eq('id', doc.id).select('id').maybeSingle();
    if (up.error) throw new Error(`publication ${doc.id} : ${up.error.message}`);
    ids.push(doc.id);
  }
  // Versions précédentes conservées (corbeille) ; livrables manuels (generated_by null) jamais touchés.
  let trash = db.from('dossier_documents').update({ deleted_at: new Date().toISOString() }).eq('dossier_id', d.id).eq('generated_by', 'ai').is('deleted_at', null).neq('review_status', 'pending').neq('review_status', 'rejected');
  if (ids.length) trash = trash.not('id', 'in', `(${ids.join(',')})`);
  await trash.or('ai_revision.is.null,ai_revision.neq.' + job.revision);
  // Analyse refaite enregistrée avec la publication : boîte d'attention, assistant et rendus suivants lisent les mêmes clés
  // que les lignes (sinon une échéance faite sous sa nouvelle clé resterait affichée sous l'ancienne).
  const pub = await db.from('ai_analyses').update({ review_status: 'published', published_at: new Date().toISOString(), ...(chained ? { data: analysis, coverage: { ...(a.coverage as object | null), echeances: ECHEANCES_VERSION } } : {}) }).eq('dossier_id', d.id).eq('revision', job.revision);
  if (pub.error) throw new Error(`publication : statut non enregistré (${pub.error.code})`);
  const covA = a.coverage as (CoverageInfo & { lectures_en_cours?: number }) | null;
  const complete = Boolean(covA?.complete);
  await db.from('dossier_events').insert({ dossier_id: d.id, user_id: d.user_id, type: 'livrables_generes', label: `Livrables disponibles — révision ${job.revision}${complete ? '' : ' (analyse partielle)'}` });
  await notifyClient(d.user_id, d.id, d.title ?? 'votre dossier', job.revision, complete, Boolean(covA?.lectures_en_cours));
  await finish(job, true);
}

/** Rendu seul (après une correction de chronologie) : aucun modèle. */
async function runRender(job: Job): Promise<void> {
  const dossier = await processable(job.dossier_id, false);
  if (!dossier) return finish(job, true);
  const { data: last, error: lastError } = await db.from('ai_analyses').select('revision,coverage,data,review_status,lieu_traitement').eq('dossier_id', dossier.id).order('revision', { ascending: false }).limit(1).maybeSingle();
  if (lastError) throw new Error(`rendu : analyse illisible (${lastError.code})`);
  if (!last?.data?.summary_short) return finish(job, true);
  if (last.review_status === 'rejected') return finish(job, true); // révision écartée : rien à rendre
  const status = last.review_status === 'published' ? 'approved' : 'pending';
  // En relecture, révision antérieure à la chaîne : livrables rendus avec les échéances refaites depuis les lectures.
  const data = status === 'pending' ? await chainDeadlines(dossier.id, last.coverage as { echeances?: string } | null, last.data as AnalysisData) : last.data as AnalysisData;
  await tenir(job);
  await render(dossier, last.revision as number, data, last.coverage as CoverageInfo, await loadPieces(dossier.id), status);
  // Mise à niveau enregistrée comme celle de runConsolidate : la publication et la boîte d'attention lisent la même analyse.
  if (data !== last.data && last.lieu_traitement === 'local') await db.from('ai_analyses').update({ data, coverage: { ...(last.coverage as object | null), echeances: ECHEANCES_VERSION } }).eq('dossier_id', dossier.id).eq('revision', last.revision);
  await db.from('dossier_events').insert({ dossier_id: dossier.id, user_id: dossier.user_id, type: 'livrables_mis_a_jour', label: `Livrables mis à jour après correction — révision ${last.revision}` });
  await finish(job, true);
}

/**
 * Échéances de la révision : une ligne par clé (deux lignes de même clé feraient échouer tout l'upsert), puis retrait
 * des échéances IA absentes de la révision. Jamais une ligne retouchée par l'utilisateur (user_edited, posé par le
 * déclencheur dès qu'il la modifie ou la coche faite) ni une ligne saisie à la main (ai_key nulle). Lecture, écriture ou
 * purge en échec : erreur au code SQL seul (la clé vient d'une pièce), travail rejoué sans nouvel appel au modèle.
 */
async function upsertDeadlines(dossierId: string, userId: string, a: AnalysisData): Promise<void> {
  const [{ data: existing, error: exError }, { data: ecartees, error: ecError }] = await Promise.all([
    db.from('dossier_deadlines').select('ai_key,user_edited,done').eq('dossier_id', dossierId).not('ai_key', 'is', null),
    // Échéances supprimées par une personne (20261205140000) : jamais recréées. Table absente : aucune.
    db.from('dossier_deadline_dismissals').select('ai_key').eq('dossier_id', dossierId),
  ]);
  // Lecture en échec : ni écriture ni purge (une correction ou une suppression non lue serait écrasée ou recréée), et
  // erreur levée : le travail est rejoué (sans nouvel appel au modèle) au lieu de publier une révision sans ses lignes.
  // Table des suppressions absente (avant sa migration) : aucune suppression connue.
  if (exError || (ecError && ecError.code !== '42P01' && ecError.code !== 'PGRST205')) {
    throw new Error(`échéances : lecture en échec (${exError?.code ?? ecError?.code})`);
  }
  // Une ligne par clé ; décision d'écriture partagée avec la projection en relecture (echeances.ts, testée à part) :
  // gelée si sa clé, ou une ancienne clé sans autre ligne vivante, a été supprimée ou retouchée ; cochée « faite » sous
  // une ancienne clé : la ligne faite (jamais purgée) la représente, pas de jumelle ouverte.
  const unique = aiDeadlineRows(a.deadlines);
  const plan = planDeadlineRows(unique, (existing ?? []) as ExistingDeadline[], (ecartees ?? []).map((r) => r.ai_key as string));
  const rows = plan.write.map(({ aliases: _aliases, ...r }) => ({ dossier_id: dossierId, user_id: userId, ...r }));
  // Gelée par une ancienne clé seulement : sa clé actuelle est mémorisée aussi, sinon l'écart serait oublié dès
  // qu'une synthèse suivante formule autrement l'échéance (l'alias disparaîtrait). dismissed_by nul = report automatique.
  const inherited = plan.inherited.map((ai_key) => ({ dossier_id: dossierId, ai_key }));
  if (inherited.length) {
    const { error } = await db.from('dossier_deadline_dismissals').upsert(inherited, { onConflict: 'dossier_id,ai_key', ignoreDuplicates: true });
    // Non mémorisé : erreur levée (travail rejoué) ; sinon l'écart serait perdu dès que l'alias disparaît.
    if (error) throw new Error(`échéances : écart hérité en échec (${error.code})`);
  }
  if (rows.length) {
    const { error } = await db.from('dossier_deadlines').upsert(rows, { onConflict: 'dossier_id,ai_key' });
    // Écriture en échec : pas de purge, et erreur levée (travail rejoué, révision non publiée sans ses lignes).
    if (error) throw new Error(`échéances : écriture en échec (${error.code})`);
  }
  // Lignes périmées : clés lues ci-dessus (jamais toute la liste gardée dans l'URL, trop longue sur un gros dossier),
  // par lots ; une ligne retouchée ou cochée entre-temps n'est pas touchée (filtres). Échec : erreur, travail rejoué.
  for (let i = 0; i < plan.purge.length; i += PURGE_BATCH) {
    const { error } = await db.from('dossier_deadlines').delete().eq('dossier_id', dossierId).eq('user_edited', false).eq('done', false)
      .in('ai_key', plan.purge.slice(i, i + PURGE_BATCH));
    if (error) throw new Error(`échéances : purge en échec (${error.code})`);
  }
}

/** Clés par requête de purge (URL bornée : ~60 caractères par clé). */
const PURGE_BATCH = 100;

async function render(dossier: { id: string; user_id: string; title: string | null }, revision: number, analysis: AnalysisData, cov: CoverageInfo, pieces: PieceRef[], status: 'approved' | 'pending'): Promise<void> {
  const [{ data: ov, error: ovError }, { data: dl, error: dlError }, { data: ec, error: ecError }] = await Promise.all([
    db.from('ai_event_overrides').select('event_key,retained_date,label,hidden,reason,author_role,created_at').eq('dossier_id', dossier.id).order('created_at'),
    db.from('dossier_deadlines').select('ai_key,title,due_date,due_time,priority,done,user_edited,description').eq('dossier_id', dossier.id),
    db.from('dossier_deadline_dismissals').select('ai_key').eq('dossier_id', dossier.id),
  ]);
  // Lecture en échec : aucun rendu (une table lue vide ferait revenir des échéances supprimées, corrigées ou faites) ;
  // l'erreur rend le travail à la file avec délai croissant.
  // Table des écarts absente (environnement sans la migration, ou retour arrière documenté) : lue vide, comme à l'écriture.
  const readError = ovError ?? dlError ?? (ecError && ecError.code !== '42P01' && ecError.code !== 'PGRST205' ? ecError : null);
  if (readError) throw new Error(`rendu : lecture en échec (${readError.code})`);
  const overrides: EventOverride[] = (ov ?? []).map((o) => ({ ...o, author: o.author_role === 'equipe' ? 'Équipe ClairDossier' : 'Titulaire du dossier' })) as EventOverride[];
  // En relecture, la table n'est synchronisée qu'à la publication : les livrables en attente montrent les lignes telles qu'elles seront.
  const rows = (dl ?? []) as DeadlineRow[];
  const dismissedKeys = ((ec ?? []) as { ai_key: string }[]).map((r) => r.ai_key);
  const deadlineRows = status === 'pending' ? projectDeadlineRows(rows, dismissedKeys, analysis.deadlines ?? []) : rows;
  const files = await buildDeliverables({ title: dossier.title ?? 'Dossier', revision, generatedAt: new Date(), analysis, coverage: cov, pieces, overrides, deadlineRows, dismissedKeys });
  await publish(dossier.id, dossier.user_id, files, revision, status);
}

/**
 * Dépôt des livrables d'une révision. `approved` : visibles du client, versions
 * précédentes à la corbeille. `pending` : invisibles du client (statut + préfixe
 * ai-review/) jusqu'au travail 'publish' ; les livrables déjà publiés restent en place.
 */
async function publish(dossierId: string, userId: string, files: OutFile[], revision: number, status: 'approved' | 'pending'): Promise<void> {
  const ids: string[] = [];
  const prefix = status === 'pending' ? REVIEW_PREFIX : '';
  const stamp = Date.now();
  const paths = files.map((f) => `${prefix}${userId}/${dossierId}/deliverable-${stamp}-${safeFileName(f.name)}`);
  // Les fichiers sont indépendants : envoi au stockage en parallèle. Les lignes sont ensuite
  // enregistrées une à une, dans l'ordre d'origine (ordre d'affichage et de publication inchangé).
  const uploads = await Promise.all(files.map((f, i) =>
    db.storage.from(BUCKET).upload(paths[i], f.bytes, { contentType: f.mime, upsert: false })
      .then((up) => up.error?.message ?? null, (e) => (e instanceof Error ? e.message : String(e)))));
  const failed = uploads.findIndex((error) => error !== null);
  if (failed >= 0) {
    // Aucun fichier orphelin : ce qui a été envoyé est retiré avant de signaler l'échec (le travail sera repris).
    await db.storage.from(BUCKET).remove(paths.filter((_, i) => uploads[i] === null));
    throw new Error(`stockage ${files[failed].name} : ${uploads[failed]}`);
  }
  for (const [i, f] of files.entries()) {
    const ins = await db.from('dossier_documents').insert({ dossier_id: dossierId, user_id: userId, file_path: paths[i], file_name: f.name, size_bytes: f.bytes.byteLength, kind: 'deliverable', generated_by: 'ai', ai_revision: revision, review_status: status }).select('id').single();
    if (ins.error) {
      await db.storage.from(BUCKET).remove(paths.slice(i));
      throw new Error(`enregistrement ${f.name} : ${ins.error.message}`);
    }
    ids.push(ins.data.id as string);
  }
  // Remplacement : toute autre version de la MÊME visibilité part à la corbeille (conservée) ;
  // livrables manuels (generated_by null) jamais touchés ; une version publiée n'est jamais
  // retirée par un brouillon en attente.
  await db.from('dossier_documents').update({ deleted_at: new Date().toISOString() }).eq('dossier_id', dossierId).eq('generated_by', 'ai').is('deleted_at', null)
    .not('id', 'in', `(${ids.join(',')})`)
    .or(status === 'approved' ? 'review_status.is.null,review_status.eq.approved' : `and(review_status.eq.pending,ai_revision.eq.${revision})`);
}

/** E-mail au TITULAIRE uniquement, sans contenu (ni titre du dossier) ; registre durable = jamais deux envois pour une révision. */
async function notifyClient(userId: string, dossierId: string, _title: string, revision: number, complete: boolean, enLecture = false): Promise<void> {
  const claim = await db.from('ai_notifications').insert({ dossier_id: dossierId, user_id: userId, kind: 'client_livrables_disponibles', revision, status: RESEND_API_KEY ? 'pending' : 'not_configured' }).select('id').maybeSingle();
  if (claim.error || !claim.data || !RESEND_API_KEY) return; // déjà traité (unicité) ou envoi non configuré
  const { data } = await db.auth.admin.getUserById(userId);
  const to = data?.user?.email;
  if (!to) {
    await db.from('ai_notifications').update({ status: 'skipped', error: 'adresse absente' }).eq('id', claim.data.id);
    return;
  }
  const link = `${SITE}/compte/dossier/${dossierId}`;
  try {
    const res = await appel(`${RESEND}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `livrables-${dossierId}-${revision}` },
      body: JSON.stringify({
        from: FROM, to: [to],
        subject: complete ? 'Vos livrables ClairDossier sont disponibles' : 'Vos livrables ClairDossier sont disponibles (analyse partielle)',
        text: `Bonjour,\n\nDe nouveaux documents de travail (résumé, chronologie, échéances, projets de relance) sont disponibles pour l'un de vos dossiers dans votre espace ClairDossier.${complete ? '' : enLecture ? "\n\nD'autres pièces sont encore en cours de lecture : les documents seront complétés." : "\n\nCertaines pièces n'ont pas pu être exploitées : le détail figure dans votre espace."}\n\nConsulter : ${link}\n\nCes documents sont générés par intelligence artificielle et doivent être vérifiés ; ils ne constituent pas un conseil juridique.\n\nClairDossier — 07 82 98 36 44`,
      }),
    });
    const body = await res.json().catch(() => ({}));
    await db.from('ai_notifications').update(res.ok ? { status: 'sent', provider_id: body?.id ?? null, sent_at: new Date().toISOString() } : { status: 'failed', error: `HTTP ${res.status}` }).eq('id', claim.data.id);
  } catch (e) {
    await db.from('ai_notifications').update({ status: 'failed', error: e instanceof Error ? e.message.slice(0, 300) : 'réseau' }).eq('id', claim.data.id);
  }
}

/* ── Entrée ─────────────────────────────────────────────────────────────── */

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'POST uniquement' }), { status: 405 });
  if (!WORKER_TOKEN) return new Response(JSON.stringify({ error: "AI_WORKER_TOKEN absent : worker inactif, rien n'est réclamé" }), { status: 503 });
  if (req.headers.get('x-worker-token') !== WORKER_TOKEN) return new Response(JSON.stringify({ error: 'appelant non autorisé' }), { status: 401 });
  if (PAUSED) return new Response(JSON.stringify({ error: "arrêt d'urgence (AI_ENGINE_PAUSED=1) : rien n'est réclamé" }), { status: 503 });
  const started = Date.now();
  const worker = `worker-${crypto.randomUUID().slice(0, 8)}`;
  const results: Record<string, string> = {};
  let etat = await signaler();
  // `relay` : l'invocation s'arrête alors qu'il peut rester du travail — elle réveille UN successeur en sortant.
  let relay = false;
  while (true) {
    if (Date.now() - started >= TIME_BUDGET_MS) { relay = true; break; }
    const { data, error } = await db.rpc('moteur_reclamer', { p_worker: worker, p_limit: 1 });
    if (error) return new Response(JSON.stringify({ error: `file illisible (${error.code})` }), { status: 500 });
    const job = ((data ?? []) as Job[])[0];
    if (!job) break;
    const analyse = job.kind === 'extract' || job.kind === 'consolidate';
    // Moteur absent ou en panne : le travail attend (aucune tentative perdue), les rendus et publications continuent.
    if (analyse && etat.moteur !== 'pret') {
      await requeue(job, INDISPONIBLE);
      results[job.id] = `${job.kind}: moteur indisponible`;
      continue;
    }
    try {
      if (job.kind === 'extract') await runExtract(job);
      else if (job.kind === 'render') await runRender(job);
      else if (job.kind === 'publish') await runPublish(job);
      else await runConsolidate(job);
      results[job.id] = `${job.kind}: ok`;
    } catch (e) {
      if (e instanceof ArretDemande) {
        results[job.id] = `${job.kind}: interrompu`; // déjà rendu à la file par moteur_battre, rien n'a été écrit
        continue;
      }
      // Panne ou saturation du moteur, constatée en l'interrogeant à nouveau : reprise dans la minute, sans perdre de
      // tentative. S'il répond, c'est cette pièce qui le met en échec : tentative comptée, sinon elle tournerait sans fin.
      if (e instanceof ErreurMoteur) {
        const sature = e.service === 'moteur' && (e.statut === 429 || e.statut === 503);
        const repondait = e.service === 'ocr' ? etat.ocr : etat.moteur === 'pret';
        etat = await signaler(sature);
        const enPanne = e.service === 'ocr' ? !etat.ocr : etat.moteur !== 'pret';
        // Arrêté PENDANT ce travail : gratuit la première fois, compté ensuite. Sinon une pièce qui fait tomber le
        // service à chaque reprise tournerait sans fin.
        const interrompu = enPanne && repondait && !sature;
        if (interrompu && job.last_error === INTERROMPU) await finish(job, false, INTERROMPU);
        else await (enPanne ? requeue(job, interrompu ? INTERROMPU : INDISPONIBLE) : finish(job, false, e.message));
      } else await finish(job, false, e instanceof Error ? e.message : String(e));
      results[job.id] = `${job.kind}: échec`; // détail en base (last_error), jamais dans les journaux
    }
  }
  // Réveil unique du successeur (pg_net, non bloquant), sur l'hébergement seulement : sur site, l'ordonnanceur boucle.
  if (relay && !SUR_SITE) await db.rpc('ai_worker_kick');
  // Identifiants et états seulement dans les journaux ; corps minimal pour l'appelant.
  if (Object.keys(results).length) console.info('ai-worker', worker, JSON.stringify(results));
  return new Response(JSON.stringify({ processed: Object.keys(results).length }), { headers: { 'Content-Type': 'application/json' } });
});
