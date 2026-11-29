import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  canWriteShared,
  collaboratorError,
  inviteEmail,
  ownerIdentity,
  parseMembers,
  parseMemberships,
  parseSeats,
  seatsSummary,
  sharedAccess,
  sharedLabel,
  type Membership,
  type Seats,
} from '../src/lib/collaborators-model.ts';

const seats = (s: Partial<Seats>): Seats => ({ seats: 4, used: 0, active: 0, subscriptionActive: true, ...s });

test('places : restantes, épuisées, illimitées, offre sans collaborateur', () => {
  assert.deepEqual(seatsSummary(seats({ used: 1, active: 1 })), { canInvite: true, tone: 'ok', text: '3 places restantes sur 4.' });
  assert.equal(seatsSummary(seats({ used: 3, active: 3 })).text, '1 place restante sur 4.');
  const full = seatsSummary(seats({ used: 4, active: 3 }));
  assert.equal(full.canInvite, false);
  assert.match(full.text, /4 places sont prises \(dont 1 invitation en attente\)/);
  assert.match(seatsSummary(seats({ seats: 1, used: 1, active: 1 })).text, /^Votre place de collaborateur est prise\. Retirez/);
  assert.deepEqual(seatsSummary(seats({ seats: null, used: 12, active: 12 })), { canInvite: true, tone: 'ok', text: 'Votre offre comprend un nombre illimité de collaborateurs.' });
  assert.deepEqual(seatsSummary(seats({ seats: 0 })), { canInvite: false, tone: 'info', text: 'Votre offre ne comprend pas de collaborateur.' });
});

