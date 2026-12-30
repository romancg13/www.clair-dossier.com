#!/usr/bin/env node
// Bloque une publication du site devant une base qui pourrait encore transmettre des pièces.
// Deux fonctions prouvent les migrations 20261230100000 (coupure) et 20261230110000 (droits). Appel anonyme,
// sans donnée : fonction absente = 404 PGRST202 ; présente = refus de droit (401/403) ou réponse.
import { pathToFileURL } from 'node:url';

const FONCTIONS = ['moteur_etat', 'mes_organisations'];

export async function manquantes(url, cle, appeler = fetch) {
  const absentes = [];
  for (const nom of FONCTIONS) {
    const r = await appeler(`${url}/rest/v1/rpc/${nom}`, {
      method: 'POST', headers: { apikey: cle, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15000),
    });
    const code = (await r.json().catch(() => null))?.code;
    if (r.ok || code === '42501') continue;
    if (code === 'PGRST202') absentes.push(nom);
    else throw new Error(`réponse inattendue de la base (${nom} : ${r.status} ${code ?? ''})`);
  }
  return absentes;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: cle } = process.env;
  try {
    if (!url || !cle) throw new Error('VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont requises');
    const absentes = await manquantes(url, cle);
    if (absentes.length) throw new Error(`migrations 20261230* absentes (${absentes.join(', ')}) : appliquer la base AVANT le site`);
    console.log('Coupure des envois externes et droits par dossier : présents dans la base.');
  } catch (e) {
    console.error(`PUBLICATION REFUSÉE : ${e.message}`);
    process.exit(1);
  }
}
