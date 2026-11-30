// Max Studio — fichiers d'un document de travail, par les générateurs EXISTANTS uniquement : office.ts (DOCX,
// XLSX), ai-pipeline.ts (CSV protégé, ICS), pdf-charte.ts (PDF). office.ts et pdf-charte.ts sont chargés à la
// demande (pdf-lib et fflate n'entrent dans le navigateur qu'au premier téléchargement). Séparé de studio.ts pour
// que la fonction « assistant » (sans deno.json) n'embarque aucune de ces dépendances.
import { buildIcs, toCsv } from '../ai-pipeline.ts';
import { FORMATS_TYPE, LIBELLE_TYPE, MENTION, MIME_FORMAT, validerContenu, type ArtefactContenu, type ArtefactFormat, type ArtefactType, type Cellule, type Tableau } from './studio.ts';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const frJour = (iso: string) => iso.split('-').reverse().join('/');

/* ── Rendu des fichiers : générateurs existants seulement ────────────────── */

export interface FichierArtefact {
  nom: string;
  mime: string;
  octets: Uint8Array;
}

/** « Relevé des factures 2026 » → « releve-des-factures-2026-v2.xlsx ». */
export function nomFichier(titre: string, version: number, format: ArtefactFormat): string {
  const slug = norm(titre).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'document';
  return `${slug}-v${version}.${format}`;
}

const cellTexte = (v: Cellule) => (typeof v === 'number' ? String(v) : v);

/** Lignes de tableau des événements (CSV, XLSX). */
const tableEvenements = (c: ArtefactContenu): Tableau => ({ titre: 'Événements', colonnes: ['Date', 'Heure', 'Événement', 'Détail'], lignes: c.evenements.map((e) => [frJour(e.date), e.heure ?? '', e.titre, e.detail]) });

/**
 * Fichier d'un artefact dans un format proposé pour son type. Le contenu est revalidé : un contenu invalide
 * (base altérée) ne produit aucun fichier.
 */
export async function rendreArtefact(type: ArtefactType, brut: unknown, version: number, format: ArtefactFormat, opts: { dossier: string; stamp?: Date }): Promise<FichierArtefact> {
  if (!FORMATS_TYPE[type].includes(format)) throw new Error(`Format ${format} non proposé pour ${type}`);
  const v = validerContenu(type, brut);
  if (!v.ok) throw new Error(`Contenu invalide : ${v.erreurs.join(' ')}`);
  const c = v.contenu;
  const stamp = opts.stamp ?? new Date();
  const nom = nomFichier(c.titre, version, format);
  const mime = MIME_FORMAT[format];
  const enc = new TextEncoder();
  const tables = [...c.tableaux, ...(c.evenements.length && type !== 'chronologie' ? [tableEvenements(c)] : [])];
  switch (format) {
    case 'csv': {
      const t = tables[0] ?? (c.evenements.length ? tableEvenements(c) : { titre: '', colonnes: ['Libellé', 'Valeur'], lignes: c.champs.map((x) => [x.libelle, x.valeur]) });
      return { nom, mime, octets: enc.encode(toCsv(t.colonnes, t.lignes)) };
    }
    case 'ics': {
      const evenements = c.evenements.map((e, i) => ({ uid: `studio-${nomFichier(c.titre, version, 'ics').replace(/\.ics$/, '')}-${i + 1}@clair-dossier.com`, date: e.date, time: e.heure, summary: e.titre, description: e.detail || undefined }));
      return { nom, mime, octets: enc.encode(buildIcs(evenements, c.titre, stamp)) };
    }
    case 'xlsx': {
      const { buildXlsx } = await import('../office.ts');
      const feuilles = (tables.length ? tables : [tableEvenements(c)]).map((t, i) => ({ name: t.titre || `Feuille ${i + 1}`, headers: t.colonnes, rows: t.lignes }));
      return { nom, mime, octets: buildXlsx(feuilles) };
    }
    case 'docx': {
      const { buildDocx } = await import('../office.ts');
      type Bloc = Parameters<typeof buildDocx>[0][number];
      const blocs: Bloc[] = [
        { kind: 'title', text: c.titre },
        { kind: 'subtitle', text: `${LIBELLE_TYPE[type]} — ${opts.dossier} — version ${version}` },
        ...c.champs.map((x): Bloc => ({ kind: 'para', text: `${x.libelle} : ${x.valeur || '______________________________'}` })),
        ...c.sections.flatMap((s): Bloc[] => [...(s.titre ? [{ kind: 'heading', text: s.titre } as Bloc] : []), ...s.texte.map((p): Bloc => ({ kind: 'para', text: p })), ...s.puces.map((p): Bloc => ({ kind: 'bullet', text: p }))]),
        ...tables.flatMap((t): Bloc[] => [{ kind: 'heading', text: t.titre || 'Tableau' }, ...t.lignes.map((l): Bloc => ({ kind: 'bullet', text: l.map((v, i) => `${t.colonnes[i]} : ${cellTexte(v)}`).join(' · ') }))]),
        { kind: 'note', text: MENTION },
      ];
      return { nom, mime, octets: buildDocx(blocs, c.titre) };
    }
    case 'pdf': {
      const { Charte, CW } = await import('../pdf-charte.ts');
      const doc = await Charte.create({ title: c.titre, kicker: `Studio Max · ${LIBELLE_TYPE[type]}`, dossier: opts.dossier, meta: `Version ${version} · générée le ${stamp.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}`, coverage: 'Document de travail — à vérifier', partial: false, demo: false, legal: MENTION });
      for (const x of c.champs) doc.text(`${x.libelle} : ${x.valeur || '______________________________'}`);
      for (const s of c.sections) {
        if (s.titre) doc.section(s.titre);
        else doc.gap(8);
        for (const p of s.texte) {
          doc.text(p);
          doc.gap(4);
        }
        if (s.puces.length) doc.bullets(s.puces.map((p) => ({ text: p })));
      }
      const pdfTables = type === 'chronologie' && !c.tableaux.length ? [tableEvenements(c)] : tables;
      for (const t of pdfTables) {
        doc.section(t.titre || 'Tableau');
        const w = CW / t.colonnes.length;
        doc.table(t.colonnes.map((label) => ({ label, w })), t.lignes.map((l) => l.map(cellTexte)));
      }
      doc.note(MENTION);
      return { nom, mime, octets: await doc.finish() };
    }
  }
}
