import { useCallback, useEffect, useRef, useState } from "react";
import { PagesPiece } from "../assistance/VisionneuseAssistance";

/**
 * Pièce affichée page par page dans une fenêtre : le serveur revérifie le droit à chaque page.
 * `lienDirect` : ancien lien signé du titulaire, demandé seulement si la fonction « fichier » n'est pas en service.
 */
export function VisionneusePiece({
  piece,
  lienDirect,
  onRefus,
  onFermer,
}: {
  piece: { id: string; nom: string };
  lienDirect: (() => Promise<string | null>) | null;
  /** Accès refusé : les droits affichés sont à relire. */
  onRefus: () => void;
  onFermer: () => void;
}) {
  const fenetre = useRef<HTMLDialogElement>(null);
  const [lien, setLien] = useState<string | null>(null);
  const rappels = useRef({ lienDirect, onRefus });
  useEffect(() => {
    rappels.current = { lienDirect, onRefus };
  });
  useEffect(() => {
    if (!fenetre.current?.open) fenetre.current?.showModal();
  }, []);
  const surRefus = useCallback((code: string) => {
    if (code === "acces_refuse") rappels.current.onRefus();
    // Fonction non déployée : le navigateur n'en voit souvent qu'une erreur réseau (requête préalable refusée).
    if (code === "fonction_absente" || code === "reseau") void rappels.current.lienDirect?.().then(setLien);
  }, []);

  return (
    <dialog
      ref={fenetre}
      aria-label={`Pièce : ${piece.nom}`}
      onClose={onFermer}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-4xl overflow-y-auto rounded-2xl border hairline bg-white p-4 text-navy-900 shadow-card-hover backdrop:bg-navy-900/60 sm:p-6"
    >
      {/* close() et non un démontage direct : le navigateur rend le focus au bouton d'origine. */}
      <button
        type="button"
        onClick={() => fenetre.current?.close()}
        className="inline-flex min-h-11 items-center rounded-full border hairline-strong bg-white px-4 py-2 text-sm font-semibold text-navy-900 hover:bg-cream-100"
      >
        Fermer
      </button>
      {lien ? (
        <p role="status" className="mt-4 text-sm leading-relaxed text-slate-600">
          L'affichage page par page n'est pas encore en service.{" "}
          <a href={lien} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-navy-900 underline underline-offset-4">
            Ouvrir le fichier dans un nouvel onglet
          </a>
        </p>
      ) : (
        <PagesPiece piece={piece} surRefus={surRefus} />
      )}
    </dialog>
  );
}
