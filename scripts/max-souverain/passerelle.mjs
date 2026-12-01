#!/usr/bin/env node
/**
 * Passerelle souveraine de Max (Node 24, aucune dépendance).
 *
 * Contrat d'inférence commun (docs/max/PASSERELLE.md) :
 *   POST /v1/chat/completions  (format OpenAI, identifiants LOGIQUES max-minimal|max-normal|max-ultra|max-extra)
 *   POST /v1/embeddings        (501 : non fourni)
 *   POST /v1/ocr               (corps = octets d'un PDF numérisé ou d'une photo, Content-Type du fichier → {pages: [texte]} ;
 *                               Tesseract + pdftoppm sur le serveur ; 501 s'ils sont absents ; même file que les générations ;
 *                               refus définitifs : 413 trop lourd, 415 type, 422 trop long à lire ; client parti : calcul tué)
 *   GET  /sante                (sans authentification : {ok, modeles, file, version} seulement)
 *   GET  /metriques            (authentifiée : métriques agrégées, version du registre, état des amonts)
 *   tout le reste              404
 * Authentification « Authorization: Bearer <MAX_INFERENCE_TOKEN> », comparée en temps constant.
 * En-tête Host exigé : 127.0.0.1:PORT, localhost:PORT ou l'hôte du tunnel (MAX_HOTE_TUNNEL) — sinon 421 (DNS rebinding).
 * Amonts (registre, champ « type ») : « mlx » (défaut, mlx_lm.server du Mac), « llama-server » (llama.cpp) ou « vllm »
 * — nom de modèle envoyé (« nom_amont »), response_format relayé (llama-server et vLLM l'imposent), clé d'amont
 * facultative lue dans la variable nommée par « cle_env » (en-tête Authorization, jamais journalisée).
 * Relais vers des serveurs LOCAUX (127.0.0.1) avec bascule A → B → C, TOUJOURS en diffusion côté amont
 * (une réponse non diffusée est agrégée ici) : un client parti coupe la connexion, mlx s'arrête au jeton suivant, et la
 * place dans la file n'est rendue qu'une fois la connexion amont FERMÉE (jamais deux générations simultanées).
 * Journal : durée, jetons, modèle, plan, statut. JAMAIS de contenu, de jeton ni d'adresse.
 */
import http from 'node:http';
import { execFile } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VERSION = 'passerelle-max/1.0.0';
const ICI = dirname(fileURLToPath(import.meta.url));
const MO = 1024 * 1024;
const MINUTE = 60_000;
const IDS = ['max-minimal', 'max-normal', 'max-ultra', 'max-extra'];
const TYPES_AMONT = ['mlx', 'llama-server', 'vllm'];
const CHAMPS = new Set(['model', 'messages', 'max_tokens', 'max_completion_tokens', 'temperature', 'top_p', 'stream', 'stream_options', 'response_format', 'stop', 'tools', 'tool_choice', 'seed']);
const ROLES = new Set(['system', 'user', 'assistant', 'tool']);
const CHAMPS_MESSAGE = new Set(['role', 'content', 'name', 'tool_calls', 'tool_call_id']);
const CONSIGNE_JSON = 'Réponds uniquement par un objet JSON valide, sans texte autour.';
const SYSTEME_DEFAUT = "Tu es Max, l'assistant de ClairDossier. Réponds en français, sans rien inventer.";

export const DEFAUTS = Object.freeze({
  hote: '127.0.0.1',
  port: 8787,
  concurrence: 1, // générations simultanées vers l'amont
  fileMax: 8, // demandes en attente au-delà → 429
  attenteMaxMs: 90_000, // attente en file au-delà → 503
  delaiAmontMs: 180_000, // par tentative : en-têtes (diffusion) ou réponse complète → bascule
  delaiRequeteMs: 600_000, // plafond total d'une demande
  delaiTunnelMs: 115_000, // plafond total via tunnel Cloudflare (délai de lecture du proxy : 125 s)
  diffusion: 'tunnel', // diffusion groupée : 'tunnel' (si en-tête cf-*), 'toujours', 'jamais'
  corpsMax: 2 * MO,
  messagesMax: 200,
  caracteresMax: 400_000, // par message
  outilsMax: 64,
  debitParMinute: 30, // demandes acceptées par jeton et par minute
  echecsAuthParMinute: 20, // au-delà, 429 au lieu de 401
  sondeMs: 10_000, // sonde /health des amonts (0 = désactivée)
  hoteTunnel: null, // hôte public du tunnel (ex. abc.trycloudflare.com), seul hôte accepté en plus de la boucle locale
  ocrCorpsMax: 30 * MO, // pièce envoyée à la lecture des caractères (limite du moteur documentaire)
  // Lecture des caractères d'une pièce, conversion PDF comprise : SOUS le délai du client (ai-worker : 60 s), pour que
  // la passerelle réponde (422) avant que le client n'abandonne. Client parti : calcul tué (signal), place rendue.
  ocrDelaiMs: 55_000,
  // Pages d'un PDF numérisé lues au plus. Le client (ocr.ts, OCR_PAGES_MAX) refuse lui-même une pièce plus longue et
  // vérifie que toutes les pages ont été lues : jamais de lecture partielle présentée comme complète.
  ocrPagesMax: 15,
  // Côté long de chaque page convertie, en pixels (≈ 200 ppp pour une A4) : une page au format démesuré est réduite
  // au lieu de produire une image de plusieurs Go en mémoire et dans /tmp.
  ocrPixelsMax: 2400,
  ocrLangues: 'fra+eng',
});

// ---------- lecture des caractères (OCR) ----------

/** Types acceptés par POST /v1/ocr (Content-Type du fichier) : PDF numérisé ou photo. */
export const TYPES_OCR = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/tiff', 'image/gif']);

