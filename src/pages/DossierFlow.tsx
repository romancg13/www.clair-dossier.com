import { useEffect, useMemo, useRef, useState } from "react";
import { expandArchives } from "../lib/archives";
import { fileSignatureError, runQueue } from "../lib/depot";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Seo, breadcrumbSchema } from "../lib/seo";
import { CheckIcon } from "../components/icons";
import {
  fetchMyEntitlement,
  hasQuotaEngine,
  sanitizeFileName,
  validateUpload,
} from "../lib/dossier-workspace";
import { blankDraft, isUuid, loadDraft, removeDraft, saveDraft, type TunnelDraft } from "../lib/drafts";
// Profils, typologies et champs du tunnel : source unique partagée avec
// l'application mobile (packages/core) — mêmes valeurs écrites en base.
import {
  parseDossierEntitlement,
  quotaLimitMessage,
  quotaReached,
  typologyLabel,
  type Category,
  type DossierEntitlement,
  type Profil,
} from "../../packages/core/src/index";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { hasDossierTrash } from "../lib/admin";
import { useMyProfile } from "../lib/profile";
import { uploadVerified } from "../lib/document-links";
import { libelleAvancement } from "../lib/depot-reprenable";
import { pendantDepot } from "../lib/pwa";
import { fichiersConfies, oublierPartage } from "../lib/partage";
import { prendreDepotEnAttente } from "../lib/depot-rapide";
import { enregistrerDossier } from "../lib/creation-dossier";
import {
  devinerCategorie,
  dossierProche,
  doublonsDuLot,
  nomDePhoto,
  preselectionUrl,
  profilDepuisCompte,
  proposerNomDossier,
  reponsesDuDossier,
  type DossierExistant,
} from "../lib/dossier-auto";
import { ChoixModeCreation, EtapeCreation, EtapeDepot, MODE_DETAILLE, RenvoiFichiers, type ChoixProche } from "../components/dossier/CreationEtapes";
import { DossierFlowDetaille } from "./DossierFlowDetaille";

const ECHEC = "Votre dossier n’a pas pu être enregistré. Vérifiez votre connexion puis réessayez.";
const RIEN_PERDU = "Votre dossier est gardé en brouillon sur cet appareil. Vos documents restent sur cette page tant qu’elle est ouverte.";

/** Mêmes contrôles que tout dépôt : archive ouverte, extension, taille, puis format réel (signature). */
async function controler(recus: File[]): Promise<{ ok: File[]; message: string | null }> {
  // Archive ZIP (même renommée) : ouverte ici, ses fichiers sont ajoutés un par un.
  const { files, skipped } = await expandArchives(recus);
  // Un fichier renommé (contenu d'un autre format) est refusé.
  const errs = await Promise.all(files.map(async (f) => validateUpload(f) ?? (await fileSignatureError(f))));
  return {
    ok: files.filter((_, i) => !errs[i]),
    message:
      errs.find(Boolean) ??
      (skipped.length ? `Ignorés (format non accepté, sauf mention) : ${skipped.slice(0, 5).join(", ")}.` : null),
  };
}

/**
 * Création d'un dossier en deux étapes : « Déposez vos documents », puis « Créer mon dossier ».
 * Aucun champ obligatoire : le nom est proposé d'après les fichiers, la catégorie devinée, le profil
 * repris du compte. Les questions de l'ancien parcours (cinq étapes) restent sous « Préciser (facultatif) ».
 * Les contrôles restent ceux du serveur : droits, plafond de l'offre, idempotence (client_request_id).
 */
export function DossierFlow() {
  const [params] = useSearchParams();
  // « Renseigner moi-même » : le parcours historique en cinq étapes, intact ; sinon la création rapide.
  return params.get("mode") === MODE_DETAILLE ? <DossierFlowDetaille /> : <DossierFlowRapide />;
}

