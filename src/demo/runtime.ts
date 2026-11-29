// Démonstration isolée — exécution dans le navigateur (build VITE_DEMO_BACKEND=1 uniquement).
// Charge l'image de base construite à la compilation (scripts/demo/build-db.mjs) dans une base
// PostgreSQL embarquée (PGlite, WebAssembly) gardée en IndexedDB : les essais survivent au rechargement.
// Rien ne quitte le navigateur. Architecture et limites : docs/recette/DEMO.md.
//
// POINTS D'EXTENSION (moteur d'analyse de démonstration, jeux de données) :
//   registerDemoWorker(fn)        tâche de fond appelée à chaque passage (toutes les 60 s, et peu après chaque écriture) ;
//   registerDemoFunction(nom, f)  fonction serveur « /functions/v1/<nom> » ;
//   asService(sql, params)        requête avec le rôle de service ;
//   demoDb() / demoFiles()        base et fichiers, une fois la démonstration prête.
// Un module d'extension s'enregistre en étant importé depuis src/demo/extensions.ts.
//
// PGlite n'est JAMAIS importé par l'empaqueteur du site : le moteur est copié à côté de l'image de base
// (dist/demo/pglite-<version>/) et chargé ici par son adresse. Le build de production n'en contient donc
// aucune trace, par construction (tests/demo-build.test.ts).
import type { PGlite } from '@electric-sql/pglite';
import { unzipSync } from 'fflate';
import { createDemoServer, type Db, type DemoFiles, type DemoFunction, type DemoServer, type Tx } from './server';

export interface DemoRuntime {
  db: Db;
  files: DemoFiles;
  server: DemoServer;
  version: string;
}
export interface WorkerCtx extends DemoRuntime {
  asService: DemoServer['asService'];
  asOwner: DemoServer['asOwner'];
}
export type DemoWorker = (ctx: WorkerCtx) => Promise<void> | void;

interface Manifeste {
  /** Jour et heure de construction de l'image : les dates des dossiers fictifs partent de ce jour. */
  construit_le?: string;
  version: string;
  base: string;
  fichiers: string | null;
  moteur: { module: string; donnees: string };
}
type Moteur = typeof import('@electric-sql/pglite');

const estGzip = (o: Uint8Array): boolean => o[0] === 0x1f && o[1] === 0x8b;
/** Décompresse si besoin : certains hébergeurs décompressent déjà en route (Content-Encoding). */
async function gunzip(octets: Uint8Array): Promise<Blob> {
  const brut = new Blob([octets as BlobPart]);
  return estGzip(octets) ? new Response(brut.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : brut;
}

const MARQUE = 'clairdossier-demo-version';
const SESSION = 'clairdossier-auth'; // storageKey du client Supabase (src/lib/supabase.ts)
const PASSAGE_MS = 60_000;

// ── État observable par l'écran (bandeau, écran d'attente) ───────────────────
export type Etat =
  | { phase: 'repos' }
  | { phase: 'preparation' }
  | { phase: 'pret'; ms: number; premiere: boolean }
  | { phase: 'occupe' }
  | { phase: 'echec'; message: string };
let etat: Etat = { phase: 'repos' };
let message: string | null = null;
const abonnes = new Set<() => void>();
const publier = (): void => abonnes.forEach((f) => f());
export const lireEtat = (): Etat => etat;
let attente = 0;
/** Requêtes du site en attente d'une réponse de la démonstration (l'écran d'attente n'apparaît que s'il y en a). */
export const lireAttente = (): number => attente;
export function compterAttente(delta: number): void {
  attente += delta;
  publier();
}
export const lireMessage = (): string | null => message;
export function abonner(f: () => void): () => void {
  abonnes.add(f);
  return () => void abonnes.delete(f);
}
/** Ce qui vient d'être simulé (e-mail non envoyé, compte confirmé d'office…) : affiché quelques secondes dans le bandeau. */
export function notifier(m: string): void {
  message = m;
  publier();
  setTimeout(() => {
    if (message === m) {
      message = null;
      publier();
    }
  }, 8000);
}

// ── Fichiers : IndexedDB, jamais envoyés ─────────────────────────────────────
function idbFiles(name: string): DemoFiles {
  let ouverte: Promise<IDBDatabase> | null = null;
  const base = (): Promise<IDBDatabase> =>
    (ouverte ??= new Promise((ok, ko) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('f');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    }));
  const run = async <T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const d = await base();
    return new Promise<T>((ok, ko) => {
      const rq = op(d.transaction('f', mode).objectStore('f'));
      rq.onsuccess = () => ok(rq.result);
      rq.onerror = () => ko(rq.error);
    });
  };
  return {
    put: async (k, data) => void (await run('readwrite', (s) => s.put(data, k))),
    get: async (k) => ((await run('readonly', (s) => s.get(k))) as Blob | undefined) ?? null,
    delete: async (k) => void (await run('readwrite', (s) => s.delete(k))),
    keys: async () => (await run('readonly', (s) => s.getAllKeys())).map(String),
  };
}

