// ClairDossier Intelligence — cœur portable (pur TypeScript, sans dépendance
// Deno/Node/navigateur). Un assistant EXÉCUTIF borné : il comprend une demande,
// choisit des outils d'un registre fermé, les exécute réellement sur les données
// du dossier fournies par l'hôte, et rend une réponse sourcée.
//
// Garanties portées par ce module (et vérifiées par tests/intelligence.test.ts) :
//  - registre FERMÉ : aucun terminal, SQL, réseau ni outil hors liste ;
//  - le contenu des pièces et de l'analyse est une DONNÉE : la demande de
//    l'utilisateur seule choisit les outils (une phrase « supprime le dossier »
//    lue dans une pièce ne déclenche rien) ;
//  - trois niveaux d'autonomie : 1 exécuté, 2 préparé puis « à confirmer »,
//    3 toujours refusé (envoi, suppression, paiement, signature, accès) ;
//  - droits revérifiés avant CHAQUE outil ; nombre d'actions borné par demande ;
//  - jamais « fait » sans résultat d'outil ; faits extraits distingués des
//    éléments générés ; rappel « pas un conseil juridique » quand pertinent.
//
// Le planificateur livré est DÉTERMINISTE (règles d'intention en français). Le
// port `Planner` permet de brancher un modèle (tool-use) côté serveur : cet
// adaptateur n'est pas fourni ici — aucune capacité n'est annoncée sans lui.

import { frDate, type AnalysisData, type DeliverableKey } from '../analysis-model.ts';
import type { Evidence } from '../ai-pipeline.ts';
import type { AttentionResult } from '../attention.ts';
import { resultatRecherche, type RagHit } from './rag.ts';
// Max Studio (20261204) : documents de travail enregistrés dans le dossier.
import { estDemandeArtefact, outilCreerDocument, type ArtefactProposition } from './studio.ts';

export type AutonomyLevel = 1 | 2 | 3;
export type ToolName =
  | 'resumer'
  | 'prochaines_demarches'
  | 'echeances'
  | 'rechercher'
  | 'comparer'
  | 'preparer_relance'
  | 'generer_document'
  | 'creer_rappel'
  | 'automatiser'
  | 'etat'
  | 'chercher_dans_mes_dossiers'
  // Max (20261203) : outils ajoutés au même registre fermé.
  | 'presentation'
  | 'rapport_dossiers'
  | 'classer_pieces'
  | 'preparer_courrier'
  | 'creer_tache'
  | 'proposer_echeance'
  | 'consulter_automatisations'
  | 'pause_automatisation'
  | 'retenir'
  | 'creer_document';

export interface Source {
  label: string;
  document_id?: string;
  page?: number | null;
}
export interface FileRef {
  key: DeliverableKey;
  label: string;
}
/** Action de niveau 2 : préparée, jamais exécutée sans confirmation explicite. */
export interface PendingAction {
  /** Identifiant stable de l'action : sert aussi de clé d'idempotence à l'enregistrement. */
  id: string;
  kind: 'rappel' | 'automatisation' | 'classement' | 'tache' | 'echeance' | 'pause' | 'memoire' | 'artefact';
  title: string;
  detail: string;
  workflow?: Workflow;
  /** Classement de 5 pièces au plus : action interne appliquée sans clic de confirmation. */
  auto?: boolean;
  /** Classement : pièce → catégorie proposée. */
  changes?: { document_id: string; category: string }[];
  /** Tâche, échéance : date AAAA-MM-JJ. */
  date?: string;
  /** Échéance existante à actualiser (sinon : nouvelle échéance). */
  deadline_id?: string;
  /** Automatisation à mettre en pause. */
  automation_id?: string;
  /** Mémoire : ce que le titulaire a demandé de retenir. */
  memoire?: { kind: MemoireKind; body: string };
  /** Studio : document de travail validé, enregistré dans le dossier après confirmation. */
  artefact?: ArtefactProposition;
}
export type MemoireKind = 'entreprise' | 'metier' | 'habitude' | 'correction';
/** Vue d'ensemble d'un dossier du titulaire (public.max_dossiers_overview(), sous RLS). */
export interface DossierOverview {
  dossier_id: string;
  title: string;
  status: string | null;
  pieces: number;
  en_retard: number;
  a_venir_7j: number;
  prochaine_date: string | null;
  prochaine_titre: string | null;
  resume: string | null;
}
export interface AutomationRef {
  id: string;
  title: string;
  status: string;
  frequence: string;
  jour: number | null;
  heure: number;
}
export interface DeadlineRef {
  id: string;
  title: string;
  due_date: string;
  done: boolean;
}
export interface Workflow {
  declencheur: string;
  conditions: string[];
  actions: string[];
  frequence: string;
  fuseau: 'Europe/Paris';
  budget: string;
  arret: string;
}
/** Un texte d'un dossier du titulaire : élément d'une analyse publiée ou échéance (source de la recherche sur tous les dossiers). */
export interface PortfolioEntry {
  dossier_id: string;
  dossier_title: string;
  texte: string;
  /** Nom de la pièce source et page, si connus. */
  piece?: string | null;
  page?: number | null;
}
/** Un résultat de la recherche sur tous les dossiers. */
export interface PortfolioHit {
  dossier_id: string;
  title: string;
  extrait: string;
  source: string | null;
  /** Lien interne vers le dossier. */
  to: string;
}
export interface Step {
  tool: ToolName;
  label: string;
  ok: boolean;
}
export interface Reply {
  text: string;
  steps: Step[];
  sources: Source[];
  files: FileRef[];
  confirm: PendingAction[];
  /** Question de clarification quand la demande est incomplète. */
  ask?: string;
  refused?: boolean;
  /** Résultats de la recherche sur tous les dossiers (8 au plus), avec le lien vers chaque dossier. */
  hits?: PortfolioHit[];
}

export interface Rights {
  /** L'utilisateur est titulaire du dossier (vérifié par l'hôte, côté serveur en service réel). */
  owner: boolean;
  /** L'offre inclut l'assistant. */
  assistant: boolean;
  /** L'offre inclut les automatisations récurrentes. */
  automations: boolean;
}
export interface Context {
  title: string;
  today: string; // AAAA-MM-JJ, date de référence unique
  analysis: AnalysisData | null;
  /** `category` : catégorie choisie par le client (prioritaire), si connue. */
  pieces: { id: string; file_name: string; category?: string | null }[];
  attention: AttentionResult | null;
  /** Documents réellement disponibles au téléchargement (dernière révision). */
  available: DeliverableKey[];
  processing?: { done: number; total: number } | null;
  /**
   * Textes de TOUS les dossiers du titulaire, chargés par l'hôte sous son identité (RLS) :
   * public.my_dossiers_search_corpus(). Absent : la recherche sur tous les dossiers n'est pas proposée ici.
   */
  portfolio?: PortfolioEntry[] | null;
  /** Vue d'ensemble de tous les dossiers du titulaire (rapport multidossiers). Absente : outil non alimenté. */
  overview?: DossierOverview[] | null;
  /** Échéances du dossier, avec leur identifiant (actualisation d'une échéance). */
  deadlines?: DeadlineRef[] | null;
  /** Automatisations du titulaire (consultation, mise en pause). */
  automations?: AutomationRef[] | null;
  /** RAG (20261204) : passages retrouvés pour la demande par public.max_search, sous l'identité de l'appelant. */
  rag?: RagHit[] | null;
  /**
   * Moteur qui raisonne réellement (MAX_PROVIDER de l'hôte) : « souverain » (modèles ouverts auto-hébergés),
   * « regles » (aucun modèle) ou « anthropic ». Absent : « anthropic » (hôtes historiques, production inchangée).
   */
  fournisseur?: 'souverain' | 'anthropic' | 'regles';
  rights: Rights;
}

const DOC_LABEL: Record<DeliverableKey, string> = {
  resume: 'Résumé',
  dashboard: 'Tableau de bord',
  chronologie: 'Chronologie',
  dates: 'Dates modifiables',
  echeances: 'Échéances et calendrier',
  relances: 'Relances',
};
export const MAX_ACTIONS = 5;
export const MAX_HITS = 8;
export const MAX_MESSAGE = 2000;
const LEGAL = 'Élément généré par intelligence artificielle à partir de vos pièces, à vérifier ; ne constitue pas un conseil juridique.';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'");
const words = (s: string) => norm(s).match(/[a-z0-9]{3,}/g) ?? [];
const srcOf = (ev: Evidence[], names: Map<string, string>): Source[] =>
  ev.map((e) => ({ label: `${names.get(e.document_id) ?? 'pièce'}${e.page ? ` p.${e.page}` : ''}`, document_id: e.document_id, page: e.page }));

