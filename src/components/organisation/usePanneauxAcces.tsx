import { useId, useState, type ReactNode } from 'react';
import { CONTACT_EMAIL, PHONE_DISPLAY, PHONE_HREF } from '../../data/contact';
import { comptesGeres, lireOrganisations, type Compte } from '../../lib/organisation';
import { AssistancePanel } from './AssistancePanel';
import { aide, champ, EtatLecture, etiquette, useLecture } from './commun';
import { JournalAcces } from './JournalAcces';
import { OrganisationPanel } from './OrganisationPanel';

/**
 * Contenu des rubriques « Droits d'accès » et « Assistance » de ConfidentialiteDonnees.
 * undefined = garder le texte par défaut (migration absente, ou personne qui ne gère aucun accès pour l'assistance).
 * `possedeDossiers` : au moins un dossier dont user_id est la personne connectée.
 * `onChange` : l'appartenance a pu changer (départ, invitation acceptée), la liste des dossiers est à relire.
 */
export function usePanneauxAcces(userId: string | undefined, possedeDossiers: boolean, onChange: () => void = () => {}): { droitsAcces?: ReactNode; assistance?: ReactNode } {
  const lecture = useLecture(userId ?? null, lireOrganisations);
  const [choisi, setChoisi] = useState<string | null>(null);
  const organisations = lecture.valeur;
  if (!userId || organisations === null) return {};
  if (organisations === undefined) return { droitsAcces: <EtatLecture lecture={lecture} quoi="droits d'accès" /> };

  const relire = async () => {
    await lecture.relire();
    onChange();
  };
  const comptes = comptesGeres(organisations, userId, possedeDossiers);
  const compte = comptes.find((c) => c.titulaireId === choisi) ?? comptes.at(0) ?? null;
  const choix = compte && comptes.length > 1 ? <ChoixCompte comptes={comptes} compte={compte} onChange={setChoisi} /> : null;
  return {
    droitsAcces: (
      <div className="space-y-5">
        {choix}
        <OrganisationPanel organisations={organisations} compte={compte} relire={relire} />
      </div>
    ),
    assistance: compte ? (
      <div className="space-y-5">
        {choix}
        <AssistancePanel key={compte.titulaireId} compte={compte} userId={userId} />
        <JournalAcces compte={compte} />
        <Contact />
      </div>
    ) : undefined,
  };
}

function ChoixCompte({ comptes, compte, onChange }: { comptes: Compte[]; compte: Compte; onChange: (titulaireId: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={etiquette}>
        Dossiers concernés
      </label>
      <select id={id} value={compte.titulaireId} onChange={(e) => onChange(e.target.value)} className={champ}>
        {comptes.map((c) => (
          <option key={c.titulaireId} value={c.titulaireId}>
            {c.nom}
          </option>
        ))}
      </select>
    </div>
  );
}

function Contact() {
  const lien = 'font-medium text-navy-900 underline underline-offset-2';
  return (
    <p className={aide}>
      Une question ?{' '}
      <a href={PHONE_HREF} className={lien}>
        {PHONE_DISPLAY}
      </a>{' '}
      ou{' '}
      <a href={`mailto:${CONTACT_EMAIL}`} className={`break-all ${lien}`}>
        {CONTACT_EMAIL}
      </a>
      . Ne joignez aucune pièce de dossier à votre message.
    </p>
  );
}
