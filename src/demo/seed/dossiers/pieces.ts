// Générateur DÉTERMINISTE des pièces fictives de la démonstration : même jour de référence, mêmes
// octets. Aucun fichier binaire n'est versionné : les PDF sont composés ici (pdf-lib, chargé à la
// demande), les textes et courriels sont de simples chaînes. Tout est manifestement fictif.
import { frLongDate } from '../../../../supabase/functions/_shared/engine/text-rules.ts';

export interface PieceFictive {
  nom: string;
  /** PDF : une chaîne par page, un paragraphe par ligne. Texte, courriel : contenu tel quel. Image : ignoré. */
  contenu: string | string[];
  /** Jour du dépôt, en jours par rapport au jour de référence (négatif = passé). */
  depot: number;
}

export interface Fichier {
  nom: string;
  mime: string;
  octets: Uint8Array;
}

const MENTION = 'Document fictif — démonstration ClairDossier.';
const JOURS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MOIS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const deux = (n: number) => String(n).padStart(2, '0');

/** Dates relatives au jour du visiteur (midi, pour ne jamais changer de jour avec le fuseau). */
export function calendrier(aujourdHui: Date) {
  const base = new Date(aujourdHui.getFullYear(), aujourdHui.getMonth(), aujourdHui.getDate(), 12);
  const jour = (n: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n, 12);
  const iso = (n: number) => {
    const d = jour(n);
    return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
  };
  return {
    jour,
    iso,
    /** « 12 octobre 2026 » */
    long: (n: number) => frLongDate(iso(n)),
    /** « 12/10/2026 » */
    court: (n: number) => iso(n).split('-').reverse().join('/'),
    /** En-tête Date d'un courriel. */
    rfc: (n: number) => {
      const d = jour(n);
      return `${JOURS[d.getDay()]}, ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()} 09:00:00 +0100`;
    },
  };
}
export type Calendrier = ReturnType<typeof calendrier>;

/** Courriel simple (texte brut, UTF-8). */
export function courriel(c: Calendrier, o: { de: string; a: string; objet: string; jour: number; corps: string[] }): string {
  return [`From: ${o.de}`, `To: ${o.a}`, `Subject: ${o.objet}`, `Date: ${c.rfc(o.jour)}`, 'Content-Type: text/plain; charset=utf-8', '', o.corps.join('\r\n\r\n'), '', MENTION].join('\r\n');
}

// Petite image JPEG valide (16 × 12 pixels, aplat crème) : tient lieu de photo, sans rien montrer.
const JPEG_FICTIF = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCAAMABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALoAE//Z';

async function pdf(pages: string[], date: Date): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setCreationDate(date);
  doc.setModificationDate(date);
  doc.setProducer('ClairDossier — démonstration (pièce fictive)');
  const police = await doc.embedFont(StandardFonts.Helvetica);
  for (const texte of pages) {
    const page = doc.addPage([595.28, 841.89]);
    let y = 780;
    const ligne = (t: string) => {
      page.drawText(t, { x: 60, y, size: 10.5, font: police, color: rgb(0.1, 0.1, 0.1) });
      y -= 15;
    };
    for (const para of [...texte.split('\n'), '', MENTION]) {
      if (!para) {
        y -= 8;
        continue;
      }
      let courante = '';
      for (const mot of para.split(' ')) {
        const essai = courante ? `${courante} ${mot}` : mot;
        if (courante && police.widthOfTextAtSize(essai, 10.5) > 475) {
          ligne(courante);
          courante = mot;
        } else courante = essai;
      }
      ligne(courante);
      y -= 4;
    }
  }
  return doc.save({ useObjectStreams: false });
}

/** Compose le fichier d'une pièce : PDF, texte, courriel ou image d'après l'extension du nom. */
export async function fabriquer(p: PieceFictive, c: Calendrier): Promise<Fichier> {
  const ext = p.nom.split('.').pop()!.toLowerCase();
  if (ext === 'pdf') return { nom: p.nom, mime: 'application/pdf', octets: await pdf(Array.isArray(p.contenu) ? p.contenu : [p.contenu], c.jour(p.depot)) };
  if (ext === 'jpg') return { nom: p.nom, mime: 'image/jpeg', octets: Uint8Array.from(atob(JPEG_FICTIF), (x) => x.charCodeAt(0)) };
  const texte = Array.isArray(p.contenu) ? p.contenu.join('\n\n') : p.contenu;
  return { nom: p.nom, mime: ext === 'eml' ? 'message/rfc822' : 'text/plain', octets: new TextEncoder().encode(ext === 'eml' ? texte : `${texte}\n\n${MENTION}\n`) };
}
