// « Mon compte », ligne « Assistant ClairDossier » : ce que ClairDossier fait pour vous (automatisations) et ce que
// Max retient de vous (préférences, et profil de travail : migration 20261203120000, table max_profil). Les échéances à décider et les nouveautés sont réunies dans le bloc unique
// « Ce qui nécessite mon attention » (src/components/account/Attention.tsx) ; la recherche sur tous les dossiers
// est le champ unique de « Mes dossiers ».
// Tout est lu sous RLS (titulaire seulement) ; activé par le build VITE_INTELLIGENCE=1 (migration 20261126120000).
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";

type Auto = { id: string; title: string; frequence: string; jour: number | null; heure: number; status: string; motif: string | null; next_run_at: string | null; last_run_at: string | null; runs: number };
type Pref = { id: string; body: string };
type Profil = { id: string; kind: "entreprise" | "metier" | "habitude" | "correction"; body: string };
const KIND: Record<Profil["kind"], string> = { entreprise: "Entreprise", metier: "Métier", habitude: "Habitude", correction: "Correction" };

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const HEURES = Array.from({ length: 24 }, (_, h) => h);
const quand = (a: Auto) =>
  a.frequence === "piece" ? "à chaque pièce reçue" : a.frequence === "quotidien" ? `chaque jour à ${a.heure} h` : a.frequence === "mensuel" ? `le 1er de chaque mois à ${a.heure} h` : `chaque ${JOURS[(a.jour ?? 1) - 1]} à ${a.heure} h`;
const fr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
const carte = "rounded-2xl border hairline bg-white p-6 shadow-card";
const choix = "min-h-11 rounded-full border hairline-strong bg-white px-3 text-sm text-navy-900";
const bouton = "inline-flex min-h-11 items-center justify-center rounded-full border border-navy-900/15 bg-white px-4 py-2 text-sm font-medium text-navy-900 transition-colors hover:border-gold-500";

