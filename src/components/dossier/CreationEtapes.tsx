// Création d'un dossier en deux étapes (src/pages/DossierFlow.tsx) :
// 1. « Déposez vos documents » — 2. « Créer mon dossier ».
// Les questions de l'ancien parcours restent disponibles, repliées sous « Préciser (facultatif) ».
import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRightIcon, CheckIcon } from "../icons";
import { ACCEPT_ATTR, formatBytes } from "../../lib/dossier-workspace";
import { CATEGORIES, PROFILS, fieldsFor, type Category, type Profil } from "../../../packages/core/src/index";

const REVIEW_OPTION_TEXT =
  "la demande est indiquée sur votre dossier (« Préavis juridique demandé »).";

const carte = "rounded-2xl border hairline bg-white p-6 shadow-card sm:p-9";
const etiquette = "font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500";
const champ =
  "mt-2 w-full rounded-xl border hairline bg-cream-50 px-4 py-3 text-sm text-navy-900 focus:border-gold-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold-500/20";
const boutonPrincipal =
  "sheen inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 shadow-gold transition-all duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50";
const boutonPhoto =
  "mt-3 hidden min-h-[48px] w-full cursor-pointer items-center justify-center rounded-full bg-cream-100 px-5 py-3 text-sm font-medium text-navy-900 transition-colors hover:bg-cream-200 focus-within:ring-2 focus-within:ring-gold-500 pointer-coarse:flex";
const lienDiscret =
  "inline-flex min-h-[44px] items-center text-sm font-medium text-navy-900 underline underline-offset-4 hover:text-gold-700";