async function purger(): Promise<void> {
  const noms = new Set<string>();
  const v = localStorage.getItem(MARQUE);
  if (v) [`/pglite/clairdossier-demo-${v}`, `clairdossier-demo-fichiers-${v}`].forEach((n) => noms.add(n));
  try {
    for (const d of await indexedDB.databases()) if (d.name?.includes('clairdossier-demo')) noms.add(d.name);
  } catch {
    /* navigateur sans indexedDB.databases() : la version connue suffit */
  }
  await Promise.all(
    [...noms].map(
      (n) =>
        new Promise<void>((ok) => {
          const r = indexedDB.deleteDatabase(n);
          r.onsuccess = r.onerror = r.onblocked = () => ok();
        }),
    ),
  );
  localStorage.removeItem(MARQUE);
}

/** Une seule page à la fois sur la même base (deux onglets l'abîmeraient). Vrai si cette page l'obtient. */
function reserver(): Promise<boolean> {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((ok) => {
    void navigator.locks.request('clairdossier-demonstration', { ifAvailable: true }, (verrou) => {
      ok(!!verrou);
      return verrou ? new Promise<void>(() => undefined) : undefined; // gardé jusqu'à la fermeture de la page
    });
  });
}

const actif = (url: string): string => new URL(url, `${location.origin}${import.meta.env.BASE_URL}`).href;

