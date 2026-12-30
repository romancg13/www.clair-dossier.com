// Installation chez le client : protections de deploy/sur-site, lues dans les fichiers eux-mêmes (ni Docker, ni réseau).
// La contre-épreuve retire chaque protection dans une copie en mémoire : le contrôle doit alors échouer.
// Limite : analyse statique. Le comportement réel (isolement, sauvegarde, retour) se prouve sur un serveur : verifier.sh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SUR_SITE = fileURLToPath(new URL('../deploy/sur-site/', import.meta.url));
// migration/ : outil lancé à part, une seule fois, avec ses propres tests.
const HORS_CONTROLE = /^migration\/|\.md$|\.json$|\.lock$|__pycache__/;
/** Fichiers qui servent à préparer le lot sur une machine connectée : seuls autorisés à télécharger. */
const PREPARATION = new Set(['construire-lot.sh', 'versions.env', 'ocr/Dockerfile', 'fonctions/Dockerfile', 'application/Dockerfile']);
const SERVICES = ['facade', 'base', 'auth', 'api', 'stockage', 'fonctions', 'ordonnanceur', 'ocr', 'moteur'];
const SOURCES_OFFICIELLES = ['huggingface.co', 'github.com', 'snapshot.debian.org'];
/** Chemins que la façade laisse passer vers les services. Tout ajout se décide ici aussi. */
const OUVERTS = ['/auth/v1/token', '/auth/v1/user', '/auth/v1/logout', '/auth/v1/settings', '/rest/v1/*', '/storage/v1/object/*',
  '/functions/v1/assistant', '/functions/v1/fichier', '/functions/v1/fichier/*'];

