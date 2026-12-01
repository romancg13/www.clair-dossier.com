#!/usr/bin/env node
/**
 * Branche la RECETTE sur le serveur autonome de Max (deploy/max-serveur). Jamais la production :
 * refus explicite des projets buzgokfmxpmyceppvjpp et fqgorejfxfjavyejbaqh, seul vqtqlctjgfjngkqzvtzx est accepté.
 *
 *   export SUPABASE_ACCESS_TOKEN=sbp_…                          (compte du projet de RECETTE)
 *   export MAX_INFERENCE_URL=https://max.exemple.fr
 *   export MAX_INFERENCE_TOKEN="$(ssh root@<serveur> cat /etc/max/jeton)"   (jamais affiché)
 *   node scripts/max-souverain/brancher-recette.mjs              → SIMULATION : aucun appel réseau
 *   node scripts/max-souverain/brancher-recette.mjs --appliquer  → moteur vérifié, secrets posés, appel réel vérifié
 *
 * Secrets posés : MAX_PROVIDER=souverain, MAX_INFERENCE_URL, MAX_INFERENCE_TOKEN (aucun autre n'est touché).
 * Secours facultatif : MAX_INFERENCE_URL_B + MAX_INFERENCE_TOKEN_B dans l'environnement → vérifiés (/sante) puis posés aussi.
 * Coupe-circuit : --regles [--appliquer] → pose seulement MAX_PROVIDER=regles (ni URL ni jeton requis).
 * Preuve de bout en bout : RECETTE_JWT (jeton de session d'un compte de TEST de la recette) et RECETTE_DOSSIER_ID
 * (un dossier de ce compte) → la fonction « assistant » doit répondre en mode modèle ET les métriques de la passerelle
 * doivent compter une génération de plus. Sans eux, l'appel réel est déclaré NON VÉRIFIÉ (code de sortie 3) ; avec eux,
 * une preuve en échec APRÈS secrets posés et relus sort en code 4 (1 = branchement lui-même en échec, 2 = REFUS).
 * Retour arrière : MAX_PROVIDER=regles sur la recette (aucune API propriétaire réactivée).
 */
import { pathToFileURL } from 'node:url';

export const RECETTE = 'vqtqlctjgfjngkqzvtzx';
export const PRODUCTION = ['buzgokfmxpmyceppvjpp', 'fqgorejfxfjavyejbaqh'];
// Décision du fondateur (30/11) : aucun tunnel vers le Mac ; aucune API d'IA propriétaire derrière l'adresse.
const HOTES_REFUSES = ['trycloudflare.com', 'ngrok.io', 'ngrok.app', 'ngrok-free.app', 'loca.lt', 'localhost.run', 'serveo.net', 'anthropic.com', 'claude.ai', 'openai.com', 'supabase.co'];
const API = 'https://api.supabase.com/v1/projects';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function verifierRef(ref) {
  const r = String(ref ?? '').trim();
  if (PRODUCTION.includes(r)) throw new Error(`REFUS : ${r} est un projet de PRODUCTION — seul le projet de recette ${RECETTE} peut être branché.`);
  if (r !== RECETTE) throw new Error(`REFUS : projet inconnu (${r.slice(0, 40) || 'vide'}) — seul le projet de recette ${RECETTE} est autorisé.`);
  return r;
}

export function verifierUrl(brut) {
  let u;
  try { u = new URL(String(brut ?? '').trim()); } catch { throw new Error('MAX_INFERENCE_URL invalide'); }
  if (u.protocol !== 'https:') throw new Error('MAX_INFERENCE_URL doit être en https (certificat valide)');
  if (u.username || u.password || u.search || u.hash || !['', '/'].includes(u.pathname)) throw new Error('MAX_INFERENCE_URL : origine seule attendue (https://hote), sans chemin ni identifiants');
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(h)) throw new Error('MAX_INFERENCE_URL : adresse locale ou privée injoignable depuis Supabase');
  if (HOTES_REFUSES.some((d) => h === d || h.endsWith(`.${d}`))) throw new Error(`MAX_INFERENCE_URL : hôte refusé (${h}) — tunnel vers un poste personnel ou service non souverain`);
  return u.origin;
}

export function verifierJeton(j) {
  const s = String(j ?? '');
  if (s.length < 32 || /\s/.test(s)) throw new Error('MAX_INFERENCE_TOKEN absent, trop court (32 caractères minimum) ou contenant des espaces');
  return s;
}

