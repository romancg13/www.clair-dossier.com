// Jeu de données MINIMAL et STABLE des tests du serveur de démonstration (tests/demo-serveur.test.ts) :
// quelques dossiers écrits par les comptes eux-mêmes, indépendants du jeu de la démonstration
// (13 dossiers analysés par le moteur, src/demo/seed), qui peut évoluer sans casser ces tests.
import { DEMO_COMPTES } from '../../src/demo/comptes.ts';
import { SEED_SOCLE, type SeedStep } from '../../src/demo/seed/index.ts';

const collaborateur: SeedStep = async ({ server, ids }) => {
  const email = DEMO_COMPTES.find((c) => c.cle === 'collaborateur')!.email;
  const invitation = await server.asUser(ids.pme, async (tx) => (await tx.query<{ id: string }>(`select public.invite_account_member($1, 'editeur') as id`, [email])).rows[0].id);
  await server.asUser(ids.collaborateur, (tx) => tx.query('select public.accept_account_invitation($1)', [invitation]));
};

const dossiers: SeedStep = async (ctx) => {
  const chantier = await ctx.creerDossier('artisan', { title: 'Chantier Dupont — facture impayée', typology: 'impaye-precontentieux' });
  await ctx.creerDossier('artisan', { title: 'Assurance décennale — renouvellement', typology: 'administratif' });
  await ctx.creerDossier('artisan', { title: 'Devis cuisine — Mme Leroy', typology: 'dossier-client' });
  await ctx.deposer(
    'artisan',
    chantier,
    'relance-facture-2026-014.txt',
    'Document fictif de démonstration.\n\nFacture n° 2026-014 du 3 octobre 2026 — 4 860,00 € TTC — chantier Dupont.\nRelance amiable envoyée le 4 novembre 2026. Sans réponse à ce jour.\n',
    'text/plain',
  );
  await ctx.server.asUser(ctx.ids.artisan, (tx) =>
    tx.query(`insert into public.dossier_deadlines (dossier_id, user_id, title, due_date, priority) values ($1, $2, 'Relancer le client Dupont', current_date + 7, 'haute')`, [chantier, ctx.ids.artisan]),
  );
  await ctx.creerDossier('pme', { title: 'Fournisseur Alvéo — contrat de maintenance', typology: 'dossier-client' });
  await ctx.creerDossier('pme', { title: 'Factures du trimestre', typology: 'facture-paiement' });
  await ctx.creerDossier('avocat', { title: 'Dossier Martin — bail commercial', typology: 'dossier-client' });
  await ctx.creerDossier('avocat', { title: 'Société Orion — recouvrement', typology: 'impaye-precontentieux' });
};

export const JEU_ESSAI: SeedStep[] = [...SEED_SOCLE, collaborateur, dossiers];
