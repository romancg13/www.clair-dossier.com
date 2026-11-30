import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import symbole from "../../assets/brand/logo-symbole-clair-94.webp";
import type { PendingAction, Reply, Source } from "../../../supabase/functions/_shared/intelligence/core.ts";
import { MAX_NOM, MAX_SOUS_TITRE } from "../../../supabase/functions/_shared/intelligence/max-instructions.ts";
import type { DeliverableKey } from "../../../supabase/functions/_shared/analysis-model.ts";
import { boldSegments } from "../../lib/rich-text";
import type { CommandeRapide } from "../../lib/commandes-rapides";
import { Dictee } from "./Dictee";
import { ajouterDictee } from "../../lib/studio-dictee";

/** Progression d'une réponse diffusée : outil exécuté, morceau de texte, ou texte déjà reçu à effacer (« reset »). */
export type IntelligenceProgress = (e: { type: "step"; label: string } | { type: "delta"; text: string } | { type: "reset" }) => void;
/** Transport de l'assistant : exécution locale (démonstration) ou appel serveur (service réel). */
export type IntelligenceTransport = (message: string, onProgress?: IntelligenceProgress) => Promise<Reply & { notice?: string }>;

type Props = {
  /** Envoie une demande et rend la réponse réellement produite. */
  transport: IntelligenceTransport;
  suggestions: string[];
  /** Ouvre / télécharge un document existant (aucune nouvelle analyse). */
  onFile: (key: DeliverableKey) => void;
  /** Enregistre une action de niveau 2 après confirmation explicite. Absent : confirmation indisponible. */
  onConfirm?: (action: PendingAction) => Promise<string>;
  /** Ouvre la pièce citée en source (lien signé de courte durée). Absent : sources en texte simple. */
  onSource?: (source: Source) => void;
  /** Échanges précédents (historique privé du titulaire). */
  initial?: { from: "vous" | "ia"; text: string }[];
  /** Mention affichée sous le titre (ex. « Démonstration — rien n'est conservé »). */
  note?: string;
  /** Commande rapide : ouvre le panneau avec cette demande pré-remplie dans le champ, sans l'envoyer. */
  draft?: string | null;
  /** Appelé à la fermeture du panneau : l'appelant efface alors `draft`. */
  onDraftDone?: () => void;
  /** Moteur réellement utilisé pour la dernière réponse : la mention sous le champ doit dire la vérité. */
  moteur?: "ia" | "regles";
};

type Turn = { id: number; from: "vous" | "ia"; text: string; reply?: Reply & { notice?: string }; done?: Record<string, string> };

/** Texte d'une réponse, complète ou en cours d'arrivée : seul « **gras** » est interprété. */
const rich = (text: string) => boldSegments(text).map((seg, k) => (seg.bold ? <strong key={k}>{seg.text}</strong> : seg.text));

/** Bouton discret + panneau latéral rétractable (feuille plein écran sur mobile). Pas de bulle flottante. */
export function IntelligenceLauncher({ onDraftDone, ...props }: Props) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Bouton de commande rapide à l'origine de l'ouverture : le focus y revient à la fermeture.
  const opener = useRef<HTMLElement | null>(null);
  const { draft } = props;
  useEffect(() => {
    if (!draft) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, [draft]);
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-gold-500/60 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-gold-500/10 sm:min-h-0"
      >
        <img src={symbole} alt="" width={20} height={15} className="h-[15px] w-auto" />
        {MAX_NOM}
      </button>
      {open && (
        <IntelligencePanel
          {...props}
          onClose={() => {
            setOpen(false);
            (opener.current?.isConnected ? opener.current : button.current)?.focus();
            opener.current = null;
            onDraftDone?.();
          }}
        />
      )}
    </>
  );
}

