// Réponse diffusée de la fonction « assistant » (text/event-stream) : écriture d'une trame côté serveur,
// analyse côté navigateur. Pur et sans dépendance : testé sous Node.
// Événements : « step » { label }, « delta » { text }, « reset » {} (efface le texte reçu), « done » (la réponse complète), « error » { error }.

export interface SseEvent {
  event: string;
  data: unknown;
}

/** Une trame : JSON.stringify n'émet aucun saut de ligne brut, donc une seule ligne « data ». */
export function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Analyseur incrémental : les morceaux peuvent être coupés n'importe où (au milieu d'un nom, d'une valeur ou
 * d'une fin de ligne). Un événement n'est rendu qu'une fois sa ligne vide reçue ; une trame illisible est ignorée.
 */
export function createSseParser(onEvent: (e: SseEvent) => void): (chunk: string) => void {
  let buffer = '';
  return (chunk) => {
    buffer = (buffer + chunk).replace(/\r\n/g, '\n');
    for (let end = buffer.indexOf('\n\n'); end !== -1; end = buffer.indexOf('\n\n')) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      let event = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (!data.length) continue;
      try {
        onEvent({ event, data: JSON.parse(data.join('\n')) });
      } catch {
        // Trame illisible : ignorée, la suite du flux reste exploitable.
      }
    }
  };
}