/** Liste des fichiers du lot : nom, taille, retrait, doublon signalé. */
export function ListeFichiers({
  files,
  doublons,
  onRemove,
}: {
  files: File[];
  doublons: boolean[];
  onRemove?: (index: number) => void;
}) {
  if (!files.length) return null;
  return (
    <ul className="mt-5 space-y-2" aria-label="Documents à déposer">
      {files.map((f, i) => (
        <li
          key={`${f.name}-${f.size}-${i}`}
          className="flex items-center justify-between gap-3 rounded-xl border hairline bg-cream-50 py-1.5 pl-4 pr-2 text-sm"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-navy-900">{f.name}</span>
            <span className="block text-xs text-slate-500">
              {formatBytes(f.size)}
              {doublons[i] && <span className="font-medium text-amber-700"> · Déjà dans la liste</span>}
            </span>
          </span>
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Retirer ${f.name}`}
              className="inline-flex min-h-[44px] shrink-0 items-center px-3 text-xs font-medium text-slate-500 hover:text-red-600"
            >
              Retirer
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Paramètre d'adresse du parcours détaillé (cinq étapes) : /dossier/nouveau?mode=detaille. */
export const MODE_DETAILLE = "detaille";

/**
 * Le choix unique en tête de la création : « Déposer mes documents » (rapide, par défaut) ou « Renseigner
 * moi-même » (parcours historique en cinq étapes). Les autres paramètres (?profil, ?type, ?brouillon) suivent.
 */
export function ChoixModeCreation({ detaille }: { detaille: boolean }) {
  const { search } = useLocation();
  const vers = (d: boolean) => {
    const q = new URLSearchParams(search);
    if (d) q.set("mode", MODE_DETAILLE);
    else q.delete("mode");
    const s = q.toString();
    return `/dossier/nouveau${s ? `?${s}` : ""}`;
  };
  const option = (actif: boolean, libelle: string, to: string) =>
    actif ? (
      <span aria-current="page" className="whitespace-nowrap rounded-full bg-navy-900 px-3 py-2 text-center font-semibold text-cream-50 sm:px-4">
        {libelle}
      </span>
    ) : (
      <Link to={to} replace className="whitespace-nowrap rounded-full px-3 py-2 text-center font-medium text-navy-900 transition-colors hover:bg-cream-100 sm:px-4">
        {libelle}
      </Link>
    );
  return (
    <nav aria-label="Façon de créer le dossier" className="mb-6 grid grid-cols-2 gap-1 rounded-full border hairline-strong bg-white p-1 text-[13px] sm:inline-grid sm:text-sm">
      {option(!detaille, "Déposer mes documents", vers(false))}
      {option(detaille, "Renseigner moi-même", vers(true))}
    </nav>
  );
}

export type Precisions = {
  category: Category;
  categoryGuessed: boolean;
  profil: Profil | undefined;
  answers: Record<string, string>;
  legalReview: boolean;
};

/** Second niveau : classement manuel, profil et questions de l'ancien parcours. Tout est facultatif. */
function Preciser({
  value,
  defaultOpen,
  onCategory,
  onProfil,
  onAnswer,
  onLegalReview,
}: {
  value: Precisions;
  defaultOpen: boolean;
  onCategory: (id: Category) => void;
  onProfil: (id: Profil) => void;
  onAnswer: (id: string, v: string) => void;
  onLegalReview: (v: boolean) => void;
}) {
  const fields = fieldsFor(value.category).filter((f) => f.id !== "situation");
  return (
    <details className="mt-6 rounded-xl bg-cream-100 px-5" open={defaultOpen || undefined}>
      <summary className="flex min-h-[48px] cursor-pointer items-center text-sm font-medium text-navy-900">
        Préciser (facultatif)
      </summary>
      <div className="space-y-5 pb-5 pt-1">
        <label className="block">
          <span className={etiquette}>Catégorie{value.categoryGuessed ? " · proposée" : ""}</span>
          <select value={value.category} onChange={(e) => onCategory(e.target.value as Category)} className={champ}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={etiquette}>Profil</span>
          <select value={value.profil ?? ""} onChange={(e) => onProfil(e.target.value as Profil)} className={champ}>
            {!value.profil && <option value="">Non précisé</option>}
            {PROFILS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {fields.map((f) => (
          <label key={f.id} className="block">
            <span className={etiquette}>{f.label}</span>
            <input
              type={f.type === "date" ? "date" : "text"}
              value={value.answers[f.id] ?? ""}
              onChange={(e) => onAnswer(f.id, e.target.value)}
              className={champ}
            />
            {f.help && <span className="mt-1.5 block text-xs italic text-slate-500">{f.help}</span>}
          </label>
        ))}
        {/* Option : demande de préavis juridique (impayé / pré-contentieux uniquement) */}
        {value.category === "impaye-precontentieux" && (
          <label className="flex min-h-[44px] cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={value.legalReview}
              onChange={(e) => onLegalReview(e.target.checked)}
              className="mt-1 h-4 w-4 accent-gold-500"
            />
            <span className="text-sm leading-relaxed text-navy-900">
              <span className="font-semibold">Option — signaler un besoin d’avis juridique</span> : {REVIEW_OPTION_TEXT}
            </span>
          </label>
        )}
      </div>
    </details>
  );
}

/** Étape 1 — « Déposez vos documents ». Aucun champ obligatoire. */
export function EtapeDepot({
  files,
  doublons,
  uploadError,
  title,
  proposedTitle,
  description,
  precisions,
  precisionsOpen,
  notice,
  onAdd,
  onPhoto,
  onRemove,
  onTitle,
  onDescription,
  onCategory,
  onProfil,
  onAnswer,
  onLegalReview,
  onNext,
}: {
  files: File[];
  doublons: boolean[];
  uploadError: string | null;
  title: string;
  proposedTitle: string;
  description: string;
  precisions: Precisions;
  precisionsOpen: boolean;
  notice: ReactNode;
  onAdd: (files: File[]) => void;
  onPhoto: (files: File[]) => void;
  onRemove: (index: number) => void;
  onTitle: (v: string) => void;
  onDescription: (v: string) => void;
  onCategory: (id: Category) => void;
  onProfil: (id: Profil) => void;
  onAnswer: (id: string, v: string) => void;
  onLegalReview: (v: boolean) => void;
  onNext: () => void;
}) {
  const [survol, setSurvol] = useState(false);
  return (
    <div className={carte}>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setSurvol(true);
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSurvol(false);
          onAdd(Array.from(e.dataTransfer.files));
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors hover:border-gold-500 hover:bg-white focus-within:border-gold-500 focus-within:ring-2 focus-within:ring-gold-500/30 ${
          survol ? "border-gold-500 bg-white" : "hairline-strong bg-cream-50"
        }`}
      >
        <span className="font-display text-xl font-semibold text-navy-900">Choisir des fichiers</span>
        <span className="text-xs text-slate-500">ou glissez-les ici · PDF, photos, Word</span>
        <input
          type="file"
          multiple
          accept={`${ACCEPT_ATTR},.zip`}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) onAdd(Array.from(e.target.files));
            e.currentTarget.value = "";
          }}
        />
      </label>

      {/* Photo depuis le téléphone : proposée sur les écrans tactiles seulement. */}
      <label className={boutonPhoto}>
        Prendre une photo
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) onPhoto(Array.from(e.target.files));
            e.currentTarget.value = "";
          }}
        />
      </label>

      {uploadError && (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {uploadError}
        </p>
      )}

      <ListeFichiers files={files} doublons={doublons} onRemove={onRemove} />

      <div className="mt-7 space-y-5">
        <label className="block">
          <span className={etiquette}>Nom du dossier (facultatif)</span>
          <input
            type="text"
            value={title}
            onChange={(e) => onTitle(e.target.value)}
            placeholder={proposedTitle}
            maxLength={120}
            className={champ}
          />
          {!title.trim() && (
            <span className="mt-1.5 block text-xs text-slate-500">
              Sans nom, votre dossier s’appellera « {proposedTitle} ».
            </span>
          )}
        </label>
        <label className="block">
          <span className={etiquette}>Description (facultatif)</span>
          <textarea
            value={description}
            onChange={(e) => onDescription(e.target.value)}
            rows={description.includes("\n") ? 3 : 1}
            placeholder="Ex. Facture non réglée"
            className={`${champ} field-sizing-content block min-h-[46px] resize-none`}
          />
        </label>
      </div>

      <Preciser
        value={precisions}
        defaultOpen={precisionsOpen}
        onCategory={onCategory}
        onProfil={onProfil}
        onAnswer={onAnswer}
        onLegalReview={onLegalReview}
      />

      {notice}

      <div className="mt-8 flex flex-col-reverse gap-3 border-t hairline pt-6 sm:flex-row sm:items-center sm:justify-between">
        {files.length === 0 ? (
          <button type="button" onClick={onNext} className={`${lienDiscret} justify-center`}>
            Créer sans document pour l’instant
          </button>
        ) : (
          <span />
        )}
        <button type="button" onClick={onNext} disabled={files.length === 0} className={boutonPrincipal}>
          Continuer
          <ArrowRightIcon width={14} height={14} strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}

