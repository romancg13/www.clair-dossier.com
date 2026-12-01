#!/usr/bin/env node
/**
 * Génération de la configuration serveur de Max (aucune dépendance, aucun secret, aucun réseau).
 *
 *   node config.mjs --sortie DIR --domaine max.exemple.fr --arch arm64 --ram-mio 11900 \
 *        [--gpu-vram-mio 24564 --gpu-cc 8.9] [--moteur auto|vllm|llama-cuda|llama-cpu] [--modele auto|14b|8b|3b] \
 *        [--ip-autorisees "1.2.3.4,5.6.7.0/24"] [--email admin@exemple.fr]
 *
 * Écrit dans DIR : plan.json, registre.json, max-moteur.service, max-passerelle.service, max-caddy.service,
 * Caddyfile, telechargements.tsv (url, chemin, sha256). Les secrets (jeton, clé d'amont) sont créés par installer.sh,
 * jamais ici. Moteur et passerelle n'écoutent QUE sur 127.0.0.1 ; seul Caddy est exposé (443, 80 pour ACME).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const ICI = dirname(fileURLToPath(import.meta.url));
export const CHEMINS = Object.freeze({ opt: '/opt/max', conf: '/etc/max', modeles: '/var/lib/max/modeles' });
export const PORTS = Object.freeze({ passerelle: 8787, moteur: 8801 });

// Seuils de choix (Mio). FP8 sous vLLM : capacité de calcul ≥ 8.0 (Ampere et suivants).
const VLLM_CC_MIN = 8.0;
const VLLM_VRAM = { '14b': 22_000, '8b': 11_000 }; // fiche Mistral : 14B FP8 tient en 24 Go, 8B en 12 Go
const CUDA_VRAM = { '14b': 11_500, '8b': 7_000, '3b': 3_500 }; // GGUF Q4_K_M (8,2 / 5,2 / 2,1 Go) + cache
const CPU_RAM = { '14b': 14_000, '8b': 10_000, '3b': 4_000 }; // poids + cache 16 k + système
const MODELES = {
  '14b': { nom: 'ministral-3-14b', dossier: 'Ministral-3-14B-Instruct-2512', gguf: '14B', fp8: '14B' },
  '8b': { nom: 'ministral-3-8b', dossier: 'Ministral-3-8B-Instruct-2512', gguf: '8B', fp8: '8B' },
  '3b': { nom: 'ministral-3-3b', dossier: 'Ministral-3-3B-Instruct-2512', gguf: '3B', fp8: null },
};
// Plafonds de sortie par effort, repris du registre du Mac (scripts/max-souverain/registre.json).
const EFFORTS = {
  'max-minimal': { effort: 'minimal', max_tokens: 512, temperature: 0.1 },
  'max-normal': { effort: 'normal', max_tokens: 1536, temperature: 0.2 },
  'max-ultra': { effort: 'ultra', max_tokens: 3072, temperature: 0.2 },
  'max-extra': { effort: 'extra', max_tokens: 6144, temperature: 0.2 },
};

export function lireVersions(texte = readFileSync(join(ICI, 'versions.env'), 'utf8')) {
  const v = {};
  for (const ligne of texte.split('\n')) {
    const m = /^([A-Z0-9_]+)=(\S*)$/.exec(ligne.trim());
    if (m) v[m[1]] = m[2];
  }
  return v;
}

// ---------- validation des paramètres (frontière : tout est injecté dans des fichiers de configuration) ----------

export function validerDomaine(d) {
  const s = String(d ?? '').trim().toLowerCase();
  if (s.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) throw new Error(`nom de domaine invalide : ${JSON.stringify(String(d ?? '').slice(0, 80))}`);
  return s;
}

export function validerIps(liste) {
  if (!liste) return [];
  return String(liste).split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const [ip, prefixe, ...reste] = x.split('/');
    const famille = isIP(ip);
    const max = famille === 6 ? 128 : 32;
    if (!famille || reste.length || (prefixe !== undefined && !(/^\d{1,3}$/.test(prefixe) && Number(prefixe) <= max))) throw new Error(`adresse IP invalide : ${JSON.stringify(x.slice(0, 60))}`);
    return x;
  });
}

export function validerEmail(e) {
  if (!e) return null;
  const s = String(e).trim();
  if (s.length > 254 || !/^[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,63}$/.test(s)) throw new Error('adresse électronique invalide');
  return s;
}

// ---------- choix du plan ----------

/** Choisit moteur et modèle selon le matériel (A : GPU + vLLM ; B : CPU 8B ; C : 3B) ou les valeurs imposées. */
export function choisirPlan({ arch, ramMio, gpu = null, moteur = 'auto', modele = 'auto' }) {
  if (!['x64', 'arm64'].includes(arch)) throw new Error(`architecture non prise en charge : ${arch}`);
  if (!['auto', 'vllm', 'llama-cuda', 'llama-cpu'].includes(moteur)) throw new Error(`moteur inconnu : ${moteur}`);
  if (!['auto', '14b', '8b', '3b'].includes(modele)) throw new Error(`modèle inconnu : ${modele}`);
  const vram = gpu?.vramMio ?? 0;
  const cc = gpu?.cc ?? 0;
  const premier = (seuils, dispo) => Object.keys(seuils).find((m) => dispo >= seuils[m]) ?? null;

  let m = moteur;
  if (m === 'auto') {
    if (vram && cc >= VLLM_CC_MIN && vram >= VLLM_VRAM['8b']) m = 'vllm';
    else if (vram >= CUDA_VRAM['3b']) m = 'llama-cuda';
    else m = 'llama-cpu';
  }
  if ((m === 'vllm' || m === 'llama-cuda') && !vram) throw new Error(`${m} exige un GPU NVIDIA (nvidia-smi)`);
  if (m === 'vllm' && cc < VLLM_CC_MIN) throw new Error(`vLLM FP8 exige une capacité de calcul ≥ ${VLLM_CC_MIN} (mesurée : ${cc})`);

  const seuils = m === 'vllm' ? VLLM_VRAM : m === 'llama-cuda' ? CUDA_VRAM : CPU_RAM;
  const dispo = m === 'llama-cpu' ? ramMio : vram;
  const choisi = modele === 'auto' ? premier(seuils, dispo) : modele;
  if (!choisi || !seuils[choisi]) throw new Error(`modèle ${modele} indisponible pour ${m}`);
  if (dispo < seuils[choisi]) throw new Error(`mémoire insuffisante pour ${choisi} sous ${m} : ${dispo} Mio < ${seuils[choisi]} Mio`);

  const plan = { vllm: 'A', 'llama-cuda': 'A', 'llama-cpu': choisi === '3b' ? 'C' : 'B' }[m];
  return {
    plan,
    moteur: m,
    modele: choisi,
    arch,
    nom: MODELES[choisi].nom,
    contexte: m === 'vllm' ? 32_768 : 16_384,
    concurrence: { vllm: 8, 'llama-cuda': 2, 'llama-cpu': 1 }[m],
  };
}

