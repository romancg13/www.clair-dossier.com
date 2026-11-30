// Max Studio — documents de travail (artefacts) créés par Max à la demande du client et ENREGISTRÉS dans le dossier.
//
// Garanties (tests/max-studio.test.ts) :
//  - le contenu est une DONNÉE structurée validée (titre, sections, tableaux, événements, champs) : bornée, sans
//    caractère de contrôle, jamais du code — aucun HTML, script ni formule n'est interprété ;
//  - les fichiers sortent EXCLUSIVEMENT des générateurs déjà présents : office.ts (DOCX, XLSX), ai-pipeline.ts
//    (CSV protégé contre l'injection de formules, ICS), pdf-charte.ts (PDF) — chargés à la demande (pdf-lib et
//    fflate n'entrent pas dans le site tant qu'aucun fichier n'est demandé) ;
//  - présentations et mini-outils interactifs : HORS périmètre (plan C, docs/max/STUDIO.md) — rien de généré
//    n'est exécuté ;
//  - « Demander à Max de modifier » applique des modifications SIMPLES par règles (aucun appel payant) et produit
//    une nouvelle version ; la version précédente reste intacte.
// Module PUR, SANS import à l'exécution : la fonction « assistant » l'embarque via core.ts sans dépendre de
// pdf-lib ni de fflate. Les fichiers sont produits par studio-rendu.ts (site, tests).

import type { Context, PendingAction, Source } from './core.ts';

export type ArtefactType = 'courrier' | 'rapport' | 'tableau' | 'chronologie' | 'calendrier' | 'formulaire';
export type ArtefactFormat = 'docx' | 'pdf' | 'xlsx' | 'csv' | 'ics';
export type Cellule = string | number;

export interface Section {
  titre: string;
  texte: string[];
  puces: string[];
}
export interface Tableau {
  titre: string;
  colonnes: string[];
  lignes: Cellule[][];
}
export interface Evenement {
  /** AAAA-MM-JJ (date réelle du calendrier). */
  date: string;
  /** HH:MM, ou null (journée entière). */
  heure: string | null;
  titre: string;
  detail: string;
}
export interface Champ {
  libelle: string;
  valeur: string;
}
export interface ArtefactContenu {
  titre: string;
  sections: Section[];
  tableaux: Tableau[];
  evenements: Evenement[];
  champs: Champ[];
}
export interface ArtefactProposition {
  type: ArtefactType;
  contenu: ArtefactContenu;
}

export const TYPES_ARTEFACT: readonly ArtefactType[] = ['courrier', 'rapport', 'tableau', 'chronologie', 'calendrier', 'formulaire'];
export const LIBELLE_TYPE: Record<ArtefactType, string> = {
  courrier: 'Courrier',
  rapport: 'Rapport',
  tableau: 'Tableau',
  chronologie: 'Chronologie',
  calendrier: 'Calendrier',
  formulaire: 'Formulaire',
};
/** Formats proposés par type ; le premier est la copie enregistrée dans le dossier. */
export const FORMATS_TYPE: Record<ArtefactType, readonly ArtefactFormat[]> = {
  courrier: ['docx', 'pdf'],
  rapport: ['docx', 'pdf'],
  formulaire: ['docx', 'pdf'],
  tableau: ['xlsx', 'csv'],
  chronologie: ['xlsx', 'csv', 'pdf'],
  calendrier: ['ics', 'csv'],
};
export const LIBELLE_FORMAT: Record<ArtefactFormat, string> = { docx: 'Word (DOCX)', pdf: 'PDF', xlsx: 'Excel (XLSX)', csv: 'CSV', ics: 'Calendrier (ICS)' };
export const MIME_FORMAT: Record<ArtefactFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv;charset=utf-8',
  ics: 'text/calendar;charset=utf-8',
};

