// « Mon compte : les dossiers d'abord » — état réel par dossier, bloc d'attention unique, recherche, dernier dossier,
// dépôt rapide vers la création, et ordre imposé de la page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ATTENTION_VISIBLES,
  ETATS,
  correspond,
  elementsAttention,
  entreeActive,
  etatDossier,
  joursRestants,
  lireDernierDossier,
  memoriserDernierDossier,
  type EtatBrut,
} from '../src/lib/compte-accueil';
import { deposerPourCreation, prendreDepotEnAttente } from '../src/lib/depot-rapide';

const lire = (chemin: string) => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf8');
const brut = (p: Partial<EtatBrut>): EtatBrut => ({ dossier_id: 'd', en_cours: 0, reprises: 0, echecs: 0, publie_le: null, ...p });

test('état du dossier : libellés imposés, mot pour mot', () => {
  assert.deepEqual(ETATS, {
    analyse: 'ClairDossier analyse vos documents.',
    prets: 'Vos résultats sont prêts.',
    a_jour: 'Tout est à jour.',
    a_verifier: 'Une information est à vérifier.',
    reprise: 'Traitement interrompu. Reprise en cours.',
  });
});

test('état du dossier : fidèle aux travaux réels, jamais inventé', () => {
  // Rien de connu (fonction serveur absente, dossier jamais analysé) : aucun libellé, la page garde le statut.
  assert.equal(etatDossier(undefined, null, false), null);
  assert.equal(etatDossier(brut({}), null, false), null);
  // Une reprise après erreur prime sur l'analyse en cours, qui prime sur tout le reste.
  assert.equal(etatDossier(brut({ en_cours: 2, reprises: 1, publie_le: '2026-11-20T10:00:00Z' }), null, true), 'reprise');
  assert.equal(etatDossier(brut({ en_cours: 1, echecs: 1, publie_le: '2026-11-20T10:00:00Z' }), null, true), 'analyse');
  // Étape échouée ou échéance dépassée : une information est à vérifier, même sans analyse.
  assert.equal(etatDossier(brut({ echecs: 1, publie_le: '2026-11-20T10:00:00Z' }), null, false), 'a_verifier');
  assert.equal(etatDossier(undefined, null, true), 'a_verifier');
  // Résultats publiés : « prêts » tant qu'ils n'ont pas été vus sur cet appareil, « à jour » ensuite.
  assert.equal(etatDossier(brut({ publie_le: '2026-11-20T10:00:00Z' }), null, false), 'prets');
  assert.equal(etatDossier(brut({ publie_le: '2026-11-20T10:00:00Z' }), '2026-11-19T08:00:00Z', false), 'prets');
  assert.equal(etatDossier(brut({ publie_le: '2026-11-20T10:00:00Z' }), '2026-11-21T08:00:00Z', false), 'a_jour');
});

test('attention : une seule liste, la même échéance une seule fois', () => {
  const today = '2026-11-29';
  assert.equal(joursRestants('2026-11-27', today), -2);
  const liste = elementsAttention({
    today,
    titres: { d1: 'Bail commercial', d2: 'Litige fournisseur' },
    echeances: [
      { id: 'e2', dossier_id: 'd2', title: 'Répondre au courrier', due_date: '2026-12-02' },
      { id: 'e1', dossier_id: 'd1', title: 'Payer le loyer', due_date: '2026-11-27' },
      { id: 'e1', dossier_id: 'd1', title: 'Payer le loyer', due_date: '2026-11-27' }, // « À faire » et « À décider » la chargeaient deux fois
      { id: 'e3', dossier_id: 'd1', title: 'Renouvellement', due_date: '2027-02-01' },
    ],
    notes: [
      { id: 'n1', title: 'Échéance demain', body: 'Payer le loyer — 27/11/2026.', link: '/compte/dossier/d1', created_at: '2026-11-26', dedupe_key: 'ech:e1:1' },
      { id: 'n2', title: 'Échéance dans 5 jours', body: 'Ancienne — 04/12/2026.', link: '/compte/dossier/d2', created_at: '2026-11-28', dedupe_key: 'ech:e9:7' },
      { id: 'n3', title: 'Échéance dans 30 jours', body: 'Ancienne — 04/12/2026.', link: '/compte/dossier/d2', created_at: '2026-11-05', dedupe_key: 'ech:e9:30' },
      { id: 'n4', title: 'Bilan de vos dossiers', body: '2 dossier(s) en cours.', link: '/compte', created_at: '2026-11-28', dedupe_key: 'bilan:a:1' },
    ],
    automatisations: [{ id: 'a1', title: 'Bilan hebdomadaire', motif: 'Abonnement inactif' }],
    aDecider: [{ cle: 'paiement', titre: 'Paiement en attente', detail: 'Création suspendue.', to: '/compte#abonnement' }],
  });
  assert.deepEqual(
    liste.map((x) => x.cle),
    ['ech:e1', 'ech:e2', 'paiement', 'auto:a1', 'note:n2', 'note:n4', 'ech:e3'],
    'en retard, proche, à décider, notifications sans doublon, puis échéance lointaine',
  );
  assert.equal(liste[0].detail, 'En retard de 2 jours · Bail commercial');
  assert.equal(liste[1].detail, 'Dans 3 jours · Litige fournisseur');
  assert.equal(liste[0].to, '/compte/dossier/d1');
  assert.deepEqual(liste.filter((x) => x.niveau === 'a_venir').map((x) => x.cle), ['ech:e3']);
  assert.equal(ATTENTION_VISIBLES, 3);
  // Rien à signaler : liste vide, la page écrit « Tout est à jour. » sur une ligne.
  assert.deepEqual(elementsAttention({ today, titres: {}, echeances: [], notes: [], automatisations: [] }), []);
});

