#!/usr/bin/env node
/**
 * Compte et dossier de TEST (données FICTIVES) de la recette vqtqlctjgfjngkqzvtzx, pour la preuve de bout en bout
 * de brancher-recette.mjs (RECETTE_JWT, RECETTE_DOSSIER_ID). Jamais la production (refus explicite).
 *
 *   node scripts/max-souverain/compte-test-recette.mjs                          → SIMULATION : lectures seulement
 *   node scripts/max-souverain/compte-test-recette.mjs --appliquer              → crée ce qui manque (idempotent)
 *   eval "$(node scripts/max-souverain/compte-test-recette.mjs --appliquer --exporter)"
 *   node scripts/max-souverain/compte-test-recette.mjs --revoquer               → dérogation révoquée, mot de passe retiré du trousseau
 *
 * Jeton de gestion : SUPABASE_ACCESS_TOKEN, sinon trousseau « Supabase CLI ». Clés anon et service_role lues par
 * l'API de gestion, gardées en mémoire. Mot de passe du compte : aléatoire, dans le trousseau
 * (« ClairDossier Max recette test », compte max-demo@example.test) ; entrée effacée = mot de passe réinitialisé.
 * Droits posés (mêmes contrôles que la fonction assistant) : dérogation custom_limit de DUREE_JOURS jours (200 actions/mois,
 * 0 page de document : aucune IA sur les documents), réarmée à la relance suivante une fois expirée ; conditions IA
 * acceptées PAR le compte (accept_ai_account), dossier créé PAR le compte (RLS).
 * Sorties : statuts sur stderr, sans secret ; stdout = uniquement RECETTE_JWT=… et RECETTE_DOSSIER_ID=… (--exporter).
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { RECETTE, verifierRef } from './brancher-recette.mjs';

const EMAIL = 'max-demo@example.test';
const TROUSSEAU = 'ClairDossier Max recette test';
const TITRE = 'DÉMO FICTIVE — Max';
const CONDITIONS_IA = 'ia-2026-11';
const DUREE_JOURS = 7;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dire = (m) => console.error(`  ${m}`);

function jetonGestion(env) {
  if (env.SUPABASE_ACCESS_TOKEN) return env.SUPABASE_ACCESS_TOKEN;
  const r = spawnSync('security', ['find-generic-password', '-s', 'Supabase CLI', '-w'], { encoding: 'utf8' });
  const brut = r.status === 0 ? r.stdout.trim() : '';
  return brut.startsWith('go-keyring-base64:') ? Buffer.from(brut.slice(18), 'base64').toString('utf8') : brut;
}

const lireMotDePasse = () => {
  const r = spawnSync('security', ['find-generic-password', '-s', TROUSSEAU, '-a', EMAIL, '-w'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : '';
};
const effacerMotDePasse = () => spawnSync('security', ['delete-generic-password', '-s', TROUSSEAU, '-a', EMAIL], { encoding: 'utf8' }).status === 0;
// Par l'entrée standard de « security -i » : le mot de passe n'apparaît jamais dans la liste des processus.
function ecrireMotDePasse(mdp) {
  spawnSync('security', ['-i'], { input: `add-generic-password -U -s "${TROUSSEAU}" -a "${EMAIL}" -w "${mdp}"\n`, encoding: 'utf8' });
  if (lireMotDePasse() !== mdp) throw new Error('écriture du mot de passe dans le trousseau impossible');
}

async function appel(url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  const t = await res.text();
  let json = null;
  try { json = t ? JSON.parse(t) : null; } catch { /* réponse non JSON */ }
  // Jamais le corps envoyé ni les en-têtes (secrets) dans l'erreur ; chemin sans paramètres.
  if (!res.ok) throw new Error(`${method} ${new URL(url).pathname} → HTTP ${res.status}${json?.message || json?.msg || json?.error_description ? ` — ${String(json.message ?? json.msg ?? json.error_description).slice(0, 200)}` : ''}`);
  return json;
}

