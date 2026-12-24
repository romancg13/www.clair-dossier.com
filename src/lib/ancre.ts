/**
 * Ancre d'une adresse (`/page/#ancre`) après un changement de page ou une
 * ouverture directe. Les pages sont chargées à la demande : l'élément visé
 * peut ne pas exister encore, on le cherche donc pendant un court délai.
 */

/**
 * Identifiant visé, ou `null` : fragment vide, mal encodé, ou qui n'est pas une
 * ancre (jetons de connexion « #access_token=… », retour de messagerie…).
 */
export function anchorId(hash: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return null;
  }
  return /^[A-Za-z][\w-]*$/.test(id) ? id : null;
}

/** Fait défiler jusqu'à l'ancre dès qu'elle existe. Renvoie de quoi annuler. */
export function scrollToAnchor(id: string, tries = 30, delayMs = 100): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const attempt = (left: number) => {
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ block: 'start' });
      return;
    }
    if (left > 0) timer = setTimeout(() => attempt(left - 1), delayMs);
  };
  attempt(tries);
  return () => clearTimeout(timer);
}
