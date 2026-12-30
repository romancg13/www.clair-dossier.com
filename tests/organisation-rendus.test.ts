// Rendus statiques : organisation, accès d'un dossier, assistance, journal. Données fictives, sans réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { FormulaireAccord, VueAssistance } from '../src/components/organisation/AssistancePanel.tsx';
import { ChoixProprietaire } from '../src/components/organisation/ChoixProprietaire.tsx';
import { DossierAcces, VueAcces } from '../src/components/organisation/DossierAcces.tsx';
import { EditeurDroits } from '../src/components/organisation/EditeurDroits.tsx';
import { Equipes } from '../src/components/organisation/Equipes.tsx';
import { LignesJournal, ResultatVerification } from '../src/components/organisation/JournalAcces.tsx';
import { Membres } from '../src/components/organisation/Membres.tsx';
import { Appartenances, NomOrganisation, VueOrganisation } from '../src/components/organisation/OrganisationPanel.tsx';
import { usePanneauxAcces } from '../src/components/organisation/usePanneauxAcces.tsx';
import { DROITS, type Compte, type Membre } from '../src/lib/organisation.ts';
import type { AccesAssistance } from '../src/lib/assistance.ts';

function rendre<P extends object>(composant: ComponentType<P>, props: P): string {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(composant, props))).replaceAll('&#x27;', "'");
}
const rien = async () => {};
const oui = async () => true;
const action = { encours: false, retour: null, lancer: oui, effacer: () => {} };
const titulaire: Compte = { titulaireId: 't1', organisationId: 'o1', nom: 'Entreprise Un', role: 'titulaire' };
const admin: Compte = { ...titulaire, role: 'admin' };
const membres: Membre[] = [
  { id: 'm1', email: 'alice@entreprise-un.test', role: 'admin', peut_creer: true, statut: 'actif' },
  { id: 'm2', email: 'bob@entreprise-un.test', role: 'membre', peut_creer: false, statut: 'invite' },
];
const dossiers = [
  { id: 'd1', intitule: 'Litige Alpha', cree: '2026-12-01T00:00:00Z', priorite: 1, prioritePropre: null },
  { id: 'd2', intitule: null, cree: '2026-12-02T00:00:00Z', priorite: 2, prioritePropre: null },
];
/** Tout champ a un nom accessible : étiquette englobante, for/id ou aria-labelledby. */
function champsNommes(html: string) {
  for (const [balise] of html.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)) {
    const id = balise.match(/ id="([^"]+)"/)?.[1];
    assert.ok(id ? html.includes(`for="${id}"`) : new RegExp(`<label[^>]*>${balise.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(html), balise);
  }
}

test('membres : l’invitation dit qu’aucun e-mail ne part ; un administrateur ne nomme ni ne touche un administrateur', () => {
  const t = rendre(Membres, { compte: titulaire, membres, relire: rien });
  assert.match(t, /Aucun e-mail n'est envoyé/);
  assert.match(t, /invitation en attente/);
  assert.match(t, /<option value="admin">Administrateur<\/option>/);
  assert.match(t, /aria-label="Retirer alice@/);
  champsNommes(t);
  const a = rendre(Membres, { compte: admin, membres, relire: rien });
  assert.doesNotMatch(a, /<option value="admin">|aria-label="Retirer alice@|Modifier : alice@/);
  assert.match(a, /aria-label="Retirer bob@/);
});

test('équipes et organisation : priorités, blocs repliés, création', () => {
  const e = rendre(Equipes, { compte: titulaire, membres, equipes: [{ id: 'e1', nom: 'Contentieux', priorite: 1, membres: ['m1'] }], relire: rien });
  assert.match(e, /Contentieux[^]*Priorité haute, 1 membre</);
  assert.match(e, /<button[^>]*aria-expanded="false"[^>]*>Créer une équipe<\/button>/);
  const o = rendre(VueOrganisation, { compte: titulaire, membres, equipes: [], relire: rien });
  assert.deepEqual([...o.matchAll(/<summary[^>]*>([^<]+)</g)].map((m) => m[1]), ['Membres (2)', 'Équipes (0)', 'Accès par dossier']);
  assert.match(rendre(NomOrganisation, { compte: { ...titulaire, organisationId: null, nom: 'Mon compte' }, relire: rien }), /Créer mon organisation/);
});

test('invitation reçue : accepter ou refuser ; membre : peut quitter, ne règle rien', () => {
  const base = { organisation_id: 'o1', membre_id: 'm2', nom: 'Entreprise Un', titulaire_id: null, role: 'membre' as const, peut_creer: false };
  const i = rendre(Appartenances, { organisations: [{ ...base, statut: 'invite' }], relire: rien });
  assert.match(i, /Entreprise Un[^]*vous invite comme membre[^]*>Accepter<[^]*>Refuser</);
  assert.match(rendre(Appartenances, { organisations: [{ ...base, titulaire_id: 't1', statut: 'actif' }], relire: rien }), /Vous êtes membre de[^]*>Quitter</);
});

test('éditeur : sept droits nommés, « Consulter » coché et figé, droits non possédés figés', () => {
  const h = rendre(EditeurDroits, { nom: 'Équipe A', actuels: null, accordables: ['consulter', 'ajouter', 'gerer'], encours: false, onEnregistrer: () => {} });
  for (const d of DROITS) assert.ok(h.includes(`>${d.nom}</span>`), d.nom);
  const cases = [...h.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
  assert.equal(cases.length, 7);
  assert.match(cases[0], /disabled/);
  assert.match(cases[0], /checked/);
  assert.deepEqual(cases.map((c) => /disabled/.test(c)), [true, false, true, true, true, true, false]);
  assert.match(h, /Vous ne pouvez donner que des droits que vous avez vous-même/);
  assert.doesNotMatch(h, /Retirer l'accès/);
});

test('accès d’un dossier : selon la gestion, « gérer », « partager » ou rien', () => {
  const lignes = [{ type: 'equipe' as const, id: 'e1', nom: 'Équipe A', droits: ['consulter' as const, 'supprimer' as const] }];
  const disponibles = [{ type: 'membre' as const, id: 'm2', nom: 'Bob' }];
  const vue = (gestion: boolean, mesDroits: Parameters<typeof VueAcces>[0]['mesDroits']) =>
    rendre(VueAcces, { acces: { gestion, lignes, disponibles }, mesDroits, action, onRegler: oui });
  const responsable = vue(true, []);
  assert.match(responsable, /Consulter, Supprimer[^]*aria-label="Modifier : Équipe A"[^]*Donner accès à/);
  champsNommes(responsable);
  for (const h of [vue(false, ['consulter', 'gerer']), vue(false, ['consulter', 'partager'])]) {
    assert.match(h, /Donner accès à/);
    assert.doesNotMatch(h, /Modifier : Équipe A/, 'ligne au-delà de ses propres droits');
  }
  const simple = vue(false, ['consulter', 'ajouter']);
  assert.match(simple, /réglés par un responsable/);
  assert.doesNotMatch(simple, /<button|<select|Équipe A/);
});

test('migration absente ou accès retiré : le bloc du dossier ne rend rien ; Mon compte garde ses textes', () => {
  const props = { dossierId: 'd1', titulaireId: 't1' };
  assert.equal(rendre(DossierAcces, { ...props, droits: null }), '');
  assert.equal(rendre(DossierAcces, { ...props, droits: [] }), '');
  assert.match(rendre(DossierAcces, { ...props, droits: ['consulter'] }), /Vos droits : Consulter\./);
  let panneaux: ReturnType<typeof usePanneauxAcces> = {};
  rendre(() => {
    panneaux = usePanneauxAcces(undefined, false);
    return null;
  }, {});
  assert.deepEqual(panneaux, {});
});

const acces = (a: Partial<AccesAssistance>): AccesAssistance => ({
  id: 'a1', intervenant_id: 's1', intervenant: 'Camille Exemple', motif: 'Anomalie d’affichage', dossiers: ['d1'], duree_minutes: 60, statut: 'accordee',
  demande_at: '2026-12-30T10:00:00Z', decide_at: '2026-12-30T10:05:00Z', expire_at: '2026-12-30T11:05:00Z', clos_at: null, ...a,
});
const assistance = (liste: AccesAssistance[]) =>
  rendre(VueAssistance, { compte: titulaire, userId: 't1', acces: liste, dossiers, maintenant: Date.parse('2026-12-30T10:30:00Z'), action });

test('assistance : « Aucun accès en cours » par défaut, aucun formulaire ouvert', () => {
  const h = assistance([]);
  assert.match(h, /Aucun accès en cours/);
  assert.match(h, /aria-expanded="false"[^>]*>Accorder un accès temporaire</);
  assert.doesNotMatch(h, /<input|<select|Révoquer/);
});
test('assistance : accès en cours avec heure de fin et révocation ; demande avec dossiers et durée ; passé replié', () => {
  const h = assistance([
    acces({}),
    acces({ id: 'a2', intervenant: 'Sacha Exemple', statut: 'demandee', dossiers: ['d1', 'retire'], duree_minutes: 240, decide_at: null, expire_at: null }),
    acces({ id: 'a3', statut: 'expiree', clos_at: '2026-12-29T11:05:00Z' }),
  ]);
  assert.doesNotMatch(h, /Aucun accès en cours/);
  assert.match(h, /Camille Exemple<\/strong> peut consulter 1 dossier jusqu'au \d\d\/12\/2026[^]*Litige Alpha[^]*aria-label="Révoquer l'accès de Camille Exemple"/);
  assert.match(h, /Sacha Exemple demande un accès de 4 heures[^]*Accepter[^]*Refuser/);
  assert.equal((h.match(/type="checkbox"[^>]*checked/g) ?? []).length, 1, 'un dossier disparu n’est pas repris');
  assert.deepEqual([...h.matchAll(/<option value="(\d+)"/g)].map((m) => m[1]), ['60', '240'], 'jamais plus que demandé');
  assert.match(h, /<summary[^>]*>Accès passés \(1\)/);
  champsNommes(h);
});
test('accord : intervenant, motif borné, dossiers, quatre durées ; liste vide expliquée', () => {
  const props = { dossiers, encours: false, onAccorder: rien };
  const h = rendre(FormulaireAccord, { ...props, intervenants: [{ intervenant_id: 's1', nom: 'Camille Exemple' }] });
  assert.match(h, /<textarea[^>]*minLength="10"[^>]*maxLength="300"/i);
  assert.deepEqual([...h.matchAll(/<option value="(\d+)"/g)].map((m) => m[1]), ['60', '240', '1440', '2880']);
  assert.match(h, /Dossier D2/);
  champsNommes(h);
  assert.match(rendre(FormulaireAccord, { ...props, intervenants: [] }), /Aucun intervenant de l'assistance n'est déclaré/);
});

test('journal : français, refus visible, texte d’un tiers échappé, résultat de la vérification', () => {
  const l = { rang: 3, at: '2026-12-30T10:00:00Z', acteur_nom: 'Camille <img>', acteur_type: 'support' as const, action: 'dossier_consulte', ressource_type: 'dossier', ressource_id: 'd1', resultat: 'refuse' as const, motif: 'aucun accord en cours', empreinte: 'x' };
  const h = rendre(LignesJournal, { lignes: [l], noms: new Map([['d1', '« Litige Alpha »']]) });
  assert.match(h, /Consultation du dossier[^]*Refusé[^]*« Litige Alpha » — aucun accord en cours[^]*\(assistance\)/);
  assert.doesNotMatch(h, /<img>/);
  assert.match(rendre(LignesJournal, { lignes: [], noms: new Map() }), /Aucune ligne/);
  assert.match(rendre(ResultatVerification, { verification: { intact: true, lignes: 12 } }), /role="status"[^>]*>Aucune rupture détectée : 12 lignes vérifiées/);
  assert.match(rendre(ResultatVerification, { verification: { intact: false, lignes: 2, rupture_au_rang: 3 } }), /role="alert"[^>]*>Altération détectée à la ligne n° 3/);
});

test('création d’un dossier : « Pour <organisation> » coché par défaut, « Pour mon compte » ; rien sans organisation', () => {
  const organisations = [{ organisation_id: 'o1', membre_id: 'm1', nom: 'Entreprise Un', titulaire_id: 't1', role: 'membre' as const, statut: 'actif' as const, peut_creer: true }];
  const props = { organisations, userId: 'moi', proprietaire: 't1', disabled: false, onChange: () => {} };
  const h = rendre(ChoixProprietaire, props);
  assert.match(h, /<fieldset[^]*<legend/);
  assert.match(h, /<input[^>]*checked=""[^>]*value="t1"[^>]*>[^]*Pour Entreprise Un[^]*Pour mon compte/);
  assert.equal((h.match(/checked=""/g) ?? []).length, 1);
  assert.equal(rendre(ChoixProprietaire, { ...props, organisations: [] }), '');
});
