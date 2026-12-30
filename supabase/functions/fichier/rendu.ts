// Rendu d'UNE page d'une pièce en image PNG. L'original n'est jamais rendu : tout passe par un PDF puis des pixels.
// Fonctionne sans réseau ni disque à l'exécution (Edge Runtime, Deno en conteneur, Node) : le WebAssembly est
// embarqué dans les modules.
//   PDF        : PDFium (BSD-3-Clause / Apache-2.0) par @hyzyla/pdfium 3.0.1 (MIT), entrée « inline ».
//   JPEG, PNG  : placés dans une page par pdf-lib 1.17.1 (MIT) ; WebP : voir webp.ts.
//   Texte      : extracteurs existants (_shared/office.ts, _shared/engine/reading.ts), mis en page ici.
// Une instance PDFium neuve par rendu (15 ms environ), puis abandonnée : aucune mémoire partagée entre deux pièces.
import { PDFiumLibrary } from '@hyzyla/pdfium/inline';
import { concatTransformationMatrix, degrees, drawObject, PDFDocument, popGraphicsState, pushGraphicsState, rgb, StandardFonts } from 'pdf-lib';
import { detectInputKind } from '../_shared/ai-pipeline.ts';
import { emlToText } from '../_shared/engine/reading.ts';
import { docxToText, xlsxToText } from '../_shared/office.ts';
import { decoderWebp, dimensionsWebp } from './webp.ts';

/** Refus rendu tel quel à l'appelant : un code, jamais un détail de la pièce. */
export class Refus extends Error {
  constructor(readonly statut: number, readonly code: string, readonly pages?: number) {
    super(code);
  }
}

export interface PageRendue {
  png: Uint8Array;
  pages: number;
}

/** Surface visée : A4 à 150 points par pouce, quelle que soit la forme de la page. */
const SURFACE = 1240 * 1754;
const ECHELLE_MAX = 4;
const COTE_MAX = 8000;
/** PNG et WebP sont dépliés en mémoire (4 octets par pixel) ; le JPEG est lu par PDFium. */
const PIXELS_MAX = 13_000_000;
const PIXELS_JPEG_MAX = 50_000_000;
const TEXTE_MAX = 2_000_000;

interface Feuille {
  pdf: Uint8Array;
  /** Page à rendre dans `pdf` (à partir de 0). */
  index: number;
  /** Nombre de pages de la pièce ; null = celui du PDF. */
  pages: number | null;
  echelleMax: number;
}

const illisible = () => new Refus(415, 'apercu_impossible');

/* ── Texte ──────────────────────────────────────────────────────────────── */

const A4 = { l: 595, h: 842, marge: 50, corps: 10.5, ligne: 15 };
const LIGNES_PAR_PAGE = Math.floor((A4.h - 2 * A4.marge - 30) / A4.ligne);

/** Texte limité aux caractères des polices standard ; `perdu` = au moins un caractère a été remplacé. */
function affichable(connus: Set<number>, texte: string): { texte: string; perdu: boolean } {
  let perdu = false;
  let sortie = '';
  for (const c of texte.normalize('NFC')) {
    if (c === '\n' || connus.has(c.codePointAt(0)!)) sortie += c;
    else if (/\s/.test(c)) sortie += ' ';
    else if (!/[\p{Cc}\p{Cf}]/u.test(c)) {
      const base = c.normalize('NFD')[0];
      sortie += connus.has(base.codePointAt(0)!) ? base : '?';
      perdu = true;
    }
  }
  return { texte: sortie, perdu };
}

function couperEnLignes(texte: string, largeurMax: number, largeurDe: (c: string) => number): string[] {
  const lignes: string[] = [];
  for (const paragraphe of texte.split('\n')) {
    let ligne = '';
    let largeur = 0;
    let espace = -1;
    for (const c of paragraphe) {
      const l = largeurDe(c);
      if (largeur + l > largeurMax) {
        const coupe = espace > 0 ? espace : ligne.length;
        lignes.push(ligne.slice(0, coupe));
        ligne = ligne.slice(coupe).trimStart();
        largeur = [...ligne].reduce((s, x) => s + largeurDe(x), 0);
        espace = -1;
      }
      if (c === ' ') espace = ligne.length;
      ligne += c;
      largeur += l;
    }
    lignes.push(ligne);
  }
  return lignes;
}