// ---------- fichiers à télécharger ----------

const hf = (repo, rev, fichier) => `https://huggingface.co/${repo}/resolve/${rev}/${fichier}`;

export function telechargements(p, v) {
  const M = MODELES[p.modele];
  if (p.moteur !== 'vllm') {
    const k = `GGUF_${M.gguf}`;
    return [{ url: hf(v[`${k}_REPO`], v[`${k}_REV`], v[`${k}_FICHIER`]), chemin: `${CHEMINS.modeles}/${v[`${k}_FICHIER`]}`, sha256: v[`${k}_SHA256`] }];
  }
  const k = `FP8_${M.fp8}`;
  const dossier = `${CHEMINS.modeles}/${M.dossier}`;
  return [
    { fichier: 'consolidated.safetensors', sha256: v[`${k}_SHA256_POIDS`] },
    { fichier: 'tekken.json', sha256: v.FP8_SHA256_TEKKEN },
    { fichier: 'params.json', sha256: null },
    { fichier: 'generation_config.json', sha256: null },
  ].map((f) => ({ url: hf(v[`${k}_REPO`], v[`${k}_REV`], f.fichier), chemin: `${dossier}/${f.fichier}`, sha256: f.sha256 }));
}

// ---------- registre de la passerelle ----------

export function genererRegistre(p, v) {
  const M = MODELES[p.modele];
  const vllm = p.moteur === 'vllm';
  const repo = vllm ? v[`FP8_${M.fp8}_REPO`] : v[`GGUF_${M.gguf}_REPO`];
  return {
    version: `serveur-${p.moteur}-${p.modele}`,
    note: 'Registre généré par deploy/max-serveur/config.mjs. Un seul moteur local (127.0.0.1) par serveur ; identifiants LOGIQUES côté client.',
    amonts: {
      [p.plan]: {
        type: vllm ? 'vllm' : 'llama-server',
        modele: vllm ? repo : `${repo}:Q4_K_M`,
        nom_amont: p.nom,
        url: `http://127.0.0.1:${PORTS.moteur}`,
        contexte_max: p.contexte,
        licence: 'Apache-2.0',
        editeur: 'Mistral AI',
        source: `https://huggingface.co/${repo}`,
        sha: vllm ? v[`FP8_${M.fp8}_REV`] : v[`GGUF_${M.gguf}_REV`],
        reflexion_commutable: false,
        cle_env: 'MAX_CLE_AMONT',
      },
    },
    efforts: Object.fromEntries(Object.entries(EFFORTS).map(([id, e]) => [id, { ...e, plans: [p.plan], reflexion: false }])),
  };
}

