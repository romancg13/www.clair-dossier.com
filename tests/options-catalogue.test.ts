import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CATALOGUE,
  MAX_MESSAGE,
  MAX_SERVICES,
  SERVICES,
  STATUT_LABELS,
  basculer,
  dejaCompris,
  demandeEnCours,
  erreurDevis,
  nomService,
  offreDepuisDroits,
  parseDemandes,
  peutAnnuler,
  preparerDemande,
  servicesDemandes,
  statutEnClair,
  type Offre,
} from '../src/lib/options-catalogue.ts';

const lire = (chemin: string): string => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf8');
const offre = (o: Partial<Offre> = {}): Offre => ({ planId: 'entrepreneur', active: true, intelligence: false, ...o });

test('catalogue : quatre catégories, aucun doublon d’identifiant ni de nom, une phrase au plus par service', () => {
  assert.deepEqual(CATALOGUE.map((c) => c.nom), ['Communication et visibilité', 'Automatisation avancée', 'Pilotage et vigilance', 'Solutions personnalisées']);
  assert.equal(new Set(SERVICES.map((s) => s.id)).size, SERVICES.length);
  assert.equal(new Set(SERVICES.map((s) => s.nom.toLowerCase())).size, SERVICES.length);
  for (const s of SERVICES) {
    // Même forme que le contrôle de la base (quote_requests.services).
    assert.match(s.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, s.id);
    assert.ok(s.id.length <= 60, s.id);
    assert.ok(s.phrase.length > 0 && s.phrase.length <= 90, `${s.id} : phrase courte`);
    assert.equal((s.phrase.match(/[.!?]/g) ?? []).length, 1, `${s.id} : une seule phrase`);
  }
});

test('catalogue : chaque prestation imposée par le mandat est présente, avec les options historiques', () => {
  const noms = new Set(SERVICES.map((s) => s.nom));
  for (const attendu of [
    'Rédaction de publications LinkedIn', 'Programmation automatisée des publications LinkedIn', 'Publication sur les réseaux autorisés',
    'Calendrier éditorial personnalisé', 'Rédaction de publications Facebook et Instagram', 'Création de contenus et visuels professionnels',
    'Préparation de réponses et communications commerciales',
    'Automation Pro', 'Automatisations personnalisées', 'Connexion de logiciels professionnels', 'Gestion intelligente de la messagerie',
    'Classement automatique des e-mails', 'Relances récurrentes personnalisées', 'Agents IA spécialisés', 'Workflows adaptés à l’entreprise',
    'Vigilance Pro', 'Pilotage Pro', 'Surveillance des contrats', 'Surveillance des renouvellements', 'Alertes personnalisées',
    'Rapports automatiques', 'Bilans multidossiers', 'Tableaux de bord sur mesure', 'Exports consolidés',
    'Configuration selon l’activité', 'Modèles documentaires personnalisés', 'Intégration CRM et logiciels de gestion', 'API et webhooks dédiés',
    'Personnalisation graphique', 'Marque blanche', 'SSO et sécurité renforcée', 'Accompagnement à la prise en main', 'Développements spécifiques',
    // Historique retrouvé (ancien « Vigilance Pro », bloc « Devis sur-mesure » des tarifs).
    'Comparaison de versions de contrats', 'Reprise de vos dossiers existants',
  ]) {
    assert.ok(noms.has(attendu), attendu);
  }
  assert.equal(SERVICES.length, 35);
});

test('statuts honnêtes : deux libellés seulement ; LinkedIn et réseaux sociaux toujours « Sur étude »', () => {
  assert.deepEqual(STATUT_LABELS, { devis: 'Disponible sur devis', etude: 'Sur étude' });
  const sociaux = SERVICES.filter((s) => /linkedin|facebook|instagram|réseaux|éditorial/i.test(s.nom));
  assert.equal(sociaux.length, 5);
  assert.ok(sociaux.every((s) => s.statut === 'etude'));
  assert.ok(SERVICES.every((s) => s.statut === 'devis' || s.statut === 'etude'));
});

