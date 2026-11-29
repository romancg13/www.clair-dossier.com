// Serveur de la démonstration isolée (docs/recette/DEMO.md) : le VRAI client Supabase du site,
// branché sur le fetch de remplacement, contre une base PGlite où sont rejouées les vraies migrations.
// Ce que ces tests garantissent : mêmes règles d'accès qu'en production (cloisonnement, plafonds),
// mêmes formes de réponse (le site affiche ses vrais messages), rien d'interpolé dans le SQL.
import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { buildBase } from '../scripts/demo/base.mjs';
import { DEMO_COMPTES, DEMO_PASSWORD, type DemoCompte } from '../src/demo/comptes.ts';
import { createDemoServer, createNetworkGuard, DEMO_ANON_KEY, DEMO_URL, makeJwt, readJwt, routeOf, userClaims } from '../src/demo/server/index.ts';
import { deposerReprenable } from '../src/lib/depot-reprenable.ts';
import { streamAssistant } from '../src/lib/assistant-stream.ts';
import { requeteSuppression } from '../src/lib/suppression-compte.ts';
import { JEU_ESSAI } from './helpers/demo-jeu.ts';

const { db, files, ctx } = await buildBase(JEU_ESSAI);
const notices: string[] = [];
const server = createDemoServer({ db, files, notify: (m) => notices.push(m) });
after(() => db.close());