function executer(commande, args, options) {
  return new Promise((ok, ko) => {
    execFile(commande, args, { maxBuffer: 16 * MO, ...options }, (e, stdout) => (e ? ko(e) : ok(String(stdout))));
  });
}

/**
 * Lecture des caractères par Tesseract (paquets tesseract-ocr, tesseract-ocr-fra, poppler-utils) : PDF converti page par
 * page (pdftoppm, `pagesMax` premières pages, côté long borné à `pixelsMax`), puis texte de chaque image. Fichiers dans un dossier temporaire privé,
 * TOUJOURS effacé. Commande absente : erreur de code ENOENT (→ 501). `exec` injectable pour les tests.
 */
export function creerOcrTesseract({ langues = DEFAUTS.ocrLangues, pixelsMax = DEFAUTS.ocrPixelsMax, pagesMax = DEFAUTS.ocrPagesMax, exec = executer } = {}) {
  return async (octets, type, delaiMs, signal) => {
    const fin = Date.now() + delaiMs;
    const restant = () => {
      const r = fin - Date.now();
      if (r < 500) throw Object.assign(new Error('délai'), { code: 'DELAI' });
      return r;
    };
    const dossier = await mkdtemp(join(tmpdir(), 'max-ocr-'));
    try {
      let images;
      if (type === 'application/pdf') {
        await writeFile(join(dossier, 'piece.pdf'), octets, { mode: 0o600 });
        await exec('pdftoppm', ['-scale-to', String(pixelsMax), '-l', String(pagesMax), '-png', join(dossier, 'piece.pdf'), join(dossier, 'p')], { timeout: restant(), signal });
        const num = (f) => Number(/^p-(\d+)\.png$/.exec(f)?.[1]);
        images = (await readdir(dossier)).filter((f) => num(f) > 0).sort((a, b) => num(a) - num(b)).map((f) => join(dossier, f));
      } else {
        images = [join(dossier, 'image')];
        await writeFile(images[0], octets, { mode: 0o600 });
      }
      const pages = [];
      for (const image of images) pages.push((await exec('tesseract', [image, 'stdout', '-l', langues], { timeout: restant(), signal })).trim());
      return pages;
    } finally {
      await rm(dossier, { recursive: true, force: true });
    }
  };
}

// ---------- configuration ----------

export function lireJeton(env = process.env) {
  let jeton = env.MAX_INFERENCE_TOKEN;
  if (!jeton) {
    const fichier = env.MAX_JETON_FICHIER || join(homedir(), 'clairdossier-max', 'jeton');
    const st = statSync(fichier);
    if ((st.mode & 0o077) !== 0) throw new Error(`le fichier de jeton doit être en 0600 (${fichier})`);
    jeton = readFileSync(fichier, 'utf8');
  }
  jeton = jeton.trim();
  if (jeton.length < 32) throw new Error('jeton trop court (32 caractères minimum)');
  return jeton;
}

export function validerRegistre(r) {
  if (!r || typeof r !== 'object' || !r.amonts || !r.efforts) throw new Error('registre : amonts et efforts requis');
  for (const [plan, a] of Object.entries(r.amonts)) {
    if (!['A', 'B', 'C'].includes(plan)) throw new Error(`registre : plan inconnu ${plan}`);
    const u = new URL(a.url);
    if (u.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(u.hostname)) throw new Error(`registre : amont ${plan} hors de la machine locale`);
    if (!a.modele || !(a.contexte_max > 0)) throw new Error(`registre : amont ${plan} incomplet`);
    if (!TYPES_AMONT.includes(a.type ?? 'mlx')) throw new Error(`registre : type d'amont inconnu pour ${plan} (${TYPES_AMONT.join(', ')})`);
    if (a.type === 'vllm' && typeof a.nom_amont !== 'string') throw new Error(`registre : amont ${plan} (vllm) sans nom_amont`);
    if (a.nom_amont !== undefined && !/^[\w.:/-]{1,128}$/.test(a.nom_amont)) throw new Error(`registre : nom_amont invalide pour ${plan}`);
    if (a.cle_env !== undefined && !/^[A-Z][A-Z0-9_]{0,63}$/.test(a.cle_env)) throw new Error(`registre : cle_env invalide pour ${plan}`);
  }
  for (const id of IDS) {
    const e = r.efforts[id];
    if (!e || !Array.isArray(e.plans) || !e.plans.length || !(e.max_tokens > 0)) throw new Error(`registre : effort ${id} incomplet`);
    for (const p of e.plans) if (!r.amonts[p]) throw new Error(`registre : ${id} vise un amont absent (${p})`);
  }
  if (Object.keys(r.efforts).some((id) => !IDS.includes(id))) throw new Error('registre : identifiant logique inconnu');
  return r;
}

export function chargerRegistre(chemin = process.env.MAX_REGISTRE || join(ICI, 'registre.json')) {
  return validerRegistre(JSON.parse(readFileSync(chemin, 'utf8')));
}

// ---------- validation de la demande ----------

const refus = (message) => ({ erreur: message });
const estNombre = (v) => typeof v === 'number' && Number.isFinite(v);