// ---------- unités systemd ----------

/** Durcissement commun. Exceptions documentées : Caddy garde CAP_NET_BIND_SERVICE ; Node (JIT V8) et CUDA sans MemoryDenyWriteExecute. */
function durcissement({ capacite = '', mdwe = false, peripheriques = true, reseauLocal = true } = {}) {
  return [
    'NoNewPrivileges=yes',
    'ProtectSystem=strict',
    'ProtectHome=yes',
    'PrivateTmp=yes',
    ...(peripheriques ? ['PrivateDevices=yes'] : []),
    'ProtectKernelTunables=yes',
    'ProtectKernelModules=yes',
    'ProtectKernelLogs=yes',
    'ProtectControlGroups=yes',
    'ProtectClock=yes',
    'ProtectHostname=yes',
    'ProtectProc=invisible',
    'RestrictNamespaces=yes',
    'RestrictRealtime=yes',
    'RestrictSUIDSGID=yes',
    'LockPersonality=yes',
    'RemoveIPC=yes',
    'SystemCallArchitectures=native',
    'SystemCallFilter=@system-service',
    'SystemCallErrorNumber=EPERM',
    'RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX',
    `CapabilityBoundingSet=${capacite}`,
    `AmbientCapabilities=${capacite}`,
    'UMask=0077',
    ...(mdwe ? ['MemoryDenyWriteExecute=yes'] : []),
    // Aucune sortie réseau hors de la machine (moteur, passerelle) : ni télémétrie ni exfiltration possible.
    ...(reseauLocal ? ['IPAddressDeny=any', 'IPAddressAllow=localhost'] : []),
  ].join('\n');
}

