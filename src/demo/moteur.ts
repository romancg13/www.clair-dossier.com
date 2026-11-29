// Branchement du moteur d'analyse de démonstration sur le socle (chargé par src/demo/extensions.ts, une
// fois la base prête). Les travaux mis en file par les déclencheurs réels de la base (dépôt d'une pièce)
// sont traités ici, dans le navigateur : lecture par règles, synthèse, six documents, notification.
// Seuls les travaux du compte connecté (et des comptes dont il est collaborateur) sont traités : un
// dossier « en cours d'analyse » du jeu de données se termine donc sous les yeux de son titulaire.
import { accesMoteur } from './acces-moteur';
import { brancherMoteurDemo } from './engine';
import { demarrer } from './runtime';

const SESSION = 'clairdossier-auth'; // storageKey du client Supabase (src/lib/supabase.ts)

function compteConnecte(): string | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION) ?? 'null') as { user?: { id?: unknown } } | null;
    return typeof session?.user?.id === 'string' ? session.user.id : null;
  } catch {
    return null;
  }
}

// `demarrer()` est déjà en cours quand ce module est importé : la promesse se résout juste après.
const acces = demarrer().then((rt) => accesMoteur(rt.server, rt.files));
let connu: { compte: string; comptes: string[] } | null = null;

/** Le compte connecté et les comptes dont il est collaborateur actif (relu à chaque changement de profil). */
async function comptesServis(): Promise<string[]> {
  const compte = compteConnecte();
  if (!compte) return [];
  if (connu?.compte !== compte) {
    const titulaires = await (await acces).sql<{ owner_id: string }>(`select owner_id from public.account_members where member_id = $1 and status = 'actif'`, [compte]);
    connu = { compte, comptes: [compte, ...titulaires.map((t) => t.owner_id)] };
  }
  return connu.comptes;
}

const moteur = brancherMoteurDemo(
  {
    asService: async (q, p) => (await acces).sql(q, p),
    demoFiles: {
      lire: async (chemin: string) => (await acces).fichiers.lire(chemin),
      ecrire: async (chemin: string, octets: Uint8Array, type: string) => (await acces).fichiers.ecrire(chemin, octets, type),
      supprimer: async (chemins: string[]) => (await acces).fichiers.supprimer(chemins),
    },
  },
  { utilisateur: comptesServis },
);
// Le socle ne passe que chaque minute : le moteur regarde lui-même la file, à intervalle court.
moteur.demarrer();
