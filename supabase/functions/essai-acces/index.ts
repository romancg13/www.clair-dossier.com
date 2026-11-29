// Edge Function: essai-acces — entrée des testeurs de la recette hébergée privée.
// Déployée UNIQUEMENT sur le projet de recette (scripts/recette-hebergee/installer.mjs), --no-verify-jwt :
// le testeur n'a pas encore de session ; l'autorisation est le jeton d'invitation lui-même.
//
//   POST { jeton, consentement? }  → vérifie l'empreinte du jeton (tester_redeem), exige l'accord au
//     premier passage, crée le compte du testeur s'il n'existe pas (e-mail confirmé, mot de passe
//     aléatoire jamais montré, app_metadata.testeur_invitation), le rattache et pose la dérogation
//     bornée (tester_activate), puis rend { token_hash } d'un lien de connexion à usage unique
//     (admin.generateLink) que la page /essai vérifie par supabase.auth.verifyOtp.
//   POST { action: 'purge' } + en-tête x-worker-token (= AI_WORKER_TOKEN, appel pg_cron quotidien)
//     → supprime fichiers puis compte de chaque testeur expiré ou révoqué (même logique que
//     delete-account : _shared/account-erase.ts), puis vide l'invitation (tester_mark_erased).
//
// Secrets : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (plateforme), AI_WORKER_TOKEN, ESSAI_SITE_URL.
// Journal : codes seulement — ni jeton, ni empreinte, ni adresse.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { eraseAccount } from '../_shared/account-erase.ts';
import { egaliteConstante, hacherJeton, lireDemande, motDePasseAleatoire, origineAutorisee, purger, refusDepuisBase } from './logique.ts';

const BUCKET = 'documents';

function entetes(origin: string | null): Record<string, string> {
  const site = Deno.env.get('ESSAI_SITE_URL') ?? '';
  return {
    'Access-Control-Allow-Origin': origineAutorisee(origin, site) ? (origin as string) : 'null',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
}

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request): Promise<Response> => {
  const headers = entetes(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, headers);

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceKey) {
    console.error('essai-acces: configuration incomplète');
    return json({ error: 'server_misconfigured' }, 500, headers);
  }

  let demande;
  try {
    demande = lireDemande(await req.json());
  } catch {
    demande = null;
  }
  if (!demande) return json({ error: 'jeton_invalide' }, 400, headers);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  if (demande.action === 'purge') {
    const attendu = Deno.env.get('AI_WORKER_TOKEN') ?? '';
    if (!attendu || !egaliteConstante(req.headers.get('x-worker-token') ?? '', attendu)) {
      return json({ error: 'unauthorized' }, 401, headers);
    }
    const { data, error } = await admin.rpc('tester_purge_candidates');
    if (error) {
      console.error('essai-acces: purge — candidats illisibles');
      return json({ error: 'erreur' }, 500, headers);
    }
    const bilan = await purger(
      (data ?? []) as Array<{ invitation_id: string; user_id: string | null }>,
      (userId) =>
        eraseAccount({
          bucket: admin.storage.from(BUCKET),
          userId,
          beforeUser: async () => {
            await admin.from('device_push_tokens').delete().eq('user_id', userId);
          },
          deleteUser: () => admin.auth.admin.deleteUser(userId),
          log: (m) => console.error(`essai-acces: purge — ${m}`),
        }),
      async (id) => {
        const r = await admin.rpc('tester_mark_erased', { p_id: id });
        return !r.error && r.data === true;
      },
    );
    console.log(`essai-acces: purge — ${bilan.effaces} effacé(s), ${bilan.echecs} échec(s)`);
    return json(bilan, 200, headers);
  }

  // 1. Jeton : empreinte, lecture, comparaison en temps constant.
  const empreinte = await hacherJeton(demande.jeton);
  const lu = await admin.rpc('tester_redeem', { p_token_hash: empreinte });
  if (lu.error) {
    const refus = refusDepuisBase(lu.error.message);
    if (refus.status === 500) console.error('essai-acces: lecture impossible');
    return json({ error: refus.code }, refus.status, headers);
  }
  const inv = lu.data as { id: string; token_hash: string; email: string; user_id: string | null; consent_at: string | null; expires_at: string };
  if (!inv || !egaliteConstante(inv.token_hash ?? '', empreinte)) return json({ error: 'jeton_invalide' }, 404, headers);

  // 2. Accord au premier passage : rien n'est créé avant.
  if (!inv.consent_at && !demande.consentement) {
    return json({ consentement_requis: true, expires_at: inv.expires_at }, 200, headers);
  }

  // 3. Compte du testeur : créé par CETTE invitation (rattachement vérifié en base, jamais un compte existant).
  if (!inv.user_id) {
    const cree = await admin.auth.admin.createUser({
      email: inv.email,
      email_confirm: true,
      password: motDePasseAleatoire(),
      app_metadata: { testeur_invitation: inv.id },
      user_metadata: { testeur: true },
    });
    // Adresse déjà inscrite : tester_activate tranche (compte de cette invitation, ou refus).
    if (cree.error && !/already|registered|exists/i.test(cree.error.message)) {
      console.error('essai-acces: création du compte impossible');
      return json({ error: 'erreur' }, 500, headers);
    }
  }
  const active = await admin.rpc('tester_activate', { p_invitation: inv.id, p_consent: demande.consentement });
  if (active.error) {
    const refus = refusDepuisBase(active.error.message);
    return json({ error: refus.code }, refus.status, headers);
  }

  // 4. Lien de connexion à usage unique (aucun e-mail envoyé) : la page vérifie son empreinte.
  const lien = await admin.auth.admin.generateLink({ type: 'magiclink', email: inv.email });
  const tokenHash = lien.data?.properties?.hashed_token;
  if (lien.error || !tokenHash) {
    console.error('essai-acces: lien de connexion impossible');
    return json({ error: 'erreur' }, 500, headers);
  }
  return json({ token_hash: tokenHash, expires_at: inv.expires_at }, 200, headers);
});