async function feuilleDeTexte(brut: string, page: number): Promise<Feuille> {
  if (brut.length > TEXTE_MAX) throw new Refus(413, 'trop_volumineux');
  if (!brut.trim()) throw illisible();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const connus = new Set(font.getCharacterSet());
  const { texte, perdu } = affichable(connus, brut.replace(/\r\n?/g, '\n').replace(/\t/g, '    '));
  const largeurs = new Map<string, number>();
  const largeurDe = (c: string) => {
    let l = largeurs.get(c);
    if (l === undefined) largeurs.set(c, (l = font.widthOfTextAtSize(c, A4.corps)));
    return l;
  };
  const lignes = couperEnLignes(texte, A4.l - 2 * A4.marge, largeurDe);
  const pages = Math.max(1, Math.ceil(lignes.length / LIGNES_PAR_PAGE));
  if (page > pages) throw new Refus(404, 'page_absente', pages);
  const p = doc.addPage([A4.l, A4.h]);
  const gris = rgb(0.35, 0.38, 0.45);
  p.drawText(`Aperçu du texte, sans la mise en forme d'origine.${perdu ? ' Certains caractères ne peuvent pas être affichés.' : ''}`, { x: A4.marge, y: A4.h - 35, size: 8, font, color: gris });
  lignes.slice((page - 1) * LIGNES_PAR_PAGE, page * LIGNES_PAR_PAGE).forEach((l, i) => {
    if (l) p.drawText(l, { x: A4.marge, y: A4.h - A4.marge - 15 - i * A4.ligne, size: A4.corps, font });
  });
  p.drawText(`${page} / ${pages}`, { x: A4.l - A4.marge - 40, y: 28, size: 8, font, color: gris });
  return { pdf: await doc.save(), index: 0, pages, echelleMax: ECHELLE_MAX };
}

/** UTF-8, sinon Windows-1252 (exports et textes français anciens). */
function decoderTexte(o: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(o);
  } catch {
    return new TextDecoder('windows-1252').decode(o);
  }
}

/* ── Images ─────────────────────────────────────────────────────────────── */

/** Orientation EXIF d'un JPEG, en degrés à appliquer (photos de téléphone) ; 0 si absente. */
export function rotationExif(o: Uint8Array): 0 | 90 | 180 | 270 {
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  try {
    for (let i = 2; v.getUint8(i) === 0xff && v.getUint8(i + 1) !== 0xda; i += 2 + v.getUint16(i + 2)) {
      if (v.getUint8(i + 1) !== 0xe1 || v.getUint32(i + 4) !== 0x45786966) continue;
      const base = i + 10;
      const petit = v.getUint16(base) === 0x4949;
      const table = base + v.getUint32(base + 4, petit);
      for (let k = 0; k < v.getUint16(table, petit); k++) {
        if (v.getUint16(table + 2 + k * 12, petit) !== 0x0112) continue;
        return ({ 3: 180, 6: 90, 8: 270 } as const)[v.getUint16(table + 10 + k * 12, petit) as 3 | 6 | 8] ?? 0;
      }
      return 0;
    }
  } catch {
    /* en-tête tronqué : pas d'orientation */
  }
  return 0;
}

function verifierPixels(largeur: number, hauteur: number, max: number): void {
  if (!(largeur > 0 && hauteur > 0)) throw illisible();
  if (largeur * hauteur > max) throw new Refus(413, 'trop_volumineux');
}