const lire = async (res) => {
  const t = await res.text();
  try { return t ? JSON.parse(t) : null; } catch { return null; }
};

/** Appels à l'API de gestion Supabase, limités au projet `ref` (déjà vérifié). */
const creerApi = (ref, acces) => async (chemin, init = {}) => {
  const res = await fetch(`${API}/${ref}${chemin}`, { ...init, headers: { authorization: `Bearer ${acces}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(30_000) });
  const corps = await lire(res);
  // Jamais le corps envoyé (il contient le jeton) dans l'erreur.
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${chemin || '/'} → HTTP ${res.status}${corps?.message ? ` — ${String(corps.message).slice(0, 200)}` : ''}`);
  return corps;
};

/** Coupe-circuit : MAX_PROVIDER=regles (les fonctions Edge n'appellent plus aucun modèle ; aucune API propriétaire). */
async function couper({ ref, appliquer, acces }) {
  console.log(`Coupe-circuit de la recette ${ref} : MAX_PROVIDER=regles — ${appliquer ? 'APPLICATION' : 'SIMULATION (aucun appel réseau)'}`);
  if (!appliquer) return 0;
  if (!acces) throw new Error('SUPABASE_ACCESS_TOKEN absent (compte du projet de recette)');
  const api = creerApi(ref, acces);
  await api('/secrets', { method: 'POST', body: JSON.stringify([{ name: 'MAX_PROVIDER', value: 'regles' }]) });
  if (!((await api('/secrets')) ?? []).some((s) => s.name === 'MAX_PROVIDER')) throw new Error('secret MAX_PROVIDER absent après écriture');
  console.log('  ✔ MAX_PROVIDER=regles posé');
  return 0;
}

async function principal(argv, env) {
  const appliquer = argv.includes('--appliquer');
  const ref = verifierRef(argv.find((a) => a.startsWith('--ref='))?.slice(6) ?? RECETTE);
  const acces = String(env.SUPABASE_ACCESS_TOKEN ?? '');
  if (argv.includes('--regles')) return couper({ ref, appliquer, acces });
  const url = verifierUrl(env.MAX_INFERENCE_URL);
  const jeton = verifierJeton(env.MAX_INFERENCE_TOKEN);
  // Secours facultatif (moteur B) : posé seulement s'il est fourni ET prêt.
  const secours = env.MAX_INFERENCE_URL_B ? { url: verifierUrl(env.MAX_INFERENCE_URL_B), jeton: verifierJeton(env.MAX_INFERENCE_TOKEN_B) } : null;
  const jwt = String(env.RECETTE_JWT ?? '');
  const dossier = String(env.RECETTE_DOSSIER_ID ?? '');
  if (dossier && !UUID.test(dossier)) throw new Error('RECETTE_DOSSIER_ID : UUID attendu');

  console.log(`Brancher la recette ${ref} sur ${url} — ${appliquer ? 'APPLICATION' : 'SIMULATION (aucun appel réseau)'}`);
  console.log(`  · secrets : MAX_PROVIDER=souverain, MAX_INFERENCE_URL=${url}, MAX_INFERENCE_TOKEN=(${jeton.length} caractères, non affiché)`);
  if (secours) console.log(`  · secours : MAX_INFERENCE_URL_B=${secours.url}, MAX_INFERENCE_TOKEN_B=(${secours.jeton.length} caractères, non affiché)`);
  console.log(`  · appel réel de la fonction assistant : ${jwt && dossier ? 'prévu (compte de test fourni)' : 'NON VÉRIFIABLE sans RECETTE_JWT et RECETTE_DOSSIER_ID'}`);
  if (!appliquer) return 0;
  if (!acces) throw new Error('SUPABASE_ACCESS_TOKEN absent (compte du projet de recette)');

  const moteur = (chemin, init = {}) => fetch(`${url}${chemin}`, { ...init, headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json', ...init.headers }, signal: AbortSignal.timeout(180_000) });
  const metriques = async () => (await lire(await moteur('/metriques')))?.metriques?.reussies ?? null;

  console.log('\n── 1. Moteur ──');
  const sante = await lire(await fetch(`${url}/sante`, { signal: AbortSignal.timeout(15_000) }));
  if (sante?.ok !== true) throw new Error('le moteur ne répond pas prêt sur /sante');
  if (secours && (await lire(await fetch(`${secours.url}/sante`, { signal: AbortSignal.timeout(15_000) })))?.ok !== true) throw new Error('le moteur de secours ne répond pas prêt sur /sante');
  const t0 = Date.now();
  const r = await moteur('/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'max-minimal', max_tokens: 16, messages: [{ role: 'user', content: 'Réponds seulement : prêt.' }] }) });
  const o = await lire(r);
  if (r.status !== 200 || !o?.choices?.[0]?.message?.content) throw new Error(`génération directe en échec (HTTP ${r.status})`);
  console.log(`  ✔ génération directe : ${r.headers.get('x-max-model')} (plan ${r.headers.get('x-max-plan')}), ${Date.now() - t0} ms`);

  console.log('\n── 2. Secrets de la recette ──');
  const api = creerApi(ref, acces);
  const projet = await api('');
  if (projet?.ref && projet.ref !== ref) throw new Error('réponse inattendue de l’API (référence différente)');
  const secrets = [
    { name: 'MAX_PROVIDER', value: 'souverain' },
    { name: 'MAX_INFERENCE_URL', value: url },
    { name: 'MAX_INFERENCE_TOKEN', value: jeton },
    ...(secours ? [{ name: 'MAX_INFERENCE_URL_B', value: secours.url }, { name: 'MAX_INFERENCE_TOKEN_B', value: secours.jeton }] : []),
  ];
  await api('/secrets', { method: 'POST', body: JSON.stringify(secrets) });
  const noms = new Set(((await api('/secrets')) ?? []).map((s) => s.name));
  for (const { name: n } of secrets) if (!noms.has(n)) throw new Error(`secret ${n} absent après écriture`);
  console.log(`  ✔ secrets posés sur ${projet?.name ?? ref}`);

  console.log('\n── 3. Fonction assistant ──');
  // Secrets déjà posés et relus : un échec de la preuve n'est pas un échec du branchement (code 4, distinct de 1).
  try {
    return await preuveAssistant({ ref, jwt, dossier, api, metriques });
  } catch (e) {
    console.error(`  ✖ preuve de bout en bout en échec (secrets posés et relus) : ${e.message}`);
    return 4;
  }
}

async function preuveAssistant({ ref, jwt, dossier, api, metriques }) {
  const fonction = `https://${ref}.supabase.co/functions/v1/assistant`;
  const sans = await fetch(fonction, { method: 'POST', body: '{}', signal: AbortSignal.timeout(30_000) });
  if (sans.status !== 401) throw new Error(`la fonction assistant devrait refuser un appel anonyme (HTTP ${sans.status})`);
  console.log('  ✔ déployée, appel anonyme refusé (401)');
  if (!jwt || !dossier) {
    console.log('  ✖ appel réel NON VÉRIFIÉ : fournir RECETTE_JWT et RECETTE_DOSSIER_ID (compte et dossier de TEST de la recette)');
    return 3;
  }
  const anon = ((await api('/api-keys')) ?? []).find((k) => k.name === 'anon')?.api_key ?? '';
  // Les secrets sont pris en compte par les nouvelles instances : quelques essais espacés.
  for (let essai = 1; essai <= 6; essai++) {
    const avant = await metriques();
    const rep = await fetch(fonction, {
      method: 'POST',
      headers: { authorization: `Bearer ${jwt}`, apikey: anon, 'content-type': 'application/json' },
      body: JSON.stringify({ dossier_id: dossier, message: 'Test de branchement du moteur : réponds « prêt » en un mot.' }),
      signal: AbortSignal.timeout(130_000),
    });
    const corps = await lire(rep);
    const apres = await metriques();
    if (rep.status === 200 && corps?.mode && corps.mode !== 'regles' && avant !== null && apres > avant) {
      console.log(`  ✔ réponse de l'assistant produite par le moteur souverain (mode ${corps.mode}, générations passerelle ${avant} → ${apres})`);
      return 0;
    }
    console.log(`  · essai ${essai} : HTTP ${rep.status}, mode ${corps?.mode ?? corps?.error ?? '?'}${corps?.raison ? ` (${corps.raison})` : ''}, générations ${avant} → ${apres}`);
    if (rep.status === 401 || rep.status === 404) break;
    await new Promise((ok) => setTimeout(ok, 10_000));
  }
  throw new Error("l'assistant n'a pas répondu via le moteur (voir les essais ci-dessus ; réglages ou interrupteur de la recette ?)");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal(process.argv.slice(2), process.env).then((code) => process.exit(code), (e) => {
    console.error(`✖ ${e.message}`);
    process.exit(e.message.startsWith('REFUS') ? 2 : 1);
  });
}