test('aucun prix, aucun paiement, aucune promesse d’inclusion ou de connexion dans le catalogue et son écran', () => {
  const textes = SERVICES.map((s) => `${s.nom} ${s.phrase}`).join('\n');
  assert.doesNotMatch(textes, /€|\/mois|\bprix\b|\btarif|\binclus|\bconnecté|\bgratuit|automatiquement publié/i);
  for (const fichier of ['src/lib/options-catalogue.ts', 'src/lib/devis.ts', 'src/components/account/PersonalizeSpace.tsx', 'src/components/account/QuoteRequests.tsx']) {
    const source = lire(fichier);
    assert.doesNotMatch(source, /\d\s?€|€\s?\/|\/mois|stripe\.com|buy\.stripe|data\/pricing/i, fichier);
  }
  const ecran = lire('src/components/account/PersonalizeSpace.tsx');
  // Un seul libellé d'action, catégories repliées (aucun <details open>), repli vers la page Contact.
  assert.equal(new Set(ecran.match(/Demander un devis[^<\n]*/g)).size, 1);
  assert.match(ecran, /Demander un devis personnalisé/);
  assert.doesNotMatch(ecran, /<details[^>]*\sopen|<Disclosure[^>]*\sopen/);
  assert.match(ecran, /to="\/contact"/);
});

test('sélection : cocher puis décocher, sans modifier la sélection d’origine', () => {
  const depart: readonly string[] = Object.freeze(['automation-pro']);
  assert.deepEqual(basculer(depart, 'marque-blanche'), ['automation-pro', 'marque-blanche']);
  assert.deepEqual(basculer(depart, 'automation-pro'), []);
  assert.deepEqual(depart, ['automation-pro']);
});

test('demande : services connus seulement, sans doublon, dans l’ordre du catalogue', () => {
  assert.deepEqual(servicesDemandes(['marque-blanche', 'inconnu', 'automation-pro', 'marque-blanche'], null), ['automation-pro', 'marque-blanche']);
});

test('ce qui est compris dans l’offre n’est jamais proposé ni envoyé', () => {
  // Offre inconnue ou inactive : rien n'est annoncé comme compris.
  assert.equal(dejaCompris('bilans-multidossiers', null), false);
  assert.equal(dejaCompris('bilans-multidossiers', offre({ active: false, intelligence: true })), false);
  // Bilan régulier des dossiers : compris dès que l'espace d'intelligence est en service.
  assert.equal(dejaCompris('bilans-multidossiers', offre({ intelligence: true })), true);
  assert.equal(dejaCompris('bilans-multidossiers', offre({ intelligence: false })), false);
  // Accompagnement dédié : offre personnalisée seulement.
  assert.equal(dejaCompris('accompagnement-prise-en-main', offre({ planId: 'business-pme-sur-mesure' })), true);
  assert.equal(dejaCompris('accompagnement-prise-en-main', offre({ planId: 'business-pme-premium' })), false);
  // Une prestation sans droit correspondant reste demandable, quelle que soit l'offre.
  assert.equal(dejaCompris('redaction-linkedin', offre({ planId: 'business-pme-sur-mesure', intelligence: true })), false);

  const abonne = offre({ intelligence: true });
  assert.deepEqual(servicesDemandes(['bilans-multidossiers', 'pilotage-pro'], abonne), ['pilotage-pro']);
  assert.deepEqual(preparerDemande(['bilans-multidossiers'], '', null, abonne), { ok: false, erreur: 'Cochez au moins un service.' });
});

test('offre lue depuis la réponse du serveur : active seulement si abonnement en cours et non bloqué', () => {
  const droits = { applies: true, unlimited: false, dossierLimit: 10, used: 1, periodEnd: null, planId: 'entrepreneur', subscriptionStatus: 'active', blockedReason: null } as const;
  assert.deepEqual(offreDepuisDroits(droits, true), { planId: 'entrepreneur', active: true, intelligence: true });
  assert.equal(offreDepuisDroits({ ...droits, subscriptionStatus: 'trialing' }, false)?.active, true);
  assert.equal(offreDepuisDroits({ ...droits, subscriptionStatus: 'canceled' }, true)?.active, false);
  assert.equal(offreDepuisDroits({ ...droits, blockedReason: 'payment' }, true)?.active, false);
  assert.equal(offreDepuisDroits({ ...droits, subscriptionStatus: null, planId: null }, true)?.active, false);
  assert.equal(offreDepuisDroits(null, true), null);
});

