// Lecture d'une pièce par la fonction « fichier » : le serveur revérifie le droit à CHAQUE appel et ne remet
// aucun lien durable. Le navigateur ne garde qu'une adresse « blob: », révoquée ensuite.
// Tant que la fonction n'est pas en service, le titulaire (et lui seul) garde son ancien lien signé.

export interface PageImage {
  /** Adresse « blob: » de l'image : à libérer par l'appelant (URL.revokeObjectURL). */
  url: string;
  pages: number;
}

export class FichierErreur extends Error {
  constructor(readonly code: string) {
    super(MESSAGES[code] ?? MESSAGES.indisponible);
    this.name = "FichierErreur";
  }
}

const MESSAGES: Record<string, string> = {
  unauthorized: "Votre session a expiré. Reconnectez-vous, puis réessayez.",
  acces_refuse: "Accès refusé : ce fichier ne vous est pas ouvert, ou votre accès a pris fin.",
  fichier_absent: "Fichier introuvable dans le stockage : il doit être réimporté.",
  page_absente: "Cette page n'existe pas dans le document.",
  trop_volumineux: "Document trop volumineux pour être affiché page par page.",
  protege: "Document protégé par un mot de passe : il ne peut pas être affiché.",
  apercu_impossible: "Ce document ne peut pas être affiché page par page.",
  delai_depasse: "L'affichage a pris trop de temps. Réessayez dans un instant.",
  occupe: "Plusieurs documents sont en cours d'ouverture. Réessayez dans un instant.",
  fonction_absente: "L'affichage page par page n'est pas encore en service.",
  reseau: "Connexion impossible. Vérifiez votre réseau, puis réessayez.",
  indisponible: "Service momentanément indisponible. Réessayez dans un instant.",
};

/** Ce dont le module a besoin ; remplacé dans les tests. */
export interface AccesFichier {
  base(): { url: string; cle: string };
  fetch: typeof fetch;
  session(): Promise<{ jeton: string; utilisateur: string } | null>;
  /** piece_ouvrir appelée directement ; « absente » = migration non installée, null = base injoignable. */
  role(documentId: string): Promise<string | "absente" | null>;
  piece(documentId: string): Promise<{ user_id: string; file_path: string; file_name: string } | null>;
  /** Ancien lien signé de courte durée, avec consigne de téléchargement. */
  lienSigne(chemin: string, nom: string): Promise<string | "absent" | null>;
  telecharger(url: string, nom: string): void;
}

/** 404 rendus par la fonction elle-même ; tout autre 404 vient de la passerelle : fonction absente. */
const ABSENCES_CONNUES = new Set(["fichier_absent", "page_absente"]);
const DUREE_BLOB_MS = 60_000;