function validerMessage(m, opts) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return refus('message invalide');
  for (const k of Object.keys(m)) if (!CHAMPS_MESSAGE.has(k)) return refus(`champ de message refusé : ${k}`);
  if (!ROLES.has(m.role)) return refus('rôle de message invalide');
  let contenu = m.content;
  if (Array.isArray(contenu)) {
    if (!contenu.every((p) => p && p.type === 'text' && typeof p.text === 'string')) return refus('seul le texte est accepté dans les messages');
    contenu = contenu.map((p) => p.text).join('\n');
  }
  if (contenu === null || contenu === undefined) {
    if (!(m.role === 'assistant' && Array.isArray(m.tool_calls))) return refus('contenu de message manquant');
    contenu = '';
  }
  if (typeof contenu !== 'string') return refus('contenu de message invalide');
  if (contenu.length > opts.caracteresMax) return refus('message trop long');
  const propre = { role: m.role, content: contenu };
  if (typeof m.name === 'string') propre.name = m.name.slice(0, 64);
  if (m.role === 'tool') {
    if (typeof m.tool_call_id !== 'string') return refus('tool_call_id requis');
    propre.tool_call_id = m.tool_call_id;
  }
  if (m.tool_calls !== undefined) {
    const ok = m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length <= 16
      && m.tool_calls.every((t) => t && typeof t.id === 'string' && t.type === 'function' && typeof t.function?.name === 'string' && typeof t.function?.arguments === 'string');
    if (!ok) return refus('tool_calls invalide');
    propre.tool_calls = m.tool_calls.map((t) => ({ id: t.id, type: 'function', function: { name: t.function.name, arguments: t.function.arguments } }));
  }
  return { message: propre };
}

/** Valide un corps de demande et le réduit aux seuls champs autorisés. */
export function validerDemande(corps, registre, opts = DEFAUTS) {
  if (!corps || typeof corps !== 'object' || Array.isArray(corps)) return refus('corps JSON objet attendu');
  for (const k of Object.keys(corps)) if (!CHAMPS.has(k)) return refus(`paramètre refusé : ${k}`);
  const effort = registre.efforts[corps.model];
  if (typeof corps.model !== 'string' || !effort) return refus(`modèle inconnu (attendus : ${IDS.join(', ')})`);
  if (!Array.isArray(corps.messages) || !corps.messages.length || corps.messages.length > opts.messagesMax) return refus('messages invalides');
  const messages = [];
  let caracteres = 0;
  for (const m of corps.messages) {
    const v = validerMessage(m, opts);
    if (v.erreur) return v;
    messages.push(v.message);
    caracteres += v.message.content.length;
  }
  const demande = corps.max_completion_tokens ?? corps.max_tokens;
  if (demande !== undefined && !(Number.isInteger(demande) && demande >= 1)) return refus('max_tokens invalide');
  const maxTokens = Math.min(demande ?? effort.max_tokens, effort.max_tokens);
  if (corps.temperature !== undefined && !(estNombre(corps.temperature) && corps.temperature >= 0 && corps.temperature <= 2)) return refus('temperature invalide');
  if (corps.top_p !== undefined && !(estNombre(corps.top_p) && corps.top_p > 0 && corps.top_p <= 1)) return refus('top_p invalide');
  if (corps.stream !== undefined && typeof corps.stream !== 'boolean') return refus('stream invalide');
  if (corps.seed !== undefined && !Number.isInteger(corps.seed)) return refus('seed invalide');
  const so = corps.stream_options;
  if (so !== undefined && (typeof so !== 'object' || so === null || Object.keys(so).some((k) => k !== 'include_usage'))) return refus('stream_options invalide');
  const rf = corps.response_format;
  if (rf !== undefined && !(rf && ['text', 'json_object'].includes(rf.type) && Object.keys(rf).length === 1)) return refus('response_format invalide (text ou json_object)');
  let stop = corps.stop;
  if (typeof stop === 'string') stop = [stop];
  if (stop !== undefined && stop !== null && !(Array.isArray(stop) && stop.length <= 4 && stop.every((s) => typeof s === 'string' && s.length <= 64))) return refus('stop invalide');
  const tc = corps.tool_choice;
  if (tc !== undefined && !['auto', 'none'].includes(tc)) return refus('tool_choice : auto ou none');
  let outils = corps.tools;
  if (outils !== undefined) {
    const ok = Array.isArray(outils) && outils.length <= opts.outilsMax && outils.every((t) => t && t.type === 'function' && typeof t.function?.name === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(t.function.name));
    if (!ok) return refus('tools invalide');
    outils = tc === 'none' || !outils.length ? undefined : outils.map((t) => ({ type: 'function', function: { name: t.function.name, description: String(t.function.description ?? '').slice(0, 2000), parameters: t.function.parameters ?? { type: 'object', properties: {} } } }));
  }
  // Sans message système, le gabarit Ministral injecte le sien (≈ 500 jetons, « Le Chat ») : on pose une identité minimale.
  if (messages[0].role !== 'system') messages.unshift({ role: 'system', content: SYSTEME_DEFAUT });
  if (rf?.type === 'json_object') messages[0] = { ...messages[0], content: `${messages[0].content}\n\n${CONSIGNE_JSON}` };
  caracteres += messages[0].content.length;
  return {
    id: corps.model,
    effort,
    diffusion: corps.stream === true,
    json: rf?.type === 'json_object',
    usageDemande: so?.include_usage === true,
    jetonsEstimes: Math.ceil(caracteres / 3) + maxTokens, // estimation prudente (≈ 3 caractères par jeton)
    amont: {
      messages,
      max_tokens: maxTokens,
      temperature: corps.temperature ?? effort.temperature,
      ...(corps.top_p !== undefined && { top_p: corps.top_p }),
      ...(corps.seed !== undefined && { seed: corps.seed }),
      ...(stop && { stop }),
      ...(outils && { tools: outils }),
    },
  };
}

// ---------- file, débit, métriques ----------