test('recherche par titre : sans accent ni casse, champ vide = tout', () => {
  assert.equal(correspond('societe', ['Société Martin', null]), true);
  assert.equal(correspond('  BAIL ', ['Bail commercial']), true);
  assert.equal(correspond('', [null]), true);
  assert.equal(correspond('facture', ['Bail commercial', undefined]), false);
});

test('dernier dossier consulté : identifiant seul, stockage indisponible toléré', () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  const id = '3f2b1c9e-8a47-4d2e-9b61-0c5d7e8f9a10';
  assert.equal(lireDernierDossier(store), null);
  memoriserDernierDossier(id, store);
  assert.equal(lireDernierDossier(store), id);
  assert.deepEqual([...data.values()], [id], 'rien d’autre que l’identifiant');
  memoriserDernierDossier('pas-un-identifiant', store);
  assert.equal(lireDernierDossier(store), id);
  data.set([...data.keys()][0], '<script>');
  assert.equal(lireDernierDossier(store), null);
  assert.equal(lireDernierDossier(null), null);
  memoriserDernierDossier(id, null);
  const plein = { ...store, setItem: () => { throw new Error('quota'); } };
  assert.doesNotThrow(() => memoriserDernierDossier(id, plein));
});

test('dépôt rapide : réserve en mémoire, vidée à la lecture', () => {
  assert.deepEqual(prendreDepotEnAttente(), []);
  const fichiers = [new File(['a'], 'facture.pdf'), new File(['b'], 'photo.jpg')];
  deposerPourCreation(fichiers);
  fichiers.pop(); // la réserve garde sa propre liste
  assert.deepEqual(prendreDepotEnAttente().map((f) => f.name), ['facture.pdf', 'photo.jpg']);
  assert.deepEqual(prendreDepotEnAttente(), []);
  assert.doesNotMatch(lire('src/lib/depot-rapide.ts'), /localStorage|sessionStorage|indexedDB/i);
});