let appels = 0;
const demoFetch: typeof fetch = (input, init) => {
  appels++;
  return server.handle(new Request(input as RequestInfo, init));
};
const nouveauClient = (): SupabaseClient =>
  createClient(DEMO_URL, DEMO_ANON_KEY, { global: { fetch: demoFetch }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

async function connecte(cle: DemoCompte['cle']): Promise<SupabaseClient> {
  const sb = nouveauClient();
  const compte = DEMO_COMPTES.find((c) => c.cle === cle)!;
  const { error } = await sb.auth.signInWithPassword({ email: compte.email, password: DEMO_PASSWORD });
  assert.equal(error, null, `connexion ${cle}`);
  return sb;
}
const jeton = async (sb: SupabaseClient): Promise<string> => (await sb.auth.getSession()).data.session!.access_token;

test('authentification : connexion par profil, session au format attendu par le client, mauvais mot de passe refusé', async () => {
  const sb = nouveauClient();
  const bad = await sb.auth.signInWithPassword({ email: DEMO_COMPTES[0].email, password: 'faux-mot-de-passe' });
  assert.match(bad.error?.message ?? '', /Invalid login credentials/);
  const ok = await sb.auth.signInWithPassword({ email: DEMO_COMPTES[0].email.toUpperCase(), password: DEMO_PASSWORD });
  assert.equal(ok.error, null);
  const claims = readJwt(ok.data.session!.access_token)!;
  assert.equal(claims.sub, ctx.ids.artisan);
  assert.equal(claims.role, 'authenticated');
  assert.equal((await sb.auth.getUser()).data.user?.email, DEMO_COMPTES[0].email);
  const renouvelee = await sb.auth.refreshSession();
  assert.equal(renouvelee.error, null);
  assert.notEqual(renouvelee.data.session!.refresh_token, ok.data.session!.refresh_token);
  assert.equal((await sb.auth.signOut()).error, null);
});

test('inscription simulée : compte confirmé d’office, profil créé par le déclencheur réel, doublon refusé, écran prévenu', async () => {
  const sb = nouveauClient();
  const email = 'essai.inscription@demo.clairdossier.test';
  const r = await sb.auth.signUp({ email, password: 'motdepasse1', options: { data: { first_name: 'Inès', last_name: 'Essai', company_type: 'pme', company_name: 'Essai SARL' } } });
  assert.equal(r.error, null);
  assert.ok(r.data.session, 'session ouverte tout de suite');
  assert.ok(notices.some((n) => /aucun e-mail de confirmation/.test(n)));
  const profil = await sb.from('profiles').select('first_name,last_name,company_name').eq('id', r.data.user!.id).single();
  assert.deepEqual(profil.data, { first_name: 'Inès', last_name: 'Essai', company_name: 'Essai SARL' });
  const doublon = await nouveauClient().auth.signUp({ email, password: 'motdepasse1' });
  assert.match(doublon.error?.message ?? '', /already registered/i);
  const court = await nouveauClient().auth.signUp({ email: 'autre@demo.clairdossier.test', password: '123' });
  assert.match(court.error?.message ?? '', /at least 6 characters/);
  const oubli = await nouveauClient().auth.resetPasswordForEmail(email);
  assert.equal(oubli.error, null);
  assert.ok(notices.some((n) => /Aucun e-mail n’est envoyé/.test(n)));
});

test('grammaire PostgREST : colonnes, alias, chemins JSON, filtres, tri, pagination, comptage, single/maybeSingle', async () => {
  const sb = await connecte('artisan');
  const liste = await sb.from('dossiers').select('id,title,typology,status,created_at').order('created_at', { ascending: false });
  assert.equal(liste.error, null);
  assert.equal(liste.data!.length, 3);
  assert.deepEqual(Object.keys(liste.data![0]).sort(), ['created_at', 'id', 'status', 'title', 'typology']);
  assert.match(String(liste.data![0].created_at), /^\d{4}-\d{2}-\d{2}T/);

  const un = await sb.from('dossiers').select('*').eq('typology', 'administratif').is('deleted_at', null).limit(1).maybeSingle();
  assert.equal(un.data?.title, 'Assurance décennale — renouvellement');
  const aucun = await sb.from('dossiers').select('id').eq('title', "n'existe ' pas; drop table dossiers --").maybeSingle();
  assert.equal(aucun.error, null);
  assert.equal(aucun.data, null);
  const trop = await sb.from('dossiers').select('id').single();
  assert.equal(trop.error?.code, 'PGRST116');

  const page = await sb.from('dossiers').select('title', { count: 'exact' }).order('title').range(1, 2);
  assert.equal(page.count, 3);
  assert.deepEqual(page.data!.map((d) => d.title), ['Chantier Dupont — facture impayée', 'Devis cuisine — Mme Leroy']);
  const tete = await sb.from('dossiers').select('id', { count: 'exact', head: true }).in('typology', ['administratif', 'dossier-client']);
  assert.equal(tete.count, 2);
  assert.equal(tete.data, null);

  const filtres = await sb.from('dossiers').select('title').neq('typology', 'administratif').not('title', 'in', '("Devis cuisine — Mme Leroy",x)').not('submitted_at', 'is', null).like('title', 'Chantier*');
  assert.deepEqual(filtres.data, [{ title: 'Chantier Dupont — facture impayée' }]);
  const ou = await sb.from('dossiers').select('title').or('typology.eq.administratif,and(typology.eq.dossier-client,title.ilike.devis*)').order('title');
  assert.equal(ou.data!.length, 2);
  const echeances = await sb.from('dossier_deadlines').select('id,title,due_date,done').eq('done', false).lte('due_date', '2999-01-01').gte('due_date', '2000-01-01');
  assert.equal(echeances.data!.length, 1);
  assert.match(String(echeances.data![0].due_date), /^\d{4}-\d{2}-\d{2}$/);

  // Alias et chemins JSON (comme AiPanel) ; « contains » sur du JSON (comme le journal d'audit).
  await sb.from('dossiers').update({ answers: { client: { nom: 'Dupont' }, montant: 4860, etapes: ['relance'] } }).eq('title', 'Chantier Dupont — facture impayée');
  const json = await sb.from('dossiers').select('titre:title,nom:answers->client->>nom,montant:answers->montant,answers->etapes').contains('answers', { client: { nom: 'Dupont' } });
  assert.deepEqual(json.data, [{ titre: 'Chantier Dupont — facture impayée', nom: 'Dupont', montant: 4860, etapes: ['relance'] }]);

  const colonne = await sb.from('dossiers').select('id,colonne_inconnue');
  assert.equal(colonne.error?.code, '42703');
  const table = await sb.from('table_inconnue').select('*');
  assert.equal(table.error?.code, 'PGRST205');
  const champ = await sb.from('dossiers').update({ colonne_inconnue: 1 }).eq('id', liste.data![0].id);
  assert.equal(champ.error?.code, 'PGRST204');
});

test('écritures : insert avec représentation, tableau, update, delete, refus sans filtre', async () => {
  const sb = await connecte('artisan');
  const uid = ctx.ids.artisan;
  const dossier = (await sb.from('dossiers').select('id').eq('typology', 'administratif').single()).data!.id as string;
  const cree = await sb.from('dossier_deadlines').insert({ dossier_id: dossier, user_id: uid, title: 'Appeler l’assureur', due_date: '2027-01-15' }).select('id,title,priority,done').single();
  assert.equal(cree.error, null);
  assert.deepEqual({ title: cree.data!.title, priority: cree.data!.priority, done: cree.data!.done }, { title: 'Appeler l’assureur', priority: 'normale', done: false });
  const lot = await sb.from('dossier_deadlines').insert([
    { dossier_id: dossier, user_id: uid, title: 'A', due_date: '2027-02-01', priority: 'haute' },
    { dossier_id: dossier, user_id: uid, title: 'B', due_date: '2027-02-02', priority: 'basse' },
  ]).select('title,priority');
  assert.deepEqual(lot.data, [{ title: 'A', priority: 'haute' }, { title: 'B', priority: 'basse' }]);
  // Comme PostgREST : dans un envoi groupé, une clé absente d'une ligne vaut NULL (et non la valeur par défaut).
  const trou = await sb.from('dossier_deadlines').insert([{ dossier_id: dossier, user_id: uid, title: 'C', due_date: '2027-02-03', priority: 'haute' }, { dossier_id: dossier, user_id: uid, title: 'D', due_date: '2027-02-04' }]);
  assert.equal(trou.error?.code, '23502');
  const maj = await sb.from('dossier_deadlines').update({ done: true }).eq('id', cree.data!.id).select('done');
  assert.deepEqual(maj.data, [{ done: true }]);
  const sansRetour = await sb.from('dossier_deadlines').update({ title: 'A bis' }).eq('title', 'A');
  assert.equal(sansRetour.error, null);
  assert.equal(sansRetour.status, 204);
  const tout = await sb.from('dossier_deadlines').delete();
  assert.equal(tout.error?.code, '21000');
  const supp = await sb.from('dossier_deadlines').delete().in('title', ['A bis', 'B', 'Appeler l’assureur']).select('id');
  assert.equal(supp.data!.length, 3);
});

test('cloisonnement : un profil ne voit ni ne modifie jamais les données d’un autre', async () => {
  const artisan = await connecte('artisan');
  const avocat = await connecte('avocat');
  const chezAvocat = (await avocat.from('dossiers').select('id,title')).data!;
  assert.equal(chezAvocat.length, 2);
  const cible = chezAvocat[0].id as string;
  assert.deepEqual((await artisan.from('dossiers').select('id').eq('id', cible)).data, []);
  const vol = await artisan.from('dossiers').update({ title: 'pris' }).eq('id', cible).select('id');
  assert.deepEqual(vol.data, []);
  const intrus = await artisan.from('dossier_documents').insert({ dossier_id: cible, user_id: ctx.ids.artisan, file_path: `${ctx.ids.artisan}/x.pdf`, file_name: 'x.pdf' });
  assert.equal(intrus.error?.code, '42501');
  assert.equal(intrus.status, 403);
  // Sans session : rien (droits retirés au rôle anonyme par 20261130140000 : refus net, pas une liste vide).
  const anonyme = await nouveauClient().from('dossiers').select('id');
  assert.deepEqual(anonyme.data ?? [], []);
  assert.equal(anonyme.status, anonyme.error ? 401 : 200);
  assert.equal((await avocat.from('dossiers').select('title').eq('id', cible).single()).data!.title, chezAvocat[0].title);
});

test('collaborateur : membre du compte PME, il voit ses dossiers partagés et pas ceux des autres', async () => {
  const collab = await connecte('collaborateur');
  const adhesions = await collab.rpc('my_account_memberships');
  assert.equal(adhesions.error, null);
  assert.equal((adhesions.data as unknown[]).length, 1);
  const vus = (await collab.from('dossiers').select('title,user_id')).data!;
  assert.equal(vus.length, 2);
  assert.ok(vus.every((d) => d.user_id === ctx.ids.pme));
  const pme = await connecte('pme');
  const membres = await pme.rpc('list_account_members');
  assert.equal(membres.error, null);
  assert.equal((membres.data as { status: string }[]).filter((m) => m.status === 'actif').length, 1);
});

test('plafonds par offre : création refusée au-delà du plafond et sans abonnement, avec le vrai message de la base', async () => {
  const creer = (sb: SupabaseClient, uid: string, n: number) => sb.from('dossiers').insert({ user_id: uid, typology: 'autre', title: `Essai plafond ${n}`, answers: {}, status: 'transmis' }).select('id').single();
  // Sans abonnement : la base n'applique aucun plafond d'offre (règle réelle de dossier_entitlement), le site le dit.
  const sans = await connecte('sans-abonnement');
  const libre = (await sans.rpc('get_my_dossier_entitlement')).data as { applies: boolean; plan_id: string | null }[] | { applies: boolean; plan_id: string | null };
  const ligne = Array.isArray(libre) ? libre[0] : libre;
  assert.deepEqual({ applies: ligne.applies, plan_id: ligne.plan_id }, { applies: false, plan_id: null });

  // Nouveau client : offre Essentiel = 5 dossiers par période.
  const nouveau = await connecte('nouveau');
  const droit = await nouveau.rpc('get_my_dossier_entitlement');
  assert.equal(droit.error, null);
  const d = (Array.isArray(droit.data) ? droit.data[0] : droit.data) as { applies: boolean; dossier_limit: number; plan_id: string; subscription_status: string };
  assert.deepEqual({ applies: d.applies, dossier_limit: d.dossier_limit, plan_id: d.plan_id, subscription_status: d.subscription_status }, { applies: true, dossier_limit: 5, plan_id: 'essentiel', subscription_status: 'active' });
  for (let i = 1; i <= 5; i++) assert.equal((await creer(nouveau, ctx.ids.nouveau, i)).error, null, `dossier ${i} accepté`);
  const sixieme = await creer(nouveau, ctx.ids.nouveau, 6);
  assert.match(sixieme.error?.message ?? '', /DOSSIER_QUOTA_EXCEEDED/);
  assert.equal(sixieme.status, 400);
  assert.equal((await nouveau.from('dossiers').select('id', { count: 'exact', head: true })).count, 5);
});

test('RPC : arguments nommés, valeur simple, table, erreur métier, fonction inconnue, droits', async () => {
  const pme = await connecte('pme');
  assert.equal((await pme.rpc('is_admin')).data, false);
  const sieges = await pme.rpc('my_account_seats');
  assert.equal(sieges.error, null);
  const invite = await pme.rpc('invite_account_member', { p_email: 'pas-une-adresse', p_role: 'lecteur' });
  assert.match(invite.error?.message ?? '', /EMAIL_INVALIDE/);
  assert.equal(invite.error?.code, 'P0001');
  const ok = await pme.rpc('invite_account_member', { p_email: 'comptable@demo.clairdossier.test' });
  assert.equal(ok.error, null);
  assert.match(String(ok.data), /^[0-9a-f-]{36}$/);
  assert.equal((await pme.rpc('revoke_account_member', { p_id: ok.data })).error, null);
  assert.equal((await pme.rpc('fonction_inconnue', { a: 1 })).error?.code, 'PGRST202');
  const interdit = await pme.rpc('admin_supervision_overview');
  assert.ok(interdit.error, 'réservé à l’administration');
  const anonyme = await nouveauClient().rpc('my_account_seats');
  assert.ok(anonyme.error, 'refusé sans session');
});

test('stockage : dépôt, présence, lien signé, lecture, liste, suppression — sous les politiques d’accès réelles', async () => {
  const sb = await connecte('artisan');
  const uid = ctx.ids.artisan;
  const dossier = (await sb.from('dossiers').select('id').eq('typology', 'dossier-client').single()).data!.id as string;
  const chemin = `${uid}/${dossier}/1-devis cuisine.pdf`;
  const fichier = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3])], 'devis cuisine.pdf', { type: 'application/pdf' });
  const depot = await sb.storage.from('documents').upload(chemin, fichier, { upsert: false, contentType: 'application/pdf' });
  assert.equal(depot.error, null);
  assert.equal((await sb.storage.from('documents').exists(chemin)).data, true);
  assert.equal((await sb.storage.from('documents').exists(`${uid}/${dossier}/absent.pdf`)).data, false);
  const doublon = await sb.storage.from('documents').upload(chemin, fichier, { upsert: false });
  assert.match(doublon.error?.message ?? '', /already exists/);

  const signe = await sb.storage.from('documents').createSignedUrl(chemin, 60);
  assert.equal(signe.error, null);
  const lu = await demoFetch(signe.data!.signedUrl);
  assert.equal(lu.status, 200);
  assert.equal(lu.headers.get('content-type'), 'application/pdf');
  assert.equal((await lu.arrayBuffer()).byteLength, 7);
  assert.equal((await sb.storage.from('documents').download(chemin)).data!.size, 7);

  const liste = await sb.storage.from('documents').list(`${uid}/${dossier}`, { limit: 1000 });
  assert.deepEqual(liste.data!.map((o) => [o.name, (o.metadata as { size: number }).size]), [['1-devis cuisine.pdf', 7]]);
  assert.ok((await sb.storage.from('documents').list(uid)).data!.every((o) => o.id === null), 'dossiers de premier niveau');

  // Un autre profil : ni dépôt dans ce dossier, ni lecture, ni lien signé, ni suppression.
  const autre = await connecte('avocat');
  const refus = await autre.storage.from('documents').upload(`${uid}/${dossier}/2-intrus.pdf`, fichier);
  assert.match(refus.error?.message ?? '', /row-level security/);
  assert.equal((await autre.storage.from('documents').exists(chemin)).data, false);
  assert.ok((await autre.storage.from('documents').createSignedUrl(chemin, 60)).error);
  assert.deepEqual((await autre.storage.from('documents').remove([chemin])).data, []);
  assert.equal((await sb.storage.from('documents').exists(chemin)).data, true);
  // Le collaborateur (éditeur) dépose dans le dossier du compte PME.
  const collab = await connecte('collaborateur');
  const partage = (await collab.from('dossiers').select('id').limit(1).single()).data!.id as string;
  assert.equal((await collab.storage.from('documents').upload(`${ctx.ids.pme}/${partage}/1-note.txt`, new Blob(['note'], { type: 'text/plain' }))).error, null);

  assert.equal((await sb.storage.from('documents').remove([chemin])).data!.length, 1);
  assert.equal(await files.get(`documents/${chemin}`), null);
  assert.equal((await demoFetch(signe.data!.signedUrl)).status, 400);
});