function IntelligencePanel({ transport, suggestions, onFile, onConfirm, onSource, note, initial, draft, onClose, moteur = "ia" }: Props & { onClose: () => void }) {
  const next = useRef(0);
  const [turns, setTurns] = useState<Turn[]>(() => (initial ?? []).map((t) => ({ ...t, id: next.current++ })));
  // Commande rapide : la demande attend dans le champ, le client la relit puis l'envoie lui-même.
  const [value, setValue] = useState(() => (draft ?? "").slice(0, 2000));
  const [busy, setBusy] = useState(false);
  // Réponse en cours d'arrivée (étapes, puis texte) ; null hors diffusion.
  const [partial, setPartial] = useState<{ steps: string[]; text: string } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.setSelectionRange(input.current.value.length, input.current.value.length);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !panel.current) return;
      // Focus maintenu dans le panneau tant qu'il est ouvert.
      const f = panel.current.querySelectorAll<HTMLElement>("button:not([disabled]),textarea,a[href],summary");
      if (!f.length) return;
      const [first, last] = [f[0], f[f.length - 1]];
      if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns, busy, partial]);

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || busy) return;
    setValue("");
    setTurns((t) => [...t, { id: next.current++, from: "vous", text: msg }]);
    setBusy(true);
    try {
      // Une étape ou un « reset » efface le texte déjà reçu : la réponse finale vient toujours après le dernier outil.
      const reply = await transport(msg, (e) =>
        setPartial((p) => (e.type === "delta" ? { steps: p?.steps ?? [], text: (p?.text ?? "") + e.text } : { steps: e.type === "step" ? [...(p?.steps ?? []), e.label] : (p?.steps ?? []), text: "" })),
      );
      const id = next.current++;
      setTurns((t) => [...t, { id, from: "ia", text: reply.text, reply }]);
      // Action interne de faible portée (classement de 5 pièces au plus) : appliquée sans clic, résultat affiché.
      for (const a of reply.confirm ?? []) if (a.auto) void confirm(id, a);
    } catch {
      setTurns((t) => [...t, { id: next.current++, from: "ia", text: "Je n’ai pas pu traiter cette demande. Réessayez dans un instant." }]);
    } finally {
      setBusy(false);
      setPartial(null);
      input.current?.focus();
    }
  };
  const confirm = async (turnId: number, action: PendingAction) => {
    if (!onConfirm) return;
    const result = await onConfirm(action).catch(() => "L’enregistrement a échoué : rien n’a été modifié.");
    setTurns((t) => t.map((x) => (x.id === turnId ? { ...x, done: { ...x.done, [action.id]: result } } : x)));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button type="button" aria-label={`Fermer ${MAX_NOM}`} tabIndex={-1} onClick={onClose} className="absolute inset-0 hidden cursor-default bg-navy-900/25 sm:block" />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="ia-title" className="relative flex h-full w-full flex-col bg-cream-50 shadow-2xl sm:w-[26rem] sm:border-l sm:border-gold-500/40">
        <header className="flex items-center justify-between gap-3 border-b hairline bg-navy-900 px-4 py-3 text-cream-50">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-cream-50">
              <img src={symbole} alt="" width={22} height={17} className="h-[17px] w-auto" />
            </span>
            <div>
              <h2 id="ia-title" className="font-display text-lg leading-none">
                {MAX_NOM}
              </h2>
              <p className="mt-1 text-[0.68rem] text-cream-50/70">{MAX_SOUS_TITRE}</p>
              {note && <p className="mt-0.5 text-[0.68rem] text-gold-400">{note}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm text-cream-50 hover:bg-white/10" aria-label="Fermer">
            Fermer
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
          {turns.length === 0 && (
            <div>
              <p className="text-sm leading-relaxed text-navy-900">Bonjour, je suis Max. Je travaille à partir de vos dossiers et je vous montre mes sources.</p>
              <ul className="mt-3 space-y-2">
                {suggestions.map((s) => (
                  <li key={s}>
                    <button type="button" onClick={() => void send(s)} className="min-h-11 w-full rounded-xl border hairline bg-white px-3.5 py-2.5 text-left text-sm font-medium text-navy-900 hover:border-gold-500/60">
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {turns.map((t) =>
            t.from === "vous" ? (
              <p key={t.id} className="ml-8 rounded-2xl rounded-br-sm bg-navy-900 px-3.5 py-2.5 text-sm leading-relaxed text-cream-50">
                {t.text}
              </p>
            ) : (
              <div key={t.id} className="mr-4 rounded-2xl rounded-bl-sm border hairline bg-white px-3.5 py-3 text-sm leading-relaxed text-navy-900">
                {t.reply && t.reply.steps.length > 0 && <p className="mb-1.5 text-[0.7rem] text-slate-500">{t.reply.steps.map((s) => s.label).join(" · ")}</p>}
                <p className="whitespace-pre-line break-words">{rich(t.text)}</p>
                {t.reply?.notice && <p className="mt-1.5 text-[0.7rem] text-slate-500">{t.reply.notice}</p>}
                {t.reply && t.reply.files.length > 0 && (
                  <p className="mt-2.5 flex flex-wrap gap-2">
                    {t.reply.files.map((f) => (
                      <button key={f.key} type="button" onClick={() => onFile(f.key)} className="inline-flex min-h-11 items-center rounded-full bg-gold-500 px-4 text-xs font-semibold text-navy-900 hover:bg-gold-400">
                        Ouvrir : {f.label}
                      </button>
                    ))}
                  </p>
                )}
                {t.reply?.confirm.map((a) => (
                  <div key={a.id} className="mt-2.5 rounded-xl border border-gold-500/50 bg-gold-500/10 p-3">
                    <p className="text-xs font-semibold text-navy-900">{a.title}</p>
                    <p className="text-xs text-slate-600">{a.detail}</p>
                    {t.done?.[a.id] ? (
                      <p className="mt-1.5 text-xs font-medium text-navy-900">{t.done[a.id]}</p>
                    ) : a.auto && onConfirm ? (
                      <p className="mt-1.5 text-xs text-slate-600">En cours…</p>
                    ) : onConfirm ? (
                      <button type="button" onClick={() => void confirm(t.id, a)} className="mt-2 inline-flex min-h-11 items-center rounded-full bg-navy-900 px-4 text-xs font-semibold text-cream-50 hover:bg-navy-800">
                        Confirmer
                      </button>
                    ) : (
                      <p className="mt-1.5 text-xs text-slate-600">La confirmation n’est pas disponible ici.</p>
                    )}
                  </div>
                ))}
                {t.reply?.hits && t.reply.hits.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {t.reply.hits.map((h) => (
                      <li key={`${h.dossier_id}-${h.extrait}`}>
                        <Link to={h.to} onClick={onClose} className="font-medium text-navy-900 underline decoration-gold-500/60 underline-offset-2 hover:decoration-gold-500">
                          {h.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                {t.reply && t.reply.sources.length > 0 && (
                  <details className="mt-2 text-xs text-slate-600">
                    <summary className="cursor-pointer font-medium text-slate-500 hover:text-navy-900">Sources ({t.reply.sources.length})</summary>
                    <ul className="mt-1 space-y-0.5">
                      {t.reply.sources.map((s) => (
                        <li key={s.label} className="break-words">
                          {s.document_id && onSource ? (
                            <button type="button" onClick={() => onSource(s)} className="text-left text-navy-900 underline decoration-gold-500/60 underline-offset-2 hover:decoration-gold-500">
                              {s.label}
                            </button>
                          ) : (
                            s.label
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            ),
          )}
          {busy && !partial?.text && <p role="status" className="mr-4 rounded-2xl border hairline bg-white px-3.5 py-2.5 text-sm text-slate-500">{partial?.steps.length ? `${partial.steps.join(" · ")}…` : "Max consulte votre dossier…"}</p>}
          {/* Même gabarit que la réponse finale, qui la remplace sans déplacer le texte ; annoncée une fois complète. */}
          {busy && partial?.text && (
            <div aria-busy="true" className="mr-4 rounded-2xl rounded-bl-sm border hairline bg-white px-3.5 py-3 text-sm leading-relaxed text-navy-900">
              {partial.steps.length > 0 && <p className="mb-1.5 text-[0.7rem] text-slate-500">{partial.steps.join(" · ")}</p>}
              <p className="whitespace-pre-line break-words">{rich(partial.text)}</p>
            </div>
          )}
          <div ref={end} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(value);
          }}
          className="border-t hairline bg-white p-3"
        >
          <label htmlFor="ia-input" className="sr-only">
            Votre demande
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id="ia-input"
              ref={input}
              value={value}
              rows={2}
              maxLength={2000}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), void send(value));
              }}
              placeholder="Demandez à Max…"
              className="min-h-[2.75rem] flex-1 resize-none rounded-xl border hairline-strong bg-cream-50 px-3 py-2 text-sm text-navy-900"
            />
            <Dictee onTexte={(t) => setValue((v) => ajouterDictee(v, t))} />
            <button type="submit" disabled={busy || !value.trim()} className="min-h-11 rounded-full bg-navy-900 px-4 py-2.5 text-xs font-semibold text-cream-50 hover:bg-navy-800 disabled:opacity-50">
              Envoyer
            </button>
          </div>
          <p className="mt-1.5 text-[0.68rem] leading-relaxed text-slate-500">Je prépare, vous décidez : aucun envoi, paiement ni suppression sans vous. {moteur === "regles" ? "Réponses préparées par le moteur par règles de ClairDossier, sans modèle d’intelligence artificielle" : "Réponses générées par intelligence artificielle"}, à vérifier ; pas un conseil juridique.</p>
        </form>
      </div>
    </div>
  );
}

/** Commandes rapides d'une ligne (pièce, document, échéance) : bouton discret ; une seule commande → pré-remplie au clic, plusieurs → petit menu. */
export function CommandesRapides({ commandes, sujet, onChoose }: { commandes: CommandeRapide[]; sujet: string; onChoose: (texte: string) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  if (!commandes.length) return null;
  const seule = commandes.length === 1 ? commandes[0] : null;
  const choose = (c: CommandeRapide) => {
    setOpen(false);
    // Le focus revient ici à la fermeture du panneau.
    toggle.current?.focus();
    onChoose(c.texte);
  };
  const label = seule ? `${seule.libelle} avec ${MAX_NOM} : ${sujet}` : `Demander à ${MAX_NOM} : ${sujet}`;
  return (
    <span
      className="relative inline-flex"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        toggle.current?.focus();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        onClick={() => (seule ? choose(seule) : setOpen((o) => !o))}
        aria-label={label}
        title={seule ? `${seule.libelle} (${MAX_NOM})` : `Demander à ${MAX_NOM}`}
        aria-expanded={seule ? undefined : open}
        className="grid min-h-11 min-w-11 place-items-center rounded-full transition-colors hover:bg-gold-500/15"
      >
        <img src={symbole} alt="" width={20} height={15} className="h-[15px] w-auto" />
      </button>
      {open && (
        <span role="group" aria-label={label} className="absolute right-0 top-full z-20 mt-1 flex w-64 max-w-[80vw] flex-col gap-1 rounded-xl border hairline bg-white p-1.5 shadow-card">
          {commandes.map((c) => (
            <button key={c.libelle} type="button" onClick={() => choose(c)} className="min-h-11 rounded-lg px-3 py-2 text-left text-xs font-medium text-navy-900 hover:bg-cream-100">
              {c.libelle}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