async function feuilleDImage(format: 'jpeg' | 'png' | 'webp', o: Uint8Array): Promise<Feuille> {
  const doc = await PDFDocument.create();
  const poser = (l: number, h: number) => {
    const page = doc.addPage([l, h]);
    if (format === 'jpeg') page.setRotation(degrees(rotationExif(o)));
    return page;
  };
  if (format === 'webp') {
    const d = dimensionsWebp(o);
    if (!d) throw illisible();
    verifierPixels(d.largeur, d.hauteur, PIXELS_MAX);
    const { largeur, hauteur, rgba } = await decoderWebp(o);
    verifierPixels(largeur, hauteur, PIXELS_MAX);
    const rvb = new Uint8Array(largeur * hauteur * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      const a = rgba[i + 3];
      for (let k = 0; k < 3; k++) rvb[j + k] = a === 255 ? rgba[i + k] : Math.round((rgba[i + k] * a + 255 * (255 - a)) / 255);
    }
    const image = doc.context.register(
      doc.context.stream(rvb, { Type: 'XObject', Subtype: 'Image', Width: largeur, Height: hauteur, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 }),
    );
    const page = poser(largeur, hauteur);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(largeur, 0, 0, hauteur, 0, 0), drawObject(page.node.newXObject('Im', image)), popGraphicsState());
  } else {
    if (format === 'png') {
      if (o.length < 24) throw illisible();
      const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
      verifierPixels(v.getUint32(16), v.getUint32(20), PIXELS_MAX);
    }
    const image = format === 'png' ? await doc.embedPng(o) : await doc.embedJpg(o);
    verifierPixels(image.width, image.height, PIXELS_JPEG_MAX);
    poser(image.width, image.height).drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  }
  // Jamais agrandie : une image n'a pas plus de détail que ses pixels.
  return { pdf: await doc.save(), index: 0, pages: 1, echelleMax: 1 };
}

/* ── Aiguillage ─────────────────────────────────────────────────────────── */

async function enFeuille(o: Uint8Array, nom: string, page: number): Promise<Feuille> {
  // La signature du contenu prime sur l'extension : un nom ne décide jamais du lecteur d'une image ou d'un PDF.
  const tete = String.fromCharCode(...o.subarray(0, 1024));
  const image = tete.startsWith('\x89PNG') ? 'png' : tete.startsWith('\xff\xd8') ? 'jpeg' : tete.startsWith('RIFF') && tete.slice(8, 12) === 'WEBP' ? 'webp' : null;
  if (image) {
    if (page > 1) throw new Refus(404, 'page_absente', 1);
    return feuilleDImage(image, o);
  }
  if (tete.includes('%PDF-')) return { pdf: o, index: page - 1, pages: null, echelleMax: ECHELLE_MAX };
  const genre = detectInputKind(nom, null);
  const zip = tete.startsWith('PK');
  if (genre === 'docx' && zip) return feuilleDeTexte(docxToText(o), page);
  if (genre === 'sheet' && zip) return feuilleDeTexte(xlsxToText(o), page);
  if ((genre === 'sheet' && /\.csv$/i.test(nom)) || genre === 'text') {
    if (zip || tete.includes('\0')) throw illisible();
    const texte = decoderTexte(o);
    return feuilleDeTexte(/\.eml$/i.test(nom) ? emlToText(texte) : texte, page);
  }
  throw illisible();
}

/* ── Pixels ─────────────────────────────────────────────────────────────── */

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function blocPng(type: string, donnees: Uint8Array): Uint8Array {
  const bloc = new Uint8Array(donnees.length + 12);
  const v = new DataView(bloc.buffer);
  v.setUint32(0, donnees.length);
  for (let i = 0; i < 4; i++) bloc[4 + i] = type.charCodeAt(i);
  bloc.set(donnees, 8);
  let c = 0xffffffff;
  for (let i = 4; i < donnees.length + 8; i++) c = CRC[(c ^ bloc[i]) & 255] ^ (c >>> 8);
  v.setUint32(donnees.length + 8, (c ^ 0xffffffff) >>> 0);
  return bloc;
}

