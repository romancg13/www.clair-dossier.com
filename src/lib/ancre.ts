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

/** Gestes par lesquels le visiteur reprend la main sur le défilement. */
const USER_GESTURES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Fait défiler jusqu'à l'ancre dès qu'elle existe, puis la recadre deux ou trois
 * fois : la page bouge encore un instant (polices, blocs qui apparaissent) et le
 * titre visé finirait sous l'en-tête. Le premier geste du visiteur arrête tout.
 * Renvoie de quoi annuler.
 */
export function scrollToAnchor(id: string, tries = 30, delayMs = 100, settleMs: readonly number[] = [250, 700, 1200]): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settling: ReturnType<typeof setTimeout>[] = [];
  const stop = () => {
    clearTimeout(timer);
    settling.forEach(clearTimeout);
    settling = [];
    if (typeof window !== 'undefined') USER_GESTURES.forEach((g) => window.removeEventListener(g, stop));
  };
  const attempt = (left: number) => {
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ block: 'start' });
      if (typeof window === 'undefined') return;
      USER_GESTURES.forEach((g) => window.addEventListener(g, stop, { passive: true }));
      settling = settleMs.map((ms, i) =>
        setTimeout(() => {
          target.scrollIntoView({ block: 'start' });
          if (i === settleMs.length - 1) stop();
        }, ms),
      );
      return;
    }
    if (left > 0) timer = setTimeout(() => attempt(left - 1), delayMs);
  };
  attempt(tries);
  return stop;
}