/** `onChange` : une automatisation vient d'être reprise, mise en pause ou annulée (la page rafraîchit son bloc d'attention). */
export function EspaceIntelligence({ onChange }: { onChange?: () => void }) {
  const [autos, setAutos] = useState<Auto[] | null>(null);
  const [prefs, setPrefs] = useState<Pref[]>([]);
  // null : table absente (migration non installée) → section du profil masquée.
  const [profil, setProfil] = useState<Profil[] | null>(null);
  const [edition, setEdition] = useState<{ id: string; body: string } | null>(null);
  const [ajout, setAjout] = useState<{ kind: Profil["kind"]; body: string }>({ kind: "entreprise", body: "" });
  const [texte, setTexte] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [errAuto, setErrAuto] = useState<string | null>(null);

  const charger = useCallback(async () => {
    const [a, p, m] = await Promise.all([
      supabase.from("client_automations").select("id,title,frequence,jour,heure,status,motif,next_run_at,last_run_at,runs").neq("status", "annulee").order("created_at"),
      supabase.from("assistant_preferences").select("id,body").order("created_at"),
      supabase.from("max_profil").select("id,kind,body").order("created_at"),
    ]);
    setAutos(a.error ? null : ((a.data ?? []) as Auto[])); // null : migration absente → section masquée
    setPrefs(p.error ? [] : ((p.data ?? []) as Pref[]));
    setProfil(m.error ? null : ((m.data ?? []) as Profil[]));
  }, []);
  useEffect(() => void charger(), [charger]);

  if (autos === null) return null;

  const etat = async (id: string, op: string) => {
    await supabase.rpc("set_client_automation_status", { p_id: id, p_op: op });
    void charger();
    onChange?.();
  };
  // Jour et heure choisis par le titulaire (heure de Paris) : la base recalcule la prochaine exécution.
  const regler = async (a: Auto, jour: number | null, heure: number) => {
    setErrAuto(null);
    const { error } = await supabase.rpc("update_client_automation", { p_id: a.id, p_jour: jour, p_heure: heure });
    if (error) setErrAuto(/AUTOMATISATION_EXISTANTE/.test(error.message) ? "Vous avez déjà une automatisation identique à ce moment-là. Choisissez un autre moment." : "Le changement n’a pas pu être enregistré. Réessayez.");
    void charger();
  };
  const nettoyer = (t: string) => t.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
  const ajouterProfil = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const body = nettoyer(ajout.body);
    if (!body) return;
    const { error } = await supabase.from("max_profil").insert({ kind: ajout.kind, body });
    if (error) setErr(/PROFIL_PLEIN/.test(error.message) ? "30 éléments au plus : effacez-en un." : /duplicate|unique/.test(error.message) ? (ajout.kind === "entreprise" || ajout.kind === "metier" ? "Déjà renseigné : modifiez l’élément existant." : "Déjà enregistré.") : "Enregistrement impossible.");
    else setAjout({ ...ajout, body: "" });
    void charger();
  };
  const modifierProfil = async (e: FormEvent) => {
    e.preventDefault();
    if (!edition) return;
    const body = nettoyer(edition.body);
    if (body) await supabase.from("max_profil").update({ body }).eq("id", edition.id);
    setEdition(null);
    void charger();
  };
  const retenir = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const body = texte.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
    if (!body) return;
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("assistant_preferences").insert({ user_id: u.user?.id, body });
    if (error) setErr(/PREFERENCES_PLEINES/.test(error.message) ? "12 préférences au plus : supprimez-en une." : /duplicate|unique/.test(error.message) ? "Cette préférence est déjà enregistrée." : "Enregistrement impossible.");
    else setTexte("");
    void charger();
  };

  return (
    <div className="space-y-6">
      {autos.length > 0 && (
        <section aria-labelledby="automatisations" className={carte}>
          <h2 id="automatisations" className="font-display text-2xl font-semibold text-navy-900">Ce que ClairDossier fait pour vous</h2>
          <ul className="mt-3 divide-y divide-cream-200">
            {autos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <strong className="font-semibold text-navy-900">{a.title}</strong> — {quand(a)}
                  <span className="block text-xs text-slate-500">
                    {a.status === "active" ? "Active" : a.status === "suspendue" ? "En pause" : `Arrêtée${a.motif ? ` : ${a.motif}` : ""}`}
                    {a.last_run_at ? ` · dernière exécution le ${fr(a.last_run_at)} (${a.runs})` : " · pas encore exécutée"}
                    {a.status === "active" && a.next_run_at ? ` · prochaine le ${fr(a.next_run_at)}` : ""}
                  </span>
                  {a.frequence !== "piece" && (
                    <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {a.frequence === "hebdo" && (
                        <select aria-label={`Jour — ${a.title}`} className={choix} value={a.jour ?? 1} onChange={(e) => void regler(a, Number(e.target.value), a.heure)}>
                          {JOURS.map((j, i) => <option key={j} value={i + 1}>{j}</option>)}
                        </select>
                      )}
                      <select aria-label={`Heure — ${a.title}`} className={choix} value={a.heure} onChange={(e) => void regler(a, a.jour, Number(e.target.value))}>
                        {HEURES.map((h) => <option key={h} value={h}>{h} h</option>)}
                      </select>
                      heure de Paris
                    </span>
                  )}
                </span>
                <span className="flex gap-2">
                  {a.status === "active" && <button type="button" className={bouton} onClick={() => void etat(a.id, "suspendre")}>Mettre en pause</button>}
                  {a.status !== "active" && <button type="button" className={bouton} onClick={() => void etat(a.id, "reprendre")}>Reprendre</button>}
                  <button type="button" className={bouton} onClick={() => void etat(a.id, "annuler")}>Annuler</button>
                </span>
              </li>
            ))}
          </ul>
          {errAuto && <p role="alert" className="mt-2 text-sm text-red-700">{errAuto}</p>}
          <p className="mt-2 text-xs text-slate-500">Exécutées sur nos serveurs, même navigateur ou application fermés. « À chaque pièce reçue » : dans la minute qui suit le dépôt.</p>
        </section>
      )}

      <details className={carte}>
        <summary className="cursor-pointer text-[0.95rem] font-semibold text-navy-900">Ce que Max retient de vous{prefs.length + (profil?.length ?? 0) ? ` (${prefs.length + (profil?.length ?? 0)})` : ""}</summary>
        <p className="mt-3 text-sm text-slate-500">Seulement ce que vous lui avez demandé de retenir. Vous seul le voyez ; rien ne sert à entraîner un modèle.</p>
        {profil && (
          <>
            <ul className="mt-3 space-y-2">
              {profil.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  {edition?.id === x.id ? (
                    <form onSubmit={modifierProfil} className="flex min-w-0 flex-1 gap-2">
                      <input aria-label={`Modifier — ${KIND[x.kind]}`} maxLength={200} value={edition.body} onChange={(e) => setEdition({ id: x.id, body: e.target.value })} className="min-h-11 min-w-0 flex-1 rounded-full border hairline-strong bg-white px-4 text-sm" />
                      <button type="submit" className={bouton}>Enregistrer</button>
                    </form>
                  ) : (
                    <span className="min-w-0 break-words"><span className="text-slate-500">{KIND[x.kind]} : </span>{x.body}</span>
                  )}
                  <span className="flex gap-2">
                    {edition?.id !== x.id && <button type="button" className={bouton} onClick={() => setEdition({ id: x.id, body: x.body })}>Modifier</button>}
                    <button type="button" className={bouton} onClick={async () => { await supabase.from("max_profil").delete().eq("id", x.id); void charger(); }}>Oublier</button>
                  </span>
                </li>
              ))}
            </ul>
            <form onSubmit={ajouterProfil} className="mt-3 flex flex-wrap gap-2">
              <select aria-label="Type d’élément" className={choix} value={ajout.kind} onChange={(e) => setAjout({ ...ajout, kind: e.target.value as Profil["kind"] })}>
                {(Object.keys(KIND) as Profil["kind"][]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
              </select>
              <input aria-label="Élément à retenir" maxLength={200} value={ajout.body} onChange={(e) => setAjout({ ...ajout, body: e.target.value })} placeholder="Ex. : Martin Rénovation SARL" className="min-h-11 min-w-0 flex-1 rounded-full border hairline-strong bg-white px-4 text-sm" />
              <button type="submit" className={bouton}>Ajouter</button>
            </form>
          </>
        )}
        <ul className="mt-3 space-y-2">
          {prefs.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
              <span>{p.body}</span>
              <button type="button" className={bouton} onClick={async () => { await supabase.from("assistant_preferences").delete().eq("id", p.id); void charger(); }}>Oublier</button>
            </li>
          ))}
        </ul>
        <form onSubmit={retenir} className="mt-3 flex flex-wrap gap-2">
          <input aria-label="Nouvelle préférence" maxLength={200} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ex. : terminer mes courriers par « Cordialement »" className="min-h-11 min-w-0 flex-1 rounded-full border hairline-strong bg-white px-4 text-sm" />
          <button type="submit" className={bouton}>Retenir</button>
        </form>
        {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
      </details>
    </div>
  );
}
