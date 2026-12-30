import { useId, useRef, useState } from 'react';
import {
  appeler,
  lireDossiers,
  lireEquipes,
  nomDossier,
  nomPriorite,
  PRIORITES,
  type Compte,
  type DossierCompte,
  type Equipe,
  type Membre,
  type Organisation,
} from '../../lib/organisation';
import {
  aide,
  Bascule,
  bouton,
  boutonPrincipal,
  champ,
  DialogueRetrait,
  encart,
  EtatLecture,
  etiquette,
  ListeDossiers,
  Retour,
  useAction,
  useLecture,
  Volet,
  type Lecture,
} from './commun';
import { AccesEquipes } from './DossierAcces';
import { Equipes } from './Equipes';
import { Membres } from './Membres';

/**
 * Organisation dans « Mon compte », sous le titre « Droits d'accès ».
 * `compte` null : la personne ne gère aucun accès, elle voit seulement ses invitations et ses organisations.
 */
export function OrganisationPanel({
  organisations,
  compte,
  relire,
}: {
  organisations: Organisation[];
  compte: Compte | null;
  relire: () => Promise<void>;
}) {
  return (
    <div className="space-y-5">
      <Appartenances organisations={organisations} relire={relire} />
      {compte && <Gestion key={compte.titulaireId} compte={compte} relire={relire} />}
    </div>
  );
}

/** Invitations reçues et organisations rejointes. */
export function Appartenances({ organisations, relire }: { organisations: Organisation[]; relire: () => Promise<void> }) {
  const action = useAction(relire);
  const [aQuitter, setAQuitter] = useState<Organisation | null>(null);
  const retour = useRef<HTMLDivElement>(null);
  const autres = organisations.filter((o) => o.role !== 'titulaire');
  const repondre = async (o: Organisation, accepte: boolean) => {
    const faire = () => appeler('organisation_repondre', { p_membre: o.membre_id, p_accepter: accepte });
    if (await action.lancer(faire, accepte ? `Vous avez rejoint ${o.nom}.` : `Invitation de ${o.nom} refusée.`)) retour.current?.focus();
  };
  return (
    <div className="space-y-3">
      <Retour action={action} cible={retour} />
      {autres.map((o) =>
        o.statut === 'invite' ? (
          <div key={o.membre_id} className="space-y-3 rounded-xl border hairline-gold bg-gold-500/10 p-4">
            <p className="text-sm text-navy-900">
              <strong className="break-words">{o.nom}</strong> vous invite {o.role === 'admin' ? 'comme administrateur' : 'comme membre'}.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={boutonPrincipal} aria-disabled={action.encours || undefined} onClick={() => void repondre(o, true)}>
                Accepter
              </button>
              <button type="button" className={bouton} aria-disabled={action.encours || undefined} onClick={() => void repondre(o, false)}>
                Refuser
              </button>
            </div>
          </div>
        ) : (
          <div key={o.membre_id} className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 text-sm text-navy-900">
              Vous êtes {o.role === 'admin' ? 'administrateur' : 'membre'} de <strong className="break-words">{o.nom}</strong>.
            </p>
            <button
              type="button"
              className={bouton}
              aria-label={`Quitter ${o.nom}`}
              onClick={() => {
                action.effacer();
                setAQuitter(o);
              }}
            >
              Quitter
            </button>
          </div>
        ),
      )}
      <DialogueRetrait
        ouvert={aQuitter !== null}
        titre="Quitter cette organisation ?"
        confirmer="Quitter"
        encours={action.encours}
        erreur={action.retour?.ok === false ? action.retour.texte : null}
        onAnnuler={() => setAQuitter(null)}
        onConfirmer={async () => {
          if (!aQuitter) return;
          const { membre_id, nom } = aQuitter;
          if (await action.lancer(() => appeler('organisation_retirer', { p_membre: membre_id }), `Vous avez quitté ${nom}.`)) setAQuitter(null);
        }}
        repli={retour}
      >
        Vous n'aurez plus accès aux dossiers de <strong className="break-words text-navy-900">{aQuitter?.nom}</strong>. Seul un responsable pourra vous
        inviter de nouveau.
      </DialogueRetrait>
    </div>
  );
}

function Gestion({ compte, relire }: { compte: Compte; relire: () => Promise<void> }) {
  const equipes = useLecture(compte.organisationId, () => lireEquipes(compte.organisationId ?? ''));
  return (
    <div className="space-y-4">
      {compte.role === 'titulaire' && <NomOrganisation compte={compte} relire={relire} />}
      {compte.organisationId && (
        <>
          <EtatLecture lecture={equipes} quoi="membres et équipes" />
          {equipes.valeur && <VueOrganisation compte={compte} {...equipes.valeur} relire={equipes.relire} />}
        </>
      )}
    </div>
  );
}