/** PNG RVB 8 bits, filtre « Up » sur chaque ligne, compression native de la plateforme. */
async function enPng(rgba: Uint8Array, largeur: number, hauteur: number): Promise<Uint8Array> {
  const pas = largeur * 3 + 1;
  const brut = new Uint8Array(pas * hauteur);
  for (let y = 0; y < hauteur; y++) {
    let j = y * pas;
    brut[j++] = 2;
    for (let i = y * largeur * 4, fin = i + largeur * 4, haut = i - largeur * 4; i < fin; i += 4, haut += 4) {
      for (let k = 0; k < 3; k++) brut[j++] = rgba[i + k] - (y ? rgba[haut + k] : 0);
    }
  }
  const zlib = new Uint8Array(await new Response(new Blob([brut]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const entete = new Uint8Array(13);
  const v = new DataView(entete.buffer);
  v.setUint32(0, largeur);
  v.setUint32(4, hauteur);
  entete.set([8, 2, 0, 0, 0], 8);
  const blocs = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), blocPng('IHDR', entete), blocPng('IDAT', zlib), blocPng('IEND', new Uint8Array())];
  return new Uint8Array(await new Blob(blocs as BlobPart[]).arrayBuffer());
}

/** Page transparente aux dimensions de l'image, texte répété en diagonale. */
async function feuilleDeFiligrane(texte: string, largeur: number, hauteur: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const lisible = affichable(new Set(font.getCharacterSet()), texte).texte;
  // Une occurrence tient toujours dans la largeur, même sur une image étroite.
  const taille = Math.min(26, (largeur * 0.85) / font.widthOfTextAtSize(lisible, 1));
  const long = font.widthOfTextAtSize(lisible, taille);
  const page = doc.addPage([largeur, hauteur]);
  const pasY = Math.max(taille * 5, 60);
  for (let y = -largeur * 0.4, rang = 0; y < hauteur; y += pasY, rang++) {
    for (let x = rang % 2 ? -long / 2 : 0; x < largeur; x += long + taille * 3) {
      page.drawText(lisible, { x, y: y + x * Math.tan(Math.PI / 9), size: taille, font, rotate: degrees(20) });
    }
  }
  return doc.save();
}

/** Fond clair : encre bleu nuit ; fond sombre : blanc. Le texte reste lisible sur toute pièce. */
function fondre(image: Uint8Array, masque: Uint8Array): void {
  for (let i = 0; i < image.length; i += 4) {
    if (!masque[i + 3]) continue;
    const a = (masque[i + 3] / 255) * 0.28;
    const clair = image[i] * 0.3 + image[i + 1] * 0.59 + image[i + 2] * 0.11 > 110;
    image[i] += ((clair ? 13 : 255) - image[i]) * a;
    image[i + 1] += ((clair ? 27 : 255) - image[i + 1]) * a;
    image[i + 2] += ((clair ? 61 : 255) - image[i + 2]) * a;
  }
}

/** Rend la page demandée (à partir de 1). `filigrane` : texte incrusté dans les pixels, ou null. */
export async function rendrePage(octets: Uint8Array, nom: string, page: number, filigrane: string | null): Promise<PageRendue> {
  try {
    const feuille = await enFeuille(octets, nom, page);
    const pdfium = await PDFiumLibrary.init({ disableBase64Warning: true });
    const doc = await pdfium.loadDocument(feuille.pdf);
    const pages = feuille.pages ?? doc.getPageCount();
    if (feuille.index >= doc.getPageCount()) throw new Refus(404, 'page_absente', pages);
    const p = doc.getPage(feuille.index);
    const { originalWidth: l, originalHeight: h } = p.getOriginalSize();
    if (!(l > 0 && h > 0)) throw illisible();
    const echelle = Math.min(feuille.echelleMax, Math.sqrt(SURFACE / (l * h)), COTE_MAX / Math.max(l, h));
    const { data, width, height } = await p.render({ width: Math.max(1, Math.round(l * echelle)), height: Math.max(1, Math.round(h * echelle)), renderFormFields: true });
    if (filigrane) {
      const marque = await pdfium.loadDocument(await feuilleDeFiligrane(filigrane, width, height));
      fondre(data, (await marque.getPage(0).render({ width, height, transparent: true })).data);
    }
    return { png: await enPng(data, width, height), pages };
  } catch (e) {
    if (e instanceof Refus) throw e;
    // La bibliothèque ne donne qu'un message ; toute autre cause (fichier abîmé, archive piégée) reste sans détail.
    throw e instanceof Error && e.message.startsWith('Password required') ? new Refus(415, 'protege') : illisible();
  }
}
