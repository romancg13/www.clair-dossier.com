import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { parseDossierEntitlement } from "../../../packages/core/src/index";
import { useAuth } from "../../lib/auth";
import { annulerDemande, chargerDemandes, envoyerDemande } from "../../lib/devis";
import { fetchMyEntitlement } from "../../lib/dossier-workspace";
import {
  CATALOGUE,
  DEJA_COMPRIS,
  MAX_MESSAGE,
  MODALITES,
  STATUT_LABELS,
  basculer,
  dejaCompris,
  demandeEnCours,
  offreDepuisDroits,
  preparerDemande,
  servicesDemandes,
  statutEnClair,
  type Demande,
  type Offre,
} from "../../lib/options-catalogue";
import { useMyProfile } from "../../lib/profile";
import { Disclosure } from "../security/Disclosure";
import { QuoteRequests } from "./QuoteRequests";

/**
 * « Personnaliser mon espace » : le catalogue unique des options, uniquement sur devis.
 * Un bouton, puis quatre catégories repliées ; le client coche, puis demande un devis.
 * Aucun prix, aucun abonnement additionnel, aucun paiement, aucun lien de paiement.
 * Ce que l'offre du client comprend déjà est annoncé comme tel et n'entre pas dans la demande.
 *
 * Se monte sans propriété. `force` (nom historique, utilisé par /demo) = démonstration :
 * catalogue consultable, aucune demande enregistrée. Sans la migration 20261201170000, ou
 * hors connexion, le bouton renvoie vers la page Contact, sans erreur.
 * Masquable au build : VITE_OPTIONS_CATALOGUE=0.
 */
const MASQUE = import.meta.env.VITE_OPTIONS_CATALOGUE === "0";
const INTELLIGENCE = import.meta.env.VITE_INTELLIGENCE === "1";

const principal =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800 disabled:opacity-60";

export function PersonalizeSpace({ force = false }: { force?: boolean }) {
  if (MASQUE) return null;
  return <Catalogue demo={force} />;
}