export function VueOrganisation({ compte, membres, equipes, relire }: {
  compte: Compte;
  membres: Membre[];
  equipes: Equipe[];
  relire: () => Promise<void>;
}) {
  return (
    <div className="space-y-3">
      <Volet titre={`Membres (${membres.length})`}>
        <Membres compte={compte} membres={membres} relire={relire} />
      </Volet>
      <Volet titre={`Équipes (${equipes.length})`}>
        <Equipes compte={compte} equipes={equipes} membres={membres} relire={relire} />
      </Volet>
      <Volet titre="Accès par dossier">
        <Repartition compte={compte} />
      </Volet>
    </div>
  );
}

export function NomOrganisation({ compte, relire }: { compte: Compte; relire: () => Promise<void> }) {
  const existe = compte.organisationId !== null;
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState('');
  const action = useAction(relire);
  const retour = useRef<HTMLDivElement>(null);
  const id = useId();
  return (
    <div className="space-y-3">
      <p className={aide}>
        {existe
          ? "Un membre n'accède qu'aux dossiers pour lesquels il a reçu un droit."
          : "Vos dossiers ne sont ouverts à personne d'autre. Pour travailler à plusieurs, donnez un nom à votre organisation, puis invitez ses membres."}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {existe && <p className="min-w-0 font-medium break-words text-navy-900">{compte.nom}</p>}
        <Bascule
          ouvert={ouvert}
          texte={existe ? 'Renommer' : 'Créer mon organisation'}
          onClick={() => {
            setNom(existe ? compte.nom : '');
            setOuvert(!ouvert);
          }}
        />
      </div>
      {ouvert && (
        <form
          className={encart}
          aria-busy={action.encours}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await action.lancer(() => appeler('organisation_enregistrer', { p_nom: nom }), 'Nom enregistré.')) {
              setOuvert(false);
              retour.current?.focus();
            }
          }}
        >
          <div>
            <label htmlFor={id} className={etiquette}>
              Nom de l'organisation
            </label>
            <input id={id} required maxLength={160} autoComplete="organization" value={nom} onChange={(e) => setNom(e.target.value)} className={champ} />
          </div>
          <button type="submit" className={boutonPrincipal} aria-disabled={action.encours || undefined}>
            Enregistrer
          </button>
        </form>
      )}
      <Retour action={action} cible={retour} />
    </div>
  );
}

function Repartition({ compte }: { compte: Compte }) {
  const dossiers = useLecture(compte.titulaireId, () => lireDossiers(compte));
  return (
    <>
      <EtatLecture lecture={dossiers} quoi="dossiers" />
      {dossiers.valeur && <VueRepartition dossiers={dossiers.valeur} relire={dossiers.relire} />}
    </>
  );
}

export function VueRepartition({ dossiers, relire }: { dossiers: DossierCompte[]; relire: Lecture<unknown>['relire'] }) {
  if (dossiers.length === 0) return <p className={aide}>Aucun dossier pour le moment.</p>;
  return (
    <ListeDossiers dossiers={dossiers}>
      {(d) => (
        <Volet titre={nomDossier(d)}>
          <PrioriteDossier dossier={d} relire={relire} />
          <AccesEquipes dossierId={d.id} mesDroits={[]} onChange={() => void relire()} />
        </Volet>
      )}
    </ListeDossiers>
  );
}

function PrioriteDossier({ dossier, relire }: { dossier: DossierCompte; relire: () => Promise<void> }) {
  const [choix, setChoix] = useState(dossier.prioritePropre?.toString() ?? '');
  const action = useAction(relire);
  const retour = useRef<HTMLDivElement>(null);
  const id = useId();
  const actuelle = dossier.prioritePropre?.toString() ?? '';
  return (
    <form
      className="space-y-3"
      aria-busy={action.encours}
      onSubmit={async (e) => {
        e.preventDefault();
        const regler = () => appeler('dossier_priorite_regler', { p_dossier: dossier.id, p_priorite: choix === '' ? null : Number(choix) });
        if (await action.lancer(regler, 'Priorité enregistrée.')) retour.current?.focus();
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 grow">
          <label htmlFor={id} className={etiquette}>
            Priorité de traitement
          </label>
          <select id={id} value={choix} onChange={(e) => setChoix(e.target.value)} className={champ}>
            <option value="">
              Celle de ses équipes{dossier.prioritePropre === null ? ` (${nomPriorite(dossier.priorite).toLowerCase()})` : ''}
            </option>
            {PRIORITES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </div>
        {choix !== actuelle && (
          <button type="submit" className={boutonPrincipal} aria-disabled={action.encours || undefined}>
            Enregistrer
          </button>
        )}
      </div>
      <Retour action={action} cible={retour} />
    </form>
  );
}