function DossierFlowRapide() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const reduce = useReducedMotion();
  const [params] = useSearchParams();
  const requestedDraft = params.get("brouillon");
  const { profile } = useMyProfile(user?.id);

  // Chaque ouverture sans brouillon demandé = dossier VIERGE (nouvel identifiant).
  const [draft, setDraft] = useState<TunnelDraft>(() => {
    const resumed = requestedDraft ? loadDraft(requestedDraft) : null;
    return resumed ?? blankDraft();
  });
  const [restored, setRestored] = useState(() => Boolean(requestedDraft && loadDraft(requestedDraft)));
  const [etape, setEtape] = useState<1 | 2>(1);
  const [files, setFiles] = useState<File[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [avancement, setAvancement] = useState<Record<string, number>>({});
  const [envoi, setEnvoi] = useState<{ fait: number; total: number } | null>(null);
  const [legalReview, setLegalReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<DossierEntitlement | null>(null);
  const [existants, setExistants] = useState<DossierExistant[]>([]);
  const [choixProche, setChoixProche] = useState<ChoixProche>("nouveau");
  // Dossier enregistré (ou dossier existant choisi) : plus aucune création, seuls des fichiers peuvent repartir.
  const [cree, setCree] = useState<string | null>(null);
  const [aRenvoyer, setARenvoyer] = useState(false);
  const submittingRef = useRef(false);
  const titreRef = useRef<HTMLHeadingElement>(null);
  // Dernière navigation prise en compte (une seule fois, même en double montage de développement).
  const navigationTraitee = useRef<string | null>(null);

  /** Ajoute des fichiers au lot après contrôle ; ignoré si l'on a changé de dossier entre-temps. */
  function accueillir(recus: File[], puis?: (acceptes: number) => void) {
    if (!recus.length) return;
    const navigation = location.key;
    void controler(recus).then(({ ok, message }) => {
      if (navigationTraitee.current !== navigation) return;
      setUploadError(message);
      if (ok.length) setFiles((cur) => [...cur, ...ok]);
      puis?.(ok.length);
    });
  }

  // Chaque navigation vers « nouveau dossier » (même depuis cette page) repart
  // d'un état VIERGE ; « reprendre » charge uniquement le brouillon demandé.
  // Le brouillon en cours reste sauvegardé et reprenable depuis « Mon compte ».
  useEffect(() => {
    if (navigationTraitee.current === location.key) return;
    const premiere = navigationTraitee.current === null;
    navigationTraitee.current = location.key;
    if (!premiere) {
      const resumed = requestedDraft ? loadDraft(requestedDraft) : null;
      setRestored(Boolean(resumed));
      setDraft(resumed ?? blankDraft());
      setEtape(1);
      setFiles([]);
      setCree(null);
      setARenvoyer(false);
      setChoixProche("nouveau");
      setLegalReview(false);
      setSubmitError(null);
      setUploadError(null);
    }
    // Fichiers déjà choisis ailleurs — partage Android (« Ajouter à un dossier ») ou dépôt rapide de
    // Mon compte : ils sont joints et l'on arrive directement sur la confirmation.
    const partage = (location.state as { partage?: boolean } | null)?.partage ? fichiersConfies(user?.id) : [];
    accueillir([...partage, ...prendreDepotEnAttente()], (acceptes) => {
      if (acceptes) setEtape(2);
    });
  }, [location.key, requestedDraft]);

  // Sauvegarde automatique — uniquement CE brouillon, sous son identifiant (texte seul, jamais les fichiers).
  useEffect(() => {
    if (!cree) saveDraft(draft);
  }, [draft, cree]);

  // Information préventive sur le quota (la décision reste au serveur).
  useEffect(() => {
    let active = true;
    void fetchMyEntitlement().then((raw) => {
      if (active) setEntitlement(parseDossierEntitlement(raw));
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Dossiers du titulaire : uniquement pour PROPOSER « Ajouter à ce dossier » si le nom est très proche.
  useEffect(() => {
    if (!user) return;
    let active = true;
    void (async () => {
      const corbeille = await hasDossierTrash();
      const { data, error } = await supabase
        .from("dossiers")
        .select(`id,title,status,created_at${corbeille ? ",deleted_at" : ""}`)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (active && !error) setExistants((data as unknown as DossierExistant[] | null) ?? []);
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Lecteurs d'écran et clavier : à chaque changement d'écran, le titre reçoit le focus.
  const ecran = aRenvoyer ? 3 : etape;
  const premierEcran = useRef(true);
  useEffect(() => {
    if (premierEcran.current) premierEcran.current = false;
    else titreRef.current?.focus();
  }, [ecran]);

  function update(patch: Partial<TunnelDraft>) {
    setDraft((d) => ({ ...d, ...patch, updatedAt: new Date().toISOString() }));
  }

  // Un champ vidé n'est jamais gardé comme valeur.
  function setAnswer(id: string, value: string) {
    setDraft((d) => {
      const { [id]: _retire, ...autres } = d.answers;
      return { ...d, answers: value ? { ...autres, [id]: value } : autres, updatedAt: new Date().toISOString() };
    });
  }

  function allerA(n: 1 | 2) {
    setEtape(n);
    setSubmitError(null);
    // Échelle historique des brouillons (5 étapes) : 4 = documents, 5 = validation.
    update({ step: n === 1 ? 4 : 5 });
  }

  // Tout ce que l'ancien parcours demandait est déduit ; un choix explicite (brouillon, adresse, « Préciser ») prime.
  const noms = useMemo(() => files.map((f) => f.name), [files]);
  const preselection = useMemo(() => preselectionUrl(params), [params]);
  const profil = (draft.profil ?? preselection.profil ?? profilDepuisCompte(profile?.company_type)) as Profil | undefined;
  const titrePropose = useMemo(() => proposerNomDossier(noms, new Date()), [noms]);
  const titreSaisi = draft.title?.trim() ?? "";
  const titre = titreSaisi || titrePropose;
  const categorieChoisie = draft.typology ?? preselection.typology;
  const categorie = (categorieChoisie ?? devinerCategorie(noms, profil)) as Category;
  const doublons = useMemo(() => doublonsDuLot(files), [files]);
  const proche = useMemo(() => (files.length ? dossierProche(titre, existants) : null), [files.length, titre, existants]);

  function retirer(index: number) {
    setFiles((cur) => cur.filter((_, i) => i !== index));
  }

  // L'appareil photo nomme toutes ses prises « image.jpg » : chaque photo reçoit un nom daté.
  function ajouterPhotos(photos: File[]) {
    const maintenant = new Date();
    accueillir(
      photos.map((p, i) => new File([p], nomDePhoto(p.name, maintenant, files.length + i + 1), { type: p.type, lastModified: p.lastModified })),
    );
  }

  /** Dépose le lot dans le dossier ; rend les fichiers qui n'ont pas pu partir. */
  async function uploadFiles(dossierId: string): Promise<File[]> {
    if (!user) return files;
    const base = Date.now();
    setAvancement({});
    setEnvoi({ fait: 0, total: files.length });
    // 3 dépôts en parallèle au plus, un nouvel essai après une coupure réseau ; chemin unique
    // par fichier et par tentative. Dépôt vérifié : la ligne n'existe que si le fichier est stocké.
    const { failed } = await runQueue(
      files,
      (file, attempt, i) =>
        uploadVerified(`${user.id}/${dossierId}/${base + attempt * files.length + i}-${sanitizeFileName(file.name)}`, file, {
          dossier_id: dossierId,
          user_id: user.id,
          file_name: file.name,
          size_bytes: file.size,
        }, (pourcent) => setAvancement((a) => ({ ...a, [file.name]: pourcent }))),
      { onProgress: (fait, total) => setEnvoi({ fait, total }) },
    );
    return failed.map((f) => f.item);
  }

  /** Dépôt puis arrivée directe sur le dossier, où la progression réelle s'affiche. */
  async function envoyer(dossierId: string, dejaDepose = false) {
    const restants = files.length && !dejaDepose ? await pendantDepot(() => uploadFiles(dossierId)) : [];
    if (restants.length) {
      // Le dossier existe : seuls les fichiers en échec restent proposés à renvoyer.
      setFiles(restants);
      setARenvoyer(true);
      return;
    }
    navigate(`/compte/dossier/${dossierId}`, { replace: true });
  }

  function cloturerBrouillon(dossierId: string) {
    removeDraft(draft.id);
    oublierPartage();
    setCree(dossierId);
  }

  // Étape 2 : création DIRECTE dans ClairDossier. Aucun envoi e-mail/WhatsApp.
  async function submit() {
    if (!user || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    let enregistre = Boolean(cree);
    try {
      // Renvoi de fichiers vers le dossier déjà enregistré, ou ajout à un dossier existant
      // (choix explicite, jamais d'office) : aucune création.
      const cible = cree ?? (proche && choixProche === "ajouter" ? proche.id : null);
      if (cible) {
        if (!cree) cloturerBrouillon(cible);
        enregistre = true;
        await envoyer(cible);
        return;
      }

      // Clé d'idempotence = identifiant du brouillon (moteur serveur de la migration 20260917120000) :
      // double clic, double onglet ou réponse perdue retrouvent le dossier au lieu d'en créer un second.
      const cle = (await hasQuotaEngine()) && isUuid(draft.id) ? draft.id : null;
      const resultat = await enregistrerDossier(
        {
          user_id: user.id,
          typology: categorie,
          title: titre,
          answers: reponsesDuDossier(draft.answers, profil, Boolean(titreSaisi)),
          legal_review_requested: categorie === "impaye-precontentieux" && legalReview,
          status: "transmis",
        },
        cle,
        {
          inserer: async (ligne) => {
            const { data, error } = await supabase.from("dossiers").insert(ligne).select("id").single();
            return { id: (data as { id: string } | null)?.id ?? null, error };
          },
          retrouver: async (requete) => {
            const { data } = await supabase
              .from("dossiers")
              .select("id")
              .eq("user_id", user.id)
              .eq("client_request_id", requete)
              .maybeSingle();
            return (data as { id: string } | null)?.id ?? null;
          },
          compterPieces: async (id) => {
            const { count } = await supabase
              .from("dossier_documents")
              .select("id", { count: "exact", head: true })
              .eq("dossier_id", id);
            return count;
          },
        },
      );

      if (resultat.etat === "refuse") {
        // Refus du serveur (plafond de l'offre, compte, connexion) : le dossier reste en brouillon
        // sur cet appareil et les fichiers restent dans la page.
        update({ title: titre, typology: categorie, ...(profil ? { profil } : {}), step: 5 });
        setSubmitError(`${resultat.message ?? ECHEC} ${RIEN_PERDU}`);
        if (resultat.quota) {
          setEntitlement((e) => (e ? { ...e, used: Math.max(e.used, e.dossierLimit ?? e.used) } : e));
        }
        return;
      }

      const { dossierId, dejaDepose } = resultat;
      cloturerBrouillon(dossierId);
      enregistre = true;
      await envoyer(dossierId, dejaDepose);
    } catch {
      setSubmitError(enregistre ? "L’envoi a été interrompu. Réessayez." : ECHEC);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setEnvoi(null);
    }
  }

  const blockedByQuota = quotaReached(entitlement);
  const quotaNotice =
    blockedByQuota && entitlement && !entitlement.blockedReason && !submitError ? (
      <p className="mt-5 rounded-xl border hairline-gold bg-gold-500/10 px-4 py-3 text-sm text-navy-900" role="status">
        {quotaLimitMessage(entitlement.periodEnd)}{" "}
        <Link to="/tarifs" className="font-medium underline underline-offset-4">
          Voir les offres
        </Link>
      </p>
    ) : null;
  // Progression réelle : gros fichiers en pourcentage reçu par le serveur, sinon fichiers déposés / total.
  const progress = envoi ? `Envoi… ${libelleAvancement(avancement) ?? `${envoi.fait} / ${envoi.total}`}` : null;

  return (
    <>
      <Seo
        title="Créer un dossier"
        description="Déposez vos documents : votre dossier est créé en deux étapes et enregistré dans votre compte."
        path="/dossier/nouveau"
        jsonLd={breadcrumbSchema([
          { name: "Accueil", path: "/" },
          { name: "Créer un dossier", path: "/dossier/nouveau" },
        ])}
      />

      <section className="bg-cream-50">
        <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16 lg:px-12">
          {!aRenvoyer && <ChoixModeCreation detaille={false} />}
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">
            Création dossier · {aRenvoyer ? "enregistré" : `${etape} / 2`}
          </p>
          <h1
            ref={titreRef}
            tabIndex={-1}
            className="mt-4 font-display text-4xl font-semibold leading-[1.05] text-navy-900 focus:outline-none sm:text-5xl"
          >
            {aRenvoyer ? "Dossier enregistré." : etape === 1 ? "Déposez vos documents." : "Créer mon dossier."}
          </h1>

          {restored && !aRenvoyer && (
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border hairline-gold bg-cream-50 px-3 py-1.5 text-xs font-medium text-navy-900">
              <span className="h-1 w-1 rounded-full bg-gold-500" />
              Brouillon repris là où vous l'aviez laissé
            </div>
          )}

          {!aRenvoyer && (
            <div className="mt-8 flex max-w-[11rem] items-center gap-3" aria-hidden="true">
              {([1, 2] as const).map((n) => (
                <div key={n} className={`flex items-center gap-3 ${n < 2 ? "flex-1" : ""}`}>
                  <span
                    className={`grid h-7 w-7 place-items-center rounded-full font-mono text-[0.7rem] font-semibold transition-colors ${
                      etape >= n
                        ? "bg-navy-900 text-cream-50"
                        : "border hairline-strong bg-white text-slate-500"
                    }`}
                  >
                    {etape > n ? <CheckIcon width={12} height={12} strokeWidth={2.5} /> : n}
                  </span>
                  {n < 2 && (
                    <span
                      className={`h-px flex-1 transition-colors ${etape > n ? "bg-navy-900" : "bg-slate-300/40"}`}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="bg-cream-50 pb-14 sm:pb-20 lg:pb-24">
        <div className="mx-auto max-w-4xl px-5 sm:px-8 lg:px-12">
          {aRenvoyer && cree ? (
            <RenvoiFichiers dossierId={cree} files={files} submitting={submitting} progress={progress} onRetry={submit} />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${draft.id}-${etape}`}
                initial={reduce ? false : { opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? undefined : { opacity: 0, x: -24 }}
                transition={{ duration: reduce ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
              >
                {etape === 1 ? (
                  <EtapeDepot
                    files={files}
                    doublons={doublons}
                    uploadError={uploadError}
                    title={draft.title ?? ""}
                    proposedTitle={titrePropose}
                    description={draft.answers.situation ?? ""}
                    precisions={{ category: categorie, categoryGuessed: !categorieChoisie, profil, answers: draft.answers, legalReview }}
                    precisionsOpen={restored}
                    notice={quotaNotice}
                    onAdd={(added) => accueillir(added)}
                    onPhoto={ajouterPhotos}
                    onRemove={retirer}
                    onTitle={(v) => update({ title: v })}
                    onDescription={(v) => setAnswer("situation", v)}
                    onCategory={(id) => update({ typology: id })}
                    onProfil={(id) => update({ profil: id })}
                    onAnswer={setAnswer}
                    onLegalReview={setLegalReview}
                    onNext={() => allerA(2)}
                  />
                ) : (
                  <EtapeCreation
                    title={titre}
                    provisional={!titreSaisi}
                    categoryLabel={typologyLabel(categorie)}
                    files={files}
                    doublons={doublons}
                    proche={proche}
                    choix={choixProche}
                    submitting={submitting}
                    progress={progress}
                    error={submitError}
                    notice={
                      <>
                        {/* Fichier reçu d'un autre écran puis refusé au contrôle : dit ici aussi. */}
                        {uploadError && (
                          <p className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
                            {uploadError}
                          </p>
                        )}
                        {quotaNotice}
                      </>
                    }
                    onChoix={setChoixProche}
                    onRemove={retirer}
                    onBack={() => allerA(1)}
                    onSubmit={submit}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </section>
    </>
  );
}