function Catalogue({ demo }: { demo: boolean }) {
  const { user } = useAuth();
  const userId = demo ? undefined : user?.id;
  const [open, setOpen] = useState(() => typeof window !== "undefined" && window.location.hash === "#personnaliser");
  const [selection, setSelection] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [modalite, setModalite] = useState<string | null>(null);
  // null : demandes indisponibles (démonstration, hors connexion, migration absente).
  const [demandes, setDemandes] = useState<Demande[] | null>(null);
  const [offre, setOffre] = useState<Offre | null>(null);
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoyee, setEnvoyee] = useState(false);
  // Coordonnées connues : lues seulement quand le catalogue est ouvert, jamais redemandées.
  const { profile } = useMyProfile(open ? userId : undefined);

  useEffect(() => {
    let active = true;
    setDemandes(null);
    if (userId) void chargerDemandes(userId).then((d) => active && setDemandes(d));
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    let active = true;
    if (!open || !userId) return;
    void fetchMyEntitlement().then((e) => active && setOffre(offreDepuisDroits(parseDossierEntitlement(e), INTELLIGENCE)));
    return () => {
      active = false;
    };
  }, [open, userId]);

  const enCours = demandes ? demandeEnCours(demandes) : null;
  const choisis = servicesDemandes(selection, offre);

  // Relit le suivi ; une lecture échouée ne fait pas disparaître la liste déjà affichée.
  async function relire() {
    const d = userId ? await chargerDemandes(userId) : null;
    if (d) setDemandes(d);
  }

  async function demander() {
    const prete = preparerDemande(selection, message, modalite, offre);
    setEnvoyee(false);
    if (!prete.ok) {
      setErreur(prete.erreur);
      return;
    }
    setBusy(true);
    const refus = await envoyerDemande(prete);
    if (!refus) {
      setSelection([]);
      setMessage("");
      setModalite(null);
      setEnvoyee(true);
      await relire();
    }
    setErreur(refus);
    setBusy(false);
  }

  async function annuler(id: string) {
    setBusy(true);
    setEnvoyee(false);
    setErreur(await annulerDemande(id));
    await relire();
    setBusy(false);
  }

  return (
    <div className={demo ? "text-sm" : "mt-4 text-sm"}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="options-catalogue"
          className="min-h-11 rounded-full border hairline-strong bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-cream-100"
        >
          Personnaliser mon espace
        </button>
        {enCours && !open && <p className="text-xs text-slate-600">Votre demande de devis : {statutEnClair(enCours).mot.toLowerCase()}.</p>}
      </div>

      {open && (
        <div id="options-catalogue" className="mt-3 rounded-2xl border hairline bg-white p-4 shadow-card sm:p-5">
          {demandes && <QuoteRequests demandes={demandes} busy={busy} onCancel={(id) => void annuler(id)} />}

          <p className="leading-relaxed text-slate-600">Cochez ce qui vous intéresse. Nous vous répondons par un devis, sans engagement.</p>

          <div className="mt-3 space-y-2">
            {CATALOGUE.map((c) => {
              const n = c.services.filter((s) => choisis.includes(s.id)).length;
              return (
                <Disclosure key={c.id} summary={n > 0 ? `${c.nom} · ${n} coché${n > 1 ? "s" : ""}` : c.nom}>
                  <ul>
                    {c.services.map((s) => {
                      const compris = dejaCompris(s.id, offre);
                      return (
                        <li key={s.id}>
                          <label className={`flex min-h-11 items-start gap-3 rounded-lg py-2 ${compris ? "" : "cursor-pointer"}`}>
                            <input
                              type="checkbox"
                              className="mt-0.5 h-5 w-5 shrink-0 accent-navy-900"
                              checked={!compris && selection.includes(s.id)}
                              disabled={compris}
                              onChange={() => {
                                setErreur(null);
                                setEnvoyee(false);
                                setSelection((sel) => basculer(sel, s.id));
                              }}
                            />
                            <span className="min-w-0">
                              <span className="font-medium text-navy-900">{s.nom}</span>
                              <span className="block text-xs leading-relaxed text-slate-600">{s.phrase}</span>
                              <span className="block text-xs text-slate-500">{compris ? DEJA_COMPRIS : STATUT_LABELS[s.statut]}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </Disclosure>
              );
            })}
          </div>

          {demandes && choisis.length > 0 && (
            <div className="mt-2">
              <Disclosure summary="Ajouter une précision (facultatif)">
                <label htmlFor="devis-precision" className="sr-only">
                  Votre précision
                </label>
                <textarea
                  id="devis-precision"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={MAX_MESSAGE}
                  rows={3}
                  placeholder="Votre activité, votre besoin, vos délais…"
                  className="w-full rounded-xl border hairline bg-white px-3 py-2 text-sm text-navy-900"
                />
                <fieldset>
                  <legend className="text-xs text-slate-600">Vous souhaitez plutôt :</legend>
                  <div className="mt-1 flex flex-wrap gap-x-4">
                    {MODALITES.map((m) => (
                      <label key={m.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-navy-900">
                        <input type="radio" name="devis-modalite" className="h-4 w-4 accent-navy-900" checked={modalite === m.id} onChange={() => setModalite(m.id)} />
                        {m.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </Disclosure>
            </div>
          )}

          <div className="mt-4">
            {demandes ? (
              <>
                <button type="button" disabled={busy} onClick={() => void demander()} className={principal}>
                  Demander un devis personnalisé
                </button>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  {user?.email ? `Nous vous répondrons à ${user.email}${profile?.phone ? ` ou au ${profile.phone}` : ""}. ` : ""}
                  Aucun paiement ici : rien n’est engagé sans votre accord.
                </p>
              </>
            ) : (
              <>
                <Link to="/contact" className={principal}>
                  Demander un devis personnalisé
                </Link>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  {demo ? "Démonstration : aucune demande n’est enregistrée ici." : "Pour le moment, la demande se fait depuis la page Contact."} Dites-nous simplement ce qui vous intéresse.
                </p>
              </>
            )}
            <p role="status" aria-live="polite" className={`mt-2 text-sm ${erreur ? "text-red-700" : "text-navy-900"}`}>
              {erreur ?? (envoyee ? "Votre demande est envoyée. Vous la retrouvez ici, avec son suivi." : "")}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