export function creerFichier(a: AccesFichier) {
  async function appeler(documentId: string, usage: "original" | "page", page: number, signal?: AbortSignal): Promise<Response> {
    const s = await a.session();
    if (!s) throw new FichierErreur("unauthorized");
    const { url, cle } = a.base();
    const q = new URLSearchParams({ document: documentId, usage, ...(usage === "page" ? { page: String(page) } : {}) });
    let r: Response;
    try {
      r = await a.fetch(`${url.replace(/\/+$/, "")}/functions/v1/fichier?${q}`, {
        headers: { Authorization: `Bearer ${s.jeton}`, apikey: cle },
        cache: "no-store",
        signal,
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new FichierErreur("reseau");
    }
    if (r.ok) return r;
    const corps = (await r.json().catch(() => null)) as { error?: unknown } | null;
    const code = typeof corps?.error === "string" ? corps.error : "";
    if (r.status === 404 && !ABSENCES_CONNUES.has(code)) throw new FichierErreur("fonction_absente");
    if (r.status === 401) throw new FichierErreur("unauthorized");
    throw new FichierErreur(code in MESSAGES ? code : "indisponible");
  }

  /** Original rendu par la fonction ; null = elle n'est pas en service (et rien d'autre). */
  async function original(documentId: string): Promise<Response | null> {
    try {
      return await appeler(documentId, "original", 1);
    } catch (e) {
      const code = e instanceof FichierErreur ? e.code : "";
      if (code === "fonction_absente") return null;
      if (code !== "reseau") throw e;
      // Fonction non déployée : la passerelle refuse la requête préalable (CORS) et le navigateur ne montre
      // qu'une erreur réseau. Si la base, à la même adresse, répond, elle dit qui demande.
      const role = await a.role(documentId);
      if (role === "absente" || role === "titulaire") return null;
      throw e;
    }
  }

  async function ancienLien(documentId: string): Promise<{ url: string; nom: string }> {
    const [s, piece] = await Promise.all([a.session(), a.piece(documentId)]);
    if (!s || !piece || piece.user_id !== s.utilisateur) throw new FichierErreur("acces_refuse");
    const lien = await a.lienSigne(piece.file_path, piece.file_name);
    if (lien === "absent") throw new FichierErreur("fichier_absent");
    if (!lien) throw new FichierErreur("indisponible");
    return { url: lien, nom: piece.file_name };
  }

  return {
    /** Télécharge l'original (droit « télécharger »). */
    async ouvrirOriginal(documentId: string): Promise<void> {
      const r = await original(documentId);
      if (!r) {
        const lien = await ancienLien(documentId);
        return a.telecharger(lien.url, lien.nom);
      }
      const nom = /filename\*=UTF-8''([^;]+)/i.exec(r.headers.get("content-disposition") ?? "")?.[1];
      let url = "";
      try {
        url = URL.createObjectURL(await r.blob());
      } catch {
        throw new FichierErreur("reseau");
      }
      a.telecharger(url, nom ? decodeURIComponent(nom) : "document");
      setTimeout(() => URL.revokeObjectURL(url), DUREE_BLOB_MS);
    },

    /** Contenu de l'original, pour une archive (droit « télécharger »). */
    async octetsOriginal(documentId: string): Promise<Uint8Array> {
      const r = (await original(documentId)) ?? (await a.fetch((await ancienLien(documentId)).url));
      if (!r.ok) throw new FichierErreur("indisponible");
      return new Uint8Array(await r.arrayBuffer());
    },

    /** Image d'une page. Jamais de repli : sans la fonction, aucune page n'est affichée. */
    async imagePage(documentId: string, page: number, signal?: AbortSignal): Promise<PageImage> {
      const r = await appeler(documentId, "page", page, signal);
      const image = await r.blob().catch(() => {
        signal?.throwIfAborted();
        throw new FichierErreur("reseau");
      });
      signal?.throwIfAborted();
      if (!image.type.startsWith("image/")) throw new FichierErreur("indisponible");
      return { url: URL.createObjectURL(image), pages: Math.max(1, Number(r.headers.get("x-pages")) || 1) };
    },
  };
}

const client = async () => (await import("./supabase")).supabase;

export const { ouvrirOriginal, octetsOriginal, imagePage } = creerFichier({
  base: () => ({ url: (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? "", cle: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "" }),
  fetch: (...args) => fetch(...args),
  session: async () => {
    const { data } = await (await client()).auth.getSession();
    return data.session ? { jeton: data.session.access_token, utilisateur: data.session.user.id } : null;
  },
  role: async (id) => {
    const { data, error } = await (await client()).rpc("piece_ouvrir", { p_document: id, p_usage: "original" });
    if (error) return error.code === "PGRST202" ? "absente" : null;
    const d = data as { autorise?: boolean; role?: string } | null;
    return d?.autorise === true ? (d.role ?? null) : "refuse";
  },
  piece: async (id) => (await (await client()).from("dossier_documents").select("user_id,file_path,file_name").eq("id", id).maybeSingle()).data,
  lienSigne: async (chemin, nom) => {
    const { downloadName, signDocument, withDownload } = await import("./document-links");
    const lien = await signDocument(chemin, 60);
    if (lien.status === "missing") return "absent";
    return lien.status === "ok" ? withDownload(lien.url, downloadName(nom, chemin)) : null;
  },
  telecharger: (url, nom) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = nom;
    a.rel = "noopener";
    document.body.append(a);
    a.click();
    a.remove();
  },
});
