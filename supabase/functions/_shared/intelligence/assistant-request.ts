// Validation de la requête de la fonction « assistant » et origines admises (purs, testés sous Node).
import { DELIVERABLE_CATALOG, type DeliverableKey } from '../analysis-model.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const MAX_ASSISTANT_MESSAGE = 2000;
/** Limite de débit par compte (messages par heure), au-delà : 429. */
export const ASSISTANT_MESSAGES_PER_HOUR = 40;

export interface AssistantRequest {
  dossierId: string;
  message: string;
  available: DeliverableKey[];
  /** Réponse diffusée (text/event-stream) : seulement sur demande explicite « stream: true ». */
  stream: boolean;
}

/** Corps attendu : { dossier_id: uuid, message: 1..2000, available?: clés du catalogue, stream?: true }. null = invalide. */
export function parseAssistantRequest(body: unknown): AssistantRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { dossier_id?: unknown; message?: unknown; available?: unknown; stream?: unknown };
  if (typeof b.dossier_id !== 'string' || !UUID.test(b.dossier_id)) return null;
  if (typeof b.message !== 'string') return null;
  const message = b.message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim().slice(0, MAX_ASSISTANT_MESSAGE);
  if (!message) return null;
  const keys = new Set<string>(DELIVERABLE_CATALOG.map((d) => d.key));
  const available = Array.isArray(b.available) ? [...new Set(b.available.filter((k): k is DeliverableKey => typeof k === 'string' && keys.has(k)))] : [];
  return { dossierId: b.dossier_id.toLowerCase(), message, available, stream: b.stream === true };
}

/** Origines admises : le site, l'installation (SITE_URL) et le développement local. */
export function originesAdmises(siteUrl: string | undefined): ReadonlySet<string> {
  const connues = ['https://www.clair-dossier.com', 'https://clair-dossier.com', 'http://localhost:5173', 'http://localhost:4173'];
  try {
    const { origin, protocol } = new URL(siteUrl ?? '');
    return new Set(protocol === 'https:' || protocol === 'http:' ? [...connues, origin] : connues);
  } catch {
    return new Set(connues);
  }
}