export function creerFile(concurrence, max) {
  let enCours = 0;
  const attente = [];
  const liberateur = () => {
    let fait = false;
    return () => {
      if (fait) return;
      fait = true;
      enCours--;
      while (enCours < concurrence && attente.length) {
        enCours++;
        attente.shift().ok(liberateur());
      }
    };
  };
  const erreur = (code) => Object.assign(new Error(code), { code });
  return {
    get enCours() { return enCours; },
    get enAttente() { return attente.length; },
    prendre(signal, delaiMs) {
      if (enCours < concurrence && !attente.length) {
        enCours++;
        return Promise.resolve(liberateur());
      }
      if (attente.length >= max) return Promise.reject(erreur('FILE_PLEINE'));
      return new Promise((ok, ko) => {
        const nettoyer = () => { clearTimeout(minuterie); signal?.removeEventListener('abort', annuler); };
        const w = { ok: (l) => { nettoyer(); ok(l); }, ko: (code) => { nettoyer(); ko(erreur(code)); } };
        const retirer = (code) => { const i = attente.indexOf(w); if (i >= 0) attente.splice(i, 1); w.ko(code); };
        const minuterie = setTimeout(() => retirer('ATTENTE_DEPASSEE'), delaiMs);
        const annuler = () => retirer('ANNULE');
        signal?.addEventListener('abort', annuler, { once: true });
        attente.push(w);
      });
    },
    vider(code) { for (const w of attente.splice(0)) w.ko(code); },
  };
}

function creerLimiteur() {
  const fenetres = new Map();
  /** Renvoie 0 si accepté, sinon le délai en secondes avant la prochaine fenêtre. */
  return (cle, max, maintenant = Date.now()) => {
    let f = fenetres.get(cle);
    if (!f || maintenant - f.debut >= MINUTE) {
      f = { debut: maintenant, n: 0 };
      fenetres.set(cle, f);
    }
    f.n++;
    return f.n > max ? Math.max(1, Math.ceil((f.debut + MINUTE - maintenant) / 1000)) : 0;
  };
}

function creerMetriques() {
  const durees = []; // ponytail: 500 dernières durées, histogramme si le trafic grandit
  const m = { demandes: 0, reussies: 0, refusees: 0, erreurs_moteur: 0, saturees: 0, bascules: 0, par_plan: { A: 0, B: 0, C: 0 }, jetons_entree: 0, jetons_sortie: 0 };
  const quantile = (q) => {
    if (!durees.length) return null;
    const t = [...durees].sort((a, b) => a - b);
    return t[Math.min(t.length - 1, Math.floor(q * t.length))];
  };
  return {
    noter({ statut, duree, plan, usage, bascules }) {
      m.demandes++;
      m.bascules += bascules ?? 0;
      if (statut < 300) {
        m.reussies++;
        if (plan) m.par_plan[plan]++;
        m.jetons_entree += usage?.prompt_tokens ?? 0;
        m.jetons_sortie += usage?.completion_tokens ?? 0;
        durees.push(duree);
        if (durees.length > 500) durees.shift();
      } else if (statut === 429) m.saturees++;
      else if (statut >= 500) m.erreurs_moteur++;
      else m.refusees++;
    },
    instantane: () => ({ ...m, par_plan: { ...m.par_plan }, duree_mediane_ms: quantile(0.5), duree_p95_ms: quantile(0.95) }),
  };
}

// ---------- utilitaires HTTP ----------

const ENTETES = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

function envoyerJson(res, statut, corps, entetes = {}) {
  if (res.headersSent) return res.end();
  const texte = JSON.stringify(corps);
  res.writeHead(statut, { ...ENTETES, 'content-length': Buffer.byteLength(texte), ...entetes });
  res.end(texte);
}
const erreurJson = (message, type) => ({ error: { message, type } });

function lireCorps(req, max, brut = false) {
  return new Promise((ok, ko) => {
    const annonce = Number(req.headers['content-length']);
    if (annonce > max) return ko(Object.assign(new Error('trop gros'), { statut: 413 }));
    const morceaux = [];
    let taille = 0;
    req.on('data', (c) => {
      taille += c.length;
      if (taille > max) {
        req.removeAllListeners('data');
        req.pause(); // la réponse 413 part avec « connection: close »
        ko(Object.assign(new Error('trop gros'), { statut: 413 }));
      } else morceaux.push(c);
    });
    req.on('end', () => {
      if (brut) return ok(Buffer.concat(morceaux));
      try { ok(JSON.parse(Buffer.concat(morceaux).toString('utf8'))); } catch { ko(Object.assign(new Error('json'), { statut: 400 })); }
    });
    req.on('error', ko);
  });
}

/** Écarte le reste d'un corps refusé, au plus `max` octets (au-delà : réponse immédiate, connexion fermée). */
function vider(req, max) {
  return new Promise((ok) => {
    if (req.readableEnded || req.destroyed) return ok();
    let n = 0;
    req.removeAllListeners('data');
    req.on('data', (c) => { n += c.length; if (n > max) ok(); });
    req.once('end', ok);
    req.once('close', ok);
    req.resume();
  });
}

const empreinte = (s) => createHash('sha256').update(String(s)).digest();

/** Réécrit les événements SSE ligne à ligne (aucune mise en tampon au-delà d'une ligne incomplète). */
export function creerTransformateurSSE(idLogique, garderUsage, surUsage) {
  let reste = '';
  return (texte, fin = false) => {
    reste += texte;
    const lignes = reste.split('\n');
    reste = fin ? '' : lignes.pop();
    let sortie = '';
    for (const l of lignes) {
      if (l.startsWith('data: {')) {
        try {
          const o = JSON.parse(l.slice(6));
          if (o.usage) surUsage(o.usage);
          if (o.usage && !o.choices?.length && !garderUsage) continue;
          if ('model' in o) o.model = idLogique;
          sortie += `data: ${JSON.stringify(o)}\n`;
          continue;
        } catch { /* ligne relayée telle quelle */ }
      }
      sortie += `${l}\n`;
    }
    return sortie;
  };
}