const FICHIERS: ReadonlyMap<string, string> = new Map(
  readdirSync(SUR_SITE, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter((p) => !HORS_CONTROLE.test(p.slice(SUR_SITE.length)))
    .map((p) => [p.slice(SUR_SITE.length), readFileSync(p, 'utf8')]),
);

const sansCommentaires = (t: string): string => t.replace(/^\s*(?:#|\/\/|--).*$/gm, '');
/** Blocs « nom: … » d'une section de compose.yml (retrait de deux espaces). */
function blocs(compose: string, section: string): Record<string, string> {
  const corps = new RegExp(`^${section}:\\n((?:(?:  .*)?\\n)*)`, 'm').exec(compose)?.[1] ?? '';
  return Object.fromEntries([...corps.matchAll(/^ {2}([\w-]+):(.*\n(?: {3,}.*\n|\n)*)/gm)].map((m) => [m[1], m[2]]));
}
/** Texte de `debut` jusqu'à une ligne « } » : corps d'une fonction shell. */
const depuis = (t: string, debut: string): string => (t.includes(debut) ? t.slice(t.indexOf(debut)).split(/^\}/m)[0] : '');
/** Vrai si tous les repères sont présents, dans cet ordre. */
function dansLOrdre(t: string, ...reperes: string[]): boolean {
  let i = 0;
  return reperes.every((r) => {
    const n = t.indexOf(r, i);
    i = n + r.length;
    return n >= 0;
  });
}

function defauts(fichiers: ReadonlyMap<string, string>): string[] {
  const lus = new Map([...fichiers].map(([c, t]) => [c, sansCommentaires(t)]));
  const f = (c: string): string => lus.get(c) ?? '';
  const trouves: string[] = [];
  const exiger = (vrai: boolean, quoi: string): void => void (vrai || trouves.push(quoi));

  // ── Réseau ──
  const compose = f('compose.yml');
  const services = blocs(compose, 'services');
  const reseaux = blocs(compose, 'networks');
  const reseauxDe = (s: string): string[] => (/^ {4}networks: \[(.+)\]$/m.exec(services[s] ?? '')?.[1] ?? '').split(', ');
  exiger(Object.keys(services).sort().join() === [...SERVICES].sort().join(), 'réseau : services attendus');
  for (const [nom, corps] of Object.entries(reseaux)) if (nom !== 'entree') exiger(/^ \{ internal: true \}$/m.test(corps), `réseau : ${nom} doit être interne`);
  exiger(/enable_ip_masquerade: "false"/.test(reseaux.entree ?? ''), 'réseau : entree sans traduction d’adresse');
  for (const s of Object.keys(services)) {
    exiger(reseauxDe(s).every((r) => r in reseaux), `réseau : ${s} sur des réseaux déclarés`);
    if (s === 'facade') continue;
    exiger(!reseauxDe(s).includes('entree'), `réseau : ${s} relié à l’entrée`);
    exiger(!/^ {4}ports:/m.test(services[s]), `port : ${s} publie un port`);
  }
  exiger(reseauxDe('moteur').join() === 'analyse' && reseauxDe('ocr').join() === 'lecture' && reseauxDe('base').join() === 'base', 'réseau : moteur, lecture et base isolés');
  exiger(/^ {4}ports: \["\$\{CD_ECOUTE:-0\.0\.0\.0\}:\$\{CD_PORT:-443\}:8443"\]$/m.test(services.facade ?? ''), 'port : 443 seulement, vers la façade chiffrée');
  exiger(/^ {4}dns: \["127\.0\.0\.1"\]$/m.test(services.facade ?? ''), 'réseau : la façade ne résout aucun nom externe');
  const surcouches = compose + f('compose.gpu.yml');
  exiger(!/network_mode|extra_hosts|docker\.sock|external: true|\bbuild:|pid: host|ipc: host/.test(surcouches), 'réseau : aucun raccourci vers l’hôte');

  // ── Conteneurs ──
  const commun = /^x-commun: &commun\n((?: {2}.*\n)*)/m.exec(compose)?.[1] ?? '';
  for (const p of ['read_only: true', 'security_opt: ["no-new-privileges:true"]', 'cap_drop: [ALL]', 'pull_policy: never']) exiger(commun.includes(p), `conteneur : ${p}`);
  exiger(!/privileged|cap_add|unconfined|read_only: false|pull_policy: (?!never)|user: "?(?:0|root)\b/.test(surcouches), 'conteneur : privilège ajouté');
  for (const [s, corps] of Object.entries(services)) {
    exiger(/^ {4}<<: \*commun$/m.test(corps), `conteneur : ${s} sans les protections communes`);
    exiger(/^ {4}image: clairdossier\/[a-z]+:\$\{CD_VERSION:\?\}$/m.test(corps), `image : ${s} hors du lot`);
    exiger(/^ {4}mem_limit:/m.test(corps), `conteneur : ${s} sans limite de mémoire`);
  }
  // auth et api : compte non privilégié fixé par leur image (« supabase » et « 1000 », relevé du 30/12/2026).
  for (const s of ['facade', 'base', 'stockage', 'moteur']) exiger(/^ {4}user: "[1-9]\d*:[1-9]\d*"$/m.test(services[s] ?? ''), `conteneur : ${s} en administrateur`);
  for (const d of ['ocr/Dockerfile', 'fonctions/Dockerfile']) exiger(/^USER 1000:1000$/m.test(f(d)), `conteneur : ${d} en administrateur`);
  for (const o of ['--offline', '--no-ui', '--no-slots', '--cors-origins']) exiger((services.moteur ?? '').includes(`- ${o}\n`), `moteur : ${o}`);
  exiger(!/--(?:hf-|model-url|tools|agent|mcp)/.test(services.moteur ?? ''), 'moteur : téléchargement ou outil activé');

  // ── Images et téléchargements ──
  const versions = f('versions.env');
  const images = [...versions.matchAll(/^((?:IMAGE|SOCLE)_\w+)=(.*)$/gm)];
  exiger(images.length >= 10, 'image : liste incomplète');
  for (const [, nom, valeur] of images) exiger(/^[\w./-]+:[\w.-]+@sha256:[0-9a-f]{64}$/.test(valeur), `image : ${nom} sans empreinte`);
  for (const [, nom, valeur] of versions.matchAll(/^(\w+_(?:SHA256|REV)\w*)=(.*)$/gm)) exiger((nom.includes('SHA256') ? /^[0-9a-f]{64}$/ : /^[0-9a-f]{40}$/).test(valeur), `empreinte : ${nom}`);
  const lot = f('construire-lot.sh');
  exiger(lot.includes('docker pull --quiet --platform "linux/$ARCHI" "${2%%:*}@${2##*@}"'), 'image : téléchargée sans son empreinte');
  exiger((lot.match(/sha256sum --quiet --strict -c - \|\| mourir/g) ?? []).length === 2, 'empreinte : modèle et outil de chiffrement contrôlés');
  exiger(/sha256sum --quiet --strict -c SHA256SUMS\) \|\| mourir/.test(depuis(f('commun.sh'), 'controler_lot()')), 'empreinte : lot non contrôlé');
  for (const d of ['ocr/Dockerfile', 'fonctions/Dockerfile', 'application/Dockerfile'])
    exiger([...f(d).matchAll(/^FROM (\S+)/gm)].every(([, de]) => /^\$\{SOCLE_[A-Z]+\}$|^scratch$/.test(de)), `image : ${d} part d’une image non épinglée`);
  exiger(f('fonctions/Dockerfile').includes('deno cache --frozen') && f('application/Dockerfile').includes('npm ci --ignore-scripts'), 'dépendances non figées');
  exiger(/^CMD .*"--cached-only", "--allow-env", "--allow-net=0\.0\.0\.0:8000,facade:8000,ocr:8090,moteur:8080"/m.test(f('fonctions/Dockerfile')), 'fonctions : adresses joignables élargies');

  // ── Aucun hôte externe, aucune télémétrie, aucun secret ──
  for (const [c, t] of lus) {
    for (const [, hote] of t.matchAll(/\b(?:https?|wss?|postgres):\/\/(?:[^\s/"'@]*@)?([a-z0-9-]+(?:\\?\.[a-z0-9-]+)*)/gi)) {
      const h = hote.replaceAll('\\', '');
      exiger(SERVICES.includes(h) || h === '127.0.0.1' || h === 'adresse-instance.invalid' || (PREPARATION.has(c) && SOURCES_OFFICIELLES.includes(h)), `hôte externe : ${h} dans ${c}`);
    }
    exiger(!/anthropic|openai|api\.mistral|googleapis|cohere|groq|openrouter|bedrock|sentry|posthog|datadog|segment\.(?:io|com)|google-analytics|googletagmanager|resend/i.test(t), `service externe nommé dans ${c}`);
    exiger(!/\beyJ[\w-]{10,}|AGE-SECRET-KEY-|BEGIN [A-Z ]*PRIVATE KEY|\bsk[-_](?:live|test|ant)|\bsb_secret_/.test(t), `secret en dur dans ${c}`);
    if (!PREPARATION.has(c) && c.endsWith('.sh')) exiger(!/\b(?:curl|wget|apt-get|npm|docker pull)\b/.test(t), `téléchargement chez le client : ${c}`);
  }
  for (const t of ['TRACING_ENABLED', 'LOGFLARE_ENABLED', 'PROMETHEUS_METRICS_ENABLED', 'OTEL_METRICS_ENABLED', 'WEBHOOKS_ENABLED']) exiger((services.stockage ?? '').includes(`${t}: "false"`), `télémétrie : ${t}`);
  for (const [, nom, valeur] of compose.matchAll(/^ {6}(\w*(?:KEY|SECRET|PASSWORD|TOKEN|DB_URI|DATABASE_URL)\w*): (.*)$/gm)) {
    if (nom.includes('MIN_LENGTH')) continue;
    exiger(/\$\{CD_\w+:\?\}/.test(valeur) && !/:[^@/]+@/.test(valeur.replace(/\$\{CD_\w+:\?\}/g, '')), `secret en dur ou facultatif : ${nom}`);
  }
  const installer = f('installer.sh');
  exiger(installer.includes('regler CD_JWT "$(hex 32)"') && installer.includes('regler "CD_MDP_$m" "$(hex 24)"') && f('commun.sh').includes('umask 077'), 'secrets : créés sur place, lisibles par l’administrateur seul');
  exiger(![...lus.values()].some((t) => /^\s*set -[a-z]*x/m.test(t)), 'secrets : trace d’exécution activée');

  // ── Façade ──
  const caddy = f('facade/Caddyfile');
  for (const l of ['admin off', 'ocsp_stapling off', 'request>uri delete', 'request>headers delete']) exiger(caddy.includes(l), `façade : ${l}`);
  exiger(caddy.includes("connect-src 'self';") && caddy.includes("default-src 'self';") && caddy.includes("frame-ancestors 'none'"), 'façade : la page peut joindre une autre adresse');
  exiger(/@ouvert \{\s*path (.*)\s*not path \/rest\/v1\/\s*\}/.exec(caddy)?.[1] === OUVERTS.join(' '), 'façade : liste ouverte modifiée');
  exiger(/handle @services \{\s*respond "[^"]*" 403/.test(caddy), 'façade : le reste n’est plus refusé');
  exiger([...caddy.matchAll(/reverse_proxy (\S+)/g)].every(([, vers]) => /^(?:auth:9999|api:3000|stockage:5000|fonctions:8000)$/.test(vers)), 'façade : relais vers une adresse imprévue');
  exiger((services.auth ?? '').includes('GOTRUE_DISABLE_SIGNUP: "true"'), 'comptes : inscription publique ouverte');

  // ── Base : ni extension réseau préchargée, ni installation validée si l'une d'elles est présente ──
  const controleFinal = f('sql/90_local.sql').split('do $$').at(-1) ?? '';
  exiger(!/shared_preload_libraries=.*pg_net/.test(services.base ?? ''), 'base : extension réseau préchargée');
  exiger(dansLOrdre(controleFinal, "'pg_net', 'http', 'dblink', 'postgres_fdw', 'wrappers'", 'not public.installation_sur_site()', 'cron.job', 'raise exception'), 'base : contrôle final affaibli');

  // ── Volume chiffré ──
  exiger(/lsblk .*grep -qx crypt/.test(depuis(f('commun.sh'), 'volume_chiffre()')), 'volume : contrôle du chiffrement affaibli');
  exiger(/if volume_chiffre "\$INSTANCE"; then .*\nelif \[ "\$ESSAI" = oui \]; then .*\nelse mourir /.test(installer) && installer.includes('ESSAI=non'), 'volume : installation acceptée sans chiffrement');
  const restaurer = f('restaurer.sh');
  exiger(restaurer.includes('volume_chiffre "$INSTANCE" || [ "$ESSAI" = oui ] || mourir') && restaurer.includes('ESSAI=non'), 'volume : restauration acceptée sans chiffrement');

  // ── Sauvegarde et restauration ──
  const sauver = f('sauvegarder.sh');
  exiger(sauver.includes('chiffrer() { "$AGE" -r "$CD_CLE_SAUVEGARDE" '), 'sauvegarde : chiffrement retiré');
  const copies = sauver.split('\n').filter((l) => /pg_basebackup|\btar -C/.test(l));
  exiger(copies.length === 3 && copies.every((l) => /-(?:cf|D) - .*\| chiffrer [a-z]+\.tar\.age$/.test(l)), 'sauvegarde : une copie part en clair');
  exiger(sauver.includes('set -euo pipefail') && sauver.includes('--exclude=secrets/comptes') && sauver.includes('compose pause facade'), 'sauvegarde : cohérence');
  exiger(dansLOrdre(restaurer, 'sha256sum --quiet --strict -c SHA256SUMS) || mourir', 'pg_verifybackup', 'arreter_tout', 'mv "$INSTANCE/donnees" "$INSTANCE/secrets" "$DE_COTE/"'), 'restauration : contrôles avant de toucher aux données, données gardées');

  // ── Mise à jour réversible, sans jamais rouvrir un envoi ──
  const maj = f('mettre-a-jour.sh');
  exiger(
    dansLOrdre(maj, 'controler_lot', 'sauvegarder.sh" --instance', 'arreter_tout', 'cp -a --reflink=auto "$INSTANCE/donnees/base" "$TEMOIN"', 'regler CD_VERSION "$NOUVELLE"', 'appliquer_base', 'verifier.sh" --instance', 'if [ "$issue" = 0 ]', 'else', 'revenir'),
    'mise à jour : sauvegarde, copie, contrôle puis retour automatique',
  );
  exiger(dansLOrdre(depuis(maj, 'revenir()'), 'arreter_tout', 'base-ecartee-', 'mv "$TEMOIN" "$INSTANCE/donnees/base"', 'instance.env', 'demarrer_tout', 'verifier.sh'), 'mise à jour : retour arrière incomplet');
  exiger(maj.includes('if [ "$RETOUR" = oui ]; then revenir; exit 0; fi'), 'mise à jour : --retour absent');
  exiger(![...lus].some(([c, t]) => c.endsWith('.sh') && /supabase\/rollback|\.down\.sql|mode = 'heberge'/.test(t)), 'retour arrière : quitte le mode sur site');
  return trouves;
}

test('installation sur site : toutes les protections sont en place', () => {
  assert.ok(FICHIERS.size >= 20, `lecture incomplète : ${FICHIERS.size} fichiers`);
  assert.deepEqual(defauts(FICHIERS), []);
});

test('scripts : syntaxe acceptée par bash', () => {
  for (const s of [...FICHIERS.keys()].filter((c) => c.endsWith('.sh'))) execFileSync('bash', ['-n', join(SUR_SITE, s)]);
});

/** Fichier, texte retiré ou remplacé, remplacement, défaut attendu. */
const RETRAITS: [string, string | RegExp, string, RegExp][] = [
  ['compose.yml', 'analyse: { internal: true }', 'analyse: {}', /analyse doit être interne/],
  ['compose.yml', 'enable_ip_masquerade: "false"', 'enable_ip_masquerade: "true"', /traduction d’adresse/],
  ['compose.yml', 'networks: [analyse]', 'networks: [analyse, entree]', /moteur relié à l’entrée/],
  ['compose.yml', 'networks: [lecture]\n', 'networks: [lecture]\n    ports: ["8090:8090"]\n', /ocr publie un port/],
  ['compose.yml', '}:8443"]', '}:8443", "80:8000"]', /port : 443 seulement/],
  ['compose.yml', 'dns: ["127.0.0.1"]', 'dns: ["9.9.9.9"]', /aucun nom externe/],
  ['compose.yml', 'cap_drop: [ALL]', 'cap_drop: []', /cap_drop/],
  ['compose.yml', 'read_only: true', 'read_only: false', /read_only/],
  ['compose.yml', '["no-new-privileges:true"]', '[]', /no-new-privileges/],
  ['compose.yml', /(image: clairdossier\/moteur.*\n) {4}user: .*\n/, '$1', /moteur en administrateur/],
  ['compose.yml', 'image: clairdossier/moteur:${CD_VERSION:?}', 'image: ghcr.io/ggml-org/llama.cpp:server', /moteur hors du lot/],
  ['compose.yml', '      - --offline\n', '', /--offline/],
  ['compose.yml', 'http://moteur:8080', 'https://moteur.example.com', /hôte externe : moteur\.example\.com/],
  ['compose.yml', 'GOTRUE_JWT_SECRET: ${CD_JWT:?}', 'GOTRUE_JWT_SECRET: secret-fictif', /GOTRUE_JWT_SECRET/],
  ['compose.yml', 'POSTGRES_PASSWORD: ${CD_MDP_BASE:?}', 'POSTGRES_PASSWORD: ${CD_MDP_BASE:-postgres}', /POSTGRES_PASSWORD/],
  ['compose.yml', 'postgres://authenticator:${CD_MDP_API:?}@', 'postgres://authenticator:secret-fictif@', /PGRST_DB_URI/],
  ['compose.yml', 'LOGFLARE_ENABLED: "false"', 'LOGFLARE_ENABLED: "true"', /LOGFLARE/],
  ['compose.yml', 'GOTRUE_DISABLE_SIGNUP: "true"', 'GOTRUE_DISABLE_SIGNUP: "false"', /inscription publique/],
  ['compose.yml', 'shared_preload_libraries=', 'shared_preload_libraries=pg_net,', /préchargée/],
  ['compose.gpu.yml', '  moteur:\n', '  moteur:\n    privileged: true\n', /privilège ajouté/],
  ['versions.env', /^(IMAGE_MOTEUR=.*)@sha256:.*$/m, '$1', /IMAGE_MOTEUR sans empreinte/],
  ['versions.env', /^(MODELE_8B_SHA256=).*$/m, '$1', /MODELE_8B_SHA256/],
  ['construire-lot.sh', /^echo "\$SHA .*$/m, '', /modèle et outil/],
  ['commun.sh', '--strict -c SHA256SUMS) || mourir', '--strict -c SHA256SUMS) || dire', /lot non contrôlé/],
  ['commun.sh', '| grep -qx crypt', '', /chiffrement affaibli/],
  ['commun.sh', 'umask 077', 'umask 022', /secrets : créés sur place/],
  ['installer.sh', /^else mourir "\$INSTANCE n'est pas.*$/m, 'else dire "volume non chiffré"; fi', /installation acceptée sans chiffrement/],
  ['installer.sh', 'dire "création des secrets"', 'curl -s https://telemetrie.example.com', /téléchargement chez le client/],
  ['facade/Caddyfile', "connect-src 'self';", "connect-src 'self' https:;", /autre adresse/],
  ['facade/Caddyfile', '/auth/v1/settings ', '/auth/v1/settings /auth/v1/admin/* ', /liste ouverte/],
  ['facade/Caddyfile', 'not path /rest/v1/', '', /liste ouverte/],
  ['facade/Caddyfile', 'admin off', 'admin 0.0.0.0:2019', /admin off/],
  ['fonctions/Dockerfile', 'moteur:8080"', 'moteur:8080,api.example.com"', /adresses joignables/],
  ['ocr/Dockerfile', 'FROM ${SOCLE_DEBIAN}', 'FROM debian:latest', /non épinglée/],
  ['sql/90_local.sql', "raise exception 'INSTALLATION_LOCALE_INCOMPLETE'", 'null', /contrôle final affaibli/],
  ['sauvegarder.sh', '| chiffrer base.tar.age', '> "$D.partiel/base.tar"', /en clair/],
  ['sauvegarder.sh', '"$AGE" -r "$CD_CLE_SAUVEGARDE" -o', 'cat >', /chiffrement retiré/],
  ['restaurer.sh', 'volume_chiffre "$INSTANCE" || ', 'true || ', /restauration acceptée/],
  ['restaurer.sh', /^.*mv "\$INSTANCE\/donnees" "\$INSTANCE\/secrets".*$/m, '', /données gardées/],
  ['mettre-a-jour.sh', /^"\$INSTANCE\/lots\/\$ANCIENNE\/sauvegarder\.sh".*$/m, '', /mise à jour : sauvegarde/],
  ['mettre-a-jour.sh', /^cp -a --reflink=auto.*$/m, '', /mise à jour : sauvegarde/],
  ['mettre-a-jour.sh', /^ {2}revenir$/m, '', /retour automatique/],
  ['mettre-a-jour.sh', 'dire "version $v en service"', 'psql_admin < supabase/rollback/coupure.down.sql', /quitte le mode sur site/],
];

test('contre-épreuve : chaque protection retirée est signalée', () => {
  for (const [fichier, avant, apres, attendu] of RETRAITS) {
    const original = FICHIERS.get(fichier) ?? '';
    const altere = typeof avant === 'string' ? original.replace(avant, () => apres) : original.replace(avant, apres);
    assert.notEqual(altere, original, `contre-épreuve sans effet : ${fichier}, ${avant}`);
    const vus = defauts(new Map([...FICHIERS, [fichier, altere]]));
    assert.ok(vus.some((d) => attendu.test(d)), `non détecté : ${fichier}, ${avant} (vu : ${vus.join(' ; ') || 'rien'})`);
  }
});

test('réglages du client : gardés à la reprise et à la mise à jour, ceux du lot si le modèle change', () => {
  const r = spawnSync('bash', ['tests/installation-reglages.sh'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const fin = (nom: string): string | undefined => new RegExp(`^${nom} -> fichier : (.*)$`, 'm').exec(r.stdout)?.[1];
  assert.equal(fin('neuve'), '3B 5g 16384 port=443 gpu=non fils=8 capacite=2 tls=internal');
  assert.equal(fin('reprise sans option'), '3B 7g 8192 port=8443 gpu=oui fils=4 capacite=1 tls=internal');
  assert.match(fin('retour au processeur') ?? '', / gpu=non /);
  assert.match(r.stdout, /démarrage : 3B 7g 8192/);
  assert.match(r.stdout, /démarrage : 14B 13g 16384/);
  assert.match(fin('reprise autre modèle') ?? '', /^8B 9g 16384 /);
});
