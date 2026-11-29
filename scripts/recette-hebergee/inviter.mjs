#!/usr/bin/env node
/**
 * Invitation d'un testeur de la recette hébergée privée (docs/recette/RECETTE_HEBERGEE.md).
 *
 *   node scripts/recette-hebergee/inviter.mjs testeur@exemple.fr --ref=<ref recette> --site=https://<site recette> [--jours=7]
 *   node scripts/recette-hebergee/inviter.mjs testeur@exemple.fr --ref=… --site=… --revoquer
 *   node scripts/recette-hebergee/inviter.mjs --liste --ref=… --site=…
 *
 * Exige SUPABASE_ACCESS_TOKEN (compte du projet de RECETTE). Le lien privé est imprimé UNE fois :
 * la base n'en garde que l'empreinte sha256 — à transmettre au testeur par un canal privé.
 * Aucun e-mail n'est envoyé par ce script.
 */
import { lienEssai, litteral, verifierRef, verifierSite } from './lib.mjs';

const arg = (nom) => process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3);
const email = process.argv.slice(2).find((a) => !a.startsWith('--'));
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN ?? '';

let REF;
let SITE;
try {
  REF = verifierRef(arg('ref') ?? process.env.RECETTE_SUPABASE_REF);
  SITE = verifierSite(arg('site') ?? process.env.RECETTE_SITE_URL);
} catch (e) {
  console.error(`✖ ${e.message}`);
  process.exit(2);
}
if (!TOKEN) {
  console.error('✖ SUPABASE_ACCESS_TOKEN absent (compte du projet de RECETTE).');
  process.exit(2);
}

async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`HTTP ${res.status}${json?.message ? ` — ${String(json.message).slice(0, 300)}` : ''}`);
  return json ?? [];
}

try {
  if (process.argv.includes('--liste')) {
    const rows = await sql('select email, status, expires_at, uses, consent_at is not null as accord from public.tester_invitations order by created_at desc limit 100');
    for (const r of rows) console.log(`${r.status.padEnd(9)} ${String(r.email ?? '(effacée)').padEnd(40)} fin ${r.expires_at}  entrées ${r.uses}  accord ${r.accord ? 'oui' : 'non'}`);
    if (!rows.length) console.log('Aucune invitation.');
  } else if (!email) {
    console.error('✖ Adresse du testeur manquante.');
    process.exit(2);
  } else if (process.argv.includes('--revoquer')) {
    const rows = await sql(
      `select public.tester_invitation_revoke(id) as ok from public.tester_invitations where email = lower(btrim(${litteral(email)})) and status = 'active'`,
    );
    console.log(rows.some((r) => r.ok) ? `✔ Invitation révoquée : ${email} (accès coupé, effacement au prochain passage quotidien).` : `· Aucune invitation active pour ${email}.`);
  } else {
    const jours = Number(arg('jours') ?? 7);
    const [r] = await sql(`select * from public.tester_invitation_create(${litteral(email)}, ${Number.isInteger(jours) ? jours : 7}, null)`);
    console.log(`✔ Invitation créée pour ${email} — expire le ${r.expires_at}.`);
    console.log('Lien privé (affiché une seule fois, à transmettre par un canal privé) :');
    console.log(`  ${lienEssai(SITE, r.jeton)}`);
    console.log(`Espace du testeur ensuite (export, suppression, avis) : ${SITE}/essai`);
  }
} catch (e) {
  console.error(`✖ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