/** Bornes du contenu (aussi vérifiées en base : 200 000 octets au plus). */
export const BORNES = {
  titre: 160,
  sections: 30,
  paragraphes: 40,
  paragraphe: 4000,
  puces: 50,
  puce: 500,
  tableaux: 5,
  colonnes: 12,
  colonne: 80,
  lignes: 500,
  cellule: 500,
  evenements: 200,
  evenement: 200,
  detail: 1000,
  champs: 60,
  libelle: 120,
  valeur: 500,
  octets: 200_000,
} as const;

export const MENTION = 'Document de travail préparé avec Max (ClairDossier) : à relire et vérifier ; il ne constitue pas un conseil juridique et n’est jamais envoyé par ClairDossier.';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'");
/** Texte sur une ligne : caractères de contrôle (sauts de ligne compris) remplacés, espaces resserrés, borné. */
const ligne = (v: unknown, max: number): string => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function estType(v: unknown): v is ArtefactType {
  return typeof v === 'string' && (TYPES_ARTEFACT as readonly string[]).includes(v);
}

/** Date AAAA-MM-JJ existante (31/02 refusé). */
export function estDateReelle(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

export type Validation = { ok: true; contenu: ArtefactContenu } | { ok: false; erreurs: string[] };

/**
 * Validation stricte d'un contenu proposé (par Max, par une modification manuelle ou lu en base) : seuls les champs
 * connus sont conservés, chaque texte est borné, les lignes de tableau sont alignées sur les colonnes.
 */
export function validerContenu(type: ArtefactType, brut: unknown): Validation {
  const erreurs: string[] = [];
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return { ok: false, erreurs: ['Le contenu doit être un objet (titre, sections, tableaux, événements, champs).'] };
  const o = brut as Record<string, unknown>;
  const titre = ligne(o.titre, BORNES.titre);
  if (!titre) erreurs.push('Titre manquant.');
  const coupe = (l: unknown[], max: number, nom: string): unknown[] => {
    if (l.length > max) erreurs.push(`Trop de ${nom} (${max} au plus).`);
    return l.slice(0, max);
  };
  const sections: Section[] = coupe(liste(o.sections), BORNES.sections, 'sections')
    .map(objet)
    .map((s) => ({
      titre: ligne(s.titre, BORNES.titre),
      texte: coupe(liste(s.texte), BORNES.paragraphes, 'paragraphes').map((p) => ligne(p, BORNES.paragraphe)).filter(Boolean),
      puces: coupe(liste(s.puces), BORNES.puces, 'puces').map((p) => ligne(p, BORNES.puce)).filter(Boolean),
    }))
    .filter((s) => s.titre || s.texte.length || s.puces.length);
  const tableaux: Tableau[] = [];
  for (const t of coupe(liste(o.tableaux), BORNES.tableaux, 'tableaux').map(objet)) {
    const colonnes = coupe(liste(t.colonnes), BORNES.colonnes, 'colonnes').map((c) => ligne(c, BORNES.colonne));
    if (!colonnes.length || colonnes.some((c) => !c)) {
      erreurs.push('Chaque tableau a besoin de colonnes nommées.');
      continue;
    }
    const lignes = coupe(liste(t.lignes), BORNES.lignes, 'lignes').map((l) => {
      const cells = liste(l);
      return colonnes.map((_, i): Cellule => (typeof cells[i] === 'number' && Number.isFinite(cells[i]) ? (cells[i] as number) : ligne(cells[i], BORNES.cellule)));
    });
    tableaux.push({ titre: ligne(t.titre, BORNES.titre), colonnes, lignes });
  }
  const evenements: Evenement[] = [];
  for (const e of coupe(liste(o.evenements), BORNES.evenements, 'événements').map(objet)) {
    const date = ligne(e.date, 10);
    const heure = ligne(e.heure, 5);
    const t = ligne(e.titre, BORNES.evenement);
    if (!estDateReelle(date)) erreurs.push(`Date invalide : « ${date || 'vide'} » (format AAAA-MM-JJ).`);
    else if (heure && !/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) erreurs.push(`Heure invalide : « ${heure} » (format HH:MM).`);
    else if (!t) erreurs.push('Événement sans titre.');
    else evenements.push({ date, heure: heure || null, titre: t, detail: ligne(e.detail, BORNES.detail) });
  }
  const champs: Champ[] = coupe(liste(o.champs), BORNES.champs, 'champs')
    .map(objet)
    .map((c) => ({ libelle: ligne(c.libelle, BORNES.libelle), valeur: ligne(c.valeur, BORNES.valeur) }))
    .filter((c) => c.libelle);
  const contenu: ArtefactContenu = { titre, sections, tableaux, evenements, champs };
  if (type === 'tableau' && !tableaux.length) erreurs.push('Un tableau doit contenir au moins un tableau.');
  if (type === 'calendrier' && !evenements.length) erreurs.push('Un calendrier doit contenir au moins un événement daté.');
  if (type === 'formulaire' && !champs.length) erreurs.push('Un formulaire doit contenir au moins un champ.');
  if (type === 'chronologie' && !evenements.length && !tableaux.length) erreurs.push('Une chronologie doit contenir au moins un événement.');
  if ((type === 'courrier' || type === 'rapport') && !sections.length) erreurs.push('Le document doit contenir au moins une section.');
  if (new TextEncoder().encode(JSON.stringify(contenu)).length > BORNES.octets) erreurs.push('Document trop volumineux.');
  return erreurs.length ? { ok: false, erreurs: [...new Set(erreurs)].slice(0, 6) } : { ok: true, contenu };
}

/* ── Demande en langage naturel ─────────────────────────────────────────── */

const MOTS_TYPE: [ArtefactType, RegExp][] = [
  ['calendrier', /\b(calendrier|agenda|ics)\b/],
  ['chronologie', /\b(chronologie|frise)\b/],
  ['formulaire', /\b(formulaire|fiche a remplir|questionnaire)\b/],
  ['tableau', /\b(tableau|tableur|excel|xlsx|csv|liste des (factures|pieces|montants|echeances))\b/],
  ['courrier', /\b(courrier|lettre)\b/],
  ['rapport', /\b(rapport|compte rendu|note de synthese|document de travail)\b/],
];

/** Type de document demandé, ou null. */
export function typeDemande(demande: string): ArtefactType | null {
  const t = norm(demande);
  return MOTS_TYPE.find(([, re]) => re.test(t))?.[0] ?? null;
}

/**
 * Demande explicite d'un document de travail À ENREGISTRER (texte déjà normalisé par le planificateur) : verbe de
 * création + type. Courrier et rapport exigent une mention explicite du Studio ou d'un document de travail (sinon
 * « prépare un courrier » reste le brouillon dans la conversation, « prépare un rapport » le document existant).
 */
export function estDemandeArtefact(t: string): boolean {
  const verbe = '\\b(cree\\w*|fais|faire|prepare\\w*|redige\\w*|dresse\\w*|etabli\\w*|construi\\w*|genere\\w*)';
  if (new RegExp(verbe).test(t) && /\b(studio|document de travail|enregistre\w* (le|la|ce|dans))\b/.test(t) && typeDemande(t)) return true;
  // Le type suit directement le verbe : « crée une échéance dans mon calendrier » reste une échéance.
  return new RegExp(`${verbe}(-moi|\\s+moi)?\\s+(un|une|le|la|mon|ma)\\s+(nouveau\\s+|nouvelle\\s+|petit\\s+|petite\\s+)?(tableau|calendrier|formulaire|chronologie|frise|questionnaire)\\b`).test(t);
}

/** Proposition JSON fournie par Max (modèle) : { type, titre, sections, tableaux, evenements, champs }. */
function propositionJson(arg: string): { type: ArtefactType | null; brut: unknown } | null {
  const s = arg.trim();
  if (!s.startsWith('{')) return null;
  try {
    const o = JSON.parse(s) as Record<string, unknown>;
    return { type: estType(o.type) ? o.type : null, brut: o };
  } catch {
    return { type: null, brut: null };
  }
}

const frJour = (iso: string) => iso.split('-').reverse().join('/');
const majuscule = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Titre lisible : l'objet écrit après le type (« tableau des factures de 2026 »), sinon « Type — dossier ». */
function titreDe(type: ArtefactType, demande: string, dossier: string): string {
  const m = /\b(courrier|lettre|rapport|tableau|chronologie|calendrier|formulaire|questionnaire|agenda)\b\s*(.*)$/i.exec(demande.normalize('NFC'));
  const objet = (m?.[2] ?? '').replace(/\b(dans|pour) (le|ce|mon) (dossier|studio)\b.*$/i, '').replace(/[.?!]+$/, '').trim();
  return ligne(objet.length >= 3 ? majuscule(objet) : `${LIBELLE_TYPE[type]} — ${dossier}`, BORNES.titre);
}

/**
 * Premier jet DÉTERMINISTE à partir de ce que le dossier contient réellement (analyse publiée, échéances, pièces) :
 * aucun fait inventé ; les trous restent « [à compléter] ».
 */
export function brouillonDepuisDossier(type: ArtefactType, ctx: Context, demande: string): { contenu: ArtefactContenu; sources: Source[] } {
  const a = ctx.analysis;
  const names = new Map(ctx.pieces.map((p) => [p.id, p.file_name]));
  const faits = (a?.facts ?? []).filter((f) => f.status === 'documented' && f.evidence.length > 0 && !f.unverified);
  const sourceDe = (ev: { document_id: string; page: number | null }[]) => ev.map((e) => `${names.get(e.document_id) ?? 'pièce'}${e.page ? ` p.${e.page}` : ''}`).join(' ; ');
  const sources: Source[] = faits.slice(0, 8).flatMap((f) => f.evidence.map((e) => ({ label: `${names.get(e.document_id) ?? 'pièce'}${e.page ? ` p.${e.page}` : ''}`, document_id: e.document_id, page: e.page })));
  const vide: ArtefactContenu = { titre: titreDe(type, demande, ctx.title), sections: [], tableaux: [], evenements: [], champs: [] };
  const t = norm(demande);
  switch (type) {
    case 'courrier': {
      const dest = a?.parties.find((p) => !/\b(client|titulaire|vous)\b/.test(norm(p.role)));
      return {
        sources,
        contenu: {
          ...vide,
          champs: [
            { libelle: 'Destinataire', valeur: dest?.name ?? '[à compléter]' },
            { libelle: 'Objet', valeur: vide.titre },
            { libelle: 'Lieu et date', valeur: '[à compléter]' },
          ],
          sections: [
            {
              titre: '',
              texte: [
                'Madame, Monsieur,',
                ...(faits.length ? ['Pour mémoire, les éléments suivants ressortent du dossier (à vérifier) :'] : []),
              ],
              puces: faits.slice(0, 4).map((f) => f.text),
            },
            { titre: '', texte: ['Je vous remercie de bien vouloir [à compléter] avant le [date à compléter].', 'Je vous prie d’agréer, Madame, Monsieur, mes salutations distinguées.', '[Votre nom]'], puces: [] },
          ],
        },
      };
    }
    case 'rapport': {
      if (!a) return { sources: [], contenu: { ...vide, sections: [{ titre: 'Pièces du dossier', texte: ['L’analyse automatique n’est pas disponible pour ce dossier : ce rapport ne reprend que la liste des pièces.'], puces: ctx.pieces.slice(0, 50).map((p) => p.file_name) }] } };
      return {
        sources,
        contenu: {
          ...vide,
          sections: [
            { titre: 'En bref', texte: [a.summary_short], puces: [] },
            { titre: 'Faits établis par les pièces', texte: [], puces: faits.slice(0, 12).map((f) => `${f.text} (${sourceDe(f.evidence)})`) },
            { titre: 'Points d’attention', texte: [], puces: a.attention_points.slice(0, 12) },
            { titre: 'Éléments manquants', texte: [], puces: a.missing_items.slice(0, 12).map((m) => `${m.text} — ${m.why}`) },
            { titre: 'Prochaines actions', texte: [], puces: a.next_actions.slice(0, 12) },
          ].filter((s) => s.texte.some(Boolean) || s.puces.length),
        },
      };
    }
    case 'tableau': {
      if (/\b(echeance\w*|dates?|delais?)\b/.test(t)) {
        const rows = (a?.deadlines ?? []).filter((d) => d.date).map((d): Cellule[] => [frJour(d.date!), d.title, d.priority, d.kind === 'mentioned' ? 'mentionnée' : d.kind === 'computed' ? 'calculée' : 'hypothèse']);
        return { sources: [], contenu: { ...vide, tableaux: [{ titre: 'Échéances', colonnes: ['Date', 'Échéance', 'Priorité', 'Nature'], lignes: rows }] } };
      }
      if (/\b(pieces?|documents?|fichiers?)\b/.test(t))
        return { sources: [], contenu: { ...vide, tableaux: [{ titre: 'Pièces', colonnes: ['Pièce', 'Catégorie'], lignes: ctx.pieces.slice(0, BORNES.lignes).map((p) => [p.file_name, p.category ?? '']) }] } };
      return { sources, contenu: { ...vide, tableaux: [{ titre: 'Faits', colonnes: ['Fait', 'Source'], lignes: faits.slice(0, BORNES.lignes).map((f) => [f.text, sourceDe(f.evidence)]) }] } };
    }
    case 'chronologie': {
      const ev = [...(a?.events ?? [])].sort((x, y) => x.date.localeCompare(y.date));
      return {
        sources: [],
        contenu: {
          ...vide,
          tableaux: [{ titre: 'Chronologie', colonnes: ['Date', 'Événement', 'Source'], lignes: ev.slice(0, BORNES.lignes).map((e) => [e.date.length === 10 ? frJour(e.date) : e.date, e.label, sourceDe(e.evidence)]) }],
          evenements: ev.filter((e) => estDateReelle(e.date)).slice(0, BORNES.evenements).map((e) => ({ date: e.date, heure: null, titre: ligne(e.label, BORNES.evenement), detail: ligne(sourceDe(e.evidence), BORNES.detail) })),
        },
      };
    }
    case 'calendrier': {
      const vu = new Set<string>();
      const evenements: Evenement[] = [];
      const ajoute = (date: string | null, titre: string, detail: string) => {
        const cle = `${date}|${norm(titre)}`;
        if (!date || !estDateReelle(date) || date < ctx.today || vu.has(cle) || !ligne(titre, 1)) return;
        vu.add(cle);
        evenements.push({ date, heure: null, titre: ligne(titre, BORNES.evenement), detail: ligne(detail, BORNES.detail) });
      };
      for (const d of ctx.deadlines ?? []) if (!d.done) ajoute(d.due_date, d.title, 'Échéance du dossier');
      for (const d of a?.deadlines ?? []) ajoute(d.date, d.title, `Relevée par l’analyse — à vérifier sur la pièce. ${d.basis}`);
      evenements.sort((x, y) => x.date.localeCompare(y.date));
      return { sources: [], contenu: { ...vide, evenements: evenements.slice(0, BORNES.evenements) } };
    }
    case 'formulaire':
      return {
        sources: [],
        contenu: {
          ...vide,
          sections: [{ titre: '', texte: [`Dossier : ${ctx.title}`], puces: [] }],
          champs: ['Nom et prénom', 'Société', 'Adresse', 'Téléphone', 'E-mail', 'Objet de la demande', 'Date', 'Signature'].map((libelle) => ({ libelle, valeur: '' })),
        },
      };
  }
}

/* ── Outil « creer_document » du registre fermé (core.ts) ───────────────── */

export interface ResultatOutil {
  text: string;
  ask?: string;
  confirm?: PendingAction[];
  sources?: Source[];
}

/** Empreinte courte et stable (clé d'idempotence de l'enregistrement). */
function empreinte(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Aperçu texte (5 lignes) d'un contenu, pour la conversation. */
export function apercu(c: ArtefactContenu): string[] {
  const out = [
    ...c.champs.slice(0, 2).map((x) => `${x.libelle} : ${x.valeur || '…'}`),
    ...c.sections.flatMap((s) => [s.titre, ...s.texte, ...s.puces.map((p) => `• ${p}`)]).filter(Boolean),
    ...c.tableaux.map((t) => `${t.titre || 'Tableau'} : ${t.lignes.length} ligne${t.lignes.length > 1 ? 's' : ''} (${t.colonnes.join(', ')})`),
    ...c.evenements.slice(0, 3).map((e) => `• ${frJour(e.date)}${e.heure ? ` ${e.heure}` : ''} — ${e.titre}`),
  ];
  return out.slice(0, 5).map((l) => (l.length > 140 ? `${l.slice(0, 139)}…` : l));
}

/**
 * L'outil prépare (niveau 2) : le document n'est enregistré dans le dossier qu'après la confirmation du client.
 * `arg` : la demande en langage naturel, ou une proposition JSON de Max (validée ici ; invalide = rien proposé).
 */
export function outilCreerDocument(ctx: Context, arg: string): ResultatOutil {
  const json = propositionJson(arg);
  let type: ArtefactType | null;
  let contenu: ArtefactContenu;
  let sources: Source[] = [];
  if (json) {
    type = json.type;
    if (!type) return { text: '', ask: 'Quel document voulez-vous : courrier, rapport, tableau, chronologie, calendrier ou formulaire ?' };
    const v = validerContenu(type, json.brut);
    if (!v.ok) return { text: `Je n’ai pas pu préparer ce document : ${v.erreurs.join(' ')}` };
    contenu = v.contenu;
  } else {
    type = typeDemande(arg);
    if (!type) return { text: '', ask: 'Quel document voulez-vous : courrier, rapport, tableau, chronologie, calendrier ou formulaire ?' };
    const b = brouillonDepuisDossier(type, ctx, arg);
    const v = validerContenu(type, b.contenu);
    if (!v.ok) {
      if (type === 'calendrier') return { text: 'Aucune date à venir n’est connue dans ce dossier : je ne peux pas encore préparer de calendrier. Ajoutez une échéance, ou demandez-moi un tableau.' };
      if (type === 'chronologie') return { text: 'L’analyse de ce dossier ne relève encore aucun événement daté : je ne peux pas préparer de chronologie.' };
      return { text: `Je n’ai pas pu préparer ce document : ${v.erreurs.join(' ')}` };
    }
    contenu = v.contenu;
    sources = b.sources;
  }
  const formats = FORMATS_TYPE[type].map((f) => LIBELLE_FORMAT[f]).join(', ');
  return {
    text: [`J’ai préparé « ${contenu.titre} » (${LIBELLE_TYPE[type].toLowerCase()}). Aperçu :`, ...apercu(contenu), '', `Confirmez pour l’enregistrer dans le dossier ; vous pourrez ensuite le modifier et le télécharger (${formats}). Rien n’est envoyé.`].join('\n'),
    sources,
    confirm: [{ id: `artefact:${type}:${empreinte(JSON.stringify(contenu))}`, kind: 'artefact', title: `Enregistrer : ${contenu.titre}`, detail: `${LIBELLE_TYPE[type]} — ${formats}`, artefact: { type, contenu } }],
  };
}

/* ── « Demander à Max de modifier » : modifications simples par règles ──── */

const DATE_FR = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b|\b(\d{4})-(\d{2})-(\d{2})\b/;
function dateDe(texte: string): string | null {
  const m = DATE_FR.exec(texte);
  if (!m) return null;
  const iso = m[4] ? `${m[4]}-${m[5]}-${m[6]}` : `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return estDateReelle(iso) ? iso : null;
}
/** Texte après le premier « : » (ou après le motif), nettoyé. */
const apres = (instruction: string, motif: RegExp) => {
  const i = instruction.indexOf(':');
  return (i >= 0 ? instruction.slice(i + 1) : instruction.replace(motif, '')).replace(/^\s*[«"]\s*|\s*[»"]\s*$/g, '').trim();
};

export const EXEMPLES_MODIFICATION = [
  'Renomme en : Relevé des factures 2026',
  'Ajoute un paragraphe : Merci de votre retour rapide.',
  'Ajoute une section « Conclusion » : texte de la section',
  'Ajoute une ligne : 12/03/2026 ; Facture 45 ; 1 200 €',
  'Supprime la ligne 3',
  'Ajoute un événement le 15/01/2027 : Audience',
  'Ajoute un champ : Numéro de client',
];

/**
 * Applique UNE modification simple et rend un NOUVEAU contenu (l'ancien n'est jamais modifié), ou null si la
 * demande n'est pas comprise. Le résultat est revalidé par l'appelant avant tout enregistrement.
 */
export function modifierContenu(c: ArtefactContenu, instruction: string): { contenu: ArtefactContenu; resume: string } | null {
  const brut = instruction.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 2000);
  const t = norm(brut);
  if (/^(renomme\w*|change\w* le titre|nouveau titre|titre)\b/.test(t)) {
    const titre = ligne(apres(brut, /^\s*(renomme\w*|change\w* le titre|nouveau titre|titre)\s*(en|:)?\s*/i).replace(/^en\s+/i, ''), BORNES.titre);
    return titre ? { contenu: { ...c, titre }, resume: `Titre : « ${titre} »` } : null;
  }
  if (/^(ajoute|insere)\w*\s+(une?\s+)?section\b/.test(t)) {
    const nom = /[«"]([^»"]+)[»"]/.exec(brut)?.[1]?.trim() ?? '';
    const texte = brut.includes(':') ? apres(brut, /^/) : '';
    if (!nom && !texte) return null;
    return { contenu: { ...c, sections: [...c.sections, { titre: ligne(nom, BORNES.titre), texte: texte ? [ligne(texte, BORNES.paragraphe)] : [], puces: [] }] }, resume: `Section ajoutée${nom ? ` : « ${nom} »` : ''}` };
  }
  if (/^(ajoute|insere)\w*\s+(un\s+)?(paragraphe|phrase|texte)\b/.test(t)) {
    const p = ligne(apres(brut, /^\s*\S+\s+(un\s+)?(paragraphe|phrase|texte)\s*/i), BORNES.paragraphe);
    if (!p) return null;
    const sections = c.sections.length ? c.sections.map((s, i) => (i === c.sections.length - 1 ? { ...s, texte: [...s.texte, p] } : s)) : [{ titre: '', texte: [p], puces: [] }];
    return { contenu: { ...c, sections }, resume: 'Paragraphe ajouté' };
  }
  if (/^(ajoute|insere)\w*\s+(une\s+)?(puce|point)\b/.test(t)) {
    const p = ligne(apres(brut, /^\s*\S+\s+(une\s+)?(puce|point)\s*/i), BORNES.puce);
    if (!p) return null;
    const sections = c.sections.length ? c.sections.map((s, i) => (i === c.sections.length - 1 ? { ...s, puces: [...s.puces, p] } : s)) : [{ titre: '', texte: [], puces: [p] }];
    return { contenu: { ...c, sections }, resume: 'Point ajouté' };
  }
  if (/^(ajoute|insere)\w*\s+(une\s+)?ligne\b/.test(t) && c.tableaux.length) {
    const cells = apres(brut, /^\s*\S+\s+(une\s+)?ligne\s*/i).split(/\s*;\s*/);
    const [tab, ...reste] = c.tableaux;
    return { contenu: { ...c, tableaux: [{ ...tab, lignes: [...tab.lignes, tab.colonnes.map((_, i) => ligne(cells[i], BORNES.cellule))] }, ...reste] }, resume: `Ligne ajoutée au tableau « ${tab.titre || 'Tableau'} »` };
  }
  const sup = /^(supprime|retire|enleve)\w*\s+la\s+ligne\s+(\d+)\b/.exec(t);
  if (sup && c.tableaux.length) {
    const n = Number(sup[2]);
    const [tab, ...reste] = c.tableaux;
    if (n < 1 || n > tab.lignes.length) return null;
    return { contenu: { ...c, tableaux: [{ ...tab, lignes: tab.lignes.filter((_, i) => i !== n - 1) }, ...reste] }, resume: `Ligne ${n} retirée` };
  }
  if (/^(ajoute|insere)\w*\s+(un\s+)?(evenement|rendez-vous|date|echeance)\b/.test(t)) {
    const date = dateDe(brut);
    const titre = ligne(apres(brut, /^.*?\d{4}\s*/), BORNES.evenement);
    if (!date || !titre) return null;
    const heure = /\b([01]?\d|2[0-3])\s*h\s*([0-5]\d)?\b/i.exec(brut.split(':')[0]);
    const evenements = [...c.evenements, { date, heure: heure ? `${heure[1].padStart(2, '0')}:${heure[2] ?? '00'}` : null, titre, detail: '' }].sort((x, y) => x.date.localeCompare(y.date));
    return { contenu: { ...c, evenements }, resume: `Événement ajouté le ${frJour(date)}` };
  }
  if (/^(ajoute|insere)\w*\s+(un\s+)?champ\b/.test(t)) {
    const libelle = ligne(apres(brut, /^\s*\S+\s+(un\s+)?champ\s*/i), BORNES.libelle);
    return libelle ? { contenu: { ...c, champs: [...c.champs, { libelle, valeur: '' }] }, resume: `Champ ajouté : « ${libelle} »` } : null;
  }
  return null;
}

/* ── Édition manuelle (texte) : chaque bloc est une zone de texte simple ── */

/** Tableau → texte « a ; b ; c » (une ligne par rangée, en-têtes compris). */
export const tableauEnTexte = (t: Tableau) => [t.colonnes, ...t.lignes].map((l) => l.join(' ; ')).join('\n');
export function texteEnTableau(titre: string, texte: string): Tableau {
  const [entete = '', ...rows] = texte.split(/\r?\n/).filter((l) => l.trim());
  return { titre, colonnes: entete.split(/\s*;\s*/), lignes: rows.map((r) => r.split(/\s*;\s*/)) };
}
/** Événements → « JJ/MM/AAAA [HH:MM] ; titre ; détail ». */
export const evenementsEnTexte = (e: Evenement[]) => e.map((x) => [`${frJour(x.date)}${x.heure ? ` ${x.heure}` : ''}`, x.titre, x.detail].join(' ; ')).join('\n');
export function texteEnEvenements(texte: string): unknown[] {
  return texte
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => {
      const [quand = '', titre = '', ...detail] = l.split(/\s*;\s*/);
      const heure = /\b(\d{2}:\d{2})\b/.exec(quand)?.[1] ?? null;
      return { date: dateDe(quand) ?? quand.trim(), heure, titre, detail: detail.join(' ; ') };
    });
}
/** Champs → « Libellé : valeur ». */
export const champsEnTexte = (c: Champ[]) => c.map((x) => `${x.libelle} : ${x.valeur}`).join('\n');
export const texteEnChamps = (texte: string) =>
  texte
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => {
      const i = l.indexOf(':');
      return i < 0 ? { libelle: l, valeur: '' } : { libelle: l.slice(0, i), valeur: l.slice(i + 1) };
    });