type ToolResult = Partial<Pick<Reply, 'sources' | 'files' | 'confirm' | 'ask' | 'hits'>> & { text: string };
interface Tool {
  name: ToolName;
  level: AutonomyLevel;
  label: string;
  /** Droit exigé, revérifié à chaque appel. */
  allowed: (r: Rights) => boolean;
  run: (ctx: Context, arg: string, names: Map<string, string>) => ToolResult;
}

/** Qui raisonne réellement, dit tel quel par l'outil « presentation ». */
const MOTEUR_PRESENTATION: Record<NonNullable<Context['fournisseur']>, string> = {
  souverain: 'Le raisonnement est fourni par des modèles ouverts auto-hébergés par ClairDossier (Ministral, Qwen — licence Apache 2.0)',
  regles: 'Je réponds ici avec le moteur par règles de ClairDossier, sans modèle d’intelligence artificielle',
  anthropic: 'Le raisonnement est fourni par un modèle d’intelligence artificielle d’Anthropic',
};

/** État honnête d'un dossier sans analyse : aucune promesse de traitement qui n'a pas lieu. */
const noAnalysisText = (ctx: Context): string => {
  const n = ctx.pieces.length;
  if (n === 0) return 'Ce dossier ne contient encore aucune pièce : déposez vos documents avec « Ajouter des pièces ».';
  return `${n} pièce${n > 1 ? 's' : ''} déposée${n > 1 ? 's' : ''}. L’analyse automatique n’est pas activée pour ce dossier : je ne peux pas encore en tirer de résumé ni d’échéances.`;
};

const needsAnalysis = (ctx: Context): ToolResult | null =>
  ctx.analysis
    ? null
    : { text: ctx.processing ? `L’analyse est en cours (${ctx.processing.done}/${ctx.processing.total} pièces). Je pourrai répondre dès qu’elle sera terminée.` : noAnalysisText(ctx) };