async function charger(url: string): Promise<Uint8Array> {
  const res = await fetchReseau(actif(url));
  if (!res.ok) throw new Error(`fichier de démonstration introuvable (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

/** fetch d'origine, mémorisé avant tout remplacement (src/demo/fetch.ts). */
export const fetchReseau: typeof fetch = globalThis.fetch.bind(globalThis);

const workers = new Set<DemoWorker>();
const fonctions: [string, DemoFunction][] = [];
let runtime: DemoRuntime | null = null;
let construction: string | null = null;
/** Date de construction de l'image de base (ISO), connue une fois la démonstration prête. */
export const lireConstruction = (): string | null => construction;
let pglite: PGlite | null = null;
let demarrage: Promise<DemoRuntime> | null = null;

export function registerDemoWorker(fn: DemoWorker): () => void {
  workers.add(fn);
  return () => void workers.delete(fn);
}
export function registerDemoFunction(name: string, fn: DemoFunction): void {
  fonctions.push([name, fn]);
  runtime?.server.registerFunction(name, fn);
}

/** Paiement simulé : les abonnements fictifs (« demo_… ») se renouvellent seuls, pour que la démonstration ne vieillisse pas. */
const RENOUVELER = `
  update public.subscriptions
     set current_period_start = current_period_start + n.pas, current_period_end = current_period_end + n.pas
    from (select id, ceil(extract(epoch from (now() - current_period_end)) / 2592000.0 + 0.0001) * interval '30 days' as pas
            from public.subscriptions where stripe_subscription_id like 'demo\\_%' and current_period_end <= now()) n
   where n.id = public.subscriptions.id`;

/** Ce que pg_cron exécute en production (voir les migrations) — ici à chaque passage, pour ne pas attendre l'heure pleine. */
const CRON = [`select public.run_client_automations_for(now(), 200, 'piece')`, 'select public.run_client_automations()'];

let enCours = false;
async function passage(rt: DemoRuntime): Promise<void> {
  if (enCours) return;
  enCours = true;
  try {
    for (const sql of [RENOUVELER, ...CRON]) await rt.server.asOwner((tx) => tx.query(sql)).catch((e) => console.warn('[démonstration] tâche de fond', e));
    const ctx: WorkerCtx = { ...rt, asService: rt.server.asService, asOwner: rt.server.asOwner };
    for (const w of workers) await Promise.resolve(w(ctx)).catch((e) => console.warn('[démonstration] moteur', e));
  } finally {
    enCours = false;
  }
}
let relance: ReturnType<typeof setTimeout> | undefined;
/** À appeler après une écriture : les tâches de fond passent sans attendre la minute suivante. */
export function kickWorkers(): void {
  if (!runtime) return;
  clearTimeout(relance);
  relance = setTimeout(() => void passage(runtime!), 400);
}

async function ouvrir(): Promise<DemoRuntime> {
  const t0 = performance.now();
  if (!(await reserver())) {
    etat = { phase: 'occupe' };
    publier();
    throw new Error('démonstration déjà ouverte dans un autre onglet');
  }
  const manifeste = JSON.parse(new TextDecoder().decode(await charger('demo/manifeste.json'))) as Manifeste;
  const { version } = manifeste;
  construction = manifeste.construit_le ?? null;
  let premiere = localStorage.getItem(MARQUE) !== version;
  if (premiere && localStorage.getItem(MARQUE) && localStorage.getItem(SESSION)) {
    // Nouvelle image de base (site redéployé) : la session gardée désigne un compte de l'ancienne base.
    localStorage.removeItem(SESSION);
    location.reload();
    return new Promise<DemoRuntime>(() => undefined);
  }
  const dataDir = `idb://clairdossier-demo-${version}`;
  const files = idbFiles(`clairdossier-demo-fichiers-${version}`);
  const [{ PGlite }, fsBundle] = await Promise.all([
    import(/* @vite-ignore */ actif(manifeste.moteur.module)) as Promise<Moteur>,
    charger(manifeste.moteur.donnees).then(gunzip),
  ]);

  let db: PGlite | null = null;
  if (!premiere) {
    // Visite suivante : la base est déjà dans ce navigateur. Vérifiée avant usage (onglet fermé en plein premier chargement).
    db = await PGlite.create(dataDir, { fsBundle, relaxedDurability: true });
    const ok = await db.query<{ t: string | null }>(`select to_regclass('demo.meta')::text as t`).then((r) => !!r.rows[0]?.t, () => false);
    if (!ok) {
      await db.close().catch(() => undefined);
      db = null;
      premiere = true;
    }
  }
  if (!db) {
    await purger();
    const [base, zip] = await Promise.all([charger(manifeste.base), manifeste.fichiers ? charger(manifeste.fichiers) : null]);
    // Archive gzip (dumpDataDir) ; le type annoncé suit le contenu réel (voir gunzip).
    const type = estGzip(base) ? 'application/x-gzip' : 'application/x-tar';
    db = await PGlite.create(dataDir, { loadDataDir: new Blob([base as BlobPart], { type }), fsBundle, relaxedDurability: true });
    if (zip) {
      const types = new Map((await db.query<{ k: string; t: string | null }>(`select bucket_id || '/' || name as k, metadata->>'mimetype' as t from storage.objects`)).rows.map((r) => [r.k, r.t]));
      for (const [k, octets] of Object.entries(unzipSync(zip))) await files.put(k, new Blob([octets as BlobPart], { type: types.get(k) ?? 'application/octet-stream' }));
    }
    await db.syncToFs();
    localStorage.setItem(MARQUE, version);
  }
  pglite = db;
  const server = createDemoServer({ db: db as unknown as Db, files, notify: notifier });
  for (const [n, f] of fonctions) server.registerFunction(n, f);
  runtime = { db: db as unknown as Db, files, server, version };
  await import('./extensions');
  etat = { phase: 'pret', ms: Math.round(performance.now() - t0), premiere };
  console.info(`[démonstration] prête en ${etat.ms} ms (${premiere ? 'première visite : image de base chargée' : 'visite suivante : base retrouvée dans ce navigateur'})`);
  publier();
  // Relevé quotidien de santé (pg_cron, 6 h 15 en production) : une fois à l'ouverture.
  void server.asOwner((tx) => tx.query('select public.ai_health_snapshot()')).catch(() => undefined);
  void passage(runtime);
  setInterval(() => runtime && void passage(runtime), PASSAGE_MS);
  return runtime;
}

/** Démarre la démonstration (une seule fois) et rend la base prête. */
export function demarrer(): Promise<DemoRuntime> {
  if (!demarrage) {
    etat = { phase: 'preparation' };
    publier();
    demarrage = ouvrir().catch((e: unknown) => {
      if (etat.phase !== 'occupe') etat = { phase: 'echec', message: e instanceof Error ? e.message : String(e) };
      publier();
      throw e;
    });
  }
  return demarrage;
}

/**
 * Écrit la base sur le disque du navigateur (IndexedDB) et attend la fin de l'écriture. Appelé après chaque requête
 * d'écriture du site : sans cela, une page rechargée juste après (invitation acceptée, compte quitté) perdait l'écriture.
 */
export async function enregistrer(): Promise<void> {
  await pglite?.syncToFs().catch((e: unknown) => console.warn('[démonstration] enregistrement', e));
}

export const demoDb = async (): Promise<Db> => (await demarrer()).db;
export const demoFiles = async (): Promise<DemoFiles> => (await demarrer()).files;
/** Requête avec le rôle de service (hors règles d'accès), dans une transaction. Rend les lignes. */
export async function asService<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
  const rt = await demarrer();
  return rt.server.asService(async (tx: Tx) => (await tx.query<T>(sql, params)).rows);
}

/** « Réinitialiser la démonstration » : efface la base, les fichiers et la session de ce navigateur, puis repart de l'image de base. */
export async function reinitialiser(): Promise<void> {
  await pglite?.close().catch(() => undefined);
  await purger();
  localStorage.removeItem(SESSION);
  location.assign(`${import.meta.env.BASE_URL}demonstration`);
}
