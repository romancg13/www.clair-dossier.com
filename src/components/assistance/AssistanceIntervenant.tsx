import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { isMissingFunction } from "../../lib/admin";
import { referenceDossier, type SuiviDossier } from "../admin/suivi";
import { VisionneuseAssistance } from "./VisionneuseAssistance";
import { DUREES, STATUTS_ACCES, accesOuvert, messageErreur, type AccesAssistance } from "./assistance";

/**
 * Assistance, côté intervenant : demander un accès, suivre ses demandes, ouvrir un dossier accordé.
 * Aucun dossier n'est lisible sans l'accord en cours d'un responsable du client.
 */

const carte = "rounded-2xl border hairline bg-white p-5 shadow-card sm:p-6";
const champ =
  "mt-2 w-full rounded-xl border hairline bg-cream-50 px-4 py-3 text-sm text-navy-900 focus:border-gold-500 focus:ring-2 focus:ring-gold-500/20";
const etiquette = "block text-sm font-medium text-navy-900";
const boutonPlein =
  "min-h-[44px] rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 hover:bg-navy-800 disabled:opacity-50";
const boutonClair =
  "min-h-[44px] rounded-full border hairline-strong bg-white px-4 py-2 text-sm font-medium text-navy-900 hover:bg-cream-100 disabled:opacity-50";

const MAX_DOSSIERS = 50;

type Organisation = { titulaire_id: string; nom: string };
type Etat = { etape: "chargement" | "absente" | "erreur" } | { etape: "pret"; organisations: Organisation[]; acces: AccesAssistance[] };

