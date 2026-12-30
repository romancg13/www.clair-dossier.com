// Environnement d'exécution de l'API de recette : stockage et secrets. AUCUN moteur d'IA : la recette est hébergée
// hors du réseau d'un client, les pièces y sont lues par des règles et l'assistant répond par des règles. Une clé ou un
// réglage d'IA externe encore présent dans l'environnement reste sans effet (aucune lecture, aucun appel).
// Les secrets serveur (signature des liens, jeton d'exécuteur) sont GÉNÉRÉS côté
// serveur au premier usage et conservés dans le stockage privé : ils ne transitent
// ni par le dépôt, ni par une variable saisie à la main, ni par un journal.
import { Finops } from './assistant.ts';
import { BlobKv, MemoryKv, type Kv } from './kv.ts';
import { RecetteStore } from './store.ts';
import { engineDeps } from './engine-deps.ts';
import { ensureAdmin } from './seed.ts';
import { sha, token } from './security.ts';
import type { ApiEnv } from './api.ts';

let kv: Kv | null = null;
let secrets: { secret: string; worker: string } | null = null;
/** Mot de passe d'administration pour lequel le compte a déjà été vérifié par cette instance. */
let adminVerifie: string | null = null;

export function storage(): Kv {
  // Un espace par environnement : une prévisualisation (essai IA) ne partage ni données, ni file de travaux, ni secrets avec la démo.
  kv ??= process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN ? new BlobKv(process.env.VERCEL_ENV === 'production' ? 'recette/' : `recette-${process.env.VERCEL_ENV || 'local'}/`) : new MemoryKv();
  return kv;
}

async function runtimeSecrets(k: Kv) {
  if (secrets) return secrets;
  const cur = await k.getJson<{ secret: string; worker: string }>('secrets/runtime.json');
  if (cur) return (secrets = cur.value);
  const fresh = { secret: token(48), worker: token(32) };
  const r = await k.putJson('secrets/runtime.json', fresh, { create: true });
  secrets = r.ok ? fresh : (await k.getJson<{ secret: string; worker: string }>('secrets/runtime.json'))!.value;
  return secrets;
}

/** Clé du planificateur, dérivée du jeton d'exécuteur (créé au besoin). Utilisée par le build pour l'URL du cron. */
export async function cronKey(): Promise<string> {
  return sha(`${(await runtimeSecrets(storage())).worker}:cron`);
}

export async function apiEnv(siteUrl: string, waitUntil: (p: Promise<unknown>) => void): Promise<ApiEnv> {
  const k = storage();
  const store = new RecetteStore(k);
  const s = await runtimeSecrets(k);
  const budget = (n: string, d: number) => (Number(process.env[n]) > 0 ? Number(process.env[n]) : d);
  const env: ApiEnv = {
    store,
    secret: s.secret,
    workerToken: s.worker,
    cronSecret: process.env.CRON_SECRET ?? '',
    siteUrl,
    adminPassword: process.env.RECETTE_ADMIN_PASSWORD ?? null,
    waitUntil,
    aiLabel: 'règles déterministes',
    // Registre des coûts passés (consultation) : aucun appel de modèle ne peut plus y être ajouté.
    assistant: { finops: new Finops(k, store.now, { globalUsd: 0.8, perUserUsd: 0.25 }) },
    aiHealth: async () => ({ configure: false }),
    deps: async () =>
      engineDeps(store, {
        ai: null,
        siteUrl,
        demo: true,
        config: { budgetCentsPerUserMonth: budget('RECETTE_BUDGET_COMPTE_CENTIMES', 150), budgetCentsGlobalMonth: budget('RECETTE_BUDGET_GLOBAL_CENTIMES', 800), budgetCentsPerLot: budget('RECETTE_BUDGET_LOT_CENTIMES', 80), paused: process.env.RECETTE_PAUSE === '1' },
      }),
    kickWorker: async () => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 4000);
      await fetch(`${siteUrl}/api/worker`, { method: 'POST', headers: { 'x-worker-token': s.worker }, signal: ctl.signal }).catch(() => undefined);
      clearTimeout(t);
    },
  };
  // Compte d'administration : vérifié une fois par instance (deux lectures et un calcul de mot de passe), et non à
  // chaque requête — le mot de passe serveur ne change qu'avec un nouveau déploiement, donc une nouvelle instance.
  if (env.adminPassword && adminVerifie !== env.adminPassword) {
    const pwd = env.adminPassword;
    await ensureAdmin(env).then(() => (adminVerifie = pwd)).catch(() => undefined);
  }
  return env;
}