function uniteMoteur(p, v) {
  const M = MODELES[p.modele];
  if (p.moteur === 'vllm') {
    // vLLM n'existe qu'en image (CUDA, PyTorch) : le durcissement porte sur le conteneur (options docker run).
    return `[Unit]
Description=Max — moteur ${p.nom} FP8 (vLLM ${v.VLLM_VERSION}, 127.0.0.1:${PORTS.moteur} seulement)
After=docker.service network-online.target
Requires=docker.service
StartLimitIntervalSec=0

[Service]
Type=simple
ExecStartPre=-/usr/bin/docker rm -f max-moteur
ExecStart=/usr/bin/docker run --rm --name max-moteur --pull never --gpus all \\
  --publish 127.0.0.1:${PORTS.moteur}:8000 --shm-size 8g \\
  --cap-drop ALL --security-opt no-new-privileges --read-only \\
  --tmpfs /tmp:rw,size=8g --tmpfs /root:rw,size=8g,mode=0700 \\
  --volume ${CHEMINS.modeles}/${M.dossier}:/modele:ro \\
  --env-file ${CHEMINS.conf}/vllm.env --env HF_HUB_OFFLINE=1 --env VLLM_NO_USAGE_STATS=1 --env DO_NOT_TRACK=1 \\
  ${v.VLLM_IMAGE} \\
  --model /modele --served-model-name ${p.nom} \\
  --tokenizer_mode mistral --config_format mistral --load_format mistral \\
  --enable-auto-tool-choice --tool-call-parser mistral \\
  --max-model-len ${p.contexte} --gpu-memory-utilization 0.90 --limit-mm-per-prompt '{"image":0}' \\
  --host 0.0.0.0 --port 8000
ExecStop=/usr/bin/docker stop --time 30 max-moteur
Restart=always
RestartSec=10
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
`;
  }
  const cuda = p.moteur === 'llama-cuda';
  const fichier = v[`GGUF_${M.gguf}_FICHIER`];
  return `[Unit]
Description=Max — moteur ${p.nom} Q4_K_M (llama-server ${v.LLAMA_TAG}${cuda ? ' CUDA' : ' CPU'}, 127.0.0.1:${PORTS.moteur} seulement)
After=network.target
StartLimitIntervalSec=0

[Service]
Type=simple
User=max-moteur
Group=max-moteur
ExecStart=${CHEMINS.opt}/llama/llama-server --host 127.0.0.1 --port ${PORTS.moteur} --model ${CHEMINS.modeles}/${fichier} --alias ${p.nom} --ctx-size ${p.contexte * p.concurrence} --parallel ${p.concurrence} --jinja --mlock --api-key-file ${CHEMINS.conf}/cle-amont${cuda ? ' --n-gpu-layers 999' : ''}
Environment=LD_LIBRARY_PATH=${CHEMINS.opt}/llama
Restart=always
RestartSec=5
LimitMEMLOCK=infinity
MemoryMax=90%
TasksMax=256
${durcissement({ peripheriques: !cuda })}

[Install]
WantedBy=multi-user.target
`;
}

function unitePasserelle(p) {
  return `[Unit]
Description=Max — passerelle souveraine (127.0.0.1:${PORTS.passerelle} : jeton, file, débit, journal sans contenu)
After=network.target max-moteur.service
Wants=max-moteur.service
StartLimitIntervalSec=0

[Service]
Type=simple
User=max
Group=max
ExecStart=${CHEMINS.opt}/node/bin/node ${CHEMINS.opt}/passerelle/passerelle.mjs
Environment=NODE_ENV=production
Environment=MAX_REGISTRE=${CHEMINS.conf}/registre.json
Environment=MAX_JETON_FICHIER=${CHEMINS.conf}/jeton
Environment=PORT=${PORTS.passerelle}
Environment=MAX_CONCURRENCE=${p.concurrence}
Environment=MAX_FILE=16
Environment=MAX_DIFFUSION_GROUPEE=jamais
# Tesseract sur un seul fil (OpenMP) : mémoire et processeur bornés dans le cgroup de la passerelle.
Environment=OMP_THREAD_LIMIT=1
EnvironmentFile=${CHEMINS.conf}/amont.env
Restart=always
RestartSec=3
MemoryMax=1536M
TasksMax=64
${durcissement()}

[Install]
WantedBy=multi-user.target
`;
}

function uniteCaddy(v) {
  return `[Unit]
Description=Max — Caddy ${v.CADDY_VERSION} (HTTPS 443, certificat Let's Encrypt automatique)
After=network-online.target max-passerelle.service
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=simple
User=caddy
Group=caddy
ExecStart=${CHEMINS.opt}/caddy/caddy run --config ${CHEMINS.conf}/Caddyfile --adapter caddyfile
Environment=XDG_DATA_HOME=/var/lib/caddy
Environment=XDG_CONFIG_HOME=/var/lib/caddy
StateDirectory=caddy
StateDirectoryMode=0700
Restart=always
RestartSec=5
MemoryMax=256M
LimitNOFILE=65536
${durcissement({ capacite: 'CAP_NET_BIND_SERVICE', mdwe: true, reseauLocal: false })}

[Install]
WantedBy=multi-user.target
`;
}

// ---------- Caddy ----------

