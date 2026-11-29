// Jeu de dossiers fictifs de la démonstration, à appeler depuis seedDemo :
//
//   await seedDossiers({ asService, demoFiles, comptes: { artisan: idA, pme: idB, cabinet: idC } });
//
// Pour chaque dossier : pièces composées (pieces.ts) et déposées, puis — selon son état — lecture,
// synthèse et six documents PRODUITS PAR LE MOTEUR (aucun résultat écrit à la main), ou travaux
// laissés en file pour être traités sous les yeux du visiteur.
import { safeFileName } from '../../../../supabase/functions/_shared/ai-pipeline.ts';
import { adapterFichiers, adapterSql, creerWorkerDemo, type Fichiers, type SocleDemo, type Sql } from '../../engine/worker.ts';
import { catalogue, type Etat, type Profil } from './catalogue.ts';
import { calendrier, fabriquer } from './pieces.ts';

export { catalogue, type DossierFictif, type Etat, type Profil } from './catalogue.ts';
export { calendrier, fabriquer, type Fichier, type PieceFictive } from './pieces.ts';

export type SeedCtx = ({ sql: Sql; fichiers: Fichiers } | Pick<SocleDemo, 'asService' | 'demoFiles'>) & {
  /** Compte (auth.users.id) de chaque profil à peupler ; un profil absent est ignoré. */
  comptes: Partial<Record<Profil, string>>;
  /** Jour de référence des dates relatives. Défaut : aujourd'hui (jour du visiteur). */
  aujourdHui?: Date;
};

export interface DossierSeme {
  profil: Profil;
  titre: string;
  id: string;
  etat: Etat;
}

const STATUT: Record<Etat, string> = { analyse: 'en-cours', en_cours: 'en-cours', brouillon: 'brouillon', archive: 'archive' };
/** Version des conditions inscrite à l'activation de l'analyse sur les dossiers fictifs. */
const CONDITIONS = 'demonstration';

/** Crée les dossiers fictifs des profils demandés. Rejouable : un dossier déjà présent (même compte, même titre) est laissé tel quel. */
export async function seedDossiers(ctx: SeedCtx): Promise<DossierSeme[]> {
  const sql = 'sql' in ctx ? ctx.sql : adapterSql(ctx.asService);
  const fichiers = 'fichiers' in ctx ? ctx.fichiers : adapterFichiers(ctx.demoFiles);
  const jour = ctx.aujourdHui ?? new Date();
  const c = calendrier(jour);
  const moteur = creerWorkerDemo({ sql, fichiers, maintenant: () => jour, delais: { lectureMs: 0, syntheseMs: 0 } });
  const activer = (dossier: string, compte: string) =>
    sql(`insert into public.dossier_ai_settings (dossier_id, user_id, enabled_at, enabled_by, terms_version, review_mode) values ($1, $2, now(), $2, $3, 'auto')
         on conflict (dossier_id) do nothing`, [dossier, compte, CONDITIONS]);
  const semes: DossierSeme[] = [];

  for (const d of catalogue(c)) {
    const compte = ctx.comptes[d.profil];
    if (!compte) continue;
    if ((await sql('select 1 as x from public.dossiers where user_id = $1 and title = $2 limit 1', [compte, d.titre])).length) continue;
    const [{ id }] = await sql<{ id: string }>(
      `insert into public.dossiers (user_id, typology, title, status, created_at, updated_at) values ($1, $2, $3, $4, $5::timestamptz, $5::timestamptz) returning id`,
      [compte, d.typologie, d.titre, STATUT[d.etat], c.jour(d.cree).toISOString()]);
    // « En cours d'analyse » : analyse activée AVANT le dépôt, la base met elle-même les travaux en file.
    if (d.etat === 'en_cours') await activer(id, compte);
    for (const [i, p] of d.pieces.entries()) {
      const f = await fabriquer(p, c);
      const chemin = `${compte}/${id}/${String(i + 1).padStart(2, '0')}-${safeFileName(f.nom)}`;
      await fichiers.ecrire(chemin, f.octets, f.mime);
      await sql(`insert into public.dossier_documents (dossier_id, user_id, file_path, file_name, size_bytes, kind, created_at) values ($1, $2, $3, $4, $5, 'piece', $6::timestamptz)`,
        [id, compte, chemin, f.nom, f.octets.byteLength, new Date(c.jour(p.depot).getTime() + i * 60_000).toISOString()]);
    }
    if (d.etat === 'analyse' || d.etat === 'archive') {
      // Résultats prêts : lus et rédigés par le moteur, puis analyse activée (un nouveau dépôt du visiteur relancera une révision).
      await moteur.analyserDossier(id, 'auto');
      await activer(id, compte);
      // Si le compte analyse déjà chaque nouvelle pièce, la base a mis ces lectures en file : elles viennent d'être faites.
      await sql(`update public.ai_jobs set status = 'cancelled', finished_at = now(), updated_at = now() where dossier_id = $1 and status in ('queued', 'running')`, [id]);
    } else if (d.etat === 'en_cours' && !(await sql(`select 1 as x from public.ai_jobs where dossier_id = $1 and status in ('queued', 'running') limit 1`, [id])).length) {
      // La base n'a rien mis en file (interrupteur général fermé, abonnement absent) : mêmes travaux, posés ici.
      await sql(`insert into public.ai_jobs (dossier_id, user_id, kind, document_id)
                 select dossier_id, user_id, 'extract', id from public.dossier_documents where dossier_id = $1 and kind = 'piece' and deleted_at is null`, [id]);
      await sql(`insert into public.ai_jobs (dossier_id, user_id, kind, run_after) values ($1, $2, 'consolidate', now() + interval '90 seconds')`, [id, compte]);
    }
    semes.push({ profil: d.profil, titre: d.titre, id, etat: d.etat });
  }
  return semes;
}
