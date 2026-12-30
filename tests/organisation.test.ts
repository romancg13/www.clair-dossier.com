// Organisation, droits par dossier, assistance, journal : règles d'affichage et accord avec les migrations. Données fictives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ACTIONS,
  basculerDroit,
  celluleCsv,
  composerAcces,
  comptesGeres,
  detailLisible,
  DROITS,
  droitsAccordables,
  droitsEnClair,
  ERREURS,
  ErreurServeur,
  estRefus,
  filtrerDossiers,
  journalCsv,
  messageErreur,
  organisationsOuCreer,
  proprietaireCreation,
  siInstallee,
  type LigneJournal,
  type Organisation,
} from '../src/lib/organisation.ts';
import { classer, delaiRelecture, DUREES, dureeEnClair, dureesPermises, issue, type AccesAssistance } from '../src/lib/assistance.ts';

const lire = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const MIGRATIONS = lire('supabase/migrations/20261230110000_equipes_droits_journal.sql') + lire('supabase/migrations/20261230120000_assistance_controlee.sql');
const COMPOSANTS = ['AssistancePanel', 'commun', 'DossierAcces', 'EditeurDroits', 'Equipes', 'JournalAcces', 'Membres', 'OrganisationPanel', 'usePanneauxAcces'];
const SOURCES = [...COMPOSANTS.map((c) => `src/components/organisation/${c}.tsx`), 'src/lib/organisation.ts', 'src/lib/assistance.ts'].map(lire).join('\n');

