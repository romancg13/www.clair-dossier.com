import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";

type Mode = "ferme" | "pilote" | "ouvert";
type PilotAccount = { user_id: string; email: string | null; note: string; created_at: string };

const NOTE_MAX = 200;
const PILOT_ERRORS: [string, string][] = [
  ["FORBIDDEN", "Réservé à l'administration."],
  ["COMPTE_INTROUVABLE", "Aucun compte n'est inscrit avec cet e-mail."],
  ["COMPTE_AMBIGU", "Plusieurs comptes portent cet e-mail : ajout impossible depuis cette page."],
  ["NOTE_REQUISE", "Indiquez une note (qui est ce compte, pourquoi il est ajouté)."],
  ["NOTE_TROP_LONGUE", `La note ne doit pas dépasser ${NOTE_MAX} caractères.`],
];
const pilotError = (message: string) => PILOT_ERRORS.find(([code]) => message.includes(code))?.[1] ?? "L'opération n'a pas abouti.";

const MODES: { mode: Mode; label: string; detail: string }[] = [
  { mode: "ferme", label: "Fermé", detail: "Coupe-circuit : aucune activation par les clients, travaux « par compte » en file annulés et plus aucune mise en file (l'activation par l'équipe sur accord écrit reste possible)." },
  { mode: "pilote", label: "Pilote", detail: "Seuls les administrateurs et les comptes pilotes inscrits ci-dessous peuvent accepter l'analyse automatique." },
  { mode: "ouvert", label: "Ouvert", detail: "Tous les comptes éligibles se voient proposer l'acceptation unique ; publication directe des résultats." },
];

/**
 * Interrupteur général de l'analyse automatique par compte (migration 20261128120000).
 * Ne passer à « Ouvert » qu'après validation des textes (CGV art. 6, confidentialité, AIPD, DPA).
 * Comptes pilotes (migration 20261130120000) : liste masquée tant que la migration n'est pas installée.
 */
export function AiAutoGateControl() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pilots, setPilots] = useState<PilotAccount[] | null>(null);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [pilotPending, setPilotPending] = useState(false);
  const [pilotMessage, setPilotMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from("ai_auto_gate").select("mode").eq("id", 1).maybeSingle();
    setMode(e || !data ? null : (data.mode as Mode));
  }, []);

  const loadPilots = useCallback(async () => {
    const { data, error: e } = await supabase.rpc("ai_admin_list_pilot_accounts");
    setPilots(e ? null : ((data ?? []) as PilotAccount[]));
  }, []);

  useEffect(() => {
    void load();
    void loadPilots();
  }, [load, loadPilots]);

  const addPilot = async (event: FormEvent) => {
    event.preventDefault();
    setPilotPending(true);
    setPilotMessage(null);
    const { error: e } = await supabase.rpc("ai_admin_add_pilot_account_by_email", { p_email: email.trim(), p_note: note.trim() });
    if (e) setPilotMessage(pilotError(e.message));
    else {
      setEmail("");
      setNote("");
    }
    await loadPilots();
    setPilotPending(false);
  };

  const removePilot = async (userId: string) => {
    setPilotPending(true);
    setPilotMessage(null);
    const { error: e } = await supabase.rpc("ai_admin_set_pilot_account", { p_user: userId, p_enabled: false, p_note: null });
    if (e) setPilotMessage(pilotError(e.message));
    setConfirmId(null);
    await loadPilots();
    setPilotPending(false);
  };

  const change = async (next: Mode) => {
    setPending(true);
    setError(null);
    const { error: e } = await supabase.rpc("ai_admin_set_auto_gate", { p_mode: next });
    if (e) setError(e.message.includes("FORBIDDEN") ? "Réservé à l'administration." : "Le changement n'a pas abouti.");
    await load();
    setPending(false);
  };

  if (mode === null) return null;
  const current = MODES.find((m) => m.mode === mode);

  return (
    <section aria-labelledby="ia-interrupteur" className="rounded-2xl border hairline bg-white px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="ia-interrupteur" className="font-mono text-[0.68rem] uppercase tracking-[0.16em] text-gold-700">
            Analyse automatique par compte
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{current?.detail}</p>
        </div>
        <div role="group" aria-label="Position de l'interrupteur" className="flex gap-1 rounded-full border hairline bg-white p-1 text-xs">
          {MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              aria-pressed={mode === m.mode}
              disabled={pending || mode === m.mode}
              onClick={() => void change(m.mode)}
              className={`rounded-full px-3 py-1 font-medium ${mode === m.mode ? "bg-navy-900 text-cream-50" : "text-navy-900 hover:bg-cream-100"} disabled:cursor-default`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {pilots !== null && (
        <div className="mt-4 border-t hairline pt-3">
          <h4 className="font-mono text-[0.68rem] uppercase tracking-[0.16em] text-gold-700">Comptes pilotes</h4>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            En position « Pilote », ces comptes peuvent accepter l'analyse automatique, en plus des administrateurs. Sans effet en position « Fermé ».
          </p>
          {pilots.length === 0 ? (
            <p className="mt-2 text-sm text-slate-600">Aucun compte pilote pour l'instant.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-200 text-sm">
              {pilots.map((p) => (
                <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                  <div className="min-w-0">
                    <span className="break-all font-medium text-navy-900">{p.email ?? "Compte sans e-mail"}</span>
                    <span className="text-slate-600">
                      {" "}
                      — {p.note} · ajouté le {new Date(p.created_at).toLocaleDateString("fr-FR")}
                    </span>
                  </div>
                  {confirmId === p.user_id ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-600">Retirer ce compte ? Ses analyses en attente seront annulées.</span>
                      <button
                        type="button"
                        disabled={pilotPending}
                        onClick={() => void removePilot(p.user_id)}
                        className="rounded-full bg-navy-900 px-3 py-1 font-medium text-cream-50 disabled:opacity-60"
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        disabled={pilotPending}
                        onClick={() => setConfirmId(null)}
                        className="rounded-full border hairline px-3 py-1 font-medium text-navy-900 hover:bg-cream-100"
                      >
                        Annuler
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={pilotPending}
                      onClick={() => setConfirmId(p.user_id)}
                      className="rounded-full border hairline px-3 py-1 text-xs font-medium text-navy-900 hover:bg-cream-100"
                    >
                      Retirer
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={(e) => void addPilot(e)} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="E-mail du compte à ajouter"
              placeholder="E-mail du compte"
              autoComplete="off"
              className="min-w-0 flex-1 basis-48 rounded-full border hairline bg-white px-3 py-1.5 text-navy-900"
            />
            <input
              type="text"
              required
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Note (obligatoire)"
              placeholder="Note : qui, pourquoi"
              className="min-w-0 flex-1 basis-48 rounded-full border hairline bg-white px-3 py-1.5 text-navy-900"
            />
            <button type="submit" disabled={pilotPending} className="rounded-full bg-navy-900 px-4 py-1.5 text-xs font-medium text-cream-50 disabled:opacity-60">
              Ajouter
            </button>
          </form>
          {pilotMessage && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {pilotMessage}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