export function genererCaddyfile({ domaine, ips = [], email = null }) {
  const d = validerDomaine(domaine);
  const liste = validerIps(ips.join(','));
  const filtre = liste.length ? `\t@hors_liste not remote_ip ${liste.join(' ')}\n\trespond @hors_liste 403\n` : '';
  return `# Généré par deploy/max-serveur/config.mjs — seul point exposé de Max.
{
\tadmin off
${email ? `\temail ${validerEmail(email)}\n` : ''}\tservers {
\t\ttimeouts {
\t\t\tread_header 10s
\t\t\tidle 2m
\t\t}
\t}
}

${d} {
${filtre}\t@hors_api not path /v1/chat/completions /v1/ocr /metriques /sante
\trespond @hors_api 404
\t# Corps : 2 Mo pour les générations ; /v1/ocr reçoit la pièce entière (ai-worker : 30 Mo au plus), la passerelle
\t# refusant elle-même au-delà de 30 Mio (413 explicite) — la marge évite un 413 de Caddy indistinct.
\t@ocr path /v1/ocr
\trequest_body @ocr {
\t\tmax_size 31MiB
\t}
\t@pas_ocr not path /v1/ocr
\trequest_body @pas_ocr {
\t\tmax_size 2MB
\t}
\theader {
\t\tStrict-Transport-Security "max-age=31536000"
\t\tX-Content-Type-Options nosniff
\t\tReferrer-Policy no-referrer
\t\t-Server
\t}
\treverse_proxy 127.0.0.1:${PORTS.passerelle} {
\t\theader_up Host {upstream_hostport}
\t\tflush_interval -1
\t}
}
`;
}

// ---------- assemblage ----------

export function generer({ domaine, ips = [], email = null, materiel, moteur, modele, versions = lireVersions() }) {
  const p = choisirPlan({ ...materiel, moteur, modele });
  const regles = genererCaddyfile({ domaine, ips, email });
  return {
    plan: { ...p, domaine: validerDomaine(domaine), ip_autorisees: validerIps(ips.join(',')) },
    fichiers: {
      'plan.json': `${JSON.stringify({ ...p, domaine: validerDomaine(domaine) }, null, 2)}\n`,
      'registre.json': `${JSON.stringify(genererRegistre(p, versions), null, 2)}\n`,
      'max-moteur.service': uniteMoteur(p, versions),
      'max-passerelle.service': unitePasserelle(p),
      'max-caddy.service': uniteCaddy(versions),
      Caddyfile: regles,
      'telechargements.tsv': telechargements(p, versions).map((t) => `${t.url}\t${t.chemin}\t${t.sha256 ?? '-'}`).join('\n') + '\n',
    },
  };
}

function principal() {
  const { values: a } = parseArgs({
    options: {
      sortie: { type: 'string' }, domaine: { type: 'string' }, arch: { type: 'string' }, 'ram-mio': { type: 'string' },
      'gpu-vram-mio': { type: 'string', default: '0' }, 'gpu-cc': { type: 'string', default: '0' },
      moteur: { type: 'string', default: 'auto' }, modele: { type: 'string', default: 'auto' },
      'ip-autorisees': { type: 'string', default: '' }, email: { type: 'string', default: '' },
    },
  });
  if (!a.sortie || !a.domaine || !a.arch || !a['ram-mio']) throw new Error('paramètres requis : --sortie --domaine --arch --ram-mio');
  const vram = Number(a['gpu-vram-mio']);
  const { plan, fichiers } = generer({
    domaine: a.domaine,
    ips: validerIps(a['ip-autorisees']),
    email: a.email || null,
    materiel: { arch: a.arch, ramMio: Number(a['ram-mio']), gpu: vram > 0 ? { vramMio: vram, cc: Number(a['gpu-cc']) } : null },
    moteur: a.moteur,
    modele: a.modele,
  });
  mkdirSync(a.sortie, { recursive: true });
  for (const [nom, contenu] of Object.entries(fichiers)) writeFileSync(join(a.sortie, nom), contenu, { mode: 0o644 });
  process.stdout.write(`${JSON.stringify(plan)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { principal(); } catch (e) {
    process.stderr.write(`config : ${e.message}\n`);
    process.exit(2);
  }
}
