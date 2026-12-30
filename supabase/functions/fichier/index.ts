// Fonction « fichier » : lecture des pièces du bucket privé « documents », droit revérifié à chaque fois.
// Tout est dans gestionnaire.ts (`gerer`), importable sans ouvrir de port. Deno.serve est appelé sans condition :
// l'Edge Runtime l'attend, et le serveur unique sur site (deploy/sur-site/fonctions/serveur.ts) l'intercepte.
import { accesSupabase } from './acces.ts';
import { gerer } from './gestionnaire.ts';

const deps = accesSupabase((nom) => Deno.env.get(nom));
Deno.serve((req: Request) => gerer(req, deps));