/** Appels RPC écrits dans le lot : nom et paramètres nommés. */
const APPELS = [...SOURCES.matchAll(/(?:appeler(?:<[^(]*>)?|rpc)\(\s*'(\w+)'(?:,\s*\{([^}]*)\})?/g)].map((m) => ({
  nom: m[1],
  parametres: [...(m[2] ?? '').matchAll(/\b(p_\w+):/g)].map((x) => x[1]),
}));
const corps = (nom: string) => MIGRATIONS.match(new RegExp(`create or replace function public\\.${nom}\\(([^]*?)\\)\\s*\\nreturns[^]*?\\$\\$;`));

test('contrat : chaque appel existe dans les migrations, avec les mêmes paramètres, et chaque refus a un message', () => {
  assert.ok(new Set(APPELS.map((a) => a.nom)).size >= 18, 'les appels sont bien relevés');
  for (const { nom, parametres } of APPELS) {
    const f = corps(nom);
    assert.ok(f, `fonction absente : ${nom}`);
    const definis = [...f[1].matchAll(/\b(p_\w+)\s/g)].map((x) => x[1]);
    for (const p of parametres) assert.ok(definis.includes(p), `${nom} n'a pas de paramètre ${p}`);
    for (const [, code] of f[0].matchAll(/raise exception '([A-Z_]+)'/g)) assert.ok(ERREURS[code], `${nom} : pas de message pour ${code}`);
  }
});

test('contrat : toute action écrite au journal a un libellé, les sept droits sont ceux de la base', () => {
  const ecritures = [...MIGRATIONS.matchAll(/perform public\.journal_ecrire\(([^;]*);/g)].flatMap((m) => [...m[1].matchAll(/'([a-z]+(?:_[a-z]+)+)'/g)].map((x) => x[1]));
  assert.ok(ecritures.length > 20);
  for (const a of ecritures) assert.ok(ACTIONS[a], `action sans libellé : ${a}`);
  assert.ok(MIGRATIONS.includes(`array['${DROITS.map((d) => d.id).join("', '")}']`));
});

test('migration absente : silence ; autre erreur : remontée ; refus reconnu', async () => {
  assert.equal(await siInstallee(Promise.reject(new ErreurServeur('introuvable', 'PGRST202'))), null);
  await assert.rejects(siInstallee(Promise.reject(new ErreurServeur('coupure', '57014'))), /coupure/);
  assert.equal(estRefus(new ErreurServeur('FORBIDDEN', '42501')), true);
  assert.equal(messageErreur(new ErreurServeur('new row violates row-level security', '42501')), ERREURS.FORBIDDEN);
  assert.match(messageErreur(new TypeError('Failed to fetch')), /Vérifiez votre connexion/);
});

const org = (o: Partial<Organisation>): Organisation => ({
  organisation_id: 'o1', membre_id: 'm1', nom: 'Entreprise Un', titulaire_id: 't1', role: 'membre', statut: 'actif', peut_creer: false, ...o,
});
test('comptes gérés : le sien et ceux qu’on administre, jamais une invitation ni une simple appartenance', () => {
  assert.deepEqual(comptesGeres([], 'moi', false).map((c) => [c.titulaireId, c.organisationId]), [['moi', null]]);
  assert.deepEqual(comptesGeres([org({ role: 'titulaire', membre_id: null, titulaire_id: 'moi' })], 'moi', true).map((c) => c.organisationId), ['o1']);
  assert.deepEqual(comptesGeres([org({})], 'moi', false), [], 'membre sans dossier personnel');
  assert.deepEqual(comptesGeres([org({})], 'moi', true).map((c) => c.titulaireId), ['moi'], 'il garde la main sur ses propres dossiers');
  assert.deepEqual(comptesGeres([org({ role: 'admin' })], 'moi', false).map((c) => [c.titulaireId, c.role]), [['t1', 'admin']]);
  assert.deepEqual(comptesGeres([org({ role: 'admin', statut: 'invite', titulaire_id: null })], 'moi', false).map((c) => c.titulaireId), ['moi']);
});

test('droits : « consulter » imposé, ordre stable, noms clairs', () => {
  assert.deepEqual(basculerDroit(['consulter'], 'consulter'), ['consulter']);
  assert.deepEqual(basculerDroit(['consulter', 'telecharger'], 'ajouter'), ['consulter', 'ajouter', 'telecharger']);
  assert.deepEqual(basculerDroit(['consulter', 'ajouter'], 'ajouter'), ['consulter']);
  assert.equal(droitsEnClair(['gerer', 'consulter']), 'Consulter, Gérer les accès');
});

test('droits accordables : mêmes limites que la base', () => {
  assert.equal(droitsAccordables(true, [], ['consulter']).length, 7);
  assert.deepEqual(droitsAccordables(false, ['consulter', 'ajouter', 'gerer'], null), ['consulter', 'ajouter', 'gerer']);
  assert.deepEqual(droitsAccordables(false, ['consulter', 'gerer'], ['consulter', 'supprimer']), [], 'ligne qui dépasse ses propres droits');
  assert.deepEqual(droitsAccordables(false, ['consulter', 'partager'], null), ['consulter']);
  assert.deepEqual(droitsAccordables(false, ['consulter', 'partager'], ['consulter']), [], 'partager ne modifie rien d’existant');
  assert.deepEqual(droitsAccordables(false, ['consulter', 'ajouter'], null), []);
});

test('accès d’un dossier : lignes nommées, destinataires restants, équipes d’abord', () => {
  const a = composerAcces(
    [{ equipe_id: null, membre_id: 'm1', droits: ['ajouter', 'consulter'] }, { equipe_id: 'e1', membre_id: null, droits: ['consulter'] }],
    [{ equipe_id: null, membre_id: 'm1', nom: 'Alice' }, { equipe_id: 'e1', membre_id: null, nom: 'Équipe A' }, { equipe_id: null, membre_id: 'm2', nom: 'Bob' }],
  );
  assert.deepEqual(a.lignes.map((l) => [l.nom, droitsEnClair(l.droits)]), [['Équipe A', 'Consulter'], ['Alice', 'Consulter, Ajouter']]);
  assert.deepEqual(a.disponibles.map((d) => d.nom), ['Bob']);
  const d = (id: string, intitule: string | null) => ({ id, intitule, cree: '2026-12-01', priorite: 2, prioritePropre: null });
  assert.deepEqual(filtrerDossiers([d('a', 'Échéance bail'), d('b', null)], 'echeance').map((x) => x.id), ['a']);
});

const acces = (a: Partial<AccesAssistance>): AccesAssistance => ({
  id: 'a1', intervenant_id: 's1', intervenant: 'Camille Exemple', motif: 'Anomalie d’affichage', dossiers: ['d1'], duree_minutes: 60, statut: 'accordee',
  demande_at: '2026-12-30T10:00:00Z', decide_at: '2026-12-30T10:05:00Z', expire_at: '2026-12-30T11:05:00Z', clos_at: null, ...a,
});
const T = Date.parse('2026-12-30T10:30:00Z');
test('assistance : quatre durées, 48 h au plus, jamais plus que demandé ; demande périmée non proposée', () => {
  assert.deepEqual(DUREES.map((x) => x.minutes), [60, 240, 1440, 2880]);
  assert.deepEqual(dureesPermises(240).map((x) => x.minutes), [60, 240]);
  assert.deepEqual(dureesPermises(90).map((x) => x.nom), ['1 heure', '1 h 30 min']);
  assert.equal(dureeEnClair(30), '30 min');
  const c = classer([acces({}), acces({ id: 'a2', statut: 'demandee', decide_at: null, expire_at: null }), acces({ id: 'a3', statut: 'demandee', demande_at: '2026-12-01T10:00:00Z', decide_at: null, expire_at: null })], T);
  assert.deepEqual([c.enCours, c.demandes, c.historique].map((l) => l.map((x) => x.id)), [['a1'], ['a2'], ['a3']]);
  assert.equal(issue(acces({ statut: 'revoquee' })), 'Accès révoqué');
  assert.equal(issue(acces({ statut: 'revoquee', decide_at: null })), 'Demande retirée');
  assert.equal(issue(c.historique[0]), 'Demande expirée sans réponse');
});
test('assistance : relecture juste après l’heure de fin, sans boucle si l’horloge du poste avance', () => {
  assert.equal(delaiRelecture([], T), null);
  assert.equal(delaiRelecture([acces({})], T), 35 * 60_000 + 1000);
  assert.equal(delaiRelecture([acces({})], T + 86_400_000), 6000);
});

const E = '0f000000-0000-4000-8000-00000000000e';
const D = '0f000000-0000-4000-8000-00000000000d';
const ligne = (l: Partial<LigneJournal>): LigneJournal => ({
  rang: 1, at: '2026-12-30T10:00:00+00:00', acteur_nom: 'Camille Exemple', acteur_type: 'support', action: 'dossier_consulte', ressource_type: 'dossier',
  ressource_id: D, resultat: 'refuse', motif: null, empreinte: 'abc', ...l,
});
test('journal : identifiants remplacés par les noms connus, sinon par une référence ; motif libre intact', () => {
  const noms = new Map([[D, '« Litige Alpha »'], [E, 'Équipe A']]);
  assert.equal(detailLisible(ligne({ action: 'droits_dossier', motif: `équipe ${E} : consulter, ajouter` }), noms), '« Litige Alpha » — équipe Équipe A : consulter, ajouter');
  assert.equal(detailLisible(ligne({ action: 'droits_dossier', motif: `équipe ${E} : aucun` }), new Map()), 'référence 0F000000 — équipe référence 0F000000 : aucun');
  assert.equal(detailLisible(ligne({ action: 'equipe_enregistree', ressource_type: 'equipe', ressource_id: E, motif: 'priorité 1' }), noms), 'Équipe A — priorité haute');
  assert.equal(detailLisible(ligne({ action: 'assistance_demandee', ressource_type: 'assistance', motif: `voir ${E}` }), noms), `voir ${E}`);
});
test('export CSV : aucune formule exécutable, guillemets doublés, ni titre ni nom de pièce', () => {
  for (const v of ['=HYPERLINK("http://x")', '+1', '-1', '@SUM(A1)', '\t=1', ' =1', '\r=1', '＝1']) assert.ok(celluleCsv(v).startsWith(`"'`), JSON.stringify(v));
  assert.equal(celluleCsv('dit "oui"; suite'), '"dit ""oui""; suite"');
  assert.equal(celluleCsv(null), '""');
  assert.equal(celluleCsv(12), '"12"');
  const csv = journalCsv([ligne({ motif: '=cmd|calc' })]);
  assert.ok(csv.startsWith('\uFEFF"N°";'));
  assert.equal(csv.trimEnd().split('\r\n').length, 2);
  assert.match(csv, /"Consultation du dossier";"dossier";"0f000000-[^"]+";"refusé";"'=cmd\|calc";"abc"/);
});

test('création : proposée seulement au membre actif autorisé ; l’organisation par défaut, son propre compte sur choix', () => {
  const peut = org({ peut_creer: true });
  const autre = org({ organisation_id: 'o2', titulaire_id: 't2', nom: 'Entreprise Deux', peut_creer: true });
  for (const o of [org({}), org({ peut_creer: true, statut: 'invite', titulaire_id: null }), org({ peut_creer: true, role: 'titulaire', titulaire_id: 'moi' })]) assert.deepEqual(organisationsOuCreer([o]), []);
  for (const absente of [null, undefined, []]) assert.equal(proprietaireCreation(organisationsOuCreer(absente), null, 'moi'), 'moi', 'sans organisation, rien ne change');
  const ouvertes = organisationsOuCreer([peut, autre]);
  assert.deepEqual(ouvertes.map((o) => o.titulaire_id), ['t1', 't2']);
  assert.equal(proprietaireCreation(ouvertes, null, 'moi'), 't1');
  assert.equal(proprietaireCreation(ouvertes, 't2', 'moi'), 't2');
  assert.equal(proprietaireCreation(ouvertes, 'moi', 'moi'), 'moi');
  assert.equal(proprietaireCreation([], 't1', 'moi'), 'moi', 'droit retiré : jamais un titulaire qui n’est plus proposé');
});