/**
 * Requête vers un amont mlx (node:http, sans réserve de connexions) : `reponse` à la réception des en-têtes, `ferme`
 * résolue quand la connexion est FERMÉE (fin normale ou coupure), `couper()` la ferme (sans effet si déjà fermée).
 */
export function requeteAmont(base, corps, signal, cle) {
  const req = http.request(`${base}/v1/chat/completions`, { method: 'POST', agent: false, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(corps), accept: 'text/event-stream', ...(cle && { authorization: `Bearer ${cle}` }) } });
  const ferme = new Promise((ok) => req.once('close', ok));
  const couper = () => { if (!req.destroyed) req.destroy(); };
  if (signal.aborted) couper();
  else signal.addEventListener('abort', couper, { once: true });
  ferme.then(() => signal.removeEventListener('abort', couper));
  const reponse = new Promise((ok, ko) => {
    req.once('response', ok);
    req.on('error', ko); // écouteur permanent : une coupure après la réponse n'est jamais une erreur non gérée
    req.once('close', () => ko(new Error('connexion amont fermée')));
  });
  reponse.catch(() => {});
  req.end(corps);
  return { reponse, ferme, couper };
}

function lireTout(flux) {
  return new Promise((ok, ko) => {
    const morceaux = [];
    flux.on('data', (c) => morceaux.push(c));
    flux.once('end', () => ok(Buffer.concat(morceaux).toString('utf8')));
    flux.once('error', ko);
    flux.once('aborted', () => ko(new Error('flux interrompu')));
    flux.once('close', () => { if (!flux.complete) ko(new Error('flux interrompu')); });
  });
}

/**
 * Réponse non diffusée reconstituée à partir du flux SSE de mlx (texte, appels d'outils, fin, usage). null si le flux
 * est incomplet (ni fin ni [DONE]) : la demande bascule alors sur l'amont suivant, rien n'étant parti chez le client.
 */
export function agreger(texte, idLogique) {
  let contenu = '';
  let fin = null;
  let usage;
  let termine = false;
  let id = null;
  let cree = null;
  const outils = [];
  for (const ligne of texte.split('\n')) {
    if (ligne.startsWith('data: [DONE]')) { termine = true; continue; }
    if (!ligne.startsWith('data: {')) continue;
    let o;
    try { o = JSON.parse(ligne.slice(6)); } catch { continue; }
    id ??= o.id ?? null;
    cree ??= o.created ?? null;
    if (o.usage) usage = o.usage;
    const choix = o.choices?.[0];
    if (!choix) continue;
    if (choix.finish_reason) fin = choix.finish_reason;
    const delta = choix.delta ?? {};
    if (typeof delta.content === 'string') contenu += delta.content;
    for (const t of delta.tool_calls ?? []) {
      const i = Number.isInteger(t.index) ? t.index : outils.length;
      outils[i] ??= { id: t.id ?? `appel-${i}`, type: 'function', function: { name: '', arguments: '' } };
      if (t.id) outils[i].id = t.id;
      if (t.function?.name) outils[i].function.name += t.function.name;
      if (t.function?.arguments) outils[i].function.arguments += t.function.arguments;
    }
  }
  if (!termine && !fin) return null;
  const message = { role: 'assistant', content: contenu, ...(outils.length && { tool_calls: outils.filter(Boolean) }) };
  return { id: id ?? 'max', object: 'chat.completion', created: cree ?? Math.floor(Date.now() / 1000), model: idLogique, choices: [{ index: 0, message, finish_reason: fin ?? 'stop' }], ...(usage && { usage }) };
}

// ---------- passerelle ----------

