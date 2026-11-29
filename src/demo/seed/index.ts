// Jeu de données de départ de la démonstration isolée — exécuté UNE fois, à la compilation
// (scripts/demo/build-db.mjs), sur une base où les vraies migrations viennent d'être rejouées.
// Tout est fictif. Chaque écriture « client » passe par le rôle du compte concerné (asUser) :
// les déclencheurs, plafonds et règles d'accès réels de la base s'appliquent aussi au jeu de données.
//
// Les dossiers fictifs sont lus et publiés par le moteur de démonstration (src/demo/engine), ici même.
// POUR COMPLÉTER : écrire une étape `async (ctx) => { … }` et l'ajouter à SEED_STEPS. `ctx.deposer` dépose une vraie pièce.
import { plans } from '../../data/pricing';
import { AI_ACCOUNT_TERMS_VERSION } from '../../lib/ai-account-model';
import { accesMoteur } from '../acces-moteur';
import { DEMO_COMPTES, DEMO_PASSWORD, type DemoCompte } from '../comptes';
import { createDemoServer, createUser, DEMO_EMAIL_DOMAIN, DEMO_URL, makeJwt, userClaims, type Db, type DemoFiles, type DemoServer } from '../server';
import { calendrier, fabriquer, seedDossiers } from './dossiers';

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

/** Le compte PME invite le collaborateur, qui accepte : par les fonctions réelles de la base. Une seconde invitation reste en attente. */
const collaborateur: SeedStep = async ({ server, ids }) => {
  const email = DEMO_COMPTES.find((c) => c.cle === 'collaborateur')!.email;
  const invitation = await server.asUser(ids.pme, async (tx) => (await tx.query<{ id: string }>(`select public.invite_account_member($1, 'editeur') as id`, [email])).rows[0].id);
  await server.asUser(ids.collaborateur, (tx) => tx.query('select public.accept_account_invitation($1)', [invitation]));
  await server.asUser(ids.pme, (tx) => tx.query(`select public.invite_account_member($1, 'lecteur')`, [`comptable@${DEMO_EMAIL_DOMAIN}`]));
};

/** Interrupteur général de l'analyse sur « ouvert » : la base de démonstration met en file chaque pièce déposée. */
const interrupteur: SeedStep = async ({ server }) => {
  await server.asOwner((tx) => tx.query(`update public.ai_auto_gate set mode = 'ouvert', updated_at = now() where id = 1`));
};

/**
 * Les 13 dossiers fictifs (src/demo/seed/dossiers) : pièces composées ici, puis lues, synthétisées et publiées
 * PAR LE MOTEUR de démonstration — aucun résultat écrit à la main. Dates relatives au jour de la construction.
 */
const dossiersFictifs: SeedStep = async ({ server, files, ids }) => {
  await seedDossiers({ ...accesMoteur(server, files), comptes: { artisan: ids.artisan, pme: ids.pme, cabinet: ids.avocat } });
  // Ces résultats datent de visites passées : leurs notifications sont lues (l'état « Vos résultats sont prêts. » reste, lui, exact).
  await server.asOwner((tx) => tx.query(`update public.client_notifications set read_at = now() where kind = 'documents'`));
};

/** Compte sans abonnement : un dossier et sa pièce, sans analyse (aucun travail n'est mis en file sans offre active). */
const sansAbonnement: SeedStep = async (ctx) => {
  const c = calendrier(new Date());
  const dossier = await ctx.creerDossier('sans-abonnement', { title: 'Garage Exemple — facture de réparation', typology: 'facture-paiement' });
  const piece = await fabriquer(
    {
      nom: 'Facture-garage-G-0112.txt',
      depot: -3,
      contenu: ['Garage Exemple SARL — 4 rue du Test, 00000 Ville-Fictive.', 'Facture n° G-0112', `Fait à Ville-Fictive, le ${c.long(-3)}`, 'Remplacement des plaquettes de frein : 186,00 € TTC.', `À régler au plus tard le ${c.long(12)}.`].join('\n'),
    },
    c,
  );
  await ctx.deposer('sans-abonnement', dossier, piece.nom, new Blob([piece.octets as BlobPart], { type: piece.mime }), piece.mime);
};

/** Artisan, PME et Cabinet ont accepté l'analyse automatique (fonction réelle, conditions publiées). « Nouveau client » : rien d'accepté. */
const accordAnalyse: SeedStep = async ({ server, ids }) => {
  for (const cle of ['artisan', 'pme', 'avocat'] as const) await server.asUser(ids[cle], (tx) => tx.query('select public.accept_ai_account($1)', [AI_ACCOUNT_TERMS_VERSION]));
};

/**
 * PME : une automatisation « bilan chaque lundi à 8 h » créée par le compte, sa dernière exécution (lundi passé)
 * faite par la fonction que pg_cron appelle en production — la notification vient d'elle —, et une demande de devis envoyée.
 */
const suiviPme: SeedStep = async ({ server, ids }) => {
  await server.asUser(ids.pme, (tx) => tx.query(`select public.create_client_automation('bilan_dossiers', 'hebdo', 1::smallint, 8::smallint)`));
  await server.asOwner(async (tx) => {
    await tx.query(
      `update public.client_automations
          set created_at = now() - interval '21 days', next_run_at = public.client_automation_next(frequence, jour, heure, now() - interval '7 days')
        where user_id = $1`,
      [ids.pme],
    );
    await tx.query('select public.run_client_automations()');
  });
  await server.asUser(ids.pme, (tx) =>
    tx.query(`select public.create_quote_request($1::text[], $2, 'reguliere')`, [
      ['bilans-multidossiers', 'accompagnement-prise-en-main'],
      'Nous suivons une vingtaine de dossiers fournisseurs. Demande fictive de démonstration.',
    ]),
  );
};

/** Comptes et abonnements seuls : socle des tests du serveur, qui posent ensuite leur propre jeu, petit et stable (tests/helpers/demo-jeu.ts). */
export const SEED_SOCLE: SeedStep[] = [comptes, abonnements];

/** Étapes dans l'ordre. Ajoutez la vôtre à la fin. */
export const SEED_STEPS: SeedStep[] = [comptes, abonnements, collaborateur, interrupteur, dossiersFictifs, sansAbonnement, accordAnalyse, suiviPme];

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