test('stockage reprenable (au-delà de 6 Mo) : le vrai client TUS du site, reprise comprise, droits vérifiés à la création', async () => {
  const sb = await connecte('artisan');
  const uid = ctx.ids.artisan;
  const dossier = (await sb.from('dossiers').select('id').eq('typology', 'dossier-client').single()).data!.id as string;
  const octets = new Uint8Array(25_000).map((_, i) => i % 251);
  const depot = (chemin: string, token: string, coupure = false) => {
    let n = 0;
    return deposerReprenable({
      pointAcces: `${DEMO_URL}/storage/v1/upload/resumable`,
      bucket: 'documents',
      chemin,
      fichier: new Blob([octets]),
      typeContenu: 'application/zip',
      cle: DEMO_ANON_KEY,
      jeton: async () => token,
      morceau: 10_000,
      attendre: async () => undefined,
      fetch: (url, init) => {
        // Coupure réseau simulée sur le 2e morceau : le client redemande la position au serveur et reprend.
        if (coupure && init?.method === 'PATCH' && ++n === 2) return Promise.reject(new TypeError('réseau coupé'));
        return demoFetch(url, init);
      },
    });
  };
  const chemin = `${uid}/${dossier}/9-photos.zip`;
  await depot(chemin, await jeton(sb), true);
  const blob = (await files.get(`documents/${chemin}`))!;
  assert.equal(blob.size, 25_000);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()).slice(9_995, 10_005), octets.slice(9_995, 10_005));
  assert.equal((await sb.storage.from('documents').exists(chemin)).data, true);
  const autre = await connecte('avocat');
  await assert.rejects(depot(`${uid}/${dossier}/9-intrus.zip`, await jeton(autre)), (e: { status?: number }) => e.status === 400);
});