export function creerPasserelle({ registre, jeton, options = {}, journal, env = process.env } = {}) {
  validerRegistre(registre);
  if (typeof jeton !== 'string' || jeton.length < 32) throw new Error('jeton requis (32 caractères minimum)');
  // Clés d'amont (llama-server --api-key-file, VLLM_API_KEY) : lues une fois ; absente alors que déclarée = arrêt immédiat.
  const cles = Object.fromEntries(Object.entries(registre.amonts).map(([p, a]) => {
    if (!a.cle_env) return [p, undefined];
    const cle = String(env[a.cle_env] ?? '').trim();
    if (cle.length < 32) throw new Error(`clé d'amont ${a.cle_env} absente ou trop courte (plan ${p})`);
    return [p, cle];
  }));
  const opts = { ...DEFAUTS, ...options };
  const ocr = opts.ocr ?? creerOcrTesseract({ langues: opts.ocrLangues, pixelsMax: opts.ocrPixelsMax, pagesMax: opts.ocrPagesMax });
  const ecrire = journal ?? ((o) => process.stdout.write(`${JSON.stringify(o)}\n`));
  const empreinteJeton = empreinte(jeton);
  const cleJeton = empreinteJeton.toString('hex').slice(0, 12);
  const file = creerFile(opts.concurrence, opts.fileMax);
  const limiter = creerLimiteur();
  const metriques = creerMetriques();
  const etat = Object.fromEntries(Object.keys(registre.amonts).map((p) => [p, null])); // null = inconnu
  const actives = new Set();
  let arret = false;

  const autorise = (entete) => {
    const m = /^Bearer (.+)$/.exec(entete ?? '');
    return Boolean(m) && timingSafeEqual(empreinte(m[1]), empreinteJeton);
  };

  async function sonder() {
    await Promise.all(Object.entries(registre.amonts).map(async ([plan, a]) => {
      try {
        const r = await fetch(`${a.url}/health`, { signal: AbortSignal.timeout(2000) });
        await r.body?.cancel();
        etat[plan] = r.ok;
      } catch { etat[plan] = false; }
    }));
  }
  const sonde = opts.sondeMs > 0 ? setInterval(sonder, opts.sondeMs) : null;
  sonde?.unref();
  if (sonde) sonder();

  /** Santé PUBLIQUE (sans authentification) : le strict nécessaire, ni métriques ni registre. */
  const sante = () => ({
    ok: !arret && Object.values(etat).some((v) => v === true),
    modeles: IDS.map((id) => ({ id, effort: registre.efforts[id].effort, charge: registre.efforts[id].plans.some((p) => etat[p] === true) })),
    file: { en_cours: file.enCours, en_attente: file.enAttente },
    version: VERSION,
  });
  /** État détaillé (route authentifiée /metriques). */
  const etatComplet = () => ({ ...sante(), registre: registre.version ?? null, amonts: { ...etat }, metriques: metriques.instantane() });

  /** Host attendu : boucle locale sur le port d'écoute, ou l'hôte du tunnel s'il est connu (DNS rebinding). */
  const hoteAccepte = (hote) => {
    const h = String(hote ?? '').toLowerCase();
    const port = serveur.address()?.port;
    return h === `127.0.0.1:${port}` || h === `localhost:${port}` || (Boolean(opts.hoteTunnel) && h === String(opts.hoteTunnel).toLowerCase());
  };

  /** Plans éligibles dans l'ordre de préférence : contexte suffisant, et prêts d'abord si la sonde en connaît. */
  function ordonner(v) {
    const tenant = v.effort.plans.filter((p) => registre.amonts[p].contexte_max >= v.jetonsEstimes);
    const prets = tenant.filter((p) => etat[p] !== false);
    return prets.length ? prets : tenant;
  }

  /** Corps vers l'amont : TOUJOURS en diffusion (le moteur ne voit un client parti qu'en écrivant ; non diffusé, il générerait jusqu'au bout). */
  function corpsAmont(v, plan) {
    const a = registre.amonts[plan];
    const type = a.type ?? 'mlx';
    return JSON.stringify({
      // mlx : jamais un chemin (mlx_lm.server chargerait un autre modèle) ; vLLM exige le nom servi (--served-model-name).
      model: a.nom_amont ?? 'default_model',
      ...v.amont,
      stream: true,
      stream_options: { include_usage: true },
      // llama-server et vLLM imposent json_object (grammaire) ; mlx_lm l'ignore : la consigne système suffit.
      ...(v.json && type !== 'mlx' && { response_format: { type: 'json_object' } }),
      ...(a.reflexion_commutable && { chat_template_kwargs: { enable_thinking: Boolean(v.effort.reflexion) } }),
    });
  }

  /** Une tentative vers un amont, avec le délai par tentative ; la connexion est TOUJOURS coupée en sortie. */
  async function tenter(v, plan, res, signalDemande, groupee, fermetures) {
    const a = registre.amonts[plan];
    // Délai par tentative : jusqu'aux en-têtes en diffusion, jusqu'à la réponse complète (agrégée) sinon.
    const delai = new AbortController();
    const minuterie = setTimeout(() => delai.abort(), opts.delaiAmontMs);
    const amont = requeteAmont(a.url, corpsAmont(v, plan), AbortSignal.any([signalDemande, delai.signal]), cles[plan]);
    fermetures.push(amont.ferme);
    try {
      let rep;
      try { rep = await amont.reponse; } catch {
        if (signalDemande.aborted) return { statut: 499 };
        etat[plan] = false;
        return null;
      }
      if (rep.statusCode === 400) return { statut: 400, plan, corps: erreurJson('demande refusée par le moteur', 'requete_invalide') };
      if (rep.statusCode < 200 || rep.statusCode >= 300) return null;
      const entetes = { 'x-max-model': a.modele, 'x-max-plan': plan };
      if (!v.diffusion) {
        let o;
        try { o = agreger(await lireTout(rep), v.id); } catch { o = null; }
        if (!o) return signalDemande.aborted ? { statut: 499 } : null;
        // json_object n'est pas imposé par mlx_lm : on retire au moins les clôtures ```json observées en réel.
        const message = o.choices[0].message;
        if (v.json && typeof message.content === 'string') message.content = message.content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
        return { statut: 200, plan, usage: o.usage, corps: o, entetes };
      }
      clearTimeout(minuterie);
      // Diffusion : à partir d'ici plus de bascule possible (des octets sont partis).
      let usage;
      const transformer = creerTransformateurSSE(v.id, v.usageDemande, (u) => { usage = u; });
      const decodeur = new TextDecoder();
      let groupe = '';
      if (!groupee) {
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff', ...entetes });
        res.flushHeaders();
      }
      try {
        for await (const morceau of rep) {
          const sortie = transformer(decodeur.decode(morceau, { stream: true }));
          if (!sortie) continue;
          if (groupee) groupe += sortie;
          else res.write(sortie);
        }
        const fin = transformer(decodeur.decode(), true);
        if (groupee) {
          groupe += fin;
          res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'content-length': Buffer.byteLength(groupe), 'x-max-diffusion': 'groupee', ...entetes });
          res.end(groupe);
        } else res.end(fin);
        return { statut: 200, plan, usage, envoye: true };
      } catch {
        if (!res.headersSent) return signalDemande.aborted ? { statut: 499 } : null; // groupée : rien n'est parti, bascule
        if (!res.writableEnded && !res.destroyed) res.end(`data: ${JSON.stringify(erreurJson('interruption du moteur', 'moteur_interrompu'))}\n\n`);
        return { statut: signalDemande.aborted ? 499 : 502, plan, envoye: true };
      }
    } finally {
      clearTimeout(minuterie);
      amont.couper();
    }
  }

  async function relayer(v, res, signalDemande, groupee, fermetures) {
    const plans = ordonner(v);
    if (!plans.length) return { statut: 413, corps: erreurJson('contexte trop long pour les moteurs disponibles', 'contexte_trop_long') };
    let bascules = 0;
    for (const plan of plans) {
      const r = await tenter(v, plan, res, signalDemande, groupee, fermetures);
      if (r) return { ...r, bascules };
      bascules++;
    }
    return { statut: 503, bascules, corps: erreurJson('moteur indisponible', 'moteur_indisponible'), entetes: { 'retry-after': '30' } };
  }

  /** POST /v1/ocr : octets bruts (Content-Type du fichier), même file que les générations (un seul calcul lourd à la fois). */
  async function lireCaracteres(req, res, trace, terminer) {
    trace.modele = 'ocr';
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!TYPES_OCR.has(type)) {
      await vider(req, opts.ocrCorpsMax);
      return terminer(415, erreurJson('type de fichier non lu (PDF, PNG, JPEG, WebP, TIFF, GIF)', 'requete_invalide'));
    }
    let octets;
    try { octets = await lireCorps(req, opts.ocrCorpsMax, true); } catch (e) {
      if (e.statut === 413) {
        await vider(req, opts.ocrCorpsMax * 2);
        return terminer(413, erreurJson('corps trop volumineux', 'requete_invalide'), { connection: 'close' });
      }
      return terminer(400, erreurJson('corps illisible', 'requete_invalide'));
    }
    if (!octets.length) return terminer(400, erreurJson('corps vide', 'requete_invalide'));
    const controle = new AbortController();
    res.on('close', () => { if (!res.writableFinished) controle.abort(); });
    let liberer;
    try { liberer = await file.prendre(controle.signal, opts.attenteMaxMs); } catch (e) {
      if (e.code === 'FILE_PLEINE') return terminer(429, erreurJson('file d’attente pleine', 'file_pleine'), { 'retry-after': '30' });
      if (e.code === 'ANNULE') return terminer(499);
      return terminer(503, erreurJson('attente trop longue', 'attente_depassee'), { 'retry-after': '30' });
    }
    try {
      // Signal : client parti (connexion fermée) → pdftoppm / tesseract tués, la file n'est pas gardée pour rien.
      const pages = await ocr(octets, type, opts.ocrDelaiMs, controle.signal);
      trace.pages = pages.length;
      return terminer(200, { pages }, { 'x-max-ocr': 'tesseract' });
    } catch (e) {
      if (controle.signal.aborted) return terminer(499);
      if (e?.code === 'ENOENT') return terminer(501, erreurJson('lecture des caractères non installée sur ce serveur', 'non_fourni'));
      // Délai propre à la pièce (calcul seul, hors attente en file) : la même pièce échouerait de même → refus définitif.
      if (e?.code === 'DELAI' || e?.killed) return terminer(422, erreurJson('lecture des caractères trop longue pour cette pièce', 'requete_invalide'));
      return terminer(503, erreurJson('lecture des caractères en échec', 'moteur_indisponible'), { 'retry-after': '60' });
    } finally {
      liberer();
    }
  }

  async function traiter(req, res) {
    const debut = performance.now();
    const chemin = (req.url ?? '').split('?')[0];
    const trace = { route: chemin, statut: 0, modele: null, plan: null, usage: null, bascules: 0 };
    const terminer = (statut, corps, entetes) => {
      trace.statut = statut;
      if (corps) envoyerJson(res, statut, corps, entetes);
    };
    try {
      if (!hoteAccepte(req.headers.host)) return terminer(421, erreurJson('hôte non reconnu', 'hote_refuse'));
      if (req.method === 'GET' && chemin === '/sante') return envoyerJson(res, 200, sante());
      const route = (req.method === 'POST' && ['/v1/chat/completions', '/v1/embeddings', '/v1/ocr'].includes(chemin)) || (req.method === 'GET' && chemin === '/metriques');
      if (!route) return terminer(404, erreurJson('introuvable', 'introuvable'));
      if (!autorise(req.headers.authorization)) {
        const attente = limiter('echecs', opts.echecsAuthParMinute);
        if (attente) return terminer(429, erreurJson('trop de demandes', 'debit'), { 'retry-after': String(attente) });
        return terminer(401, erreurJson('non autorisé', 'non_autorise'));
      }
      if (chemin === '/metriques') return envoyerJson(res, 200, etatComplet());
      if (arret) return terminer(503, erreurJson('arrêt en cours', 'arret'), { 'retry-after': '30' });
      const attente = limiter(cleJeton, opts.debitParMinute);
      if (attente) return terminer(429, erreurJson('trop de demandes', 'debit'), { 'retry-after': String(attente) });
      if (chemin === '/v1/embeddings') return terminer(501, erreurJson('embeddings non fournis par cette passerelle', 'non_fourni'));
      if (chemin === '/v1/ocr') return await lireCaracteres(req, res, trace, terminer);

      let corps;
      try { corps = await lireCorps(req, opts.corpsMax); } catch (e) {
        if (e.statut === 413) {
          await vider(req, opts.corpsMax * 4); // le client finit d'envoyer et LIT le 413 (sinon EPIPE au lieu de la réponse)
          return terminer(413, erreurJson('corps trop volumineux', 'requete_invalide'), { connection: 'close' });
        }
        return terminer(400, erreurJson('JSON invalide', 'requete_invalide'));
      }
      const v = validerDemande(corps, registre, opts);
      if (v.erreur) return terminer(400, erreurJson(v.erreur, 'requete_invalide'));
      trace.modele = v.id;

      const viaTunnel = Boolean(req.headers['cf-ray'] || req.headers['cf-connecting-ip']);
      const controle = new AbortController();
      res.on('close', () => { if (!res.writableFinished) controle.abort(); });
      const plafond = viaTunnel ? Math.min(opts.delaiRequeteMs, opts.delaiTunnelMs) : opts.delaiRequeteMs;
      const signal = AbortSignal.any([controle.signal, AbortSignal.timeout(plafond)]);
      const groupee = v.diffusion && (opts.diffusion === 'toujours' || (opts.diffusion === 'tunnel' && viaTunnel));

      let liberer;
      try { liberer = await file.prendre(signal, Math.min(opts.attenteMaxMs, plafond)); } catch (e) {
        if (e.code === 'FILE_PLEINE') return terminer(429, erreurJson('file d’attente pleine', 'file_pleine'), { 'retry-after': '30' });
        if (e.code === 'ANNULE' && controle.signal.aborted) return terminer(499);
        return terminer(503, erreurJson('attente trop longue', 'attente_depassee'), { 'retry-after': '30' });
      }
      const fermetures = [];
      try {
        const r = await relayer(v, res, signal, groupee, fermetures);
        Object.assign(trace, { plan: r.plan ?? null, usage: r.usage ?? null, bascules: r.bascules ?? 0 });
        if (r.envoye) return terminer(r.statut === 499 && !controle.signal.aborted ? 504 : r.statut);
        if (controle.signal.aborted) return terminer(499);
        if (r.statut === 499 || signal.aborted) return terminer(504, erreurJson('délai dépassé', 'delai_depasse'));
        return terminer(r.statut, r.corps, r.entetes);
      } finally {
        // La place n'est rendue qu'une fois CHAQUE connexion amont fermée : mlx ne génère plus rien pour cette demande.
        await Promise.allSettled(fermetures);
        liberer();
      }
    } catch {
      return terminer(500, erreurJson('erreur interne', 'interne'));
    } finally {
      if (trace.statut) {
        const duree = Math.round(performance.now() - debut);
        metriques.noter({ statut: trace.statut, duree, plan: trace.plan, usage: trace.usage, bascules: trace.bascules });
        ecrire({ t: new Date().toISOString(), route: trace.route, statut: trace.statut, duree_ms: duree, modele: trace.modele, plan: trace.plan, reel: trace.plan ? registre.amonts[trace.plan].modele : null, jetons_entree: trace.usage?.prompt_tokens ?? null, jetons_sortie: trace.usage?.completion_tokens ?? null, bascules: trace.bascules, ...(trace.pages !== undefined && { pages: trace.pages }) });
      }
    }
  }

  const serveur = http.createServer((req, res) => {
    const p = traiter(req, res);
    actives.add(p);
    p.finally(() => actives.delete(p));
  });
  serveur.requestTimeout = 30_000; // réception complète de la demande (lenteur volontaire = coupure)
  serveur.headersTimeout = 10_000;
  serveur.maxConnections = 64;

  return {
    serveur,
    sonder,
    sante,
    etatComplet,
    ecouter: (port = opts.port, hote = opts.hote) => new Promise((ok, ko) => {
      serveur.once('error', ko);
      serveur.listen(port, hote, () => ok(serveur.address().port));
    }),
    /** Arrêt propre : plus de nouvelles demandes, la file est vidée (503), les générations en cours finissent. */
    async fermer(delaiMs = 30_000) {
      arret = true;
      if (sonde) clearInterval(sonde);
      file.vider('ARRET');
      const ferme = new Promise((ok) => serveur.close(() => ok()));
      await Promise.race([Promise.allSettled([...actives]), new Promise((ok) => setTimeout(ok, delaiMs).unref())]);
      serveur.closeAllConnections();
      await ferme;
    },
  };
}