const dateHeure = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function AssistanceIntervenant({ dossiers }: { dossiers: readonly SuiviDossier[] }) {
  const [etat, setEtat] = useState<Etat>({ etape: "chargement" });
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    const [orgs, liste] = await Promise.all([
      supabase.rpc("assistance_organisations"),
      supabase.rpc("assistance_liste", { p_titulaire: null }),
    ]);
    const error = orgs.error ?? liste.error;
    if (error) {
      setEtat({ etape: isMissingFunction(error) ? "absente" : "erreur" });
      return;
    }
    setEtat({
      etape: "pret",
      organisations: (orgs.data as Organisation[] | null) ?? [],
      acces: (liste.data as AccesAssistance[] | null) ?? [],
    });
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  if (ouvert) {
    return (
      <VisionneuseAssistance
        key={ouvert}
        dossierId={ouvert}
        onFermer={() => {
          setOuvert(null);
          void charger();
        }}
      />
    );
  }

  if (etat.etape !== "pret") {
    return (
      <div role="status" className={`mt-8 ${carte} text-sm text-slate-500`}>
        {etat.etape === "chargement" && "Chargement…"}
        {etat.etape === "absente" && "L'assistance accordée par le client n'est pas encore activée sur cette base."}
        {etat.etape === "erreur" && (
          <>
            <p>Les accès n'ont pas pu être chargés.</p>
            <button type="button" onClick={() => void charger()} className={`mt-3 ${boutonClair}`}>
              Réessayer
            </button>
          </>
        )}
      </div>
    );
  }

  async function demander(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulaire = e.currentTarget;
    const f = new FormData(formulaire);
    const choisis = f.getAll("dossiers").map(String);
    if (choisis.length > MAX_DOSSIERS) {
      setMessage({ texte: `Choisissez au plus ${MAX_DOSSIERS} dossiers.`, erreur: true });
      return;
    }
    setEnvoi(true);
    const { error } = await supabase.rpc("assistance_demander", {
      p_titulaire: String(f.get("organisation")),
      p_motif: String(f.get("motif")).trim(),
      p_minutes: Number(f.get("duree")),
      p_dossiers: choisis,
    });
    setEnvoi(false);
    if (error) {
      setMessage({ texte: messageErreur(error), erreur: true });
      return;
    }
    formulaire.reset();
    setMessage({ texte: "Demande enregistrée. Un responsable du client choisit les dossiers et la durée, ou refuse.", erreur: false });
    await charger();
  }

  async function renoncer(a: AccesAssistance) {
    if (!window.confirm("Mettre fin à cet accès ? Pour y revenir, il faudra une nouvelle demande.")) return;
    const { error } = await supabase.rpc("assistance_revoquer", { p_acces: a.id });
    setMessage(error ? { texte: messageErreur(error), erreur: true } : { texte: "Accès clos.", erreur: false });
    await charger();
  }

  return (
    <div className="mt-8 space-y-6">
      {message && (
        <p
          role={message.erreur ? "alert" : "status"}
          className={`rounded-xl px-4 py-3 text-sm ${message.erreur ? "bg-red-50 text-red-700" : "border hairline-gold bg-gold-500/10 text-navy-900"}`}
        >
          {message.texte}
        </p>
      )}

      <section aria-labelledby="assistance-acces" className={carte}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="assistance-acces" className="font-display text-2xl font-semibold text-navy-900">Mes accès</h2>
          <button type="button" onClick={() => void charger()} className={boutonClair}>Actualiser</button>
        </div>
        {etat.acces.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Aucune demande. Sans accord du client, aucun dossier n'est lisible.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {etat.acces.map((a) => {
              const enCours = accesOuvert(a, Date.now());
              const statut = a.statut === "accordee" && !enCours ? "expiree" : a.statut;
              return (
                <li key={a.id} className={`rounded-xl border p-4 text-sm ${enCours ? "hairline-gold bg-gold-500/5" : "hairline bg-cream-50"}`}>
                  <p className="font-medium text-navy-900">
                    {a.organisation ?? "Organisation"} · {STATUTS_ACCES[statut] ?? statut}
                  </p>
                  <p className="mt-1 break-words text-slate-500">{a.motif}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Demande du {dateHeure(a.demande_at)}
                    {a.expire_at ? ` · ${enCours ? "jusqu'au" : "fin prévue le"} ${dateHeure(a.expire_at)}` : ""}
                  </p>
                  {(enCours || a.statut === "demandee") && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {enCours &&
                        a.dossiers.map((id) => (
                          <button key={id} type="button" onClick={() => setOuvert(id)} className={boutonPlein}>
                            Ouvrir {referenceDossier(id)}
                          </button>
                        ))}
                      <button type="button" onClick={() => void renoncer(a)} className={boutonClair}>
                        {enCours ? "Mettre fin à l'accès" : "Retirer la demande"}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <FormulaireDemande organisations={etat.organisations} dossiers={dossiers} envoi={envoi} onSubmit={demander} />

      <details className={`${carte} text-sm leading-relaxed text-slate-500`}>
        <summary className="cursor-pointer font-medium text-navy-900">Ce que la visionneuse protège, et ce qu'elle ne peut pas empêcher</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li>Chaque ouverture de dossier et de page est contrôlée et inscrite au journal du client, sans le contenu.</li>
          <li>L'accès est revérifié toutes les 10 secondes et au retour sur la fenêtre. À la fin, l'écran se vide.</li>
          <li>Aucun original n'est remis ; la visionneuse ne propose ni téléchargement, ni copie, ni impression.</li>
          <li>Une capture ou une photo de l'écran reste possible : aucun logiciel ne l'empêche. N'en faites pas, et fermez le dossier dès que l'assistance est finie.</li>
        </ul>
      </details>
    </div>
  );
}

function FormulaireDemande({
  organisations,
  dossiers,
  envoi,
  onSubmit,
}: {
  organisations: Organisation[];
  dossiers: readonly SuiviDossier[];
  envoi: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const [organisation, setOrganisation] = useState("");
  const proposes = dossiers.filter((d) => d.user_id === organisation && !d.deleted_at);
  return (
    <section aria-labelledby="assistance-demande" className={carte}>
      <h2 id="assistance-demande" className="font-display text-2xl font-semibold text-navy-900">Demander un accès</h2>
      {organisations.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          Aucune organisation ne peut recevoir de demande pour l'instant. Un client crée la sienne depuis son compte.
        </p>
      ) : (
        <form className="mt-4 space-y-5" onSubmit={onSubmit} onReset={() => setOrganisation("")}>
          <label className={etiquette}>
            Organisation
            <select name="organisation" required value={organisation} onChange={(e) => setOrganisation(e.target.value)} className={champ}>
              <option value="">Choisir</option>
              {organisations.map((o) => (
                <option key={o.titulaire_id} value={o.titulaire_id}>{o.nom}</option>
              ))}
            </select>
          </label>
          <div>
            <label htmlFor="assistance-motif" className={etiquette}>Motif</label>
            <textarea id="assistance-motif" name="motif" required minLength={10} maxLength={300} rows={3} aria-describedby="assistance-motif-aide" className={champ} />
            <p id="assistance-motif-aide" className="mt-1 text-xs text-slate-500">
              De 10 à 300 caractères. Le client le lit et le journal le conserve : n'y mettez aucune information tirée d'un dossier.
            </p>
          </div>
          <label className={etiquette}>
            Durée maximale
            <select name="duree" defaultValue={60} className={champ}>
              {DUREES.map((d) => (
                <option key={d.minutes} value={d.minutes}>{d.label}</option>
              ))}
            </select>
          </label>
          {proposes.length > 0 && (
            <fieldset>
              <legend className={etiquette}>Dossiers concernés (facultatif)</legend>
              <p className="mt-1 text-xs text-slate-500">Le client décide du périmètre final.</p>
              <div className="mt-2 grid max-h-60 gap-1 overflow-y-auto rounded-xl border hairline bg-cream-50 p-3 sm:grid-cols-2">
                {proposes.map((d) => (
                  <label key={d.id} className="flex min-h-[44px] items-center gap-3 text-sm text-navy-900">
                    <input type="checkbox" name="dossiers" value={d.id} className="h-5 w-5 accent-navy-900" />
                    {d.reference}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <button type="submit" disabled={envoi} className={boutonPlein}>
            {envoi ? "Envoi…" : "Envoyer la demande"}
          </button>
        </form>
      )}
    </section>
  );
}
