// Fonctions serveur de la démonstration (« /functions/v1/<nom> »). Point d'extension :
// registerFunction(nom, traitement). Fournies ici : suppression du compte, demande de contact ou de devis,
// assistant (laisse la main aux règles locales du site). Toute autre fonction répond proprement
// « non disponible dans la démonstration » : rien n'est appelé à l'extérieur.
import { MOT_SUPPRESSION } from '../../lib/suppression-compte';
import { qualifyProspect } from '../../../supabase/functions/submit-prospect/scoring.ts';
import { validateProspect } from '../../../supabase/functions/submit-prospect/validate.ts';
import { json, type Claims, type Db, type DemoFiles, type Tx } from './core';

export interface FunctionCtx {
  db: Db;
  files: DemoFiles;
  /** Appelant, d'après le jeton de la session de démonstration (rôle « anon » si non connecté). */
  claims: Claims;
  now: () => number;
  notify: (message: string) => void;
  /** Exécution avec le rôle de service (hors règles d'accès), comme une fonction serveur réelle. */
  asService: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  /** Exécution sans changement de rôle (propriétaire de la base). */
  asOwner: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
}
export type DemoFunction = (req: Request, ctx: FunctionCtx) => Promise<Response> | Response;

const jsonBody = async (req: Request): Promise<unknown> => req.json().catch(() => null);

/** Même parcours que supabase/functions/delete-account : jeton, mot de confirmation, fichiers, puis le compte (cascade en base). */
const deleteAccount: DemoFunction = async (req, ctx) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const uid = ctx.claims.role === 'authenticated' ? ctx.claims.sub : undefined;
  if (!uid) return json({ error: 'unauthorized' }, 401);
  const body = (await jsonBody(req)) as { confirm?: unknown } | null;
  if (typeof body?.confirm !== 'string' || body.confirm.trim().toUpperCase() !== MOT_SUPPRESSION) return json({ error: 'confirmation_required' }, 400);
  const paths = await ctx.asOwner(async (tx) => {
    const gone = await tx.query<{ bucket_id: string; name: string }>(
      `delete from storage.objects where bucket_id = 'documents' and (starts_with(name, $1) or starts_with(name, $2)) returning bucket_id, name`,
      [`${uid}/`, `ai-review/${uid}/`],
    );
    await tx.query('delete from public.device_push_tokens where user_id = $1', [uid]);
    await tx.query('delete from auth.users where id = $1', [uid]);
    return gone.rows;
  });
  for (const p of paths) await ctx.files.delete(`${p.bucket_id}/${p.name}`);
  return json({ deleted: true });
};

/** Même validation et même qualification que supabase/functions/submit-prospect ; la demande est enregistrée, aucun e-mail ne part. */
const submitProspect: DemoFunction = async (req, ctx) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const payload = await jsonBody(req);
  if (payload === null) return json({ error: 'json' }, 400);
  const result = validateProspect(payload);
  if (!result.ok) {
    if (result.errors.includes('honeypot') || result.errors.includes('elapsed_ms')) return json({ ok: true });
    return json({ error: 'validation', fields: result.errors }, 400);
  }
  const p = result.value;
  const qual = qualifyProspect(p);
  const row: Record<string, unknown> = {
    full_name: p.full_name,
    email: p.email,
    organization: p.organization,
    segment: p.segment,
    topic: p.topic,
    message: p.message,
    creneaux: p.creneaux,
    source_page: p.source_page,
    referrer: p.referrer,
    score_potentiel: qual.score_potentiel,
    routage: qual.routage,
    human_flags: qual.human_flags,
    audit_log: [{ ts: new Date(ctx.now()).toISOString(), actor: 'submit-prospect@demonstration', resource: 'prospects', action: 'creation', decision: qual.routage, score: qual.score_potentiel, motif: qual.motif }],
  };
  if (p.partner_type) row.partner_type = p.partner_type;
  if (p.site_url) row.site_url = p.site_url;
  if (p.client_request_id) row.client_request_id = p.client_request_id;
  const cols = Object.keys(row).map((c) => `"${c}"`).join(', ');
  const stored = await ctx.asService(async (tx) => {
    if (p.client_request_id) {
      const dup = (await tx.query<{ id: string }>('select id from public.prospects where client_request_id = $1', [p.client_request_id])).rows[0];
      if (dup) return { id: dup.id, duplicate: true };
    }
    const ins = await tx.query<{ id: string }>(`insert into public.prospects (${cols}) select ${cols} from json_populate_record(null::public.prospects, $1::json) returning id`, [JSON.stringify(row)]);
    return { id: ins.rows[0].id, duplicate: false };
  });
  ctx.notify('Demande enregistrée dans la démonstration. Aucun e-mail n’est envoyé.');
  const ref = String(stored.id).slice(0, 8);
  return stored.duplicate ? json({ ok: true, stored: true, duplicate: true, ref }) : json({ ok: true, stored: true, ref, routage: qual.routage }, 201);
};

/**
 * Assistant : 409 = « indisponible ». Le site bascule alors, sans message d'erreur, sur ses règles
 * locales (runAssistant dans le navigateur) et enregistre lui-même l'échange. Aucun modèle n'est appelé.
 * Un moteur de démonstration peut remplacer ce traitement par registerFunction('assistant', …).
 */
const assistant: DemoFunction = () => json({ error: 'unavailable' }, 409);

export function createFunctions(): { register: (name: string, fn: DemoFunction) => void; handle: (name: string, req: Request, ctx: FunctionCtx) => Promise<Response> } {
  const registry = new Map<string, DemoFunction>([
    ['delete-account', deleteAccount],
    ['submit-prospect', submitProspect],
    ['assistant', assistant],
  ]);
  return {
    register: (name, fn) => void registry.set(name, fn),
    handle: async (name, req, ctx) => {
      const fn = registry.get(name);
      if (!fn) return json({ error: 'demo_unavailable', message: 'Cette fonction n’est pas disponible dans la démonstration.' }, 501);
      return fn(req, ctx);
    },
  };
}
