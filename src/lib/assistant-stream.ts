// Appel diffusé de la fonction Edge « assistant » : la réponse arrive au fil de l'eau (text/event-stream).
// Sans dépendance au client Supabase (adresse, clé publique et jeton reçus en paramètres) : testé sous Node.
import type { Reply } from "../../supabase/functions/_shared/intelligence/core.ts";
import { createSseParser } from "../../supabase/functions/_shared/intelligence/sse.ts";

/** « reset » : le texte déjà reçu n'était pas la réponse finale (appel d'outil, refus, flux du modèle rompu). */
export type AssistantProgress = { type: "step"; label: string } | { type: "delta"; text: string } | { type: "reset" };
type FullReply = Reply & { notice?: string };

export type StreamOutcome =
  /** Réponse complète : événement « done », ou JSON d'un serveur qui n'a pas ouvert de flux. */
  | { kind: "reply"; reply: FullReply }
  /**
   * Refus de la fonction elle-même (409 indisponible, 429 débit), ou erreur annoncée dans le flux avant tout texte
   * (« code », ex. moteur_occupe) : un appel non diffusé recevrait le même, après une nouvelle attente.
   */
  | { kind: "refused"; code?: string }
  /** Flux rompu. « partial » : texte de réponse déjà affiché ("" si rien n'était arrivé). */
  | { kind: "failed"; partial: string };

const isReply = (v: unknown): v is FullReply => {
  const r = v as Partial<Reply> | null;
  return !!r && typeof r.text === "string" && [r.steps, r.sources, r.files, r.confirm].every(Array.isArray);
};

export async function streamAssistant(o: {
  url: string;
  anonKey: string;
  token: string;
  body: Record<string, unknown>;
  onProgress?: (e: AssistantProgress) => void;
  fetch?: typeof fetch;
}): Promise<StreamOutcome> {
  let partial = "";
  try {
    const res = await (o.fetch ?? fetch)(`${o.url.replace(/\/+$/, "")}/functions/v1/assistant`, {
      method: "POST",
      headers: { Authorization: `Bearer ${o.token}`, apikey: o.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ ...o.body, stream: true }),
    });
    // Tout autre échec (adresse, passerelle, jeton, 5xx) laisse sa chance à l'appel habituel.
    if (res.status === 409 || res.status === 429) return { kind: "refused" };
    if (!res.ok || !res.body) return { kind: "failed", partial };
    if (!(res.headers.get("content-type") ?? "").includes("text/event-stream")) {
      const data: unknown = await res.json();
      return isReply(data) ? { kind: "reply", reply: data } : { kind: "failed", partial };
    }
    // Objet (et non variables) : l'état est modifié depuis le rappel de l'analyseur.
    const state: { reply: FullReply | null; over: boolean; code: string | null } = { reply: null, over: false, code: null };
    const feed = createSseParser(({ event, data }) => {
      if (state.over) return;
      const d = (data ?? {}) as { label?: unknown; text?: unknown; error?: unknown };
      if (event === "step" && typeof d.label === "string") {
        // Un outil vient de répondre : tout texte reçu avant n'était pas la réponse finale.
        partial = "";
        o.onProgress?.({ type: "step", label: d.label });
      } else if (event === "reset") {
        partial = "";
        o.onProgress?.({ type: "reset" });
      } else if (event === "delta" && typeof d.text === "string") {
        partial += d.text;
        o.onProgress?.({ type: "delta", text: d.text });
      } else if (event === "done" || event === "error") {
        state.over = true;
        if (event === "done" && isReply(data)) state.reply = data;
        if (event === "error" && typeof d.error === "string") state.code = d.error;
      }
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (!state.over) {
      const { done, value } = await reader.read();
      if (done) break;
      feed(decoder.decode(value, { stream: true }));
    }
    if (state.over) void reader.cancel().catch(() => undefined);
    if (state.reply) return { kind: "reply", reply: state.reply };
    return state.code && !partial ? { kind: "refused", code: state.code } : { kind: "failed", partial };
  } catch {
    return { kind: "failed", partial };
  }
}
