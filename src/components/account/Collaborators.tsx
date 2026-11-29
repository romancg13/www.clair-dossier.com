import { useState } from 'react';
import {
  ROLE_LABELS,
  inviteEmail,
  ownerIdentity,
  seatsSummary,
  sharedAccess,
  sharedLabel,
  useCollaborators,
  useMemberships,
  type MemberRole,
} from '../../lib/collaborators';

const quiet = 'rounded-full border hairline px-4 py-2 text-xs font-semibold text-navy-900 transition-colors hover:bg-cream-50 disabled:opacity-60';
const eyebrow = 'font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700';

/**
 * Mon compte : invitations reçues, comptes rejoints, et collaborateurs du titulaire
 * (liste, invitation par e-mail, retrait, places restantes de l'offre).
 * Rien ne s'affiche tant que la migration 20261201120000 n'est pas installée.
 */
export function Collaborators({ userId }: { userId: string }) {
  const { ready, members, seats, memberships, pending, error, invite, revoke, accept, leave } = useCollaborators(userId);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('lecteur');
  const [formError, setFormError] = useState<string | null>(null);
  if (!ready || !seats) return null;

  const summary = seatsSummary(seats);
  const invitations = memberships.filter((m) => m.status === 'invite');
  const joined = memberships.filter((m) => m.status === 'actif');

  async function submit() {
    const address = inviteEmail(email);
    if (!address) {
      setFormError("Cette adresse e-mail n'est pas valide.");
      return;
    }
    setFormError(null);
    if (await invite(address, role)) setEmail('');
  }

  return (
    <>
      {invitations.map((m) => {
        const who = ownerIdentity(m);
        return (
          <div key={m.id} className="mt-6 rounded-2xl border hairline-gold bg-gold-500/10 p-5">
            <p className={eyebrow}>Invitation</p>
            <p className="mt-2 text-sm leading-relaxed text-navy-900">
              Vous êtes invité par <strong className="break-words font-semibold">{who.main}</strong>
              {who.declared ? ` (nom indiqué par cette personne : ${who.declared})` : ''} à travailler sur ses dossiers ({ROLE_LABELS[m.role].toLowerCase()}).
            </p>
            <p className="mt-2 text-sm leading-relaxed text-navy-900">
              N'acceptez que si vous connaissez cette personne. Vérifiez son adresse e-mail : le nom affiché n'est pas contrôlé.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={pending}
                // Rechargement : la liste « Vos dossiers » affiche alors les dossiers partagés.
                onClick={() => void accept(m.id).then((ok) => ok && window.location.reload())}
                className="rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800 disabled:opacity-50"
              >
                Accepter
              </button>
              <button type="button" disabled={pending} onClick={() => void leave(m.ownerId)} className={quiet}>
                Refuser
              </button>
            </div>
          </div>
        );
      })}

      <section aria-labelledby="collab-titre" className="mt-6 rounded-2xl border hairline bg-white p-5 shadow-card sm:p-6">
        <h2 id="collab-titre" className="font-display text-lg text-navy-900">
          Collaborateurs
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          Invitez une personne à travailler sur vos dossiers. Elle ne voit ni votre abonnement ni vos factures, et ne peut pas supprimer un dossier.
        </p>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          Retirer un collaborateur coupe son accès immédiatement ; ce qu'il a déjà téléchargé reste en sa possession.
        </p>
        <p className={`mt-3 text-sm leading-relaxed ${summary.tone === 'alerte' ? 'text-red-700' : 'text-navy-900'}`}>{summary.text}</p>

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {members.length > 0 && (
          <ul className="mt-4 space-y-2">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border hairline bg-cream-50 px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-navy-900">{m.name ? `${m.name} · ${m.email}` : m.email}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    {ROLE_LABELS[m.role]}
                    {m.status === 'invite' ? ' · En attente : la personne verra l’invitation en se connectant avec cette adresse.' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(m.status === 'invite' ? `Annuler l'invitation de ${m.email} ?` : `Retirer ${m.email} ? Cette personne n'aura plus accès à vos dossiers.`)) void revoke(m.id);
                  }}
                  className={quiet}
                >
                  {m.status === 'invite' ? "Annuler l'invitation" : 'Retirer'}
                </button>
              </li>
            ))}
          </ul>
        )}

        {summary.canInvite && (
          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            aria-busy={pending}
            onSubmit={(e) => {
              e.preventDefault();
              if (!pending) void submit();
            }}
          >
            <div className="min-w-0 flex-1 basis-56">
              <label htmlFor="collab-email" className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500">
                Adresse e-mail de la personne
              </label>
              <input
                id="collab-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={254}
                autoComplete="off"
                placeholder="prenom.nom@exemple.fr"
                className="mt-1.5 w-full rounded-xl border hairline-strong bg-white px-4 py-2.5 text-sm text-navy-900 placeholder:text-slate-500"
              />
            </div>
            <div>
              <label htmlFor="collab-role" className="font-mono text-[0.62rem] uppercase tracking-[0.14em] text-slate-500">
                Accès
              </label>
              <select
                id="collab-role"
                value={role}
                onChange={(e) => setRole(e.target.value === 'editeur' ? 'editeur' : 'lecteur')}
                className="mt-1.5 block rounded-xl border hairline-strong bg-white px-3 py-2.5 text-sm text-navy-900"
              >
                <option value="lecteur">{ROLE_LABELS.lecteur}</option>
                <option value="editeur">{ROLE_LABELS.editeur}</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={pending}
              className="rounded-full bg-navy-900 px-5 py-2.5 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800 disabled:opacity-50"
            >
              {pending ? 'Envoi…' : 'Inviter'}
            </button>
            {formError && (
              <p role="alert" className="basis-full text-sm text-red-700">
                {formError}
              </p>
            )}
            <p className="basis-full text-xs leading-relaxed text-slate-500">
              Aucun e-mail n'est envoyé : prévenez la personne. Elle verra l'invitation dans « Mon compte » en se connectant avec cette adresse.
            </p>
          </form>
        )}

        {joined.length > 0 && (
          <div className="mt-6 border-t hairline pt-5">
            <p className={eyebrow}>Comptes qui vous ont invité</p>
            <ul className="mt-3 space-y-2">
              {joined.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border hairline bg-cream-50 px-4 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-navy-900">
                      {ownerIdentity(m).main}
                      {ownerIdentity(m).declared ? ` · ${ownerIdentity(m).declared}` : ''}
                    </p>
                    <p className={`mt-0.5 text-xs leading-relaxed ${m.access ? 'text-slate-500' : 'text-red-700'}`}>
                      {m.access
                        ? `${ROLE_LABELS[m.role]} · ses dossiers apparaissent dans « Vos dossiers ».`
                        : "Accès suspendu : l'abonnement de ce compte n'est pas actif, ou son offre ne couvre plus votre place."}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm(`Quitter le compte de ${ownerIdentity(m).main} ? Vous n'aurez plus accès à ses dossiers.`)) void leave(m.ownerId).then((ok) => ok && window.location.reload());
                    }}
                    className={quiet}
                  >
                    Quitter
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

/** Dans la liste des dossiers : « Partagé par … » devant un dossier qui n'est pas le mien. */
export function SharedBy({ ownerId, userId }: { ownerId: string; userId: string | null | undefined }) {
  const memberships = useMemberships(ownerId !== userId ? userId : null);
  const m = sharedAccess(memberships, ownerId);
  return m ? <span className="text-gold-700">{sharedLabel(m)} · </span> : null;
}