test('console d’administration : le profil administrateur voit tout, un client non', async () => {
  const admin = await connecte('admin');
  assert.equal((await admin.rpc('is_admin')).data, true);
  assert.equal((await admin.rpc('is_super_admin')).data, true);
  const tous = await admin.from('dossiers').select('id,user_id').not('submitted_at', 'is', null).is('deleted_at', null);
  assert.ok(new Set(tous.data!.map((d) => d.user_id)).size >= 3, 'dossiers de plusieurs comptes');
  const emails = await admin.rpc('admin_user_emails');
  assert.equal(emails.error, null);
  assert.ok((emails.data as unknown[]).length >= DEMO_COMPTES.length);
  assert.equal((await admin.rpc('admin_supervision_overview')).error, null);
  // Un client : la même fonction ne lui rend rien, et la supervision lui est refusée.
  const client = await connecte('artisan');
  assert.deepEqual((await client.rpc('admin_user_emails')).data, []);
  assert.match((await client.rpc('admin_supervision_overview')).error?.message ?? '', /FORBIDDEN/);
  assert.equal((await client.from('subscriptions').select('user_id')).data!.length, 1, 'seulement son abonnement');
});

test('fonctions : assistant (repli sur les règles locales), demande de devis, fonction absente, suppression du compte', async () => {
  const sb = await connecte('artisan');
  const flux = await streamAssistant({ url: DEMO_URL, anonKey: DEMO_ANON_KEY, token: await jeton(sb), body: { message: 'Que dois-je faire ?' }, fetch: demoFetch });
  assert.deepEqual(flux, { kind: 'refused' });
  const absente = await sb.functions.invoke('mail-oauth', { body: { action: 'start' } });
  assert.ok(absente.error, 'non disponible dans la démonstration');

  const devis = await demoFetch(`${DEMO_URL}/functions/v1/submit-prospect`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${DEMO_ANON_KEY}`, apikey: DEMO_ANON_KEY },
    body: JSON.stringify({ full_name: 'Jeanne Essai', email: 'jeanne@demo.clairdossier.test', organization: 'Essai SAS', segment: 'pme', topic: 'devis', message: 'Bonjour, je souhaite un devis pour 60 dossiers par mois.', source_page: '/contact', elapsed_ms: 5000, website: '' }),
  });
  const corps = (await devis.json()) as { ok?: boolean; stored?: boolean; error?: string; fields?: string[] };
  assert.equal(corps.stored, true, JSON.stringify(corps));
  const admin = await connecte('admin');
  assert.equal((await admin.from('prospects').select('full_name,topic').eq('email', 'jeanne@demo.clairdossier.test').single()).data?.topic, 'devis');

  // Suppression : compte jetable créé pour l'essai.
  const jetable = nouveauClient();
  const cree = await jetable.auth.signUp({ email: 'a.supprimer@demo.clairdossier.test', password: 'motdepasse1' });
  const uid = cree.data.user!.id;
  const sansMot = await demoFetch(`${DEMO_URL}/functions/v1/delete-account`, { method: 'POST', headers: { authorization: `Bearer ${await jeton(jetable)}`, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(sansMot.status, 400);
  const req = requeteSuppression(DEMO_URL, DEMO_ANON_KEY, await jeton(jetable));
  const fait = await demoFetch(req.url, req.init);
  assert.deepEqual(await fait.json(), { deleted: true });
  assert.equal((await db.query('select 1 from auth.users where id = $1', [uid])).rows.length, 0);
  assert.equal((await db.query('select 1 from public.profiles where id = $1', [uid])).rows.length, 0);
  assert.ok((await nouveauClient().auth.signInWithPassword({ email: 'a.supprimer@demo.clairdossier.test', password: 'motdepasse1' })).error);
});

test('jetons : expiré refusé, rôle de service jamais accepté depuis une requête', async () => {
  const user = { id: ctx.ids.artisan, email: DEMO_COMPTES[0].email };
  const expire = makeJwt(userClaims(user, Date.now() - 2 * 3600_000));
  const r1 = await demoFetch(`${DEMO_URL}/rest/v1/dossiers?select=id`, { headers: { authorization: `Bearer ${expire}`, apikey: DEMO_ANON_KEY } });
  assert.equal(r1.status, 401);
  const service = makeJwt({ role: 'service_role' });
  const r2 = await demoFetch(`${DEMO_URL}/rest/v1/subscriptions?select=id`, { headers: { authorization: `Bearer ${service}`, apikey: service } });
  assert.equal(r2.status, 401);
});

test('garde réseau : demo.invalid servi sur place, tout hôte Supabase réel refusé et compté, le reste inchangé', () => {
  assert.equal(routeOf(`${DEMO_URL}/rest/v1/dossiers`), 'demo');
  assert.equal(routeOf('https://buzgokfmxpmyceppvjpp.supabase.co/rest/v1/dossiers'), 'refuse');
  assert.equal(routeOf('https://placeholder.supabase.co/auth/v1/token'), 'refuse');
  assert.equal(routeOf('wss://x.supabase.co/realtime/v1'), 'pass', 'les sockets ne passent pas par fetch');
  assert.equal(routeOf('/assets/index.js', 'https://demo.example'), 'pass');
  assert.equal(routeOf('blob:https://demo.example/123'), 'pass');
  assert.equal(routeOf('https://supabase.co.evil.example/x'), 'pass');
  const garde = createNetworkGuard();
  assert.equal(garde.refused, 0);
  const res = garde.refuse('https://buzgokfmxpmyceppvjpp.supabase.co/rest/v1/dossiers');
  assert.equal(res.status, 403);
  assert.equal(garde.refused, 1);
  assert.ok(appels > 50, 'les tests ci-dessus sont bien passés par le fetch de remplacement');
});

test('tâches de fond : ce que pg_cron exécute en production tourne ici sans erreur', async () => {
  await server.asOwner((tx) => tx.query(`select public.run_client_automations_for(now(), 200, 'piece')`));
  await server.asOwner((tx) => tx.query('select public.run_client_automations()'));
  await server.asService((tx) => tx.query('select public.ai_health_snapshot()'));
  const traces = await db.query<{ n: number }>('select count(*)::int as n from net.calls');
  assert.ok(traces.rows[0].n > 0, 'les appels sortants de la base sont seulement consignés (net.calls), jamais émis');
});
