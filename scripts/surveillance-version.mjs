/**
 * La production est-elle en retard sur main ? La version servie peut venir d'une branche de livraison :
 * comparer les empreintes ne suffit pas, il faut savoir ce que main contient et qu'elle n'a pas.
 *
 * `compare` : réponse de GET /repos/{dépôt}/compare/{version servie}...{main}
 *   (`ahead_by` = commits de main absents de la version servie, `files` = ce qu'ils changent, 300 au plus) ;
 * `statut` : code HTTP de cette réponse, 0 si injoignable ; `retard` : heures depuis le dernier commit de main.
 */
const HORS_SITE = /^(\.github|docs|mobile|tests)\/|^scripts\/(surveillance|maintenance)/;
const LISTE_TRONQUEE = 300;
const DELAI_HEURES = 24;

export function verdictVersion({ servie, main, retard, statut, compare }) {
  const s = servie.slice(0, 7);
  const m = main.slice(0, 7);
  if (servie === main) return { niveau: 'ok', message: `version servie ${s} = main` };
  if (statut === 404) return { niveau: 'ko', message: `version servie ${s} introuvable sur GitHub : pousser sa branche source, sinon le code en ligne n'existe que sur un poste` };
  if (statut !== 200 || !Array.isArray(compare?.files)) return { niveau: 'info', message: `version servie ${s}, comparaison avec main ${m} non lisible (HTTP ${statut})` };
  if (compare.ahead_by === 0) return { niveau: 'ok', message: `version servie ${s} : contient tout main ${m}, plus ${compare.behind_by} commit(s) de livraison` };
  const site = compare.files.map((f) => f.filename).filter((f) => !HORS_SITE.test(f));
  if (!site.length && compare.files.length < LISTE_TRONQUEE) return { niveau: 'ok', message: `version servie ${s} : main ${m} n'a en plus que des fichiers hors site` };
  const manque = `version servie ${s} : ${compare.ahead_by} commit(s) de main ${m} touchant le site ne sont pas en ligne (ex. ${site[0] ?? 'liste tronquée'})`;
  return retard > DELAI_HEURES
    ? { niveau: 'ko', message: `${manque} depuis ${Math.round(retard)} h : les publier ou les retirer de main` }
    : { niveau: 'info', message: `${manque} (déploiement en attente)` };
}
