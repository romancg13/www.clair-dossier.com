/**
 * Formulaires de contact et de demande de démonstration : motif lu dans
 * l'adresse, vérification des champs avant WhatsApp ou avant l'envoi.
 * Fonctions pures : ni DOM, ni réseau.
 *
 * Les seuils sont ceux du serveur (supabase/functions/submit-prospect/validate.ts),
 * pour qu'une demande acceptée ici ne soit pas refusée là-bas.
 */
import { EMAIL_RE } from '../../supabase/functions/submit-prospect/validate';

export const CONTACT_TOPICS = ['demo', 'commercial', 'support', 'presse', 'partenariat'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

/**
 * Motif demandé par l'adresse : `?topic=…` (liste fermée), sinon `?plan=sur-mesure`
 * (devis Entreprise → question commerciale). `null` si rien de reconnu.
 */
export function topicFromSearch(params: URLSearchParams): ContactTopic | null {
  const topic = params.get('topic');
  if ((CONTACT_TOPICS as readonly string[]).includes(topic ?? '')) return topic as ContactTopic;
  return params.get('plan') === 'sur-mesure' ? 'commercial' : null;
}

export type ContactField = 'name' | 'email' | 'organization' | 'message' | 'consent';
export type ContactDraft = {
  name: string;
  email: string;
  organization: string;
  message: string;
  consent: boolean;
};

export const CONTACT_ERROR_TEXT: Record<ContactField, string> = {
  name: 'Indiquez votre nom (2 caractères au moins).',
  email: 'Indiquez une adresse e-mail valide.',
  organization: 'Nom de structure trop long (160 caractères au plus).',
  message: 'Écrivez votre message (10 caractères au moins).',
  consent: 'Cochez la case pour accepter le traitement de votre demande.',
};

export function checkContactDraft(d: ContactDraft): Partial<Record<ContactField, string>> {
  const errors: Partial<Record<ContactField, string>> = {};
  if (d.name.length < 2 || d.name.length > 120) errors.name = CONTACT_ERROR_TEXT.name;
  if (d.email.length > 254 || !EMAIL_RE.test(d.email.toLowerCase())) errors.email = CONTACT_ERROR_TEXT.email;
  if (d.organization.length > 160) errors.organization = CONTACT_ERROR_TEXT.organization;
  if (d.message.length < 10) errors.message = CONTACT_ERROR_TEXT.message;
  if (!d.consent) errors.consent = CONTACT_ERROR_TEXT.consent;
  return errors;
}

/** Demande de démonstration (/rendez-vous/) : mêmes seuils, plus les disponibilités. */
export type DemoField = ContactField | 'creneaux';
export type DemoDraft = ContactDraft & { creneaux: string };

export const DEMO_ERROR_TEXT: Record<DemoField, string> = {
  ...CONTACT_ERROR_TEXT,
  creneaux: 'Indiquez au moins une disponibilité.',
  message: 'Écrivez 10 caractères au moins, ou laissez ce champ vide.',
};

export function checkDemoDraft(d: DemoDraft): Partial<Record<DemoField, string>> {
  const { message, ...rest } = checkContactDraft(d);
  const errors: Partial<Record<DemoField, string>> = rest;
  if (!d.creneaux) errors.creneaux = DEMO_ERROR_TEXT.creneaux;
  // Le contexte est facultatif : seul un texte commencé mais trop court est signalé.
  if (message && d.message) errors.message = DEMO_ERROR_TEXT.message;
  return errors;
}

/**
 * Porte le focus sur un champ fautif et l'amène au milieu de l'écran. Sans cela, le moteur WebKit (iPhone, iPad)
 * colle le champ au bord supérieur : il reste caché, avec son message, sous l'en-tête fixe.
 */
export function montrerChamp(form: Pick<HTMLFormElement, 'querySelector'>, name: string): void {
  const champ = form.querySelector<HTMLElement>(`[name="${name}"]`);
  champ?.focus({ preventScroll: true });
  champ?.scrollIntoView({ block: 'center' });
}