export type ChoixProche = "nouveau" | "ajouter";

/** Étape 2 — « Créer mon dossier » : confirmation des fichiers, un seul bouton. */
export function EtapeCreation({
  title,
  provisional,
  categoryLabel,
  files,
  doublons,
  proche,
  choix,
  submitting,
  progress,
  error,
  notice,
  onChoix,
  onRemove,
  onBack,
  onSubmit,
}: {
  title: string;
  provisional: boolean;
  categoryLabel: string;
  files: File[];
  doublons: boolean[];
  proche: { title: string | null } | null;
  choix: ChoixProche;
  submitting: boolean;
  progress: string | null;
  error: string | null;
  notice: ReactNode;
  onChoix: (c: ChoixProche) => void;
  onRemove: (index: number) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const ajouter = Boolean(proche) && choix === "ajouter";
  return (
    <div className={carte}>
      <p className={etiquette}>{categoryLabel}</p>
      <h2 className="mt-2 font-display text-2xl font-semibold leading-tight text-navy-900 sm:text-3xl">{title}</h2>
      {provisional && <p className="mt-1.5 text-xs text-slate-500">Nom proposé. Vous pourrez le changer.</p>}

      {files.length ? (
        <>
          <p className="mt-7 text-sm font-medium text-navy-900">
            {files.length} document{files.length > 1 ? "s" : ""}
          </p>
          <ListeFichiers files={files} doublons={doublons} onRemove={submitting ? undefined : onRemove} />
        </>
      ) : (
        <p className="mt-7 rounded-xl bg-cream-100 px-4 py-3 text-sm text-navy-900">
          Aucun document pour l’instant. Vous pourrez en ajouter depuis votre dossier.
        </p>
      )}

      {proche && (
        <fieldset className="mt-6 rounded-xl border hairline-gold bg-gold-500/10 px-4 py-3">
          <legend className="px-1 text-sm font-medium text-navy-900">
            Un dossier au nom proche existe déjà : « {proche.title} ».
          </legend>
          {(
            [
              ["nouveau", "Créer un nouveau dossier"],
              ["ajouter", "Ajouter à ce dossier"],
            ] as const
          ).map(([id, label]) => (
            <label key={id} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-navy-900">
              <input
                type="radio"
                name="dossier-proche"
                checked={choix === id}
                disabled={submitting}
                onChange={() => onChoix(id)}
                className="h-4 w-4 accent-gold-500"
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}

      {notice}
      {error && (
        <p className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      <div className="mt-8 flex flex-col-reverse gap-3 border-t hairline pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={onBack} disabled={submitting} className={`${lienDiscret} justify-center disabled:opacity-50`}>
          ← Modifier
        </button>
        <button type="button" disabled={submitting} onClick={onSubmit} className={boutonPrincipal} aria-live="polite">
          {submitting ? (progress ?? "Création…") : ajouter ? "Ajouter à ce dossier" : "Créer mon dossier"}
          {!submitting && <ArrowRightIcon width={14} height={14} strokeWidth={2} />}
        </button>
      </div>
    </div>
  );
}

/** Dossier créé, mais des fichiers n'ont pas pu partir : ils restent proposés à renvoyer. */
export function RenvoiFichiers({
  dossierId,
  files,
  submitting,
  progress,
  onRetry,
}: {
  dossierId: string;
  files: File[];
  submitting: boolean;
  progress: string | null;
  onRetry: () => void;
}) {
  return (
    <div className={carte} role="status">
      <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-600">
        <CheckIcon width={22} height={22} strokeWidth={2.5} />
      </span>
      <h2 className="mt-5 font-display text-2xl font-semibold text-navy-900 sm:text-3xl">Votre dossier est enregistré.</h2>
      <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-700">
        {files.length > 1
          ? `${files.length} documents n’ont pas pu être envoyés. Ils sont toujours ici.`
          : "1 document n’a pas pu être envoyé. Il est toujours ici."}
      </p>
      <ListeFichiers files={files} doublons={[]} />
      <div className="mt-8 flex flex-col-reverse gap-3 border-t hairline pt-6 sm:flex-row sm:items-center sm:justify-between">
        <Link to={`/compte/dossier/${dossierId}`} className={`${lienDiscret} justify-center`}>
          Ouvrir mon dossier
        </Link>
        <button type="button" disabled={submitting} onClick={onRetry} className={boutonPrincipal} aria-live="polite">
          {submitting ? (progress ?? "Envoi…") : "Renvoyer"}
        </button>
      </div>
    </div>
  );
}