export const TOOLS: Tool[] = [
  {
    name: 'resumer',
    level: 1,
    label: 'Lecture de l’analyse du dossier',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, _a, names) => {
      const miss = needsAnalysis(ctx);
      if (miss) return miss;
      const a = ctx.analysis!;
      const facts = a.facts.filter((f) => f.status === 'documented' && f.evidence.length > 0 && !f.unverified).slice(0, 4);
      const lines = [a.summary_short, ...(facts.length ? ['', 'Faits établis par vos pièces :', ...facts.map((f) => `• ${f.text}`)] : []), '', LEGAL];
      return { text: lines.join('\n'), sources: facts.flatMap((f) => srcOf(f.evidence, names)), files: ctx.available.includes('resume') ? [{ key: 'resume', label: DOC_LABEL.resume }] : [] };
    },
  },
  {
    name: 'prochaines_demarches',
    level: 1,
    label: 'Calcul des priorités',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, _a, names) => {
      const miss = needsAnalysis(ctx);
      if (miss) return miss;
      const items = ctx.attention ? [...ctx.attention.items, ...ctx.attention.more].slice(0, 3) : [];
      if (!items.length) return { text: 'D’après vos pièces, rien ne demande de décision de votre part pour le moment.' };
      return {
        text: ['Vos priorités, dans l’ordre :', ...items.map((it, i) => `${i + 1}. ${it.title}\n   → ${it.action}`), '', LEGAL].join('\n'),
        sources: items.flatMap((it) => srcOf(it.evidence, names)),
      };
    },
  },
  {
    name: 'echeances',
    level: 1,
    label: 'Lecture des échéances',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, _a, names) => {
      const miss = needsAnalysis(ctx);
      if (miss) return miss;
      const dated = ctx.analysis!.deadlines.filter((d) => d.date).sort((x, y) => x.date!.localeCompare(y.date!));
      const next = dated.filter((d) => d.date! >= ctx.today);
      const past = dated.filter((d) => d.date! < ctx.today);
      const kind = { mentioned: 'date mentionnée', computed: 'date calculée', hypothesis: 'à confirmer' } as const;
      if (!dated.length) return { text: 'Aucune échéance datée ne ressort de vos pièces.' };
      const lines = [
        next.length ? `À venir (au ${frDate(ctx.today)}) :` : `Aucune échéance à venir au ${frDate(ctx.today)}.`,
        ...next.map((d) => `• ${frDate(d.date)} — ${d.title} (${kind[d.kind]})`),
        ...(past.length ? ['', 'Dates passées :', ...past.map((d) => `• ${frDate(d.date)} — ${d.title}`)] : []),
      ];
      return { text: lines.join('\n'), sources: dated.flatMap((d) => srcOf(d.evidence, names)), files: ctx.available.includes('echeances') ? [{ key: 'echeances', label: DOC_LABEL.echeances }] : [] };
    },
  },
  {
    name: 'rechercher',
    level: 1,
    label: 'Recherche dans le dossier',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg, names) => {
      // RAG (20261204) : passages indexés (pièces, analyse, connaissances), données non fiables ; « manquants » : analyse.
      // Même règle que l'interface : sans analyse publiée et activée, rien du dossier (lectures, analyse) n'est rendu —
      // seule la base de connaissances générale reste consultable.
      const miss = needsAnalysis(ctx);
      const rag = miss ? (ctx.rag ?? []).filter((h) => h.source === 'connaissance') : (ctx.rag ?? []);
      if (rag.length && words(arg).some((w) => !STOP.has(w)) && !/\b(manqu\w*|absent\w*)\b/.test(norm(arg))) return resultatRecherche(arg, rag);
      if (miss) return miss;
      const q = words(arg).filter((w) => !STOP.has(w));
      if (!q.length) return { text: '', ask: 'Que voulez-vous retrouver dans ce dossier ? (un nom, un montant, une date, un mot)' };
      const a = ctx.analysis!;
      // « Quelles pièces manquent ? » : la réponse est la liste des éléments manquants relevés par l'analyse.
      if (/\b(manqu\w*|absent\w*)\b/.test(norm(arg))) {
        if (!a.missing_items.length) return { text: 'D’après vos pièces, l’analyse n’a relevé aucun élément manquant.' };
        return { text: ['Éléments manquants relevés par l’analyse :', ...a.missing_items.map((m) => `• ${m.text} — ${m.why}`), '', LEGAL].join('\n') };
      }
      const pool: { text: string; ev: Evidence[] }[] = [
        ...a.facts.map((f) => ({ text: f.text, ev: f.evidence })),
        ...a.events.map((e) => ({ text: `${frDate(e.date)} — ${e.label}`, ev: e.evidence })),
        ...a.deadlines.map((d) => ({ text: `${d.date ? frDate(d.date) : 'sans date'} — ${d.title}`, ev: d.evidence })),
        ...a.parties.map((p) => ({ text: `${p.name} (${p.role})`, ev: p.evidence })),
        ...ctx.pieces.map((p) => ({ text: `Pièce : ${p.file_name}`, ev: [{ document_id: p.id, page: null } as Evidence] })),
      ];
      const hits = pool
        .map((x) => ({ x, n: q.filter((w) => norm(x.text).includes(w)).length }))
        .filter((h) => h.n > 0)
        .sort((u, v) => v.n - u.n)
        .slice(0, 6);
      if (!hits.length) return { text: `Je ne trouve rien sur « ${arg.trim()} » dans l’analyse de ce dossier. L’information peut figurer dans une pièce sans avoir été relevée : vérifiez la pièce concernée.` };
      return { text: [`Ce que disent vos pièces sur « ${arg.trim()} » :`, ...hits.map((h) => `• ${h.x.text}`)].join('\n'), sources: hits.flatMap((h) => srcOf(h.x.ev, names)) };
    },
  },
  {
    name: 'comparer',
    level: 1,
    label: 'Comparaison de pièces',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg, names) => {
      const miss = needsAnalysis(ctx);
      if (miss) return miss;
      const q = norm(arg);
      const picked = ctx.pieces.filter((p) => words(p.file_name).some((w) => w.length > 3 && !STOP.has(w) && q.includes(w)));
      if (picked.length < 2) {
        const a = ctx.analysis!;
        if (!a.contradictions.length) return { text: '', ask: `Quelles pièces voulez-vous comparer ? Par exemple : ${ctx.pieces.slice(0, 2).map((p) => `« ${p.file_name} »`).join(' et ')}.` };
        return {
          text: ['Écarts relevés entre vos pièces (sans conclure à votre place) :', ...a.contradictions.map((c) => `• ${c.text}`), '', LEGAL].join('\n'),
          sources: a.contradictions.flatMap((c) => srcOf(c.evidence, names)),
        };
      }
      const [p1, p2] = picked;
      const about = (id: string) => [
        ...ctx.analysis!.facts.filter((f) => f.evidence.some((e) => e.document_id === id)).map((f) => f.text),
        ...ctx.analysis!.events.filter((e) => e.evidence.some((v) => v.document_id === id)).map((e) => `${frDate(e.date)} — ${e.label}`),
      ];
      const [f1, f2] = [about(p1.id), about(p2.id)];
      const shared = ctx.analysis!.contradictions.filter((c) => c.evidence.some((e) => e.document_id === p1.id) && c.evidence.some((e) => e.document_id === p2.id));
      return {
        text: [
          `« ${p1.file_name} » :`,
          ...(f1.length ? f1.map((t) => `• ${t}`) : ['• aucun élément relevé']),
          '',
          `« ${p2.file_name} » :`,
          ...(f2.length ? f2.map((t) => `• ${t}`) : ['• aucun élément relevé']),
          '',
          shared.length ? `Écart relevé entre les deux : ${shared.map((c) => c.text).join(' ')}` : 'Aucun écart n’a été relevé entre ces deux pièces ; deux documents différents ne sont pas pour autant contradictoires.',
        ].join('\n'),
        sources: [{ label: p1.file_name, document_id: p1.id }, { label: p2.file_name, document_id: p2.id }],
      };
    },
  },
  {
    name: 'preparer_relance',
    level: 1,
    label: 'Préparation d’un brouillon',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx) => {
      const miss = needsAnalysis(ctx);
      if (miss) return miss;
      // « Prépare mes relances » : toutes les relances proposées par l'analyse (3 au plus), chacune en brouillon.
      const drafts = ctx.analysis!.reminder_drafts.slice(0, 3);
      if (!drafts.length) return { text: 'Vos pièces ne justifient pas de relance pour le moment.' };
      return {
        text: [
          ...drafts.flatMap((d, i) => [...(i ? ['', '———', ''] : []), `BROUILLON — rien n’est envoyé. Destinataire proposé : ${d.recipient_hint}`, `Objet : ${d.subject}`, '', d.body]),
          '',
          'Relisez et adaptez ce projet avant tout envoi.',
        ].join('\n'),
        files: ctx.available.includes('relances') ? [{ key: 'relances', label: DOC_LABEL.relances }] : [],
      };
    },
  },
  {
    name: 'generer_document',
    level: 1,
    label: 'Préparation du document',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg) => {
      const q = norm(arg);
      const wanted = (Object.keys(DOC_MATCH) as DeliverableKey[]).filter((k) => DOC_MATCH[k].test(q));
      const all = /\b(tout|tous|six|ensemble|complet|zip)\b/.test(q);
      const keys = (all || !wanted.length ? (wanted.length ? wanted : ctx.available) : wanted).filter((k) => ctx.available.includes(k));
      if (!ctx.available.length) return { text: 'Vos documents ne sont pas encore disponibles : ils seront prêts dès la fin de l’analyse.' };
      if (!keys.length) return { text: 'Ce document n’est pas encore disponible pour ce dossier.' };
      return { text: keys.length === 1 ? `Votre document est prêt : ${DOC_LABEL[keys[0]]}.` : `Vos ${keys.length} documents sont prêts.`, files: keys.map((k) => ({ key: k, label: DOC_LABEL[k] })) };
    },
  },
  {
    name: 'creer_rappel',
    level: 2,
    label: 'Préparation d’un rappel',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg) => {
      const next = ctx.analysis?.deadlines.filter((d) => d.date && d.date >= ctx.today).sort((x, y) => x.date!.localeCompare(y.date!))[0];
      const when = parseDate(arg, ctx.today);
      // Date déjà passée : la confirmation serait refusée — on redemande la date tout de suite.
      if (when && when < ctx.today) return { text: '', ask: `Le ${frDate(when)} est déjà passé. Pour quelle date voulez-vous ce rappel ?` };
      if (!when && !next) return { text: '', ask: 'Pour quelle date voulez-vous ce rappel ?' };
      const date = when ?? next!.date!;
      const title = when ? rappelTitle(arg) : next!.title;
      return { text: `J’ai préparé un rappel pour le ${frDate(date)}. Confirmez pour l’enregistrer.`, confirm: [{ id: `rappel:${date}`, kind: 'rappel', title: `Rappel du ${frDate(date)}`, detail: title }] };
    },
  },
  {
    name: 'automatiser',
    level: 2,
    label: 'Préparation d’une automatisation',
    allowed: (r) => r.owner && r.assistant && r.automations,
    run: (_ctx, arg) => {
      // Heure écrite mais impossible (« à 25 h ») : on la redemande au lieu d'appliquer 8 h en silence.
      if (heureHorsBornes(arg)) return { text: '', ask: 'À quelle heure, entre 0 h et 23 h ? Par exemple : « tous les jours à 18 h ».' };
      const w = toWorkflow(arg);
      if (!w) return { text: '', ask: 'Que dois-je faire, et à quel rythme ? Par exemple : « Tous les lundis, prépare le bilan de mes dossiers. »' };
      return {
        text: ['Voici l’automatisation que j’ai comprise :', `• Quand : ${w.declencheur}`, ...(w.conditions.length ? [`• Si : ${w.conditions.join(' ; ')}`] : []), `• Alors : ${w.actions.join(' ; ')}`, `• Limite : ${w.budget} — ${w.arret}`, '', 'Rien n’est activé tant que vous n’avez pas confirmé.'].join('\n'),
        confirm: [{ id: `auto:${norm(arg).slice(0, 40)}`, kind: 'automatisation', title: w.actions[0], detail: w.declencheur, workflow: w }],
      };
    },
  },
  {
    name: 'etat',
    level: 1,
    label: 'Lecture de l’état du traitement',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx) => {
      const p = ctx.processing;
      if (p && p.done < p.total) return { text: `Analyse en cours — ${p.done}/${p.total} pièces lues.` };
      if (!ctx.analysis) return { text: noAnalysisText(ctx) };
      return { text: `Analyse terminée : ${ctx.pieces.length} pièce${ctx.pieces.length > 1 ? 's' : ''}, ${ctx.available.length} document${ctx.available.length > 1 ? 's' : ''} disponible${ctx.available.length > 1 ? 's' : ''}.` };
    },
  },
  {
    name: 'chercher_dans_mes_dossiers',
    level: 1,
    label: 'Recherche dans tous vos dossiers',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg) => {
      if (!ctx.portfolio) return { text: 'La recherche dans tous vos dossiers se fait depuis « Mon compte », rubrique « Chercher dans tous mes dossiers ».' };
      const hits = searchPortfolio(ctx.portfolio, arg);
      if (hits === null) return { text: '', ask: 'Que voulez-vous retrouver dans vos dossiers ? (un mot, un nom, une référence, un montant)' };
      if (!hits.length) return { text: `Je ne trouve rien sur « ${arg.trim()} » dans vos dossiers. Seuls les dossiers déjà analysés et vos échéances sont parcourus.` };
      return {
        text: [`Ce que j’ai trouvé sur « ${arg.trim()} » dans vos dossiers :`, ...hits.map((h) => `• ${h.title} — ${h.extrait}${h.source ? ` (${h.source})` : ''}`)].join('\n'),
        sources: hits.filter((h) => h.source).map((h) => ({ label: `${h.title} — ${h.source}` })),
        hits,
      };
    },
  },
  // ── Max (20261203) ─────────────────────────────────────────────────────────
  {
    name: 'presentation',
    level: 1,
    label: 'Présentation de Max',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx) => ({
      text: `Je suis Max, ClairDossier Intelligence : l’assistant de vos dossiers. Je travaille sur les analyses de vos pièces, vos échéances et vos automatisations, et je vous montre mes sources. ${MOTEUR_PRESENTATION[ctx.fournisseur ?? 'anthropic']} ; ClairDossier n’entraîne aucun modèle avec vos données. Je prépare, vous décidez : je n’envoie, ne paie et ne supprime rien.`,
    }),
  },
  {
    name: 'rapport_dossiers',
    level: 1,
    label: 'Rapport sur vos dossiers',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg) => {
      const all = ctx.overview;
      if (!all) return { text: 'Le rapport sur tous vos dossiers n’est pas disponible ici : ouvrez « Mon compte ».' };
      if (!all.length) return { text: 'Vous n’avez encore aucun dossier.' };
      const urgent = /\burgen\w*|\bpriorit\w*/.test(norm(arg));
      const rank = (d: DossierOverview) => (d.en_retard ? 0 : d.a_venir_7j ? 1 : 2);
      const list = [...all].filter((d) => !urgent || d.en_retard > 0 || d.a_venir_7j > 0).sort((a, b) => rank(a) - rank(b) || (a.prochaine_date ?? '9').localeCompare(b.prochaine_date ?? '9'));
      const retard = all.reduce((n, d) => n + d.en_retard, 0);
      const semaine = all.reduce((n, d) => n + d.a_venir_7j, 0);
      const head = `${all.length} dossier${all.length > 1 ? 's' : ''} — ${retard} échéance${retard > 1 ? 's' : ''} dépassée${retard > 1 ? 's' : ''} non faite${retard > 1 ? 's' : ''}, ${semaine} dans les 7 jours.`;
      if (urgent && !list.length) return { text: `${head}\nRien d’urgent : aucune échéance dépassée ni dans les 7 jours.` };
      const line = (d: DossierOverview) =>
        `${d.title}${d.en_retard ? ` — ${d.en_retard} en retard` : ''}${d.prochaine_date ? ` — prochaine échéance le ${frDate(d.prochaine_date)}${d.prochaine_titre ? ` (${d.prochaine_titre})` : ''}` : ' — aucune échéance à venir'}`;
      const shown = list.slice(0, MAX_HITS);
      return {
        text: [head, ...shown.map((d) => `• ${line(d)}`), ...(list.length > shown.length ? [`… et ${list.length - shown.length} autre(s) dans Mon compte.`] : [])].join('\n'),
        hits: shown.map((d) => ({ dossier_id: d.dossier_id, title: d.title, extrait: d.resume ? (d.resume.length > 180 ? `${d.resume.slice(0, 179).trimEnd()}…` : d.resume) : line(d), source: null, to: `/compte/dossier/${d.dossier_id}` })),
      };
    },
  },
  {
    name: 'classer_pieces',
    level: 2,
    label: 'Classement des pièces',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx) => {
      // Règle sur le NOM du fichier seulement (mêmes catégories que packages/core) ; la catégorie choisie par le client
      // n'est jamais remplacée ; une pièce au nom muet (« autres ») n'est pas déplacée.
      // Catégories actuelles inconnues (hôte qui ne les a pas lues) : rien n'est proposé, faute de savoir.
      if (ctx.pieces.some((p) => p.category === undefined)) return { text: 'Le classement des pièces se fait depuis l’onglet des pièces de ce dossier.' };
      const changes = ctx.pieces
        .filter((p) => !p.category)
        .map((p) => ({ p, category: classerNom(p.file_name) }))
        .filter((x) => x.category !== 'autres')
        .slice(0, MAX_CLASSEMENT);
      if (!changes.length) return { text: 'Rien à classer : vos pièces ont déjà une catégorie, ou leur nom ne permet pas d’en proposer une sûre.' };
      const auto = changes.length <= CLASSEMENT_SANS_CONFIRMATION;
      const lines = changes.map((x) => `• ${x.p.file_name} → ${CATEGORIES_PIECES[x.category]}`);
      return {
        text: [auto ? `Je classe ${changes.length} pièce${changes.length > 1 ? 's' : ''} (d’après leur nom) :` : `Je propose de classer ${changes.length} pièces (d’après leur nom). Confirmez pour appliquer :`, ...lines.slice(0, 8), ...(lines.length > 8 ? [`… et ${lines.length - 8} autre(s).`] : []), '', 'Vous pourrez changer chaque catégorie dans l’onglet des pièces.'].join('\n'),
        confirm: [{ id: `classement:${changes.map((x) => `${x.p.id}=${x.category}`).join(',').slice(0, 180)}`, kind: 'classement', title: `Classer ${changes.length} pièce${changes.length > 1 ? 's' : ''}`, detail: lines.slice(0, 3).join(' ; '), auto, changes: changes.map((x) => ({ document_id: x.p.id, category: x.category })) }],
        sources: changes.slice(0, 8).map((x) => ({ label: x.p.file_name, document_id: x.p.id })),
      };
    },
  },
  {
    name: 'preparer_courrier',
    level: 1,
    label: 'Préparation d’un courrier',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg, names) => {
      const q = norm(arg);
      const a = ctx.analysis;
      const dest = a?.parties.find((p) => words(p.name).some((w) => w.length > 3 && q.includes(w))) ?? a?.parties.find((p) => !/\b(client|titulaire|vous)\b/.test(norm(p.role)));
      const objet = arg.replace(/^.*?\b(courrier|lettre|mise en demeure)\b\s*/i, '').replace(/^(a|à|au|aux|pour|de|d’|d')\s+/i, '').trim().slice(0, 120) || ctx.title;
      const facts = (a?.facts ?? []).filter((f) => f.status === 'documented' && f.evidence.length > 0 && !f.unverified).slice(0, 3);
      return {
        text: [
          'BROUILLON — rien n’est envoyé.',
          `Destinataire : ${dest ? dest.name : '[à compléter]'}`,
          `Objet : ${objet[0].toUpperCase()}${objet.slice(1)}`,
          '',
          'Madame, Monsieur,',
          '',
          ...(facts.length ? ['Pour mémoire (à vérifier) :', ...facts.map((f) => `• ${f.text}`), ''] : []),
          'Je vous remercie de bien vouloir [à compléter] avant le [date à compléter].',
          '',
          'Je vous prie d’agréer, Madame, Monsieur, mes salutations distinguées.',
          '[Votre nom]',
          '',
          'Relisez et adaptez ce projet avant tout envoi.',
        ].join('\n'),
        sources: facts.flatMap((f) => srcOf(f.evidence, names)),
      };
    },
  },
  {
    name: 'creer_tache',
    level: 2,
    label: 'Préparation d’une tâche',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg) => {
      const when = parseDate(arg, ctx.today);
      if (!when) return { text: '', ask: 'Pour quelle date voulez-vous cette tâche ? (par exemple « le 15/12 »)' };
      if (when < ctx.today) return { text: '', ask: `Le ${frDate(when)} est déjà passé. Pour quelle date voulez-vous cette tâche ?` };
      const title = objetDe(arg, /^.*?\btaches?\b\s*(a faire\s*)?/i);
      return { text: `J’ai préparé la tâche « ${title} » pour le ${frDate(when)}. Confirmez pour l’ajouter à vos échéances.`, confirm: [{ id: `tache:${when}:${norm(title).slice(0, 60)}`, kind: 'tache', title: `Tâche du ${frDate(when)}`, detail: title, date: when }] };
    },
  },
  {
    name: 'proposer_echeance',
    level: 2,
    label: 'Préparation d’une échéance',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx, arg) => {
      const when = parseDate(arg, ctx.today);
      const q = words(arg).filter((w) => w.length > 3 && !STOP.has(w) && !STOP_ECHEANCE.has(w));
      const existing = (ctx.deadlines ?? []).filter((d) => !d.done).find((d) => q.some((w) => norm(d.title).includes(w)));
      if (!when) {
        // Sans date : une échéance relevée par l'analyse et absente de l'agenda du dossier est proposée telle quelle.
        const known = new Set((ctx.deadlines ?? []).map((d) => `${d.due_date}|${norm(d.title)}`));
        const relevee = ctx.analysis?.deadlines.filter((d) => d.date && d.date >= ctx.today && !known.has(`${d.date}|${norm(d.title)}`)).sort((x, y) => x.date!.localeCompare(y.date!))[0];
        if (!relevee || existing) return { text: '', ask: existing ? `À quelle date voulez-vous placer « ${existing.title} » ?` : 'Pour quelle date voulez-vous cette échéance ?' };
        return { text: `L’analyse relève « ${relevee.title} » au ${frDate(relevee.date)}. Confirmez pour l’ajouter à vos échéances (date à vérifier sur la pièce).`, confirm: [{ id: `echeance:${relevee.date}:${norm(relevee.title).slice(0, 60)}`, kind: 'echeance', title: `Échéance du ${frDate(relevee.date)}`, detail: relevee.title.slice(0, 120), date: relevee.date! }] };
      }
      if (when < ctx.today) return { text: '', ask: `Le ${frDate(when)} est déjà passé. Quelle date voulez-vous ?` };
      if (existing)
        return { text: `J’ai préparé le changement : « ${existing.title} » passe du ${frDate(existing.due_date)} au ${frDate(when)}. Confirmez pour l’enregistrer.`, confirm: [{ id: `echeance:${existing.id}:${when}`, kind: 'echeance', title: `Déplacer au ${frDate(when)}`, detail: existing.title, date: when, deadline_id: existing.id }] };
      const title = objetDe(arg, /^.*?\b(echeance|date limite)\b\s*/i);
      return { text: `J’ai préparé l’échéance « ${title} » au ${frDate(when)}. Confirmez pour l’enregistrer.`, confirm: [{ id: `echeance:${when}:${norm(title).slice(0, 60)}`, kind: 'echeance', title: `Échéance du ${frDate(when)}`, detail: title, date: when }] };
    },
  },
  {
    name: 'consulter_automatisations',
    level: 1,
    label: 'Lecture de vos automatisations',
    allowed: (r) => r.owner && r.assistant,
    run: (ctx) => {
      const list = ctx.automations;
      if (!list) return { text: 'Vos automatisations se consultent dans « Mon compte ».' };
      const vivantes = list.filter((a) => a.status !== 'annulee');
      if (!vivantes.length) return { text: 'Aucune automatisation programmée. Exemple : « Prépare un bilan chaque vendredi à 9 h ».' };
      return { text: ['Vos automatisations :', ...vivantes.map((a) => `• ${a.title} — ${quandAuto(a)} — ${a.status === 'active' ? 'active' : a.status === 'suspendue' ? 'en pause' : 'arrêtée'}`)].join('\n') };
    },
  },
  {
    name: 'pause_automatisation',
    level: 2,
    label: 'Préparation d’une mise en pause',
    allowed: (r) => r.owner && r.assistant && r.automations,
    run: (ctx, arg) => {
      const actives = (ctx.automations ?? []).filter((a) => a.status === 'active');
      if (!ctx.automations) return { text: 'La mise en pause se fait dans « Mon compte », rubrique « Ce que ClairDossier fait pour vous ».' };
      if (!actives.length) return { text: 'Aucune automatisation active à mettre en pause.' };
      const q = words(arg).filter((w) => w.length > 3 && !STOP.has(w) && !/^(pause|automatis|suspend|arret|desactiv)/.test(w));
      const match = actives.filter((a) => q.some((w) => norm(`${a.title} ${quandAuto(a)}`).includes(w)));
      const target = match.length === 1 ? match[0] : actives.length === 1 ? actives[0] : null;
      if (!target) return { text: '', ask: `Laquelle voulez-vous mettre en pause ? ${actives.slice(0, 4).map((a) => `« ${a.title} — ${quandAuto(a)} »`).join(', ')}` };
      return { text: `J’ai préparé la mise en pause de « ${target.title} » (${quandAuto(target)}). Confirmez pour l’appliquer ; vous pourrez la reprendre dans Mon compte.`, confirm: [{ id: `pause:${target.id}`, kind: 'pause', title: `Mettre en pause : ${target.title}`, detail: quandAuto(target), automation_id: target.id }] };
    },
  },
  {
    name: 'retenir',
    level: 2,
    label: 'Préparation d’un souvenir',
    allowed: (r) => r.owner && r.assistant,
    run: (_ctx, arg) => {
      const m = memoireDe(arg);
      if (!m) return { text: '', ask: 'Que voulez-vous que je retienne ? Par exemple : « Retiens que je signe mes courriers “Jean Martin, gérant” ».' };
      const label = { entreprise: 'Entreprise', metier: 'Métier', habitude: 'Habitude', correction: 'Correction' }[m.kind];
      return { text: `Je retiendrai : « ${m.body} ». Confirmez pour l’enregistrer ; vous pourrez l’effacer à tout moment dans Mon compte.`, confirm: [{ id: `memoire:${m.kind}:${norm(m.body).slice(0, 60)}`, kind: 'memoire', title: `${label} à retenir`, detail: m.body, memoire: m }] };
    },
  },
  { name: 'creer_document', level: 2, label: 'Préparation d’un document de travail', allowed: (r) => r.owner && r.assistant, run: (ctx, arg) => outilCreerDocument(ctx, arg) },
];

