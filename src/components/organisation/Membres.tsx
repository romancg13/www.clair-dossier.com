import { useId, useRef, useState } from 'react';
import { appeler, type Compte, type Membre, type Role } from '../../lib/organisation';
import { aide, Bascule, bouton, boutonPrincipal, champ, coche, DialogueRetrait, encart, etiquette, Retour, useAction, type Action } from './commun';

const AIDE_ADMIN = "Un administrateur règle les membres, les équipes et les accès. Il n'ouvre un dossier que s'il y a un droit.";

/** Membres et invitations. Seul le titulaire nomme, modifie ou retire un administrateur. */
export function Membres({ compte, membres, relire }: { compte: Compte; membres: Membre[]; relire: () => Promise<void> }) {
  const action = useAction(relire);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [aRetirer, setARetirer] = useState<Membre | null>(null);
  const retour = useRef<HTMLDivElement>(null);
  const titulaire = compte.role === 'titulaire';

  return (
    <div className="space-y-4">
      <Retour action={action} cible={retour} />
      {membres.length > 0 && (
        <ul className="divide-y divide-cream-200">
          {membres.map((m) => (
            <li key={m.id} className="space-y-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="font-medium break-all text-navy-900">{m.email}</p>
                  <p className="text-slate-600">
                    {m.role === 'admin' ? 'Administrateur' : 'Membre'}
                    {m.peut_creer ? ', peut créer des dossiers' : ''}
                    {m.statut === 'invite' ? ' — invitation en attente' : ''}
                  </p>
                </div>
                {(titulaire || m.role === 'membre') && (
                  <div className="flex flex-wrap gap-2">
                    <Bascule ouvert={ouvert === m.id} texte="Modifier" objet={m.email} onClick={() => setOuvert(ouvert === m.id ? null : m.id)} />
                    <button
                      type="button"
                      className={bouton}
                      aria-label={`Retirer ${m.email}`}
                      onClick={() => {
                        action.effacer();
                        setARetirer(m);
                      }}
                    >
                      Retirer
                    </button>
                  </div>
                )}
              </div>
              {ouvert === m.id && (
                <FormulaireMembre
                  titulaire={titulaire}
                  depart={m}
                  action={action}
                  onValider={async (role, peutCreer) => {
                    const regler = () => appeler('organisation_membre_regler', { p_membre: m.id, p_role: role, p_peut_creer: peutCreer });
                    if (await action.lancer(regler, `Réglages enregistrés : ${m.email}.`)) {
                      setOuvert(null);
                      retour.current?.focus();
                    }
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <Invitation
        titulaire={titulaire}
        action={action}
        onInviter={(email, role, peutCreer) =>
          action.lancer(
            () => appeler('organisation_inviter', { p_organisation: compte.organisationId, p_email: email, p_role: role, p_peut_creer: peutCreer }),
            `Invitation créée pour ${email}. Prévenez cette personne : aucun e-mail n'est envoyé.`,
          )
        }
      />

      <DialogueRetrait
        ouvert={aRetirer !== null}
        titre="Retirer ce membre ?"
        confirmer="Retirer"
        encours={action.encours}
        erreur={action.retour?.ok === false ? action.retour.texte : null}
        onAnnuler={() => setARetirer(null)}
        onConfirmer={async () => {
          if (!aRetirer) return;
          const { id, email } = aRetirer;
          if (await action.lancer(() => appeler('organisation_retirer', { p_membre: id }), `${email} n'a plus accès à vos dossiers.`)) setARetirer(null);
        }}
        repli={retour}
      >
        <strong className="break-all text-navy-900">{aRetirer?.email}</strong> perd immédiatement tout accès, même si sa session est ouverte. Les
        dossiers et les pièces restent à l'organisation.
      </DialogueRetrait>
    </div>
  );
}

function ChoixRole({ titulaire, role, peutCreer, onRole, onPeutCreer }: {
  titulaire: boolean;
  role: Role;
  peutCreer: boolean;
  onRole: (r: Role) => void;
  onPeutCreer: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <>
      {titulaire && (
        <div>
          <label htmlFor={id} className={etiquette}>
            Rôle
          </label>
          <select id={id} value={role} onChange={(e) => onRole(e.target.value as Role)} aria-describedby={`${id}-aide`} className={champ}>
            <option value="membre">Membre</option>
            <option value="admin">Administrateur</option>
          </select>
          <p id={`${id}-aide`} className={`mt-1.5 ${aide}`}>
            {AIDE_ADMIN}
          </p>
        </div>
      )}
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm text-navy-900">
        <input type="checkbox" className={coche} checked={peutCreer} onChange={(e) => onPeutCreer(e.target.checked)} />
        Peut créer des dossiers pour l'organisation
      </label>
    </>
  );
}

function FormulaireMembre({ titulaire, depart, action, onValider }: {
  titulaire: boolean;
  depart: Membre;
  action: Action;
  onValider: (role: Role, peutCreer: boolean) => Promise<void>;
}) {
  const [role, setRole] = useState<Role>(depart.role);
  const [peutCreer, setPeutCreer] = useState(depart.peut_creer);
  return (
    <form
      className={encart}
      aria-busy={action.encours}
      onSubmit={(e) => {
        e.preventDefault();
        void onValider(role, peutCreer);
      }}
    >
      <ChoixRole titulaire={titulaire} role={role} peutCreer={peutCreer} onRole={setRole} onPeutCreer={setPeutCreer} />
      <button type="submit" className={boutonPrincipal} aria-disabled={action.encours || undefined}>
        Enregistrer
      </button>
    </form>
  );
}

function Invitation({ titulaire, action, onInviter }: {
  titulaire: boolean;
  action: Action;
  onInviter: (email: string, role: Role, peutCreer: boolean) => Promise<boolean>;
}) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('membre');
  const [peutCreer, setPeutCreer] = useState(false);
  const id = useId();
  return (
    <form
      className={encart}
      aria-busy={action.encours}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!(await onInviter(email.trim(), role, peutCreer))) return;
        setEmail('');
        setRole('membre');
        setPeutCreer(false);
      }}
    >
      <div>
        <label htmlFor={id} className={etiquette}>
          Inviter une personne par son adresse e-mail
        </label>
        <input
          id={id}
          type="email"
          required
          maxLength={254}
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-describedby={`${id}-aide`}
          className={champ}
        />
        <p id={`${id}-aide`} className={`mt-1.5 ${aide}`}>
          Aucun e-mail n'est envoyé. La personne verra l'invitation dans Mon compte en se connectant avec cette adresse, une fois celle-ci vérifiée.
        </p>
      </div>
      <ChoixRole titulaire={titulaire} role={role} peutCreer={peutCreer} onRole={setRole} onPeutCreer={setPeutCreer} />
      <button type="submit" className={boutonPrincipal} aria-disabled={action.encours || undefined}>
        Inviter
      </button>
    </form>
  );
}