test('places : trop de membres pour l’offre ou abonnement inactif → alerte, aucune invitation', () => {
  const over = seatsSummary(seats({ seats: 1, used: 3, active: 3 }));
  assert.deepEqual([over.canInvite, over.tone], [false, 'alerte']);
  assert.match(over.text, /comprend 1 collaborateur et vous en avez 3 : leur accès est suspendu\. Retirez-en 2/);
  assert.match(seatsSummary(seats({ seats: 0, used: 2, active: 2 })).text, /ne comprend plus de collaborateur/);
  // Une invitation en attente ne suspend personne : seuls les membres actifs comptent.
  assert.equal(seatsSummary(seats({ seats: 1, used: 2, active: 1 })).tone, 'info');
  const off = seatsSummary(seats({ subscriptionActive: false, used: 2, active: 2 }));
  assert.deepEqual([off.canInvite, off.tone], [false, 'alerte']);
  assert.match(off.text, /n'ont plus accès/);
  assert.deepEqual(seatsSummary(seats({ subscriptionActive: false, seats: null })), {
    canInvite: false,
    tone: 'info',
    text: 'Un abonnement actif est nécessaire pour inviter des collaborateurs.',
  });
});

test('lecture des réponses du serveur : lignes valides gardées, statut inconnu ou révoqué ignoré', () => {
  assert.deepEqual(
    parseMembers([
      { id: 'm1', email: 'a@x.fr', role: 'editeur', status: 'actif', member_name: ' Alice ', invited_at: '2026-12-01T10:00:00Z' },
      { id: 'm2', email: 'b@x.fr', role: 'inconnu', status: 'invite', member_name: null, invited_at: null },
      { id: 'm3', email: 'c@x.fr', role: 'editeur', status: 'revoque' },
      { id: 'm4', role: 'editeur', status: 'actif' },
      null,
    ]),
    [
      { id: 'm1', email: 'a@x.fr', role: 'editeur', status: 'actif', name: 'Alice', invitedAt: '2026-12-01T10:00:00Z' },
      { id: 'm2', email: 'b@x.fr', role: 'lecteur', status: 'invite', name: null, invitedAt: null },
    ],
  );
  assert.deepEqual(parseMembers(null), []);
  const mine = parseMemberships([
    { id: 'a', owner_id: 'o1', owner_name: 'Cabinet Roux', owner_email: 'roux@x.fr', role: 'editeur', status: 'actif', acces: true },
    { id: 'b', owner_id: 'o2', owner_name: '  ', owner_email: 'durand@x.fr', role: 'lecteur', status: 'invite', acces: true },
    { id: 'c', owner_id: 'o3', owner_name: null, owner_email: null, role: 'lecteur', status: 'actif', acces: null },
    { id: 'd', owner_id: 'o4', role: 'editeur', status: 'proprietaire', acces: true },
  ]);
  assert.deepEqual(mine.map((m) => [m.ownerName, m.role, m.status, m.access]), [
    ['Cabinet Roux', 'editeur', 'actif', true],
    ['durand@x.fr', 'lecteur', 'invite', false],
    ['un compte ClairDossier', 'lecteur', 'actif', false],
  ]);
  assert.deepEqual(mine.map((m) => m.ownerEmail), ['roux@x.fr', 'durand@x.fr', null]);
  assert.deepEqual(parseSeats([{ seats: null, used: 2, active: 1, subscription_active: true }]), { seats: null, used: 2, active: 1, subscriptionActive: true });
  assert.deepEqual(parseSeats({ seats: 4, used: -1, active: 'x', subscription_active: null }), { seats: 4, used: 0, active: 0, subscriptionActive: false });
  assert.equal(parseSeats([]), null);
});

test('dossier partagé : accès seulement si membre actif de CE titulaire ; écriture seulement si éditeur et accès effectif', () => {
  const m = (p: Partial<Membership>): Membership => ({ id: 'x', ownerId: 'o1', ownerName: 'Cabinet Roux', ownerEmail: 'roux@x.fr', role: 'editeur', status: 'actif', access: true, ...p });
  const list = [m({ ownerId: 'o2', status: 'invite' }), m({})];
  assert.equal(sharedAccess(list, 'o1')?.ownerName, 'Cabinet Roux');
  assert.equal(sharedAccess(list, 'o2'), null, 'invitation non acceptée');
  assert.equal(sharedAccess(list, 'o3'), null);
  assert.equal(sharedAccess(list, null), null);
  assert.equal(canWriteShared(m({})), true);
  assert.equal(canWriteShared(m({ role: 'lecteur' })), false);
  assert.equal(canWriteShared(m({ access: false })), false, 'abonnement du titulaire inactif');
  assert.equal(canWriteShared(null), false);
  assert.equal(sharedLabel(m({})), 'Partagé par Cabinet Roux');
});

test('invitation : l’adresse du titulaire identifie qui invite ; le nom, libre, ne vient qu’ensuite', () => {
  const [faux, sansNom, sansAdresse] = parseMemberships([
    { id: 'a', owner_id: 'o1', owner_name: 'Banque de France (officiel)', owner_email: 'pirate@exemple.fr', role: 'editeur', status: 'invite', acces: false },
    { id: 'b', owner_id: 'o2', owner_name: null, owner_email: 'durand@x.fr', role: 'lecteur', status: 'invite', acces: false },
    { id: 'c', owner_id: 'o3', owner_name: 'Cabinet Roux', owner_email: null, role: 'lecteur', status: 'invite', acces: false },
  ]);
  assert.deepEqual(ownerIdentity(faux), { main: 'pirate@exemple.fr', declared: 'Banque de France (officiel)' });
  assert.deepEqual(ownerIdentity(sansNom), { main: 'durand@x.fr', declared: null });
  assert.deepEqual(ownerIdentity(sansAdresse), { main: 'Cabinet Roux', declared: null });
  const bloc = readFileSync(new URL('../src/components/account/Collaborators.tsx', import.meta.url), 'utf8');
  assert.match(bloc, /Vous êtes invité par <strong[^>]*>\{who\.main\}<\/strong>/, 'adresse en premier');
  assert.match(bloc, /N'acceptez que si vous connaissez cette personne/);
  assert.match(bloc, /accept\(m\.id\)/, 'une invitation à la fois, par son identifiant');
  assert.match(bloc, /Retirer un collaborateur coupe son accès immédiatement ; ce qu'il a déjà téléchargé reste en sa possession\./);
});

test('adresse invitée : nettoyée, refusée si ce n’en est pas une', () => {
  assert.equal(inviteEmail('  Prenom.Nom@Exemple.FR '), 'prenom.nom@exemple.fr');
  for (const bad of ['', 'sans-arobase', 'a@b', 'a b@c.fr', `${'a'.repeat(250)}@x.fr`]) assert.equal(inviteEmail(bad), null, bad);
});

test('messages d’erreur : codes serveur traduits, reste générique', () => {
  assert.match(collaboratorError('ERROR: SIEGES_EPUISES'), /plus de place/);
  assert.match(collaboratorError('OFFRE_SANS_COLLABORATEUR'), /ne comprend pas de collaborateur/);
  assert.match(collaboratorError('EMAIL_NOT_VERIFIED'), /Confirmez d'abord/);
  assert.match(collaboratorError('DEJA_INVITE'), /déjà/);
  assert.match(collaboratorError('COMPTE_SUSPENDU'), /suspendu/);
  assert.match(collaboratorError('boom'), /n'a pas abouti/);
  assert.match(collaboratorError(null), /n'a pas abouti/);
});

test('branchement : Mon compte monte le bloc et marque les dossiers partagés ; la page dossier écrit au nom du titulaire', () => {
  const account = readFileSync(new URL('../src/pages/Account.tsx', import.meta.url), 'utf8');
  assert.match(account, /<Collaborators userId=\{user\.id\} \/>/);
  assert.match(account, /<SharedBy ownerId=\{d\.user_id\} userId=\{user\?\.id\} \/>/);
  const detail = readFileSync(new URL('../src/pages/DossierDetail.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(detail, /logDossierEvent\(\s*dossier\.id,\s*user\.id/, 'journal : jamais au nom du membre (refusé par la base)');
  assert.match(detail, /const canWrite = !isMember \|\| canWriteShared\(shared\)/);
  // Corbeille (simple et groupée) et réimportation : refusées par la base à un collaborateur, donc jamais proposées.
  assert.match(detail, /const canManage = canWrite && !isMember;/);
  assert.doesNotMatch(detail, /onTrash=\{docExtras && canWrite/);
  assert.doesNotMatch(detail, /onReimport=\{canWrite/);
  assert.equal(detail.split('onTrash={docExtras && canManage ?').length, 3);
  assert.equal(detail.split('onReimport={canManage ?').length, 3);
  assert.match(detail, /\{docExtras && canManage && \(\s*<button[^>]*>?[\s\S]{0,200}pièce\(s\) à la corbeille/);
});
