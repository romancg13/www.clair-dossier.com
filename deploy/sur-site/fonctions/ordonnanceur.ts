// Remplace la tâche planifiée de la version hébergée : appelle le worker en boucle, sans jamais attendre la fin
// d'un long calcul (le signal de vie du moteur doit rester plus récent que 3 minutes). La base borne le nombre de
// travaux simultanés (ai_worker_limits) ; ici, seul le nombre d'appels ouverts est borné.
const JETON = Deno.env.get('AI_WORKER_TOKEN');
if (!JETON) throw new Error('AI_WORKER_TOKEN manquant');
const PAUSE_MS = 20_000;
const APPELS_OUVERTS = 4;

let ouverts = 0;
let etat = '';
async function appeler(jeton: string): Promise<void> {
  ouverts++;
  let resultat: string;
  try {
    const r = await fetch('http://fonctions:8000/functions/v1/ai-worker', { method: 'POST', headers: { 'x-worker-token': jeton }, redirect: 'error' });
    await r.body?.cancel();
    resultat = `HTTP ${r.status}`;
  } catch {
    resultat = 'aucune réponse';
  }
  ouverts--;
  // Une ligne par changement d'état, pas une par appel.
  if (resultat !== etat) console.log(`worker : ${resultat}`);
  etat = resultat;
}

while (true) {
  if (ouverts < APPELS_OUVERTS) void appeler(JETON);
  await new Promise((fin) => setTimeout(fin, PAUSE_MS));
}
