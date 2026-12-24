/**
 * WhatsApp click-to-chat helpers.
 * Numéro au format international sans + ni espaces (requis par wa.me) —
 * source unique : src/data/contact.ts.
 */
import { PHONE_DISPLAY, PHONE_WA, WHATSAPP_URL } from '../data/contact';

export const WHATSAPP_NUMBER = PHONE_WA;
export const WHATSAPP_DISPLAY = PHONE_DISPLAY;

export function buildWhatsAppUrl(message: string): string {
  return `${WHATSAPP_URL}?text=${encodeURIComponent(message)}`;
}

export function openWhatsApp(message: string): void {
  const url = buildWhatsAppUrl(message);
  // Avec « noopener », window.open renvoie toujours null, même quand l'onglet
  // s'est ouvert : le repli partait alors à chaque fois et la page du site était
  // remplacée. On ouvre donc sans cette option, puis on coupe le lien nous-mêmes.
  const newWindow = window.open(url, '_blank');
  if (newWindow) {
    newWindow.opener = null;
    return;
  }
  // Ouverture bloquée par le navigateur : on navigue dans l'onglet courant.
  window.location.href = url;
}