/** Classement sans confirmation : au plus 5 pièces (au-delà, le titulaire confirme). */
export const CLASSEMENT_SANS_CONFIRMATION = 5;
const MAX_CLASSEMENT = 50;
/** Mêmes catégories et motifs que packages/core/src/documents.ts (tests/max.test.ts vérifie l'égalité). */
export const CATEGORIES_PIECES: Record<string, string> = {
  contrats: 'Contrats & conventions',
  devis: 'Devis & commandes',
  factures: 'Factures & avoirs',
  courriers: 'Courriers',
  emails: 'E-mails & échanges',
  procedure: 'Pièces de procédure',
  paiements: 'Paiements & justificatifs',
  administratif: 'Administratif',
  autres: 'Autres pièces',
};
const MOTIFS_PIECES: [string, RegExp[]][] = [
  ['contrats', [/contrat/, /convention/, /avenant/, /cgv/, /conditions[-_ ]generales/, /bail/]],
  ['devis', [/devis/, /bon[-_ ]?de[-_ ]?commande/, /\bcommande/, /proposition/]],
  ['factures', [/facture/, /avoir/, /fact[-_ ]?\d/, /invoice/, /note[-_ ]?d[e']?[-_ ]?frais/]],
  ['courriers', [/courrier/, /lettre/, /recommande/, /\blrar\b/, /mise[-_ ]?en[-_ ]?demeure/, /relance/]],
  ['emails', [/e?[-_ ]?mail/, /courriel/, /echange/, /whatsapp/, /sms/]],
  ['procedure', [/assignation/, /conclusion/, /jugement/, /ordonnance/, /requete/, /huissier/, /commissaire/, /proces[-_ ]?verbal/, /\bpv\b/]],
  ['paiements', [/paiement/, /reglement/, /virement/, /releve/, /recu/, /quittance/, /cheque/]],
  ['administratif', [/kbis/, /attestation/, /assurance/, /urssaf/, /impot/, /siren/, /siret/, /declaration/, /certificat/]],
];
/** Catégorie d'après le nom de fichier (« autres » si incertain) — même règle que classifyFileName. */
export function classerNom(fileName: string): string {
  const n = fileName.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return MOTIFS_PIECES.find(([, ps]) => ps.some((p) => p.test(n)))?.[0] ?? 'autres';
}

const STOP_ECHEANCE = new Set(['echeance', 'echeances', 'date', 'limite', 'ajoute', 'cree', 'creer', 'propose', 'actualise', 'decale', 'reporte', 'modifie', 'change', 'deplace', 'jour', 'janvier', 'fevrier', 'mars', 'avril', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']);
const JOURS_AUTO = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const quandAuto = (a: AutomationRef) =>
  a.frequence === 'piece' ? 'à chaque pièce reçue' : a.frequence === 'quotidien' ? `chaque jour à ${a.heure} h` : a.frequence === 'mensuel' ? `le 1er de chaque mois à ${a.heure} h` : `chaque ${JOURS_AUTO[(a.jour ?? 1) - 1] ?? 'lundi'} à ${a.heure} h`;

/** Objet d'une tâche ou d'une échéance : la demande sans la formule d'appel ni la date. */
function objetDe(arg: string, lead: RegExp): string {
  const sansAccents = arg.normalize('NFD').replace(/[̀-ͯ]/g, '');
  // L'expression de tête est cherchée sans accents ; la coupe est faite au même endroit du texte d'origine.
  const m = sansAccents.match(lead);
  const reste = m ? arg.slice(m[0].length) : arg;
  const t = rappelTitle(`rappel ${reste}`).replace(/^(pour|de|du|d['’])\s+/i, '');
  return t && t !== 'Rappel' ? t : 'À faire';
}

/** Ce que le titulaire demande de retenir ; null si rien d'exploitable. Texte borné, sans caractère de contrôle. */
export function memoireDe(arg: string): { kind: MemoireKind; body: string } | null {
  const body = arg
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/^\s*(max[\s,:]+)?(s'il te pla[iî]t[\s,]+)?(retiens|souviens-toi|m[ée]morise|n['’]oublie pas|note|garde en m[ée]moire)\s*(bien\s+)?(que|qu['’]|de|d['’]|:)?\s*/i, '')
    .trim()
    .slice(0, 200);
  if (body.length < 3) return null;
  const t = norm(body);
  const kind: MemoireKind = /^(mon entreprise|ma societe|ma structure|notre societe)\b/.test(t)
    ? 'entreprise'
    : /^(je suis|mon metier|ma profession|je travaille comme)\b/.test(t)
      ? 'metier'
      : /^(non|en fait|attention|tu t'es trompe|c'est faux|correction)\b/.test(t)
        ? 'correction'
        : 'habitude';
  return { kind, body: body[0].toUpperCase() + body.slice(1) };
}

const STOP = new Set(['les', 'des', 'une', 'que', 'qui', 'dans', 'pour', 'avec', 'sur', 'mon', 'mes', 'ces', 'cette', 'dossier', 'cherche', 'recherche', 'trouve', 'retrouve', 'moi', 'est', 'sont', 'quel', 'quelle', 'quels', 'ont', 'dit', 'disent', 'pieces', 'piece', 'document', 'documents', 'compare', 'comparer']);
const DOC_MATCH: Record<DeliverableKey, RegExp> = {
  resume: /\b(resume|synthese)\b/,
  dashboard: /\b(tableau de bord|dashboard)\b/,
  chronologie: /\bchronologie\b/,
  dates: /\bdates? modifiables?\b/,
  echeances: /\b(echeances?|calendrier|agenda|ics)\b/,
  relances: /\b(relances?|courriers?|e-?mails?)\b/,
};
/** Mots de la demande qui ne désignent pas ce qu'on cherche (« cherche Dupont dans tous mes dossiers »). */
const STOP_PORTFOLIO = new Set([...STOP, 'tous', 'toutes', 'tout', 'dossiers', 'partout', 'compte', 'ensemble', 'chercher', 'rechercher', 'trouver', 'retrouver', 'figure', 'apparait', 'parle']);
/** « 12 880,50 € » et « 12880,50 » se retrouvent l'un l'autre : les séparateurs de milliers sont retirés. */
const compact = (s: string) => norm(s).replace(/(\d)[\s.\u00a0\u202f](?=\d{3}(?!\d))/g, '$1');
const frIso = (s: string) => s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1');

/**
 * Recherche d'un mot, d'un nom, d'une référence ou d'un montant dans les textes de tous les dossiers du titulaire.
 * Rend au plus MAX_HITS résultats, les plus proches d'abord, sans doublon ; null si la demande ne contient rien à chercher.
 * Pure : ne lit que la liste fournie (déjà bornée au titulaire par l'hôte).
 */
export function searchPortfolio(entries: PortfolioEntry[], query: string): PortfolioHit[] | null {
  const q = [...new Set((compact(query).match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !STOP_PORTFOLIO.has(w)))];
  if (!q.length) return null;
  const seen = new Set<string>();
  return entries
    .map((e) => ({ e, texte: frIso(String(e.texte ?? '')) }))
    .map((x) => ({ ...x, n: q.filter((w) => compact(x.texte).includes(w)).length }))
    .filter((x) => x.n > 0 && x.texte.trim())
    .sort((u, v) => v.n - u.n)
    .filter((x) => {
      const k = `${x.e.dossier_id}|${norm(x.texte)}`;
      return !seen.has(k) && seen.add(k);
    })
    .slice(0, MAX_HITS)
    .map(({ e, texte }) => ({
      dossier_id: e.dossier_id,
      title: e.dossier_title || 'Dossier',
      extrait: texte.length > 180 ? `${texte.slice(0, 179).trimEnd()}…` : texte,
      source: e.piece ? `${e.piece}${e.page ? ` p.${e.page}` : ''}` : null,
      to: `/compte/dossier/${e.dossier_id}`,
    }));
}

/** Actions de niveau 3 : jamais exécutées par l'assistant. */
// « Envoie-moi le point » s'adresse au titulaire lui-même : ce n'est pas une transmission à un tiers.
const FORBIDDEN = /^(?!(?:envoie|envoyez|transmets|transmettez)[- ]moi\b)(envoie|envoyer|envoi|expedie|transmets?|supprime|supprimer|efface|effacer|detruis|paie|payer|regle la|regle le|effectue (un|le) (paiement|virement)|signe|signer|resilie|change (le|mon) mot de passe|donne (l')?acces|partage avec)\b/;
const POLITE = /^(peux-tu|pourrais-tu|tu peux|merci de|veuillez|stp|s'il te plait|s'il vous plait|maintenant|ensuite|alors)\s+/;
/** Un ordre sensible se reconnaît en TÊTE de proposition (« Supprime… »), pas à un mot croisé dans un nom de pièce (« devis signé.pdf »). */
function forbidden(t: string): boolean {
  return t.split(/[.;:!?]|,| et | puis /).some((c) => {
    let x = c.trim();
    while (POLITE.test(x)) x = x.replace(POLITE, '');
    return FORBIDDEN.test(x);
  });
}

const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
// Mêmes mois, avec ou sans accent, pour un texte non normalisé.
const MOIS_ACCENTS = 'janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre';

/** Objet d'un rappel : la demande sans la formule d'appel ni la date (« le 15/12/2026 de vérifier X » → « Vérifier X »). */
// Seule la PREMIÈRE date est retirée — celle que parseDate retient ; « 2 factures » n'est pas une date (mois nommés seulement).
export function rappelTitle(arg: string): string {
  const t = arg
    .trim()
    .replace(/^.*?rappel\w*\s*(-moi)?\s*/i, '')
    .replace(new RegExp(`\\b(le |au |pour le )?(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[\\/.-]\\d{1,2}(?:[\\/.-]\\d{2,4})?|\\d{1,2}(?:er)? (?:${MOIS_ACCENTS})(?: \\d{4})?)(?![\\wéû])`, 'i'), '')
    .replace(/^[\s:,—-]*(de |d['’])?/i, '')
    .trim()
    .slice(0, 120);
  return t ? t[0].toUpperCase() + t.slice(1) : 'Rappel';
}

/**
 * Date d'une demande : « 15/12/2026 », « 15/12 », « 2026-12-15 » ou « 15 décembre [2026] ». Null si absente ou impossible.
 * Plusieurs dates : la PREMIÈRE écrite est retenue, quel que soit son format (« Crée un rappel le 05/01/2027 :
 * préparer l'audience du 12 janvier 2027 » → 05/01/2027). Sans année : la prochaine occurrence (jamais une date passée).
 */
export function parseDate(text: string, today: string): string | null {
  const t = norm(text);
  const iso = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const num = t.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
  const mot = t.match(new RegExp(`\\b(\\d{1,2})(?:er)? (${MOIS.join('|')})(?: (\\d{4}))?\\b`));
  // Ordre du tableau = priorité à position égale (la date ISO contient une suite « 12-15 » lisible comme date numérique).
  const candidats: { at: number; y: string | undefined; m: string; d: string }[] = [
    ...(iso ? [{ at: iso.index!, y: iso[1], m: iso[2], d: iso[3] }] : []),
    ...(mot ? [{ at: mot.index!, y: mot[3], m: String(MOIS.indexOf(mot[2]) + 1), d: mot[1] }] : []),
    ...(num ? [{ at: num.index!, y: num[3] ? (num[3].length === 2 ? `20${num[3]}` : num[3]) : undefined, m: num[2], d: num[1] }] : []),
  ];
  const premier = candidats.sort((a, b) => a.at - b.at)[0];
  if (!premier) return null;
  // Date réelle uniquement : « 31/02 » est refusé au lieu de glisser au mois suivant.
  const reelle = (y: string): string | null => {
    const out = `${y}-${premier.m.padStart(2, '0')}-${premier.d.padStart(2, '0')}`;
    const date = new Date(`${out}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === out ? out : null;
  };
  if (premier.y) return reelle(premier.y);
  const cetteAnnee = reelle(today.slice(0, 4));
  return cetteAnnee && cetteAnnee < today ? reelle(String(Number(today.slice(0, 4)) + 1)) : cetteAnnee;
}

// Heure écrite dans une phrase. Lue sur le texte AVEC ses accents : « dès 9 h » est une heure, « des 15 heures de
// formation » n'en est pas une (les deux se confondaient une fois les accents retirés).
const HEURE = /(?:^|[^\p{L}\d])(?:à|a|vers|dès)\s+(\d{1,2})\s*(?:heures?|h|:)(?:\s*\d{2})?(?![\p{L}\d])/u;
const heureEcrite = (text: string): number | null => {
  const m = text.toLowerCase().normalize('NFC').match(HEURE);
  return m ? Number(m[1]) : null;
};

/** Heure demandée dans une phrase (« à 18 h », « à 7h30 », « vers 9 heures », « à midi ») : 0 à 23, ou null. Les minutes ne sont pas retenues. */
export function parseHeure(text: string): number | null {
  const t = norm(text);
  if (/\ba midi\b/.test(t)) return 12;
  if (/\ba minuit\b/.test(t)) return 0;
  const h = heureEcrite(text);
  return h !== null && h >= 0 && h <= 23 ? h : null;
}

/** Une heure est écrite mais n'existe pas (« à 25 h ») : à redemander plutôt qu'à remplacer en silence. */
export function heureHorsBornes(text: string): boolean {
  const h = heureEcrite(text);
  return h !== null && h > 23;
}

/** Langage naturel → workflow structuré (déclencheur, conditions, actions, limites). Null si incompréhensible. */
export function toWorkflow(text: string): Workflow | null {
  const t = norm(text);
  const h = parseHeure(text) ?? 8;
  const days = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  const day = days.find((d) => new RegExp(`\\b(tous les |chaque )?${d}s?\\b`).test(t));
  let declencheur = '';
  let frequence = '';
  if (day) [declencheur, frequence] = [`chaque ${day} à ${h} h (heure de Paris)`, 'hebdomadaire'];
  else if (/\b(chaque jour|tous les jours|quotidien)/.test(t)) [declencheur, frequence] = [`chaque jour à ${h} h (heure de Paris)`, 'quotidienne'];
  else if (/\b(chaque mois|tous les mois|mensuel)/.test(t)) [declencheur, frequence] = [`le 1er de chaque mois à ${h} h (heure de Paris)`, 'mensuelle'];
  else if (/\b(chaque|a chaque|des qu'?|quand|lorsqu'?)\b.*\b(facture|piece|document|courrier|e-?mail|contrat)/.test(t)) [declencheur, frequence] = [`à chaque ${t.match(/\b(facture|piece|document|courrier|e-?mail|contrat)/)![1].replace('piece', 'pièce')} reçu(e)`, 'à l’événement'];
  else if (/\bavant\b.*\b(renouvellement|echeance|expiration|fin)s?\b/.test(t)) [declencheur, frequence] = [`30, 7 et 1 jour(s) avant la date concernée${parseHeure(text) === null ? '' : `, vérifié chaque jour à ${h} h (heure de Paris)`}`, 'à l’approche d’une date'];
  else if (/\bautomatise|suivi\b/.test(t)) [declencheur, frequence] = [`chaque lundi à ${h} h (heure de Paris)`, 'hebdomadaire'];
  if (!declencheur) return null;
  const actions: string[] = [];
  if (/\b(bilan|recapitulatif|resume|synthese|point|suivi)\b/.test(t)) actions.push('préparer le bilan de vos dossiers');
  if (/\banalyse\b/.test(t)) actions.push('analyser la pièce reçue');
  if (/\b(rappel\w*|previens|alerte|notifie)\b/.test(t)) actions.push('vous prévenir');
  if (/\brelance\b/.test(t)) actions.push('préparer un projet de relance (brouillon, jamais envoyé)');
  if (!actions.length) return null;
  const conditions = /\bfacture\b/.test(t) && /\becheance\b/.test(t) ? ['la pièce est une facture avec une échéance lisible'] : [];
  return { declencheur, conditions, actions, frequence, fuseau: 'Europe/Paris', budget: 'au plus 1 exécution par déclenchement, dans la limite de votre offre', arret: 'suspension ou annulation à tout moment' };
}

export interface Plan {
  calls: { tool: ToolName; arg: string }[];
  ask?: string;
  refuse?: string;
}
/** Port de planification : la règle déterministe ci-dessous, ou un modèle branché côté serveur. */
export type Planner = (message: string, ctx: Context) => Plan;

/** Planificateur déterministe : la DEMANDE seule choisit les outils (jamais le contenu des pièces). */
export const planDeterministic: Planner = (message) => {
  const t = norm(message);
  if (forbidden(t))
    return { calls: [], refuse: 'Je ne réalise pas cette action à votre place : les envois, suppressions, paiements, signatures et changements d’accès restent entre vos mains. Je peux en revanche préparer un brouillon ou vous indiquer la marche à suivre.' };
  const calls: Plan['calls'] = [];
  const add = (tool: ToolName) => !calls.some((c) => c.tool === tool) && calls.push({ tool, arg: message });
  // Max : mémoire, présentation et automatisations existantes passent avant la création d'une automatisation
  // (« mes automatisations » contient « automatis… »).
  if (/^(max[\s,:]+)?(s'il te plait[\s,]+)?(retiens|souviens-toi|memorise|n'oublie pas|garde en memoire)\b/.test(t)) add('retenir');
  else if (/\b(qui es-tu|qui etes-vous|tu es qui|c'est quoi max|qui est max|quel modele|es-tu un humain|es-tu une ia|presente-toi)\b/.test(t)) add('presentation');
  else if (/\b(mets? en pause|suspend\w*|desactive\w*|arrete\w*|stoppe\w*)\b/.test(t) && /\b(automatis\w*|bilan|alerte)\b/.test(t)) add('pause_automatisation');
  else if (/\b(mes|quelles?|liste\w*|voir|consulte\w*|montre\w*)\b.{0,20}\bautomatisations?\b/.test(t) && !/\b(tous les|chaque|cree\w*|programme\w*)\b/.test(t)) add('consulter_automatisations');
  if (calls.length) return { calls };
  if (/\b(automatise\w*|tous les|chaque (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|jour|mois|semaine|facture)|a chaque|previens-moi avant)\b/.test(t)) add('automatiser');
  else if (/\brappel\w*-?\s?moi\b|\b(cree|ajoute|programme)\b.*\brappel\b/.test(t)) add('creer_rappel');
  if (!calls.length && estDemandeArtefact(t)) add('creer_document');
  if (!calls.length) {
    if (/\b(classe\w*|range\w*|reclasse\w*|categoris\w*)\b/.test(t) && /\b(pieces?|documents?|fichiers?)\b/.test(t)) add('classer_pieces');
    else if (/\btaches?\b/.test(t) && /\b(cree\w*|ajoute\w*|note\w*|nouvelle|programme\w*)\b/.test(t)) add('creer_tache');
    else if (/\b(echeances?|date limite)\b/.test(t) && /\b(ajoute\w*|cree\w*|propose\w*|actualise\w*|decale\w*|reporte\w*|modifie\w*|change\w*|mets? a jour|deplace\w*)\b/.test(t)) add('proposer_echeance');
  }
  // « … dans tous mes dossiers » : recherche sur l'ensemble des dossiers du titulaire, et rien d'autre.
  if (!calls.length &&/\b(dans|sur|parmi) (tous |toutes |l'ensemble de )?(mes|nos|les) (autres )?dossiers\b|\btous (mes|les) dossiers\b/.test(t) && /\b(cherche\w*|recherche\w*|trouve\w*|retrouve\w*|ou (est|figure|apparait)|qui est|que dit|mentionne\w*|montant\w*|combien)\b/.test(t)) add('chercher_dans_mes_dossiers');
  // Rapport sur tous les dossiers : « bilan de mes dossiers », « ce qui est urgent dans mes dossiers ».
  if (!calls.length && /\b(rapport|bilan|point|synthese|resume\w*|urgen\w*|priorit\w*|etat)\b/.test(t) && /\b(mes|tous mes|tous les|l'ensemble de mes|nos) dossiers\b/.test(t)) add('rapport_dossiers');
  if (!calls.length) {
    if (/\b(compare\w*|difference\w*|ecarts?|contradiction\w*)\b/.test(t)) add('comparer');
    if (/\b(relance\w*|courrier\w*|mise en demeure|lettre)\b/.test(t) && /\b(prepare\w*|redige\w*|ecris|brouillon|projet)\b/.test(t)) add(/\brelance\w*\b/.test(t) ? 'preparer_relance' : 'preparer_courrier');
    if (/\b(telecharg\w*|genere\w*|exporte\w*|pdf|word|excel|zip|donne-moi le|envoie-moi le)\b/.test(t) || (/\b(document|rapport)\b/.test(t) && /\b(prepare|cree|fais)\b/.test(t))) add('generer_document');
    if (/\b(resume\w*|synthe\w*|de quoi s'agit|en bref|situation|explique)\b/.test(t) && !calls.some((c) => c.tool === 'generer_document')) add('resumer');
    if (/\b(prochaine\w*|demarche\w*|que dois-je|quoi faire|a faire|priorit\w*|etapes?|action\w*)\b/.test(t)) add('prochaines_demarches');
    if (/\b(echeance\w*|delais?|dates? (limite|importante)|calendrier|quand)\b/.test(t) && !calls.some((c) => c.tool === 'generer_document')) add('echeances');
    if (/\b(ou en est|avancement|etat|termine\w*|en cours)\b/.test(t)) add('etat');
    // « Dis-moi ce qui est urgent » : les priorités du dossier et ses échéances.
    if (!calls.length && /\burgen\w*\b/.test(t)) {
      add('prochaines_demarches');
      add('echeances');
    }
    if (!calls.length && /\b(cherche\w*|recherche\w*|trouve\w*|retrouve\w*|montant\w*|combien|qui est|que dit|mentionne\w*|manqu\w*)\b/.test(t)) add('rechercher');
  }
  if (!calls.length) return words(message).length >= 2 ? { calls: [{ tool: 'rechercher', arg: message }] } : { calls: [], ask: 'Que puis-je faire pour ce dossier ? Par exemple : le résumer, préparer vos prochaines démarches, comparer deux pièces ou retrouver une information.' };
  return { calls: calls.slice(0, MAX_ACTIONS) };
};

/** Exécute une demande : plan → outils (droits revérifiés à chaque appel) → réponse sourcée. */
export function runAssistant(message: string, ctx: Context, planner: Planner = planDeterministic): Reply {
  const empty: Reply = { text: '', steps: [], sources: [], files: [], confirm: [] };
  const msg = message.trim().slice(0, MAX_MESSAGE);
  if (!msg) return { ...empty, ask: 'Que puis-je faire pour ce dossier ?', text: 'Que puis-je faire pour ce dossier ?' };
  if (!ctx.rights.owner) return { ...empty, refused: true, text: 'Ce dossier est introuvable.' };
  if (!ctx.rights.assistant) return { ...empty, refused: true, text: 'L’assistant n’est pas inclus dans votre offre actuelle.' };
  const plan = planner(msg, ctx);
  if (plan.refuse) return { ...empty, refused: true, text: plan.refuse };
  if (plan.ask) return { ...empty, ask: plan.ask, text: plan.ask };
  const names = new Map(ctx.pieces.map((p) => [p.id, p.file_name]));
  const out: Reply = { ...empty };
  const parts: string[] = [];
  for (const call of plan.calls.slice(0, MAX_ACTIONS)) {
    const tool = TOOLS.find((t) => t.name === call.tool);
    // Registre fermé : un nom inconnu (planificateur défaillant) n'exécute rien.
    if (!tool || tool.level === 3) continue;
    if (!tool.allowed(ctx.rights)) {
      out.steps.push({ tool: tool.name, label: tool.label, ok: false });
      parts.push(tool.name === 'automatiser' ? 'Les automatisations récurrentes ne sont pas incluses dans votre offre actuelle.' : 'Cette action n’est pas disponible avec vos droits actuels.');
      continue;
    }
    const r = tool.run(ctx, call.arg, names);
    out.steps.push({ tool: tool.name, label: tool.label, ok: !r.ask });
    if (r.ask) {
      out.ask = r.ask;
      parts.push(r.ask);
      continue;
    }
    parts.push(r.text);
    out.sources.push(...(r.sources ?? []));
    out.files.push(...(r.files ?? []));
    out.confirm.push(...(r.confirm ?? []));
    if (r.hits?.length) out.hits = [...(out.hits ?? []), ...r.hits].slice(0, MAX_HITS);
  }
  const seen = new Set<string>();
  out.sources = out.sources.filter((s) => !seen.has(s.label) && seen.add(s.label)).slice(0, 8);
  out.files = out.files.filter((f, i, l) => l.findIndex((x) => x.key === f.key) === i);
  out.text = parts.filter(Boolean).join('\n\n');
  return out;
}

/** Description des outils pour un modèle (tool-use) : mêmes outils, même registre fermé. */
const TOOL_HELP: Record<ToolName, string> = {
  resumer: 'Résumé du dossier et faits établis par les pièces, avec leurs sources.',
  prochaines_demarches: 'Les priorités du dossier, dans l’ordre, avec l’action concrète attendue.',
  echeances: 'Échéances à venir et dates passées, à la date de référence du dossier.',
  rechercher: 'Recherche d’une information (nom, montant, date, mot) dans l’analyse et les pièces lues du dossier, et dans la base ClairDossier. requete = ce qu’il faut retrouver.',
  comparer: 'Compare deux pièces nommées dans requete, ou liste les écarts relevés entre pièces.',
  preparer_relance: 'Brouillon de relance ou de courrier. Jamais envoyé.',
  generer_document: 'Met à disposition un ou plusieurs des six documents du dossier. requete = le(s) document(s) voulu(s).',
  creer_rappel: 'Prépare un rappel (à confirmer par le client). requete = la date et l’objet.',
  automatiser: 'Prépare une automatisation récurrente (à confirmer par le client). requete = la demande en langage naturel.',
  etat: 'État du traitement du dossier.',
  chercher_dans_mes_dossiers: 'Recherche d’un mot, d’un nom, d’une référence ou d’un montant dans tous les dossiers du titulaire. requete = ce qu’il faut retrouver.',
  presentation: 'Qui est Max, ce qu’il fait et ne fait pas.',
  rapport_dossiers: 'Rapport sur tous les dossiers du titulaire : échéances dépassées, échéances dans les 7 jours, prochaine échéance de chaque dossier. requete = la demande (mentionner « urgent » pour ne garder que l’urgent).',
  classer_pieces: 'Propose une catégorie pour les pièces non classées, d’après leur nom (appliqué sans confirmation jusqu’à 5 pièces, à confirmer au-delà).',
  preparer_courrier: 'Brouillon de courrier (hors relance) : destinataire, objet, rappel des faits sourcés. Jamais envoyé.',
  creer_tache: 'Prépare une tâche à faire (à confirmer par le client). requete = la date et l’objet.',
  proposer_echeance: 'Prépare l’ajout ou le déplacement d’une échéance du dossier (à confirmer par le client). requete = la date et l’objet.',
  consulter_automatisations: 'Liste les automatisations du titulaire et leur état.',
  pause_automatisation: 'Prépare la mise en pause d’une automatisation (à confirmer par le client). requete = laquelle.',
  creer_document: 'Prépare un document de travail enregistré dans le dossier après confirmation (courrier, rapport, tableau XLSX/CSV, chronologie, calendrier ICS, formulaire simple). requete = le type et l’objet en langage naturel, OU un objet JSON {"type":"courrier|rapport|tableau|chronologie|calendrier|formulaire","titre":"…","sections":[{"titre":"…","texte":["…"],"puces":["…"]}],"tableaux":[{"titre":"…","colonnes":["…"],"lignes":[["…"]]}],"evenements":[{"date":"AAAA-MM-JJ","heure":null,"titre":"…","detail":"…"}],"champs":[{"libelle":"…","valeur":"…"}]} — uniquement des faits du dossier, jamais de code.',
  retenir: 'Prépare l’enregistrement d’une préférence, d’une habitude ou d’une correction que le client demande explicitement de retenir (à confirmer).',
};
export interface ToolSpec {
  name: ToolName;
  description: string;
  strict: true;
  input_schema: { type: 'object'; properties: { requete: { type: 'string'; description: string } }; required: ['requete']; additionalProperties: false };
}
/**
 * La recherche sur tous les dossiers n'est décrite au modèle que si l'hôte a chargé ces dossiers (ctx.portfolio).
 * `only` : sous-ensemble d'outils d'une compétence de Max (ordre du registre conservé : préfixe stable pour le cache).
 */
export function toolSpecs(ctx?: Pick<Context, 'portfolio'>, only?: readonly ToolName[]): ToolSpec[] {
  return TOOLS.filter((t) => (t.name !== 'chercher_dans_mes_dossiers' || Boolean(ctx?.portfolio)) && (!only || only.includes(t.name))).map((t) => ({ name: t.name, description: TOOL_HELP[t.name], strict: true, input_schema: { type: 'object', properties: { requete: { type: 'string', description: 'Demande du client, reformulée si utile.' } }, required: ['requete'], additionalProperties: false } }));
}

/**
 * Exécution d'UN outil demandé par un planificateur (règles ou modèle) : registre
 * fermé, droits revérifiés, aucun outil de niveau 3. Le serveur exécute ; le
 * modèle ne fait que proposer. Rend null pour un nom inconnu.
 */
export function executeTool(ctx: Context, name: string, arg: string, only?: readonly ToolName[]): { step: Step; result: ToolResult | null } | null {
  const tool = TOOLS.find((t) => t.name === name);
  // Hors du sous-ensemble de la compétence choisie : traité comme un outil inconnu.
  if (!tool || tool.level === 3 || (only && !only.includes(tool.name))) return null;
  if (!ctx.rights.owner || !ctx.rights.assistant || !tool.allowed(ctx.rights)) return { step: { tool: tool.name, label: tool.label, ok: false }, result: null };
  // Entrée validée : chaîne, caractères de contrôle retirés, longueur bornée.
  const input = (typeof arg === 'string' ? arg : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').slice(0, MAX_MESSAGE);
  const r = tool.run(ctx, input, new Map(ctx.pieces.map((p) => [p.id, p.file_name])));
  return { step: { tool: tool.name, label: tool.label, ok: !r.ask }, result: r };
}

/** Une demande d'acte sensible (envoi, suppression, paiement, signature, accès) : refusée avant tout appel au modèle. */
export function isForbiddenRequest(message: string): boolean {
  return forbidden(norm(message));
}

/** Suggestions contextualisées (jamais de nom d'outil, de modèle ou d'agent). */
export function suggestions(ctx: Context): string[] {
  if (!ctx.analysis) return ['Où en est mon dossier ?'];
  // Max : suggestions courtes, seulement quand le dossier s'y prête ; 4 au plus.
  const a = ctx.analysis;
  const contrats = ctx.pieces.filter((p) => (p.category || classerNom(p.file_name)) === 'contrats').length;
  const aClasser = ctx.pieces.some((p) => !p.category && classerNom(p.file_name) !== 'autres');
  return [
    'Dis-moi ce qui est urgent',
    ...(a.reminder_drafts.length ? ['Prépare mes relances'] : []),
    ...(a.missing_items.length ? ['Que manque-t-il ?'] : []),
    ...(contrats >= 2 ? ['Compare ces deux contrats'] : []),
    ...(aClasser && ctx.pieces.some((p) => p.category !== undefined) ? ['Classe les nouveaux documents'] : []),
    ...(ctx.rights.automations ? ['Prépare un bilan chaque vendredi'] : []),
  ].slice(0, 4);
}
