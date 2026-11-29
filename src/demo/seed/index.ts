// Jeu de données de départ de la démonstration isolée — exécuté UNE fois, à la compilation
// (scripts/demo/build-db.mjs), sur une base où les vraies migrations viennent d'être rejouées.
// Tout est fictif. Chaque écriture « client » passe par le rôle du compte concerné (asUser) :
// les déclencheurs, plafonds et règles d'accès réels de la base s'appliquent aussi au jeu de données.
//
// POUR COMPLÉTER (dossiers fictifs, pièces, analyses…) : écrire une étape `async (ctx) => { … }`
// et l'ajouter à SEED_STEPS, après les étapes de base. `ctx.deposer` dépose une vraie pièce.
import { plans } from '../../data/pricing';
import { DEMO_COMPTES, DEMO_PASSWORD, type DemoCompte } from '../comptes';
import { createDemoServer, createUser, DEMO_URL, makeJwt, userClaims, type Db, type DemoFiles, type DemoServer } from '../server';

export interface SeedCtx {
  db: Db;
  files: DemoFiles;
  server: DemoServer;
  /** Identifiant (auth.users.id) de chaque compte fictif, par clé de src/demo/comptes.ts. */
  ids: Record<DemoCompte['cle'], string>;
  /** Crée un dossier transmis, comme le parcours du site. Rend son identifiant. */
  creerDossier(cle: DemoCompte['cle'], dossier: { title: string; typology: string; answers?: Record<string, unknown> }): Promise<string>;
  /** Dépose une pièce par le même chemin que le site (stockage puis ligne dossier_documents). */
  deposer(cle: DemoCompte['cle'], dossierId: string, nom: string, contenu: Blob | string, type?: string): Promise<void>;
}
export type SeedStep = (ctx: SeedCtx) => Promise<void>;

const JOUR = 86_400_000;

/** Comptes fictifs (confirmés, mot de passe unique) ; le déclencheur réel crée chaque profil. */
const comptes: SeedStep = async ({ server, ids }) => {
  for (const c of DEMO_COMPTES) {
    const user = await server.asOwner((tx) => createUser(tx, c.email, DEMO_PASSWORD, { ...c.profil, full_name: `${c.profil.first_name} ${c.profil.last_name}` }));
    ids[c.cle] = user.id;
  }
  // Console d'administration : le rôle vient de la seule table app_admins (aucune exigence sur le jeton).
  await server.asOwner((tx) => tx.query(`insert into public.app_admins (user_id, role) values ($1, 'super_admin')`, [ids.admin]));
};

/** Abonnements fictifs : identifiants manifestement faux (« demo_… »), aucun lien avec Stripe. */
const abonnements: SeedStep = async ({ server, ids }) => {
  const debut = new Date(Date.now() - 5 * JOUR).toISOString();
  const fin = new Date(Date.now() + 25 * JOUR).toISOString();
  for (const c of DEMO_COMPTES) {
    if (!c.offre) continue;
    const prix = plans.find((p) => p.id === c.offre)?.priceMonthly ?? null;
    await server.asOwner((tx) =>
      tx.query(
        `insert into public.subscriptions (user_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, plan_id, status,
                                           current_period_start, current_period_end, unit_amount, currency, billing_interval, interval_count, quantity)
         values ($1, $2, $3, $4, $5, 'active', $6, $7, $8, 'eur', 'month', 1, 1)`,
        [ids[c.cle], `demo_cus_${c.cle}`, `demo_sub_${c.cle}`, `demo_price_${c.offre}`, c.offre, debut, fin, prix === null ? null : Math.round(prix * 100)],
      ),
    );
  }
};

/** Le compte PME invite le collaborateur, qui accepte : par les fonctions réelles de la base. */
const collaborateur: SeedStep = async ({ server, ids }) => {
  const email = DEMO_COMPTES.find((c) => c.cle === 'collaborateur')!.email;
  const invitation = await server.asUser(ids.pme, async (tx) => (await tx.query<{ id: string }>(`select public.invite_account_member($1, 'editeur') as id`, [email])).rows[0].id);
  await server.asUser(ids.collaborateur, (tx) => tx.query('select public.accept_account_invitation($1)', [invitation]));
};

/** Quelques dossiers pour que chaque profil ait de quoi être essayé, même sans autre jeu de données. */
const dossiersDeBase: SeedStep = async (ctx) => {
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

/** Étapes dans l'ordre. Ajoutez la vôtre à la fin. */
export const SEED_STEPS: SeedStep[] = [comptes, abonnements, collaborateur, dossiersDeBase];

export async function seedDemo(db: Db, files: DemoFiles, steps: SeedStep[] = SEED_STEPS): Promise<SeedCtx> {
  const server = createDemoServer({ db, files });
  let rang = 0;
  const ctx: SeedCtx = {
    db,
    files,
    server,
    ids: {} as SeedCtx['ids'],
    creerDossier: (cle, d) =>
      server.asUser(ctx.ids[cle], async (tx) => {
        const r = await tx.query<{ id: string }>(
          `insert into public.dossiers (user_id, typology, title, answers, status) values ($1, $2, $3, $4::jsonb, 'transmis') returning id`,
          [ctx.ids[cle], d.typology, d.title, JSON.stringify(d.answers ?? {})],
        );
        return r.rows[0].id;
      }),
    deposer: async (cle, dossierId, nom, contenu, type = 'application/octet-stream') => {
      const uid = ctx.ids[cle];
      const blob = typeof contenu === 'string' ? new Blob([contenu], { type }) : contenu;
      const chemin = `${uid}/${dossierId}/${Date.now() + ++rang}-${nom}`;
      const user = (await db.query<{ id: string; email: string; raw_user_meta_data: unknown }>('select id, email, raw_user_meta_data from auth.users where id = $1', [uid])).rows[0];
      const res = await server.handle(
        new Request(`${DEMO_URL}/storage/v1/object/documents/${chemin.split('/').map(encodeURIComponent).join('/')}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${makeJwt(userClaims(user))}`, 'content-type': type, 'x-upsert': 'false' },
          body: blob,
        }),
      );
      if (!res.ok) throw new Error(`dépôt de « ${nom} » refusé : ${res.status} ${await res.text()}`);
      await server.asUser(uid, (tx) =>
        tx.query(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, size_bytes, kind) values ($1, $2, $3, $4, $5, 'piece')`, [dossierId, uid, chemin, nom, blob.size]),
      );
    },
  };
  for (const step of steps) await step(ctx);
  return ctx;
}