// ---------- lancement ----------

function entier(nom, defaut) {
  const v = process.env[nom];
  if (v === undefined || v === '') return defaut;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${nom} doit être un entier positif`);
  return n;
}

async function principal() {
  const p = creerPasserelle({
    registre: chargerRegistre(),
    jeton: lireJeton(),
    options: {
      concurrence: Math.max(1, entier('MAX_CONCURRENCE', DEFAUTS.concurrence)),
      fileMax: entier('MAX_FILE', DEFAUTS.fileMax),
      attenteMaxMs: entier('MAX_ATTENTE_MS', DEFAUTS.attenteMaxMs),
      delaiAmontMs: entier('MAX_DELAI_AMONT_MS', DEFAUTS.delaiAmontMs),
      delaiRequeteMs: entier('MAX_DELAI_REQUETE_MS', DEFAUTS.delaiRequeteMs),
      debitParMinute: entier('MAX_DEBIT_MINUTE', DEFAUTS.debitParMinute),
      diffusion: process.env.MAX_DIFFUSION_GROUPEE || DEFAUTS.diffusion,
      hoteTunnel: (process.env.MAX_HOTE_TUNNEL || '').trim() || null,
    },
  });
  const port = await p.ecouter(entier('PORT', DEFAUTS.port), '127.0.0.1');
  process.stdout.write(`${JSON.stringify({ t: new Date().toISOString(), evenement: 'demarrage', version: VERSION, ecoute: `127.0.0.1:${port}` })}\n`);
  let enArret = false;
  const arreter = async (signal) => {
    if (enArret) return;
    enArret = true;
    process.stdout.write(`${JSON.stringify({ t: new Date().toISOString(), evenement: 'arret', signal })}\n`);
    await p.fermer();
    process.exit(0);
  };
  process.on('SIGTERM', () => arreter('SIGTERM'));
  process.on('SIGINT', () => arreter('SIGINT'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((e) => {
    process.stderr.write(`passerelle : ${e.message}\n`);
    process.exit(1);
  });
}
