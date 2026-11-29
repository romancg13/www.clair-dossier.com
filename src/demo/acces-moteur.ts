// Fine couche entre le socle de démonstration (serveur + fichiers) et le moteur d'analyse (src/demo/engine) :
// le moteur parle en « requête → lignes » et en chemins du bucket « documents » ; le socle parle en
// transactions sous un rôle et en clés « bucket/chemin ». Utilisée dans le navigateur (src/demo/moteur.ts)
// et à la construction de l'image (src/demo/seed), sous Node. Aucune dépendance au navigateur.
import type { Fichiers, Sql } from './engine/worker.ts';
import type { DemoFiles, DemoServer } from './server/index.ts';

const BUCKET = 'documents';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AccesMoteur {
  /** Requête avec le rôle de service, comme le worker réel (les fonctions SQL du moteur l'exigent). */
  sql: Sql;
  /** Fichiers du bucket « documents » : la ligne storage.objects est tenue à jour, pour que le site puisse les ouvrir. */
  fichiers: Fichiers;
}

export function accesMoteur(server: Pick<DemoServer, 'asService'>, files: DemoFiles): AccesMoteur {
  const sql: Sql = <T>(q: string, p?: unknown[]) => server.asService(async (tx) => (await tx.query<T>(q, p)).rows);
  return {
    sql,
    fichiers: {
      lire: async (chemin) => {
        const blob = await files.get(`${BUCKET}/${chemin}`);
        return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
      },
      ecrire: async (chemin, octets, type) => {
        const mimetype = type || 'application/octet-stream';
        // Titulaire = premier segment du chemin qui est un identifiant (« ai-review/<compte>/… » compris).
        const titulaire = chemin.split('/').find((s) => UUID.test(s)) ?? null;
        await sql(
          `insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, $3, $4::text::jsonb)
           on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now()`,
          [BUCKET, chemin, titulaire, JSON.stringify({ size: octets.byteLength, mimetype, cacheControl: 'max-age=3600' })],
        );
        await files.put(`${BUCKET}/${chemin}`, new Blob([octets as BlobPart], { type: mimetype }));
      },
      supprimer: async (chemins) => {
        if (!chemins.length) return;
        await sql('delete from storage.objects where bucket_id = $1 and name = any($2::text[])', [BUCKET, chemins]);
        for (const c of chemins) await files.delete(`${BUCKET}/${c}`);
      },
    },
  };
}
