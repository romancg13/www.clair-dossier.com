/**
 * Paquet de déploiement serveur de Max (deploy/max-serveur) : choix du plan, configuration générée, épinglages,
 * passerelle devant de FAUX llama-server et vLLM locaux, refus des projets de production, scripts shell en simulation.
 * Aucun réseau hors 127.0.0.1, aucun modèle chargé, aucune écriture système.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { choisirPlan, generer, genererCaddyfile, lireVersions, validerDomaine, validerIps, telechargements } from '../deploy/max-serveur/config.mjs';
import { creerPasserelle, validerRegistre } from '../scripts/max-souverain/passerelle.mjs';
import { verifierRef, verifierUrl, verifierJeton, RECETTE } from '../scripts/max-souverain/brancher-recette.mjs';

const DOSSIER = 'deploy/max-serveur';
const JETON = 'j'.repeat(40);
const CLE = 'c'.repeat(48);
const V = lireVersions();
const serveurs: http.Server[] = [];
after(() => { for (const s of serveurs) s.closeAllConnections?.(), s.close(); });

const ORACLE = { arch: 'arm64', ramMio: 11_900, gpu: null };
const materiel = (m: any) => ({ domaine: 'max.exemple.fr', materiel: m, moteur: 'auto', modele: 'auto' });

// ---------- choix du plan ----------

test('plan : A GPU (vLLM 14B/8B, llama.cpp CUDA sans FP8), B CPU 8B, C CPU 3B, refus explicites', () => {
  const cas: [any, string, string, string][] = [
    [{ arch: 'x64', ramMio: 64_000, gpu: { vramMio: 24_564, cc: 8.9 } }, 'vllm', '14b', 'A'], // L4 / RTX 4090
    [{ arch: 'x64', ramMio: 64_000, gpu: { vramMio: 16_384, cc: 8.6 } }, 'vllm', '8b', 'A'], // A4000-like
    [{ arch: 'x64', ramMio: 32_000, gpu: { vramMio: 15_360, cc: 7.5 } }, 'llama-cuda', '14b', 'A'], // T4 : pas de FP8
    [{ arch: 'x64', ramMio: 32_000, gpu: { vramMio: 8_192, cc: 8.6 } }, 'llama-cuda', '8b', 'A'],
    [ORACLE, 'llama-cpu', '8b', 'B'], // Oracle Always Free : 2 OCPU, 12 Go
    [{ arch: 'x64', ramMio: 7_800, gpu: null }, 'llama-cpu', '3b', 'C'],
    [{ arch: 'x64', ramMio: 32_000, gpu: null }, 'llama-cpu', '14b', 'B'],
  ];
  for (const [m, moteur, modele, plan] of cas) {
    const p = choisirPlan(m);
    assert.deepEqual([p.moteur, p.modele, p.plan], [moteur, modele, plan], JSON.stringify(m));
  }
  assert.equal(choisirPlan({ ...ORACLE, modele: '3b' }).plan, 'C');
  assert.throws(() => choisirPlan({ arch: 'x64', ramMio: 3_000, gpu: null }), /modèle auto indisponible/);
  assert.throws(() => choisirPlan({ ...ORACLE, moteur: 'vllm' }), /exige un GPU/);
  assert.throws(() => choisirPlan({ arch: 'x64', ramMio: 32_000, gpu: { vramMio: 15_360, cc: 7.5 }, moteur: 'vllm' }), /capacité de calcul/);
  assert.throws(() => choisirPlan({ ...ORACLE, modele: '14b' }), /mémoire insuffisante/);
  assert.throws(() => choisirPlan({ arch: 'riscv', ramMio: 32_000 }), /architecture/);
});

// ---------- configuration générée ----------

test('configuration : registre valide pour la passerelle, moteur et passerelle sur 127.0.0.1, unités durcies', () => {
  for (const m of [ORACLE, { arch: 'x64', ramMio: 64_000, gpu: { vramMio: 24_564, cc: 8.9 } }, { arch: 'x64', ramMio: 32_000, gpu: { vramMio: 15_360, cc: 7.5 } }]) {
    const { plan, fichiers } = generer(materiel(m));
    const r = JSON.parse(fichiers['registre.json']);
    validerRegistre(r); // la passerelle accepte le registre tel quel
    const a = r.amonts[plan.plan];
    assert.equal(a.url, 'http://127.0.0.1:8801');
    assert.equal(a.type, plan.moteur === 'vllm' ? 'vllm' : 'llama-server');
    assert.equal(a.nom_amont, plan.nom);
    assert.equal(a.cle_env, 'MAX_CLE_AMONT');
    assert.equal(a.licence, 'Apache-2.0');
    assert.match(a.sha, /^[0-9a-f]{40}$/);
    for (const e of Object.values<any>(r.efforts)) assert.deepEqual(e.plans, [plan.plan]);

    const moteur = fichiers['max-moteur.service'];
    if (plan.moteur === 'vllm') {
      assert.match(moteur, /--publish 127\.0\.0\.1:8801:8000/);
      assert.match(moteur, /vllm-openai@sha256:[0-9a-f]{64}/);
      assert.match(moteur, /--cap-drop ALL --security-opt no-new-privileges --read-only/);
      assert.match(moteur, /--tokenizer_mode mistral --config_format mistral --load_format mistral/);
      assert.match(moteur, /HF_HUB_OFFLINE=1/);
    } else {
      assert.match(moteur, /--host 127\.0\.0\.1 --port 8801/);
      assert.match(moteur, /--api-key-file \/etc\/max\/cle-amont/);
      assert.match(moteur, /^User=max-moteur$/m);
      assert.match(moteur, /^CapabilityBoundingSet=$/m);
      assert.match(moteur, /^IPAddressDeny=any$/m);
      assert.equal(/PrivateDevices=yes/.test(moteur), plan.moteur === 'llama-cpu', 'CUDA garde l’accès aux périphériques GPU');
    }
    const passerelle = fichiers['max-passerelle.service'];
    for (const d of ['User=max', 'NoNewPrivileges=yes', 'ProtectSystem=strict', 'PrivateTmp=yes', 'ProtectHome=yes', 'CapabilityBoundingSet=', 'MemoryMax=1536M', 'OMP_THREAD_LIMIT=1', 'Restart=always', 'IPAddressDeny=any', 'IPAddressAllow=localhost', 'MAX_JETON_FICHIER=/etc/max/jeton']) {
      assert.ok(passerelle.split('\n').some((l) => l === d || l.endsWith(d)), `passerelle : ${d}`);
    }
    assert.doesNotMatch(passerelle, /MemoryDenyWriteExecute/, 'V8 (JIT) incompatible');
    const caddy = fichiers['max-caddy.service'];
    assert.match(caddy, /^CapabilityBoundingSet=CAP_NET_BIND_SERVICE$/m);
    assert.match(caddy, /^MemoryDenyWriteExecute=yes$/m);
    assert.doesNotMatch(caddy, /IPAddressDeny/, 'Caddy doit joindre Let’s Encrypt');
    for (const [nom, contenu] of Object.entries(fichiers)) assert.doesNotMatch(contenu, /jjjjjjjj|cccccccc|sbp_/, `${nom} : aucun secret`);
  }
});

test('Caddy : admin coupé, seules les routes de l’API (OCR comprise), Host réécrit, corps borné par route, liste blanche facultative', () => {
  const c = genererCaddyfile({ domaine: 'max.exemple.fr', email: 'admin@exemple.fr' });
  assert.match(c, /admin off/);
  assert.match(c, /email admin@exemple\.fr/);
  assert.match(c, /^max\.exemple\.fr \{$/m);
  assert.match(c, /@hors_api not path \/v1\/chat\/completions \/v1\/ocr \/metriques \/sante/, 'POST /v1/ocr joignable (sinon 404 → « lecture non installée » sans alerte)');
  assert.match(c, /respond @hors_api 404/);
  assert.match(c, /reverse_proxy 127\.0\.0\.1:8787/);
  assert.match(c, /header_up Host \{upstream_hostport\}/);
  assert.match(c, /@ocr path \/v1\/ocr\n\trequest_body @ocr \{\n\t\tmax_size 31MiB/, 'scan de plus de 2 Mo accepté (la passerelle borne à 30 Mio)');
  assert.match(c, /@pas_ocr not path \/v1\/ocr\n\trequest_body @pas_ocr \{\n\t\tmax_size 2MB/);
  assert.doesNotMatch(c, /remote_ip/);
  const f = genererCaddyfile({ domaine: 'max.exemple.fr', ips: ['203.0.113.7', '2001:db8::/32'] });
  assert.match(f, /@hors_liste not remote_ip 203\.0\.113\.7 2001:db8::\/32/);
  assert.match(f, /respond @hors_liste 403/);
});

test('paramètres : domaine, IP et courriel validés (aucune injection dans les fichiers générés)', () => {
  assert.equal(validerDomaine('Max.Exemple.FR'), 'max.exemple.fr');
  for (const d of ['max.exemple.fr {\n}', 'exemple', '-a.fr', 'a..fr', 'max.exemple.fr;reboot', '', 'x'.repeat(64) + '.fr']) assert.throws(() => validerDomaine(d), /domaine/, d);
  assert.deepEqual(validerIps('1.2.3.4, 10.0.0.0/8'), ['1.2.3.4', '10.0.0.0/8']);
  for (const i of ['1.2.3.4/33', 'abc', '1.2.3.4/8/1', '1.2.3.4 }']) assert.throws(() => validerIps(i), /IP/, i);
  assert.throws(() => genererCaddyfile({ domaine: 'max.exemple.fr', email: 'a@b.fr}\n:80 {' }), /électronique/);
});

test('épinglages : sha256 et révisions complets, image par digest, modèles officiels Mistral AI, aucune étiquette mobile', () => {
  const valeurs = readFileSync(join(DOSSIER, 'versions.env'), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n');
  assert.doesNotMatch(valeurs, /latest|=main$|=master$/m);
  for (const [k, v] of Object.entries<string>(V)) {
    if (/SHA256/.test(k)) assert.match(v, /^[0-9a-f]{64}$/, k);
    if (/_REV$|COMMIT$/.test(k)) assert.match(v, /^[0-9a-f]{40}$/, k);
    if (/_REPO$/.test(k)) assert.match(v, /^mistralai\/Ministral-3-(14|8|3)B-Instruct-2512(-GGUF)?$/, k);
  }
  assert.match(V.VLLM_IMAGE, /^docker\.io\/vllm\/vllm-openai@sha256:[0-9a-f]{64}$/);
  assert.match(V.NODE_VERSION, /^24\.\d+\.\d+$/);
  for (const m of [ORACLE, { arch: 'x64', ramMio: 64_000, gpu: { vramMio: 24_564, cc: 8.9 } }]) {
    const t = telechargements(choisirPlan(m), V);
    assert.ok(t.length >= 1);
    for (const f of t) {
      assert.match(f.url, /^https:\/\/huggingface\.co\/mistralai\/[^/]+\/resolve\/[0-9a-f]{40}\//);
      assert.match(f.chemin, /^\/var\/lib\/max\/modeles\//);
    }
    assert.ok(t.some((f) => f.sha256 && /^[0-9a-f]{64}$/.test(f.sha256)), 'au moins le fichier de poids vérifié par sha256');
  }
});

// ---------- passerelle devant de faux llama-server et vLLM ----------

interface Faux { port: number; recus: { corps: any; autorisation: string | undefined }[] }

/** Faux moteur OpenAI-compatible : clé obligatoire, nom de modèle exact (vLLM), flux SSE comme les vrais. */
async function fauxMoteur(type: 'vllm' | 'llama-server' | 'mlx', nom: string): Promise<Faux> {
  const f: Faux = { port: 0, recus: [] };
  const s = http.createServer((req, res) => {
    if (req.url === '/health') return void res.writeHead(200).end('{}');
    let t = '';
    req.on('data', (c) => (t += c));
    req.on('end', () => {
      const corps = JSON.parse(t);
      f.recus.push({ corps, autorisation: req.headers.authorization });
      if (type !== 'mlx' && req.headers.authorization !== `Bearer ${CLE}`) return void res.writeHead(401).end('{"error":"cle"}');
      if (type === 'vllm' && corps.model !== nom) return void res.writeHead(404).end('{"error":"modele inconnu"}');
      const texte = corps.response_format?.type === 'json_object' ? '{"ok":true}' : `réponse de ${type}`;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ id: 'x', model: corps.model, choices: [{ index: 0, delta: { content: texte } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ id: 'x', model: corps.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ id: 'x', model: corps.model, choices: [], usage: { prompt_tokens: 9, completion_tokens: 4 } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  serveurs.push(s);
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  f.port = (s.address() as any).port;
  return f;
}

async function passerelleDevant(registre: any, env: Record<string, string> = { MAX_CLE_AMONT: CLE }) {
  const p = creerPasserelle({ registre, jeton: JETON, options: { sondeMs: 0 }, journal: () => {}, env });
  const port = await p.ecouter(0, '127.0.0.1');
  serveurs.push(p.serveur);
  return (corps: any) => fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${JETON}`, 'content-type': 'application/json' }, body: JSON.stringify(corps) });
}

const registreVers = (m: any, port: number) => {
  const r = JSON.parse(generer(materiel(m)).fichiers['registre.json']);
  for (const a of Object.values<any>(r.amonts)) a.url = `http://127.0.0.1:${port}`;
  return r;
};

test('amont vLLM : nom servi, clé interne en en-tête, response_format relayé, réponse au format OpenAI', async () => {
  const GPU = { arch: 'x64', ramMio: 64_000, gpu: { vramMio: 24_564, cc: 8.9 } };
  const v = await fauxMoteur('vllm', 'ministral-3-14b');
  const appel = await passerelleDevant(registreVers(GPU, v.port));
  const r = await appel({ model: 'max-normal', messages: [{ role: 'user', content: 'Extrais.' }], response_format: { type: 'json_object' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-max-model'), 'mistralai/Ministral-3-14B-Instruct-2512');
  const o = await r.json();
  assert.equal(o.choices[0].message.content, '{"ok":true}');
  assert.equal(o.model, 'max-normal', 'identifiant LOGIQUE rendu au client');
  const { corps, autorisation } = v.recus[0];
  assert.equal(autorisation, `Bearer ${CLE}`);
  assert.equal(corps.model, 'ministral-3-14b');
  assert.deepEqual(corps.response_format, { type: 'json_object' });
  assert.equal(corps.stream, true);
  assert.equal(corps.chat_template_kwargs, undefined);
});

test('amont llama-server : alias envoyé, clé interne, diffusion relayée ; mauvaise clé → 503 sans fuite', async () => {
  const l = await fauxMoteur('llama-server', 'ministral-3-8b');
  const appel = await passerelleDevant(registreVers(ORACLE, l.port));
  const r = await appel({ model: 'max-minimal', stream: true, messages: [{ role: 'user', content: 'Bonjour' }] });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /réponse de llama-server/);
  assert.equal(l.recus[0].corps.model, 'ministral-3-8b');
  assert.equal(l.recus[0].corps.response_format, undefined);
  assert.equal(l.recus[0].autorisation, `Bearer ${CLE}`);

  const mauvaise = await passerelleDevant(registreVers(ORACLE, l.port), { MAX_CLE_AMONT: 'z'.repeat(48) });
  const k = await mauvaise({ model: 'max-minimal', messages: [{ role: 'user', content: 'Bonjour' }] });
  assert.equal(k.status, 503);
  assert.doesNotMatch(await k.text(), /zzzz|cccc|cle/);
});

test('amont mlx inchangé : default_model, ni clé ni response_format (consigne système seule)', async () => {
  const m = await fauxMoteur('mlx', 'default_model');
  const registre = JSON.parse(readFileSync('scripts/max-souverain/registre.json', 'utf8'));
  registre.amonts = { A: { ...registre.amonts.A, url: `http://127.0.0.1:${m.port}` } };
  for (const e of Object.values<any>(registre.efforts)) e.plans = ['A'];
  const appel = await passerelleDevant(registre, {});
  const r = await appel({ model: 'max-normal', messages: [{ role: 'user', content: 'x' }], response_format: { type: 'json_object' } });
  assert.equal(r.status, 200);
  const { corps, autorisation } = m.recus[0];
  assert.equal(corps.model, 'default_model');
  assert.equal(corps.response_format, undefined);
  assert.equal(autorisation, undefined);
  assert.match(corps.messages[0].content, /JSON valide/);
});

test('registre : type inconnu, vLLM sans nom servi, cle_env absente de l’environnement → refus au démarrage', () => {
  const base = JSON.parse(generer(materiel(ORACLE)).fichiers['registre.json']);
  const avec = (modif: any) => ({ ...base, amonts: { B: { ...base.amonts.B, ...modif } } });
  assert.throws(() => validerRegistre(avec({ type: 'ollama' })), /type d'amont inconnu/);
  assert.throws(() => validerRegistre(avec({ type: 'vllm', nom_amont: undefined })), /sans nom_amont/);
  assert.throws(() => validerRegistre(avec({ nom_amont: 'a b' })), /nom_amont invalide/);
  assert.throws(() => validerRegistre(avec({ cle_env: 'cle-min' })), /cle_env invalide/);
  assert.throws(() => creerPasserelle({ registre: base, jeton: JETON, options: { sondeMs: 0 }, env: {} }), /clé d'amont MAX_CLE_AMONT absente/);
});

// ---------- branchement de la recette ----------

test('brancher-recette : production refusée explicitement, seule la recette acceptée, adresses non souveraines refusées', () => {
  assert.throws(() => verifierRef('buzgokfmxpmyceppvjpp'), /REFUS : buzgokfmxpmyceppvjpp est un projet de PRODUCTION/);
  assert.throws(() => verifierRef('fqgorejfxfjavyejbaqh'), /REFUS : fqgorejfxfjavyejbaqh est un projet de PRODUCTION/);
  assert.throws(() => verifierRef('abcdefghijklmnopqrst'), /REFUS : projet inconnu/);
  assert.equal(verifierRef(RECETTE), 'vqtqlctjgfjngkqzvtzx');
  assert.equal(verifierUrl('https://max.exemple.fr/'), 'https://max.exemple.fr');
  for (const u of ['http://max.exemple.fr', 'https://abc.trycloudflare.com', 'https://x.ngrok-free.app', 'https://api.anthropic.com', 'https://127.0.0.1', 'https://localhost', 'https://192.168.1.5', 'https://max.exemple.fr/v1', 'https://u:p@max.exemple.fr', 'pas une url']) {
    assert.throws(() => verifierUrl(u), /MAX_INFERENCE_URL/, u);
  }
  assert.throws(() => verifierJeton('court'), /MAX_INFERENCE_TOKEN/);
  assert.equal(verifierJeton(JETON), JETON);
});

const script = (args: string[], env: Record<string, string>) => spawnSync(process.execPath, ['scripts/max-souverain/brancher-recette.mjs', ...args], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...env } });

test('brancher-recette (processus) : simulation sans réseau ni secret affiché ; production → code 2', () => {
  const env = { MAX_INFERENCE_URL: 'https://max.exemple.invalid', MAX_INFERENCE_TOKEN: JETON, SUPABASE_ACCESS_TOKEN: 'sbp_' + 'x'.repeat(40) };
  const sim = script([], env); // domaine .invalid : le moindre appel réseau échouerait
  assert.equal(sim.status, 0, sim.stderr);
  assert.match(sim.stdout, /SIMULATION/);
  assert.match(sim.stdout, /MAX_INFERENCE_TOKEN=\(40 caractères, non affiché\)/);
  assert.doesNotMatch(sim.stdout + sim.stderr, /jjjjjjjjjj|sbp_x/);
  const prod = script(['--ref=buzgokfmxpmyceppvjpp', '--appliquer'], env);
  assert.equal(prod.status, 2);
  assert.match(prod.stderr, /REFUS/);
  assert.doesNotMatch(prod.stdout + prod.stderr, /jjjjjjjjjj|sbp_x/);
  const tunnel = script([], { ...env, MAX_INFERENCE_URL: 'https://abc.trycloudflare.com' });
  assert.equal(tunnel.status, 1);
  assert.match(tunnel.stderr, /tunnel/);
});

test('brancher-recette : coupe-circuit --regles sans URL ni jeton (production refusée) ; secours B validé et masqué', () => {
  const coupe = script(['--regles'], {});
  assert.equal(coupe.status, 0, coupe.stderr);
  assert.match(coupe.stdout, /MAX_PROVIDER=regles — SIMULATION/);
  const prod = script(['--regles', '--ref=buzgokfmxpmyceppvjpp', '--appliquer'], { SUPABASE_ACCESS_TOKEN: 'sbp_' + 'x'.repeat(40) });
  assert.equal(prod.status, 2);
  const env = { MAX_INFERENCE_URL: 'https://max.exemple.invalid', MAX_INFERENCE_TOKEN: JETON };
  const b = script([], { ...env, MAX_INFERENCE_URL_B: 'https://secours.exemple.invalid', MAX_INFERENCE_TOKEN_B: 'k'.repeat(40) });
  assert.equal(b.status, 0, b.stderr);
  assert.match(b.stdout, /MAX_INFERENCE_URL_B=https:\/\/secours\.exemple\.invalid, MAX_INFERENCE_TOKEN_B=\(40 caractères, non affiché\)/);
  assert.doesNotMatch(b.stdout + b.stderr, /kkkkkkkkkk/);
  assert.equal(script([], { ...env, MAX_INFERENCE_URL_B: 'https://secours.exemple.invalid' }).status, 1, 'secours sans jeton refusé');
  assert.equal(script([], { ...env, MAX_INFERENCE_URL_B: 'https://abc.ngrok.io', MAX_INFERENCE_TOKEN_B: 'k'.repeat(40) }).status, 1, 'secours par tunnel refusé');
});

// ---------- scripts shell ----------

const scripts = readdirSync(DOSSIER).filter((f) => f.endsWith('.sh'));

test('shell : syntaxe bash de chaque script (shellcheck en plus s’il est installé)', (t) => {
  assert.deepEqual(scripts.sort(), ['desinstaller.sh', 'envoyer.sh', 'installer.sh', 'rotation-jeton.sh', 'sauvegarde.sh', 'verifier.sh']);
  for (const f of scripts) {
    const r = spawnSync('bash', ['-n', join(DOSSIER, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${f} : ${r.stderr}`);
    assert.doesNotMatch(readFileSync(join(DOSSIER, f), 'utf8'), /rm -rf|set -x/, `${f} : ni rm -rf ni trace des commandes`);
  }
  const sc = spawnSync('shellcheck', ['--version']);
  if (sc.error) return t.diagnostic('shellcheck absent : contrôle de syntaxe bash seulement');
  const r = spawnSync('shellcheck', ['-S', 'error', ...scripts.map((f) => join(DOSSIER, f))], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
});

const installer = (args: string[]) => spawnSync('bash', [join(DOSSIER, 'installer.sh'), ...args], { encoding: 'utf8', env: { ...process.env, TMPDIR: process.env.TMPDIR ?? tmpdir() } });

test('installer.sh : simulation par défaut (plans B et A), aucune action réelle, domaine invalide refusé', () => {
  const b = installer(['--domaine', 'max.exemple.fr', '--materiel', 'arm64:11900:0:0']);
  assert.equal(b.status, 0, b.stderr);
  assert.match(b.stdout, /SIMULATION \(aucune modification\)/);
  assert.match(b.stdout, /plan B : moteur llama-cpu, modèle ministral-3-8b/);
  assert.match(b.stdout, /llama-b12329-bin-ubuntu-arm64\.tar\.gz \(sha256 bc7aad93c503/);
  assert.match(b.stdout, /Ministral-3-8B-Instruct-2512-Q4_K_M\.gguf/);
  assert.match(b.stdout, /ufw default deny incoming/);
  for (const l of b.stdout.split('\n').filter((x) => /apt-get|useradd|ufw|systemctl|télécharger|écrire /.test(x))) assert.match(l, /\[simulation\]/, l);
  assert.doesNotMatch(b.stdout, /✔ écrit|installé$/m);

  const a = installer(['--domaine', 'max.exemple.fr', '--materiel', 'x64:64000:24564:8.9']);
  assert.equal(a.status, 0, a.stderr);
  assert.match(a.stdout, /plan A : moteur vllm, modèle ministral-3-14b/);
  assert.match(a.stdout, /docker pull docker\.io\/vllm\/vllm-openai@sha256:/);
  assert.match(a.stdout, /consolidated\.safetensors/);

  const mauvais = installer(['--domaine', 'max.exemple.fr;reboot']);
  assert.notEqual(mauvais.status, 0);
  assert.match(mauvais.stderr, /domaine invalide/);
});

test('envoyer.sh cloud-init : marqueurs remplacés hors commentaires, YAML fermé, refus au-delà de la limite d’hébergeur', () => {
  const d = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'max-cle-'));
  const cle = join(d, 'cle.pub');
  writeFileSync(cle, 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITestTestTestTestTestTestTestTestTestTest admin@poste\n');
  const env = { ...process.env, TMPDIR: d };
  const trop = spawnSync('bash', [join(DOSSIER, 'envoyer.sh'), 'cloud-init', '--domaine', 'max.exemple.fr', '--cle-ssh', cle], { encoding: 'utf8', env });
  assert.equal(trop.status, 1);
  assert.match(trop.stderr, /limite de l'hébergeur/);
  const r = spawnSync('bash', [join(DOSSIER, 'envoyer.sh'), 'cloud-init', '--domaine', 'max.exemple.fr', '--cle-ssh', cle, '--email', 'admin@exemple.fr', '--limite', '200000'], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  const utiles = r.stdout.split('\n').filter((l) => !l.startsWith('#'));
  assert.equal(utiles.filter((l) => /__[A-Z_]+__/.test(l)).length, 0, 'aucun marqueur restant');
  assert.match(r.stdout, /^#cloud-config/);
  assert.match(r.stdout, /ssh_pwauth: false/);
  assert.match(r.stdout, /installer\.sh --domaine max\.exemple\.fr --email admin@exemple\.fr --appliquer/);
  assert.match(r.stdout, /content: [A-Za-z0-9+/=]{1000,}$/m);
  const injection = spawnSync('bash', [join(DOSSIER, 'envoyer.sh'), 'cloud-init', '--domaine', 'max.exemple.fr', '--cle-ssh', cle, '--email', 'a@b.fr";reboot;"'], { encoding: 'utf8', env });
  assert.notEqual(injection.status, 0);
});
