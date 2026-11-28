import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import {
  collaboratorError,
  parseMembers,
  parseMemberships,
  parseSeats,
  type Member,
  type MemberRole,
  type Membership,
  type Seats,
} from './collaborators-model';

/**
 * Collaborateurs (migration 20261201120000) : appels au serveur. Migration absente ou erreur
 * réseau → rien n'est affiché plutôt qu'un état faux. Aucun e-mail n'est envoyé : l'invité voit
 * l'invitation en se connectant avec la même adresse.
 */

export * from './collaborators-model';

// Une seule lecture partagée par la page (bandeau, liste des dossiers, page dossier).
// Jamais réutilisée d'un compte à l'autre (déconnexion puis connexion dans le même onglet).
let membershipsCache: { userId: string; result: Promise<Membership[] | null> } | null = null;

/** Comptes auxquels j'ai accès et invitations en attente. null : fonction absente ou erreur. */
export function loadMemberships(userId: string, force = false): Promise<Membership[] | null> {
  if (force || membershipsCache?.userId !== userId) {
    const result = Promise.resolve(supabase.rpc('my_account_memberships')).then(
      ({ data, error }) => (error ? null : parseMemberships(data)),
      () => null,
    );
    membershipsCache = { userId, result };
  }
  return membershipsCache!.result;
}

export function useMemberships(userId: string | null | undefined): Membership[] {
  const [list, setList] = useState<Membership[]>([]);
  useEffect(() => {
    let active = true;
    if (!userId) {
      setList([]);
      return;
    }
    void loadMemberships(userId).then((m) => active && setList(m ?? []));
    return () => {
      active = false;
    };
  }, [userId]);
  return list;
}

export function useCollaborators(userId: string | null | undefined) {
  const [ready, setReady] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [seats, setSeats] = useState<Seats | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId) {
      setReady(false);
      return;
    }
    const [m, s, mine] = await Promise.all([supabase.rpc('list_account_members'), supabase.rpc('my_account_seats'), loadMemberships(userId, true)]);
    const parsedSeats = s.error ? null : parseSeats(s.data);
    if (m.error || !parsedSeats || mine === null) {
      setReady(false);
      return;
    }
    setMembers(parseMembers(m.data));
    setSeats(parsedSeats);
    setMemberships(mine);
    setReady(true);
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = useCallback(
    async (call: () => PromiseLike<{ error: { message: string } | null }>) => {
      setPending(true);
      setError(null);
      const { error: e } = await call();
      if (e) setError(collaboratorError(e.message));
      await reload();
      setPending(false);
      return !e;
    },
    [reload],
  );

  return {
    ready,
    members,
    seats,
    memberships,
    pending,
    error,
    invite: (email: string, role: MemberRole) => run(() => supabase.rpc('invite_account_member', { p_email: email, p_role: role })),
    revoke: (id: string) => run(() => supabase.rpc('revoke_account_member', { p_id: id })),
    accept: (id: string) => run(() => supabase.rpc('accept_account_invitation', { p_id: id })),
    leave: (ownerId: string) => run(() => supabase.rpc('leave_account', { p_owner: ownerId })),
  };
}
