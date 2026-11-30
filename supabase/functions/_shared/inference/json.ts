// Sorties structurées SANS « tool use » natif (plan B robuste) : les modèles ouverts locaux ne garantissent ni
// JSON ni appel d'outil. Consignes + schéma JSON compact dans le message système, extraction du premier objet
// JSON de la réponse, validation par les validateurs EXISTANTS, réparation en un seul nouvel essai avec le
// message d'erreur ; au-delà, l'appelant se replie sur les règles (plan C). Pur, sans dépendance.
import { ErreurInference, type Demande, type Fournisseur, type Plan, type Usage, type Validateur } from './contrat.ts';

/**
 * Premier objet JSON d'un texte : blocs ```json tolérés, texte avant/après ignoré, accolades équilibrées en
 * tenant compte des chaînes. null si aucun objet lisible. Ne « répare » rien : un JSON invalide reste invalide.
 */
export function premierObjetJson(texte: string): Record<string, unknown> | null {
  for (let debut = texte.indexOf('{'); debut !== -1; debut = texte.indexOf('{', debut + 1)) {
    let profondeur = 0;
    let chaine = false;
    let echappe = false;
    for (let i = debut; i < texte.length; i++) {
      const c = texte[i];
      if (chaine) {
        if (echappe) echappe = false;
        else if (c === '\\') echappe = true;
        else if (c === '"') chaine = false;
        continue;
      }
      if (c === '"') chaine = true;
      else if (c === '{') profondeur++;
      else if (c === '}' && --profondeur === 0) {
        try {
          const v = JSON.parse(texte.slice(debut, i + 1));
          if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
        } catch {
          // Objet mal formé : on essaie l'accolade ouvrante suivante.
        }
        break;
      }
    }
  }
  return null;
}

/**
 * Complète au premier niveau les tableaux OMIS que le schéma exige (« dates » absent → []) : un modèle local
 * oublie volontiers une rubrique vide. Rien n'est inventé : seule l'absence devient une liste vide.
 */
export function completerTableaux(obj: Record<string, unknown>, schemaJson: unknown): Record<string, unknown> {
  const props = (schemaJson as { properties?: Record<string, { type?: unknown }> } | null)?.properties;
  if (!props) return obj;
  const out = { ...obj };
  for (const [k, p] of Object.entries(props)) if (out[k] === undefined && p?.type === 'array') out[k] = [];
  return out;
}

/** Consignes de forme ajoutées au message système (schéma compact, une ligne). */
export function consigneJson(schemaJson: unknown): string {
  return `\n\nFORMAT DE SORTIE OBLIGATOIRE : réponds UNIQUEMENT par UN objet JSON valide (aucun texte avant ni après, aucun commentaire), conforme à ce schéma JSON : ${JSON.stringify(schemaJson)}`;
}

export type ResultatJson<T> =
  | { ok: true; data: T; modele: string; plan: Plan; usage: Usage; dureeMs: number; essais: number }
  | { ok: false; erreur: string; modele: string | null; plan: Plan | null; usage: Usage; dureeMs: number; essais: number };

/**
 * Génération JSON validée, réparée UNE fois. N'échoue jamais par exception sur une erreur d'inférence : l'échec
 * est rendu (avec l'usage et la durée déjà consommés) pour que l'appelant enregistre le calcul et se replie.
 * Une ErreurHoteInterdit (garde souveraine) n'est jamais avalée.
 */
export async function genererJson<T>(fournisseur: Fournisseur, d: Omit<Demande, 'json'>, schemaJson: unknown, valider: Validateur<T>): Promise<ResultatJson<T>> {
  const usage: Usage = { entree: 0, sortie: 0 };
  let dureeMs = 0;
  let modele: string | null = null;
  let plan: Plan | null = null;
  let messages = d.messages;
  let erreur = 'aucune réponse';
  // Diffusion : un texte déjà parti puis rejeté (réparation) est signalé à l'appelant pour qu'il l'efface.
  let diffuse = false;
  const onTexte = d.onTexte ? (t: string) => ((diffuse = true), d.onTexte!(t)) : undefined;
  for (let essai = 1; essai <= 2; essai++) {
    let texte: string;
    if (diffuse) {
      diffuse = false;
      d.onReprise?.();
    }
    try {
      const r = await fournisseur.generer({ ...d, onTexte, systeme: d.systeme + consigneJson(schemaJson), messages, json: true });
      usage.entree += r.usage.entree;
      usage.sortie += r.usage.sortie;
      dureeMs += r.dureeMs;
      modele = r.modele;
      plan = r.plan;
      if (r.coupe) {
        // Sortie coupée : la même demande serait coupée de même ; inutile de « réparer ».
        return { ok: false, erreur: 'sortie coupée à la longueur maximale', modele, plan, usage, dureeMs, essais: essai };
      }
      texte = r.texte;
    } catch (e) {
      if (!(e instanceof ErreurInference)) throw e;
      dureeMs += e.dureeMs;
      return { ok: false, erreur: e.message, modele, plan, usage, dureeMs, essais: essai };
    }
    const objet = premierObjetJson(texte);
    if (!objet) erreur = 'aucun objet JSON lisible dans la réponse';
    else {
      const v = valider(completerTableaux(objet, schemaJson));
      if (v.ok) return { ok: true, data: v.data, modele: modele!, plan: plan!, usage, dureeMs, essais: essai };
      erreur = v.error;
    }
    // Réparation : la réponse fautive et l'erreur exacte, une seule fois.
    messages = [
      ...d.messages,
      { role: 'assistant', content: texte.slice(0, 12_000) },
      { role: 'user', content: `Ta réponse n'est pas valide : ${erreur.slice(0, 600)}. Rends UNIQUEMENT l'objet JSON corrigé, conforme au schéma, sans autre texte.` },
    ];
  }
  return { ok: false, erreur: `sortie non conforme après réparation : ${erreur.slice(0, 300)}`, modele, plan, usage, dureeMs, essais: 2 };
}
