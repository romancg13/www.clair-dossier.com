import { useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { classer, lireAssistance, type AccesAssistance } from '../../lib/assistance';
import {
  dateHeure,
  droitsAccordables,
  droitsEnClair,
  lireAcces,
  reglerDroits,
  type AccesDossier,
  type Cible,
  type Droit,
} from '../../lib/organisation';
import { aide, Bascule, champ, EtatLecture, etiquette, Retour, useAction, useLecture, type Action } from './commun';
import { EditeurDroits } from './EditeurDroits';

/**
 * « Qui a accès » à un dossier. `droits` vient de useMesDroits : null (migration absente) = rien n'est affiché.
 * `titulaireId` = dossier.user_id ; `onChange` relit les droits de la personne après une modification.
 */
export function DossierAcces({
  dossierId,
  titulaireId,
  droits,
  onChange,
}: {
  dossierId: string;
  titulaireId: string;
  droits: Droit[] | null | undefined;
  onChange?: () => void;
}) {
  const titre = useId();
  // L'accès de l'assistance n'est lisible que par un responsable : illisible, il n'est pas affiché.
  const assistance = useLecture(droits?.length ? `${titulaireId}/${dossierId}` : null, () => lireAssistance(titulaireId));
  if (droits === null || droits?.length === 0) return null;
  const enCours = classer(assistance.valeur ?? [], Date.now()).enCours.filter((a) => a.dossiers.includes(dossierId));
  return (
    <section aria-labelledby={titre} className="space-y-4 rounded-2xl border hairline bg-white p-5 shadow-card sm:p-7">
      <h2 id={titre} className="font-display text-2xl font-semibold text-navy-900">
        Accès au dossier
      </h2>
      {droits === undefined ? (
        <p role="status" className={aide}>
          Chargement : vos droits…
        </p>
      ) : (
        <>
          <p className={aide}>Vos droits : {droitsEnClair(droits)}.</p>
          <AccesEquipes dossierId={dossierId} mesDroits={droits} onChange={onChange} />
          <AssistanceDuDossier acces={enCours} />
        </>
      )}
    </section>
  );
}

function AssistanceDuDossier({ acces }: { acces: AccesAssistance[] }) {
  if (acces.length === 0) return null;
  return (
    <div className="rounded-xl border hairline-gold bg-gold-500/10 px-4 py-3 text-sm text-navy-900">
      <ul className="space-y-1">
        {acces.map((a) => (
          <li key={a.id}>
            Assistance : {a.intervenant} peut consulter ce dossier{a.expire_at ? ` jusqu'au ${dateHeure(a.expire_at)}` : ''}.
          </li>
        ))}
      </ul>
      <Link to="/compte#confidentialite-assistance" className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
        Gérer ou révoquer dans Mon compte
      </Link>
    </div>
  );
}

/** Droits des équipes et des membres sur un dossier ; sert aussi dans l'écran Organisation. */
export function AccesEquipes({ dossierId, mesDroits, onChange }: { dossierId: string; mesDroits: Droit[]; onChange?: () => void }) {
  const lecture = useLecture<AccesDossier>(dossierId, () => lireAcces(dossierId));
  const action = useAction(async () => {
    await lecture.relire();
    onChange?.();
  });
  return (
    <div className="space-y-3">
      <EtatLecture lecture={lecture} quoi="accès au dossier" />
      {lecture.valeur && (
        <VueAcces
          acces={lecture.valeur}
          mesDroits={mesDroits}
          action={action}
          onRegler={(cible, droits) =>
            action.lancer(() => reglerDroits(dossierId, cible, droits), droits.length ? `Droits enregistrés : ${cible.nom}.` : `Accès retiré : ${cible.nom}.`)
          }
        />
      )}
    </div>
  );
}

export function VueAcces({
  acces,
  mesDroits,
  action,
  onRegler,
}: {
  acces: AccesDossier;
  mesDroits: Droit[];
  action: Pick<Action, 'encours' | 'retour'>;
  onRegler: (cible: Cible, droits: Droit[]) => Promise<boolean>;
}) {
  const [ouverte, setOuverte] = useState<string | null>(null);
  const retour = useRef<HTMLDivElement>(null);
  const { gestion, lignes, disponibles } = acces;
  const peutOuvrir = droitsAccordables(gestion, mesDroits, null);

  if (!gestion && !mesDroits.includes('gerer') && !mesDroits.includes('partager')) {
    return <p className={aide}>Les accès à ce dossier sont réglés par un responsable de votre organisation.</p>;
  }
  const enregistrer = async (cible: Cible, droits: Droit[]) => {
    if (await onRegler(cible, droits)) {
      setOuverte(null);
      retour.current?.focus();
    }
  };
  const nouvelle = disponibles.find((d) => d.id === ouverte);
  return (
    <div className="space-y-3">
      <Retour action={action} cible={retour} />
      {lignes.length === 0 ? (
        <p className={aide}>
          {disponibles.length === 0
            ? "Aucun collaborateur n'a accès à ce dossier. Les membres et les équipes se créent dans Mon compte, rubrique « Droits d'accès »."
            : "Aucune équipe ni aucun membre n'a encore accès à ce dossier."}
        </p>
      ) : (
        <ul className="divide-y divide-cream-200">
          {lignes.map((l) => {
            const accordables = droitsAccordables(gestion, mesDroits, l.droits);
            return (
              <li key={l.id} className="space-y-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium break-words text-navy-900">
                      {l.nom} <span className="font-normal text-slate-500">({l.type === 'equipe' ? 'équipe' : 'membre'})</span>
                    </p>
                    <p className="text-slate-600">{droitsEnClair(l.droits)}</p>
                  </div>
                  {accordables.length > 0 && (
                    <Bascule ouvert={ouverte === l.id} texte="Modifier" objet={l.nom} onClick={() => setOuverte(ouverte === l.id ? null : l.id)} />
                  )}
                </div>
                {ouverte === l.id && (
                  <EditeurDroits
                    key={l.droits.join()}
                    nom={l.nom}
                    actuels={l.droits}
                    accordables={accordables}
                    encours={action.encours}
                    onEnregistrer={(d) => void enregistrer(l, d)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {disponibles.length > 0 && peutOuvrir.length > 0 && (
        <AjoutAcces disponibles={disponibles} choisie={nouvelle} onChoisir={setOuverte}>
          {nouvelle && (
            <EditeurDroits
              key={nouvelle.id}
              nom={nouvelle.nom}
              actuels={null}
              accordables={peutOuvrir}
              encours={action.encours}
              onEnregistrer={(d) => void enregistrer(nouvelle, d)}
            />
          )}
        </AjoutAcces>
      )}
    </div>
  );
}

function AjoutAcces({
  disponibles,
  choisie,
  onChoisir,
  children,
}: {
  disponibles: Cible[];
  choisie: Cible | undefined;
  onChoisir: (id: string | null) => void;
  children: ReactNode;
}) {
  const id = useId();
  const groupes = [
    { nom: 'Équipes', cibles: disponibles.filter((d) => d.type === 'equipe') },
    { nom: 'Membres', cibles: disponibles.filter((d) => d.type === 'membre') },
  ];
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className={etiquette}>
          Donner accès à
        </label>
        <select id={id} value={choisie?.id ?? ''} onChange={(e) => onChoisir(e.target.value || null)} className={champ}>
          <option value="">Choisir une équipe ou un membre</option>
          {groupes
            .filter((g) => g.cibles.length > 0)
            .map((g) => (
              <optgroup key={g.nom} label={g.nom}>
                {g.cibles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </optgroup>
            ))}
        </select>
      </div>
      {children}
    </div>
  );
}
