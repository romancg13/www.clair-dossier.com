import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { FichierErreur, imagePage } from "../../lib/fichier";
import { formatBytes } from "../../lib/dossier-workspace";
import { STATUS_LABELS } from "../admin/suivi";
import {
  estAutorise,
  surveiller,
  tempsRestant,
  type DossierConsulte,
  type MotifFin,
  type PieceConsultee,
} from "./assistance";

/**
 * Visionneuse d'un dossier accordé par le client. Pièces affichées page par page, en images ; aucun original,
 * aucun export. Rien n'est écrit dans le navigateur : à la fin de l'accès, l'état est vidé et les images libérées.
 */

const bouton =
  "inline-flex min-h-[44px] items-center justify-center rounded-full border hairline-strong bg-white px-4 py-2 text-sm font-medium text-navy-900 hover:bg-cream-100 disabled:opacity-50";
const surtitre = "font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700";

/** Délai au-delà duquel une vérification sans réponse ferme l'affichage. */
const DELAI_VERIFICATION_MS = 8_000;

type Vue = { etape: "chargement" } | { etape: "ouvert"; dossier: DossierConsulte } | { etape: "fin"; motif: MotifFin };

const bloquer = (e: React.SyntheticEvent) => e.preventDefault();
const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

export function VisionneuseAssistance({ dossierId, onFermer }: { dossierId: string; onFermer: () => void }) {
  const [vue, setVue] = useState<Vue>({ etape: "chargement" });
  const [piece, setPiece] = useState<PieceConsultee | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const surveillance = useRef<ReturnType<typeof surveiller> | null>(null);

  useEffect(() => {
    const terminer = (motif: MotifFin) => {
      setPiece(null);
      setVue({ etape: "fin", motif });
    };
    const suivi = surveiller({
      verifier: async () => {
        const { data, error } = await supabase
          .rpc("assistance_verifier", { p_dossier: dossierId })
          .abortSignal(AbortSignal.timeout(DELAI_VERIFICATION_MS));
        if (error) throw new Error("VERIFICATION_IMPOSSIBLE");
        return data;
      },
      surExpiration: (expireAt) =>
        setVue((v) => (v.etape === "ouvert" ? { ...v, dossier: { ...v.dossier, expire_at: expireAt } } : v)),
      surFin: terminer,
      fenetre: window,
      document,
    });
    surveillance.current = suivi;
    let actif = true;
    void (async () => {
      const { data, error } = await supabase.rpc("assistance_consulter_dossier", { p_dossier: dossierId });
      if (!actif) return;
      if (error || !estAutorise(data)) {
        suivi.arreter();
        terminer(error ? "indisponible" : "termine");
        return;
      }
      // Une révocation constatée pendant le chargement l'emporte.
      setVue((v) => (v.etape === "chargement" ? { etape: "ouvert", dossier: data as DossierConsulte } : v));
    })();
    return () => {
      actif = false;
      suivi.arreter();
    };
  }, [dossierId]);

  const verifier = useCallback(() => void surveillance.current?.verifier(), []);

  // Clavier et lecteur d'écran : le titre reçoit le focus à l'ouverture et à la fin de l'accès.
  useEffect(() => {
    titre.current?.focus();
  }, [vue.etape]);

  if (vue.etape === "chargement") {
    return <p role="status" className="mt-8 text-sm text-slate-500">Ouverture du dossier…</p>;
  }

  if (vue.etape === "fin") {
    return (
      <div role="alert" className="mt-8 rounded-2xl border hairline bg-white p-6 shadow-card">
        <h2 ref={titre} tabIndex={-1} className="font-display text-2xl font-semibold text-navy-900">
          Accès terminé
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          {vue.motif === "termine"
            ? "Cet accès a expiré, a été révoqué ou n'a pas été accordé. Le contenu a été retiré de l'écran."
            : "L'accès n'a pas pu être vérifié auprès du serveur. Par précaution, le contenu a été retiré de l'écran ; vous pouvez rouvrir le dossier si l'accès est toujours en cours."}
        </p>
        <button type="button" onClick={onFermer} className={`${bouton} mt-4`}>
          Revenir à mes accès
        </button>
      </div>
    );
  }

  const { dossier, pieces, echeances, analyse, expire_at } = vue.dossier;
  return (
    <>
      <p className="hidden print:block">Impression désactivée pour les dossiers ouverts en assistance.</p>
      <article
        aria-labelledby="assistance-dossier"
        onCopy={bloquer}
        onCut={bloquer}
        onContextMenu={bloquer}
        onDragStart={bloquer}
        className="mt-8 select-none space-y-6 [-webkit-touch-callout:none] print:hidden"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border hairline-gold bg-gold-500/10 p-5">
          <div className="min-w-0 flex-1 basis-60">
            <p className={surtitre}>Assistance · consultation seule, journalisée</p>
            <h2 id="assistance-dossier" ref={titre} tabIndex={-1} className="mt-1 break-words font-display text-2xl font-semibold text-navy-900">
              {dossier.intitule || "Dossier sans titre"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {STATUS_LABELS[dossier.statut] ?? dossier.statut} · créé le {jour(dossier.cree_le)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <CompteARebours expireAt={expire_at} surZero={verifier} />
            <button type="button" onClick={onFermer} className={bouton}>
              Fermer le dossier
            </button>
          </div>
        </header>

        <section aria-labelledby="assistance-pieces" className="rounded-2xl border hairline bg-white p-5 shadow-card sm:p-6">
          <h3 id="assistance-pieces" className={surtitre}>Pièces ({pieces.length})</h3>
          {pieces.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Aucune pièce dans ce dossier.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {pieces.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={piece?.id === p.id}
                    onClick={() => setPiece(p)}
                    className={`flex min-h-[44px] w-full flex-wrap items-center justify-between gap-x-3 rounded-xl border px-4 py-2.5 text-left text-sm text-navy-900 ${
                      piece?.id === p.id ? "hairline-gold bg-gold-500/10" : "hairline bg-cream-50 hover:bg-cream-100"
                    }`}
                  >
                    <span className="min-w-0 break-words">{p.nom}</span>
                    <span className="text-xs text-slate-500">{formatBytes(p.octets)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {piece && <PagesPiece key={piece.id} piece={piece} surRefus={verifier} />}
        </section>

        {analyse?.contenu?.summary_short && (
          <section aria-labelledby="assistance-synthese" className="rounded-2xl border hairline bg-white p-5 shadow-card sm:p-6">
            <h3 id="assistance-synthese" className={surtitre}>Synthèse publiée · révision {analyse.revision}</h3>
            <p className="mt-3 text-sm leading-relaxed text-navy-900">{analyse.contenu.summary_short}</p>
            <p className="mt-2 text-xs text-slate-500">
              Générée par intelligence artificielle, à vérifier
              {analyse.relue_le ? ` · relue le ${jour(analyse.relue_le)}` : ""}.
            </p>
          </section>
        )}

        {echeances.length > 0 && (
          <section aria-labelledby="assistance-echeances" className="rounded-2xl border hairline bg-white p-5 shadow-card sm:p-6">
            <h3 id="assistance-echeances" className={surtitre}>Échéances ({echeances.length})</h3>
            <ul className="mt-3 space-y-1.5 text-sm text-navy-900">
              {echeances.map((e, i) => (
                <li key={`${e.date}-${i}`} className="break-words">
                  {e.date ? jour(e.date) : "Sans date"} — {e.intitule}
                  {e.faite ? " (faite)" : ""}
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </>
  );
}

/** Horloge isolée : seul ce bloc se redessine chaque seconde. À zéro, le serveur tranche. */
function CompteARebours({ expireAt, surZero }: { expireAt: string; surZero: () => void }) {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setMaintenant(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const ecoule = Date.parse(expireAt) <= maintenant;
  useEffect(() => {
    if (ecoule) surZero();
  }, [ecoule, surZero]);
  return (
    <p role="timer" aria-label="Temps d'accès restant" className="font-mono text-sm tabular-nums text-navy-900">
      {ecoule ? "Vérification de l'accès…" : `Reste ${tempsRestant(expireAt, maintenant)}`}
    </p>
  );
}

/** Une pièce, page par page, en images. `surRefus` reçoit le code du refus ou de la panne ; il doit être stable. */
export function PagesPiece({ piece, surRefus }: { piece: Pick<PieceConsultee, "id" | "nom">; surRefus: (code: string) => void }) {
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [url, setUrl] = useState<string | null>(null);
  const [echec, setEchec] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);
  const [agrandi, setAgrandi] = useState(false);

  useEffect(() => {
    const controle = new AbortController();
    let affichee: string | null = null;
    setUrl(null);
    setEchec(null);
    imagePage(piece.id, page, controle.signal).then(
      (image) => {
        if (controle.signal.aborted) {
          URL.revokeObjectURL(image.url);
          return;
        }
        affichee = image.url;
        setUrl(image.url);
        setPages(Math.max(1, image.pages));
      },
      (e: unknown) => {
        if (controle.signal.aborted) return;
        setEchec(e instanceof FichierErreur ? e.message : "Cette page n'a pas pu être affichée.");
        surRefus(e instanceof FichierErreur ? e.code : ""); // Refus ou panne : on demande tout de suite si l'accès tient encore.
      },
    );
    return () => {
      controle.abort();
      if (affichee) URL.revokeObjectURL(affichee);
    };
  }, [piece.id, page, essai, surRefus]);

  const position = `Page ${page} sur ${pages}`;
  return (
    <div className="mt-5 border-t hairline pt-5">
      <h4 className="break-words text-sm font-medium text-navy-900">{piece.nom}</h4>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={page <= 1} onClick={() => setPage((n) => n - 1)} className={bouton}>
          Page précédente
        </button>
        <button type="button" disabled={page >= pages} onClick={() => setPage((n) => n + 1)} className={bouton}>
          Page suivante
        </button>
        <button type="button" aria-pressed={agrandi} onClick={() => setAgrandi((v) => !v)} className={bouton}>
          Agrandir
        </button>
        <p role="status" className="text-sm text-slate-500">
          {echec ? "Page indisponible" : url ? position : "Chargement de la page…"}
        </p>
      </div>
      {echec ? (
        <div className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          <p>{echec}</p>
          <button type="button" onClick={() => setEssai((n) => n + 1)} className={`${bouton} mt-2`}>
            Réessayer
          </button>
        </div>
      ) : (
        <div
          role="region"
          aria-label={`${piece.nom}, ${position}`}
          tabIndex={0}
          className="mt-3 max-h-[80vh] min-h-[12rem] overflow-auto rounded-xl border hairline bg-cream-100"
        >
          {url && (
            <img
              src={url}
              alt={`${position} de la pièce ${piece.nom} (image, texte non lisible par un lecteur d'écran)`}
              draggable={false}
              className={`pointer-events-none mx-auto block h-auto ${agrandi ? "w-[200%] max-w-none" : "w-full max-w-3xl"}`}
            />
          )}
        </div>
      )}
    </div>
  );
}
