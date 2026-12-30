// Serveur unique des fonctions de l'installation du client. Il monte les fonctions du dépôt SANS les modifier :
// chacune appelle Deno.serve(traitement) à son chargement ; ce traitement est retenu ici au lieu d'ouvrir un port.
// Absentes volontairement : delete-account (un salarié n'efface pas les dossiers de l'entreprise : compte.sh et purger.sh), notify-lead, submit-prospect, courriels, Stripe (elles joignent des services externes).

type Traitement = (req: Request) => Response | Promise<Response>;

const FONCTIONS: Record<string, () => Promise<unknown>> = {
  'ai-worker': () => import('../../../supabase/functions/ai-worker/index.ts'),
  assistant: () => import('../../../supabase/functions/assistant/index.ts'),
  fichier: () => import('../../../supabase/functions/fichier/index.ts'),
};
const PREFIXE = '/functions/v1/';
const SITE = new URL(Deno.env.get('SITE_URL') ?? '').origin;

const servir = Deno.serve;
const traitements = new Map<string, Traitement>();
for (const [nom, charger] of Object.entries(FONCTIONS)) {
  Object.defineProperty(Deno, 'serve', { configurable: true, value: (t: Traitement) => void traitements.set(nom, t) });
  await charger();
  if (!traitements.has(nom)) throw new Error(`fonction ${nom} : aucun traitement`);
}

const refus = (statut: number, error: string) => new Response(JSON.stringify({ error }), { status: statut, headers: { 'Content-Type': 'application/json' } });

servir({ hostname: '0.0.0.0', port: 8000, onListen: () => console.log(`fonctions prêtes : ${[...traitements.keys()].join(', ')}`) }, async (req) => {
  const { pathname } = new URL(req.url);
  if (pathname === '/sante') return new Response('ok');
  const nom = pathname.startsWith(PREFIXE) ? pathname.slice(PREFIXE.length).split('/')[0] : '';
  const traitement = traitements.get(nom);
  if (!traitement) return refus(404, 'not_found');
  // Application et fonctions ont la même adresse : une page d'un autre site n'a rien à demander ici.
  const origine = req.headers.get('origin');
  if (origine && origine !== SITE) return refus(403, 'origin_refused');
  try {
    return await traitement(req);
  } catch (e) {
    // Nom de l'erreur seulement : son message peut citer une pièce.
    console.error(`fonction ${nom} : ${e instanceof Error ? e.name : 'erreur'}`);
    return refus(500, 'erreur_interne');
  }
});