const ETAT = `select u.id, u.email_confirmed_at is not null as confirme,
  exists (select 1 from public.entitlement_overrides o where o.user_id = u.id and o.active and o.revoked_at is null
          and o.starts_at <= now() and o.expires_at > now() and o.ai_actions_month > 0 and o.ai_pages_month = 0) as droits,
  exists (select 1 from public.ai_account_settings a where a.user_id = u.id and a.enabled_at is not null and a.disabled_at is null) as ia,
  (select d.id from public.dossiers d where d.user_id = u.id and d.title = '${TITRE}' and d.deleted_at is null order by d.created_at limit 1) as dossier
from auth.users u where lower(u.email) = '${EMAIL}'`;

async function principal(argv, env) {
  const appliquer = argv.includes('--appliquer');
  const exporter = argv.includes('--exporter');
  const revoquer = argv.includes('--revoquer');
  if (revoquer && (appliquer || exporter)) throw new Error('--revoquer est exclusif de --appliquer et --exporter');
  const ref = verifierRef(argv.find((a) => a.startsWith('--ref='))?.slice(6) ?? RECETTE);
  if (exporter && !appliquer) throw new Error('--exporter exige --appliquer (connexion du compte de test)');
  const acces = jetonGestion(env);
  if (!acces) throw new Error('jeton de gestion absent (SUPABASE_ACCESS_TOKEN ou trousseau « Supabase CLI »)');
  console.error(`Compte de test ${EMAIL} — recette ${ref} — ${revoquer ? 'RÉVOCATION' : appliquer ? 'APPLICATION' : 'SIMULATION (lectures seulement)'}`);

  const gestion = (chemin, init = {}) => appel(`https://api.supabase.com/v1/projects/${ref}${chemin}`, { ...init, headers: { authorization: `Bearer ${acces}` } });
  const etat = async () => (await gestion('/database/query', { method: 'POST', body: { query: ETAT, read_only: true } }))?.[0] ?? null;
  const cles = (await gestion('/api-keys')) ?? [];
  const anon = cles.find((k) => k.name === 'anon')?.api_key ?? '';
  const service = cles.find((k) => k.name === 'service_role')?.api_key ?? '';
  if (!anon || !service) throw new Error('clés anon / service_role introuvables (GET /api-keys)');
  const base = `https://${ref}.supabase.co`;
  const sb = (chemin, cle, init = {}) => appel(`${base}${chemin}`, { ...init, headers: { apikey: anon, authorization: `Bearer ${cle}`, ...init.headers } });
  // Toute dérogation encore active du compte → inactive et révoquée (index unique « une seule active par compte »).
  const desactiver = (id) => sb(`/rest/v1/entitlement_overrides?user_id=eq.${id}&active=is.true`, service, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: { active: false, revoked_at: new Date().toISOString() } });

  let e = await etat();
  if (revoquer) {
    if (e && UUID.test(e.id)) { await desactiver(e.id); dire('✔ dérogation(s) active(s) du compte révoquée(s)'); } else dire('· compte absent : aucune dérogation à révoquer');
    dire(effacerMotDePasse() ? '✔ mot de passe retiré du trousseau' : '· aucun mot de passe au trousseau');
    return 0;
  }
  let mdp = lireMotDePasse();
  dire(`· compte : ${e ? `présent${e.confirme ? ', e-mail confirmé' : ', e-mail NON confirmé'}` : 'absent'} ; mot de passe au trousseau : ${mdp ? 'oui' : 'non'}`);
  dire(`· dérogation : ${e?.droits ? 'oui' : 'non'} ; conditions IA : ${e?.ia ? 'acceptées' : 'non'} ; dossier fictif : ${e?.dossier ? 'présent' : 'absent'}`);
  if (!appliquer) {
    if (!e || !e.droits || !e.ia || !e.dossier || !mdp) dire('· --appliquer créerait ce qui manque');
    return 0;
  }

  // 1. Compte (e-mail confirmé) ; mot de passe au trousseau AVANT la création (jamais perdu).
  const nouveauMdp = !mdp;
  if (nouveauMdp) {
    mdp = randomBytes(24).toString('base64url');
    ecrireMotDePasse(mdp);
  }
  if (!e) {
    await sb('/auth/v1/admin/users', service, { method: 'POST', body: { email: EMAIL, password: mdp, email_confirm: true, user_metadata: { full_name: 'Démo fictive Max', demo_fictive: true }, app_metadata: { compte_test_max: true } } });
    dire('✔ compte créé (e-mail confirmé)');
  } else if (!e.confirme || nouveauMdp) {
    await sb(`/auth/v1/admin/users/${e.id}`, service, { method: 'PUT', body: { password: mdp, email_confirm: true } });
    dire('✔ compte mis à jour (mot de passe du trousseau, e-mail confirmé)');
  }
  e = await etat();
  if (!e || !UUID.test(e.id)) throw new Error('compte introuvable après création');

  // 2. Dérogation à échéance (DUREE_JOURS), sans page de document ; l'ancienne (expirée, sans échéance…) est d'abord révoquée.
  if (!e.droits) {
    await desactiver(e.id);
    const expire = new Date(Date.now() + DUREE_JOURS * 86_400_000).toISOString();
    await sb('/rest/v1/entitlement_overrides', service, { method: 'POST', headers: { prefer: 'return=minimal' }, body: { user_id: e.id, mode: 'custom_limit', dossier_limit: 3, ai_pages_month: 0, ai_actions_month: 200, expires_at: expire, reason: 'DÉMO FICTIVE — compte de test Max (recette)' } });
    dire(`✔ dérogation posée jusqu'au ${expire.slice(0, 10)} (3 dossiers, 200 actions IA / mois, 0 page de document)`);
  }

  // 3. Connexion du compte, puis actions faites PAR lui (RLS et RPC publiques, comme dans l'application).
  const session = await sb('/auth/v1/token?grant_type=password', anon, { method: 'POST', body: { email: EMAIL, password: mdp } });
  const jwt = session?.access_token ?? '';
  if (!jwt) throw new Error('connexion du compte de test impossible');
  if (!e.ia) {
    await sb('/rest/v1/rpc/accept_ai_account', jwt, { method: 'POST', body: { p_terms_version: CONDITIONS_IA } });
    dire(`✔ conditions IA acceptées par le compte (${CONDITIONS_IA})`);
  }
  if (!e.dossier) {
    await sb('/rest/v1/dossiers', jwt, { method: 'POST', headers: { prefer: 'return=minimal' }, body: { user_id: e.id, typology: 'impaye-precontentieux', title: TITRE, answers: { demo_fictive: true } } });
    dire(`✔ dossier « ${TITRE} » créé par le compte (brouillon)`);
  }

  // 4. Relecture : mêmes RPC (service_role) que la fonction assistant, et dossier visible sous l'identité du compte.
  e = await etat();
  const rpc = (nom) => sb(`/rest/v1/rpc/${nom}`, service, { method: 'POST', body: { p_user: e.id } });
  const [interrupteur, abonnement, quota] = await Promise.all([rpc('ai_auto_gate_allows'), rpc('client_subscription_active'), rpc('ai_quota_state')]);
  const q = Array.isArray(quota) ? quota[0] : quota;
  const restantes = q?.actions_limit == null ? null : q.actions_limit - q.actions_used;
  const visible = e?.dossier ? ((await sb(`/rest/v1/dossiers?select=id&id=eq.${e.dossier}`, jwt)) ?? []).length === 1 : false;
  const manque = Object.entries({ droits: e?.droits, ia: e?.ia, dossier: visible, interrupteur: interrupteur === true, abonnement: abonnement === true, actions: restantes === null || restantes > 0 })
    .filter(([, v]) => !v).map(([k]) => k);
  if (manque.length) throw new Error(`droits incomplets : ${manque.join(', ')}`);
  dire(`✔ prêt : interrupteur ouvert, dérogation active, conditions acceptées, dossier visible par le compte (RLS), ${restantes ?? '∞'} action(s) restante(s)`);
  if (exporter) process.stdout.write(`RECETTE_JWT=${jwt}\nRECETTE_DOSSIER_ID=${e.dossier}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal(process.argv.slice(2), process.env).then((code) => process.exit(code), (err) => {
    console.error(`✖ ${err.message}`);
    process.exit(err.message.startsWith('REFUS') ? 2 : 1);
  });
}