test('navigation du client : quatre entrées au plus, la bonne est active', () => {
  assert.equal(entreeActive('/compte', ''), 'accueil');
  assert.equal(entreeActive('/compte', '#dossiers'), 'dossiers');
  assert.equal(entreeActive('/compte/dossier/abc', ''), 'dossiers');
  assert.equal(entreeActive('/dossier/nouveau', ''), 'dossiers');
  assert.equal(entreeActive('/compte', '#assistant'), 'assistant');
  assert.equal(entreeActive('/compte', '#parametres'), 'compte');
  assert.equal(entreeActive('/compte', '#installer'), 'compte');
  assert.equal(entreeActive('/compte', '#main'), 'accueil', 'lien d’évitement : pas une ancre de la page');
  assert.equal(entreeActive('/tarifs', ''), null);
  const nav = lire('src/components/account/ClientNav.tsx');
  assert.equal((nav.match(/cle: '/g) ?? []).length, 4);
  assert.match(nav, /safe-area-inset-bottom/);
  assert.match(nav, /aria-current/);
  // Un seul menu : la même liste sert à l'en-tête (ordinateur) et à la barre basse (mobile).
  assert.equal((nav.match(/<nav\b/g) ?? []).length, 1);
  const layout = lire('src/components/Layout.tsx');
  assert.match(layout, /<ClientNav \/>/);
  assert.match(layout, /<Nav \/>/, 'la navigation publique reste pour les visiteurs');
});

test('Mon compte : les dossiers d’abord, ordre imposé des blocs', () => {
  const page = lire('src/pages/Account.tsx');
  const ordre = ['<CreerDossier', 'id="dossiers"', '<Attention', 'id="assistant"', '<PersonalizeSpace', 'id="parametres"'];
  const positions = ordre.map((repere) => page.indexOf(repere, page.indexOf('return (')));
  positions.forEach((p, i) => assert.ok(p > 0, `repère absent : ${ordre[i]}`));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'ordre : créer, dossiers, attention, assistant, personnaliser, paramètres');
  // Second niveau : rien de ce qui suit n'est monté avant l'ouverture des paramètres ou de l'assistant.
  const parametres = page.slice(page.indexOf('id="parametres"'));
  for (const bloc of ['<ProfilePanel', '<MailConnect', '{!paidPlan && abonnement}', '<Collaborators', '<AiAccountPanel', '<PushToggle', '<InstallApp', '<DeleteAccount', 'Se déconnecter']) {
    assert.ok(parametres.includes(bloc), `${bloc} reste accessible dans les paramètres`);
  }
  assert.match(page, /useState\(false\);\n[^]*assistantOuvert && <EspaceIntelligence\b/, 'assistant : jamais ouvert d’office');
  assert.match(page, /parametresMontes && \(/, 'paramètres : montés à la première ouverture seulement');
  // Abonnement (panneau gelé, inchangé) : dans les paramètres, ou en tête au retour d'un paiement.
  assert.match(page, /const abonnement = \([^]*?<SubscriptionPanel paidReturn=\{Boolean\(paidPlan\)\} \/>/);
  assert.match(page, /\{paidPlan && abonnement\}/);
  assert.match(page, /Reprendre/);
  assert.match(page, /Archives et corbeille/);
  assert.match(page, /<DraftsPanel \/>/);
  // Un seul champ de recherche : titres et contenu de tous les dossiers.
  assert.equal((page.match(/type="search"/g) ?? []).length, 1);
  assert.match(page, /useRechercheDossiers\(/);
  assert.doesNotMatch(lire('src/components/intelligence/EspaceIntelligence.tsx'), /À décider maintenant|Depuis votre dernière visite/, 'réunis dans le bloc d’attention');
  // Les libellés d'état viennent de la logique testée, pas d'un texte recopié dans la page.
  assert.match(page, /ETATS\[/);
  assert.match(page, /rpc\('my_dossiers_state'\)|useAttention\(/);
});

test('attention : « documents prêts » une seule fois par dossier, au nom du dossier', () => {
  const note = (id: string, dossier: string, revision: number, created_at: string) => ({
    id, title: 'Vos documents sont prêts', body: "De nouveaux documents sont disponibles pour l'un de vos dossiers.", link: `/compte/dossier/${dossier}`, created_at, dedupe_key: `docs:${dossier}:${revision}`,
  });
  // Les notifications arrivent de la plus récente à la plus ancienne (ordre de la requête).
  const elements = elementsAttention({
    echeances: [],
    notes: [note('n3', 'd1', 3, '2026-11-29T10:00:00Z'), note('n2', 'd1', 2, '2026-11-29T09:00:00Z'), note('n1', 'd2', 1, '2026-11-28T09:00:00Z')],
    automatisations: [],
    titres: { d1: 'Chantier Maison Témoin' },
    today: '2026-11-29',
  });
  assert.deepEqual(elements.map((e) => e.cle), ['note:n3', 'note:n1'], 'trois révisions, deux dossiers : deux lignes');
  assert.equal(elements[0].detail, 'Chantier Maison Témoin', 'le dossier est nommé');
  assert.match(elements[1].detail, /nouveaux documents/, 'titre inconnu : texte de la notification');
});
