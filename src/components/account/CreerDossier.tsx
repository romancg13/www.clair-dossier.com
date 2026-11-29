// Premier bloc de « Mon compte » : un bouton principal unique et une zone de dépôt.
// Les fichiers choisis (glisser-déposer, sélection ou photo) partent vers la création rapide (/dossier/nouveau)
// par la réserve en mémoire de src/lib/depot-rapide.ts : rien n'est envoyé ni stocké ici.
import { useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { NEW_DOSSIER_PATH } from '../../lib/cta';
import { deposerPourCreation } from '../../lib/depot-rapide';
import { ArrowRightIcon } from '../icons';

// Mêmes formats que le dépôt de la création de dossier, qui reste seule à les contrôler.
const FORMATS = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt,.zip';
const choix = 'inline-flex min-h-11 items-center justify-center rounded-full border hairline-strong bg-white px-2 py-2 text-sm font-medium text-navy-900 transition-colors hover:border-gold-500';

export function CreerDossier() {
  const navigate = useNavigate();
  const [survol, setSurvol] = useState(false);
  const fichiers = useRef<HTMLInputElement>(null);
  const photo = useRef<HTMLInputElement>(null);

  const partir = (liste: FileList | null) => {
    const files = Array.from(liste ?? []);
    if (files.length === 0) return;
    deposerPourCreation(files);
    navigate(NEW_DOSSIER_PATH);
  };
  const glisser = (e: DragEvent, actif: boolean) => {
    e.preventDefault();
    setSurvol(actif);
  };

  return (
    <section aria-label="Créer un dossier" className="mt-6">
      <Link
        to={NEW_DOSSIER_PATH}
        className="sheen inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-gold-500 px-6 py-3 text-base font-semibold text-navy-900 shadow-gold transition-transform hover:-translate-y-0.5 sm:w-auto"
      >
        Créer un dossier
        <ArrowRightIcon width={16} height={16} strokeWidth={2} />
      </Link>
      <div
        onDragOver={(e) => glisser(e, true)}
        onDragLeave={(e) => glisser(e, false)}
        onDrop={(e) => {
          glisser(e, false);
          partir(e.dataTransfer.files);
        }}
        className={`mt-3 rounded-2xl border-2 border-dashed px-3 py-4 text-center transition-colors ${survol ? 'border-gold-500 bg-gold-500/10' : 'hairline-strong bg-white'}`}
      >
        <p className="font-display text-lg font-semibold text-navy-900">Déposez vos documents ici</p>
        <div className="mx-auto mt-3 grid max-w-sm grid-cols-2 gap-2">
          <button type="button" className={choix} onClick={() => fichiers.current?.click()}>
            Choisir des fichiers
          </button>
          <button type="button" className={choix} onClick={() => photo.current?.click()}>
            Prendre une photo
          </button>
        </div>
        <input ref={fichiers} type="file" multiple accept={FORMATS} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => partir(e.target.files)} />
        <input ref={photo} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => partir(e.target.files)} />
      </div>
    </section>
  );
}