test('demande prête : aucun champ obligatoire hors un service ; précision et modalité facultatives', () => {
  assert.deepEqual(preparerDemande([], '', null, null), { ok: false, erreur: 'Cochez au moins un service.' });
  assert.deepEqual(preparerDemande(['marque-blanche'], '   ', null, null), { ok: true, services: ['marque-blanche'], message: null, modalite: null });
  assert.deepEqual(preparerDemande(['marque-blanche'], ' Deux agences. ', 'reguliere', null), { ok: true, services: ['marque-blanche'], message: 'Deux agences.', modalite: 'reguliere' });
  // Modalité inconnue : ignorée, jamais envoyée.
  assert.equal((preparerDemande(['marque-blanche'], '', 'abonnement', null) as { modalite: unknown }).modalite, null);
  assert.equal(preparerDemande(['marque-blanche'], 'x'.repeat(MAX_MESSAGE), null, null).ok, true);
  assert.equal(preparerDemande(['marque-blanche'], 'x'.repeat(MAX_MESSAGE + 1), null, null).ok, false);
  const trop = SERVICES.slice(0, MAX_SERVICES + 1).map((s) => s.id);
  assert.match((preparerDemande(trop, '', null, null) as { erreur: string }).erreur, /20 services au plus/);
  assert.equal(preparerDemande(trop.slice(0, MAX_SERVICES), '', null, null).ok, true);
});

test('demandes enregistrées : lecture stricte, statut en clair, annulation', () => {
  const ligne = { id: 'd1', user_id: 'u1', services: ['marque-blanche', 7], message: '', modalite: 'les_deux', status: 'en_etude', cancelled_at: null, created_at: '2026-12-01T10:00:00Z' };
  const [d] = parseDemandes([ligne, null, { ...ligne, id: 'd2', status: 'acceptee' }, { ...ligne, id: 3 }]);
  assert.deepEqual(d, { id: 'd1', userId: 'u1', services: ['marque-blanche'], message: null, modalite: 'les_deux', statut: 'en_etude', annulee: false, creeLe: '2026-12-01T10:00:00Z' });
  assert.equal(parseDemandes([ligne, null, { ...ligne, status: 'acceptee' }]).length, 1);
  assert.deepEqual(parseDemandes('erreur'), []);

  assert.equal(statutEnClair({ statut: 'envoyee', annulee: false }).mot, 'Envoyée');
  assert.equal(statutEnClair({ statut: 'en_etude', annulee: false }).mot, 'À l’étude');
  assert.match(statutEnClair({ statut: 'devis_transmis', annulee: false }).phrase, /Rien n’est engagé sans votre accord/);
  assert.equal(statutEnClair({ statut: 'close', annulee: false }).mot, 'Terminée');
  assert.equal(statutEnClair({ statut: 'close', annulee: true }).mot, 'Annulée');
  assert.deepEqual(['envoyee', 'en_etude', 'devis_transmis', 'close'].map((statut) => peutAnnuler({ statut } as never)), [true, true, true, false]);

  const close = parseDemandes([{ ...ligne, status: 'close' }])[0];
  assert.equal(demandeEnCours([close]), null);
  assert.equal(demandeEnCours([close, d])?.id, 'd1');
  assert.equal(nomService('marque-blanche'), 'Marque blanche');
  assert.equal(nomService('service-retire'), 'service-retire');
});

test('refus de la base : phrases simples, aucun détail technique', () => {
  assert.match(erreurDevis('DEVIS_LIMITE_JOUR'), /Réessayez demain/);
  assert.match(erreurDevis('DEVIS_TROP_DE_SERVICES'), /20 services/);
  assert.match(erreurDevis('DEVIS_NON_CONNECTE'), /Reconnectez-vous/);
  for (const brut of [undefined, 'new row violates check constraint "quote_requests_services_check"', 'relation "public.quote_requests" does not exist']) {
    assert.equal(erreurDevis(brut), 'La demande n’a pas pu être enregistrée. Réessayez dans un instant.');
  }
});

test('base : mêmes bornes que l’écran ; aucune écriture directe ; aucun e-mail ni appel réseau', () => {
  const sql = lire('supabase/migrations/20261201170000_demandes_devis.sql');
  assert.match(sql, new RegExp(`cardinality\\(services\\) between 1 and ${MAX_SERVICES}`));
  assert.match(sql, new RegExp(`char_length\\(message\\) between 1 and ${MAX_MESSAGE}`));
  assert.match(sql, /status in \('envoyee', 'en_etude', 'devis_transmis', 'close'\)/);
  assert.match(sql, /modalite in \('ponctuelle', 'reguliere', 'les_deux'\)/);
  assert.match(sql, /revoke all on public\.quote_requests from public, anon, authenticated;\s+grant select on public\.quote_requests to authenticated;/);
  assert.doesNotMatch(sql, /for (insert|update|delete|all)\b/i);
  assert.doesNotMatch(sql, /net\.http_post|notify-lead'|resend/i);
  assert.match(sql, /'quote_request', v_user, 'not_configured', 'not_configured'/);
  assert.match(lire('supabase/rollback/20261201170000_demandes_devis.down.sql'), /drop table if exists public\.quote_requests;/);
});
