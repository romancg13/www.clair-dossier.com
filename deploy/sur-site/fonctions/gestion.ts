// Outil d'exploitation, lancé par compte.sh et purger.sh dans le conteneur « fonctions ». Demande et données par
// l'entrée standard (jamais en argument : visible dans la liste des processus). Sortie : identifiants et comptes.
import { createClient } from 'npm:@supabase/supabase-js@2';

type Demande =
  | { action: 'creer'; email: string; motDePasse: string; nom: string }
  | { action: 'mot-de-passe'; email: string; motDePasse: string }
  | { action: 'desactiver' | 'reactiver'; email: string }
  | { action: 'effacer-fichiers'; chemins: string[] };

const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
const echec = (raison: string): never => {
  console.error(raison);
  Deno.exit(1);
};

async function idDe(email: string): Promise<string> {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return echec(`liste des comptes : ${error.code ?? error.status}`);
    const u = data.users.find((x) => x.email === email);
    if (u) return u.id;
    if (data.users.length < 200) return echec('compte introuvable');
  }
}

const d = JSON.parse(await new Response(Deno.stdin.readable).text()) as Demande;
if (d.action === 'creer') {
  const { data, error } = await db.auth.admin.createUser({ email: d.email, password: d.motDePasse, email_confirm: true, user_metadata: { full_name: d.nom } });
  if (error) echec(`création refusée : ${error.code ?? error.status}`);
  console.log(data.user?.id);
} else if (d.action === 'effacer-fichiers') {
  for (let i = 0; i < d.chemins.length; i += 100) {
    const { error } = await db.storage.from('documents').remove(d.chemins.slice(i, i + 100));
    if (error) echec('effacement des fichiers refusé');
  }
  console.log(d.chemins.length);
} else {
  const id = await idDe(d.email);
  // Désactivation : aucune nouvelle session. Durée longue, réversible par « reactiver ».
  const change = d.action === 'mot-de-passe' ? { password: d.motDePasse } : { ban_duration: d.action === 'desactiver' ? '876000h' : 'none' };
  const { error } = await db.auth.admin.updateUserById(id, change);
  if (error) echec(`modification refusée : ${error.code ?? error.status}`);
  console.log(id);
}
