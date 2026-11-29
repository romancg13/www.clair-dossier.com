// « Ajouter à un dossier » : arrivée du partage Android (« Partager → ClairDossier »).
// Les fichiers reçus par le service worker sont lus une fois (src/lib/partage.ts), contrôlés
// comme tout dépôt, puis déposés dans un dossier existant par le chemin habituel
// (uploadVerified) ou confiés au parcours « Nouveau dossier ».
// Ils ne sont acceptés que dans l'application installée (dans un onglet, une page d'un autre site
// peut envoyer un fichier ici sans aucun geste) ; ils sont annoncés comme venant d'une autre
// application et aucun dossier n'est alors coché d'avance : déposer reste un choix explicite.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Seo } from '../lib/seo';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { hasDossierTrash } from '../lib/admin';
import { ACCEPT_ATTR, sanitizeFileName, validateUpload } from '../lib/dossier-workspace';
import { fileSignatureError, runQueue } from '../lib/depot';
import { uploadErrorMessage, uploadVerified } from '../lib/document-links';
import { estInstallee, pendantDepot } from '../lib/pwa';
import { NEW_DOSSIER_PATH } from '../lib/cta';
import { confierAuNouveauDossier, dossierParDefaut, oublierPartage, partageAccepte, prendrePartage, tailleLisible } from '../lib/partage';

type DossierChoix = { id: string; title: string | null; typology: string; created_at: string; deleted_at?: string | null };
const NOUVEAU = 'nouveau';

export function AjouterAuDossier() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [fichiers, setFichiers] = useState<File[] | null>(null);
  const [refus, setRefus] = useState<string[]>([]);
  const [dossiers, setDossiers] = useState<DossierChoix[] | null>(null);
  const [choix, setChoix] = useState<string>('');
  const [envoi, setEnvoi] = useState(false);
  const [avancement, setAvancement] = useState<Record<string, number>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  // Des fichiers sont arrivés par « Partager → ClairDossier » (et non choisis ici).
  const [parPartage, setParPartage] = useState(false);
  const userId = user?.id;

  // Extension, taille, puis format réel (signature) : mêmes contrôles que le dépôt habituel.
  async function accueillir(recus: File[]) {
    const erreurs = await Promise.all(recus.map(async (f) => validateUpload(f) ?? (await fileSignatureError(f))));
    setRefus((cur) => [...cur, ...erreurs.filter((e): e is string => Boolean(e))]);
    setFichiers((cur) => [...(cur ?? []), ...recus.filter((_, i) => !erreurs[i])]);
  }

  useEffect(() => {
    if (!userId) return;
    let actif = true;
    void prendrePartage(userId).then((lus) => {
      if (!actif) return;
      const recus = partageAccepte(lus, estInstallee());
      setParPartage(recus.length > 0);
      void accueillir(recus);
      // Fichiers que le service worker n'a pas gardés (trop volumineux ou trop nombreux).
      const ecartes = Number(new URLSearchParams(window.location.search).get('ecartes'));
      if (recus.length > 0 && ecartes > 0) {
        setRefus((cur) => [...cur, `${ecartes} fichier(s) non reçu(s) : 25 Mo au plus par fichier, 20 fichiers au plus par partage.`]);
      }
    });
    return () => {
      actif = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!user) return;
    let actif = true;
    void (async () => {
      const corbeille = await hasDossierTrash();
      // Uniquement les dossiers du titulaire (un administrateur voit ceux des autres : jamais proposés ici).
      const { data, error } = await supabase
        .from('dossiers')
        .select(`id,title,typology,created_at${corbeille ? ',deleted_at' : ''}`)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (!actif) return;
      const lignes = error ? [] : ((data as unknown as DossierChoix[] | null) ?? []).filter((d) => !d.deleted_at);
      setDossiers(lignes);
      if (error) setErreur('Vos dossiers n’ont pas pu être chargés. Vérifiez votre connexion, puis rechargez la page.');
    })();
    return () => {
      actif = false;
    };
  }, [user]);

  // Choix explicite, sinon le dossier proposé d'avance (aucun pour une arrivée par partage).
  const selection = choix || dossierParDefaut(parPartage, dossiers?.[0]?.id, NOUVEAU);

  async function deposer() {
    const choix = selection;
    if (!user || !fichiers?.length || !choix || envoi) return;
    if (choix === NOUVEAU) {
      confierAuNouveauDossier(fichiers, user.id);
      navigate(NEW_DOSSIER_PATH, { state: { partage: true } });
      return;
    }
    setEnvoi(true);
    setErreur(null);
    setAvancement({});
    const total = fichiers.length;
    const base = Date.now();
    try {
      const { ok, failed } = await pendantDepot(() =>
        runQueue(fichiers, async (file, tentative, i) => {
          await uploadVerified(
            `${user.id}/${choix}/${base + tentative * total + i}-${sanitizeFileName(file.name)}`,
            file,
            { dossier_id: choix, user_id: user.id, file_name: file.name, size_bytes: file.size, kind: 'piece' },
            (pourcent) => setAvancement((a) => ({ ...a, [file.name]: pourcent })),
          );
          setAvancement((a) => ({ ...a, [file.name]: 100 }));
        }),
      );
      if (!failed.length) {
        oublierPartage(); // revenir sur cette page ne repropose pas des fichiers déjà déposés
        navigate(`/compte/dossier/${choix}`);
        return;
      }
      setFichiers(failed.map((f) => f.item));
      setErreur(
        `${ok.length} / ${total} déposée${ok.length > 1 ? 's' : ''}. ${failed
          .slice(0, 3)
          .map((f) => `« ${f.item.name} » : ${uploadErrorMessage(f.error, 'connexion interrompue.')}`)
          .join(' ')} Vous pouvez réessayer.`,
      );
    } finally {
      setEnvoi(false);
    }
  }

  const pret = fichiers !== null && dossiers !== null;
  const nombre = fichiers?.length ?? 0;

  return (
    <>
      <Seo title="Ajouter à un dossier" description="Déposez les fichiers partagés dans l’un de vos dossiers." path="/dossier/ajouter" noindex />
      <section className="bg-cream-50">
        <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
          <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-gold-700">Partage</p>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] text-navy-900">Ajouter à un dossier</h1>

          {!pret && (
            <p role="status" aria-live="polite" className="mt-8 font-mono text-xs uppercase tracking-[0.18em] text-slate-500">
              Chargement…
            </p>
          )}

          {pret && (
            <div className="mt-8 rounded-2xl border hairline bg-white p-7 shadow-card sm:p-9">
              <h2 className="font-display text-2xl font-semibold text-navy-900">
                {nombre ? `${nombre} fichier${nombre > 1 ? 's' : ''} à déposer` : 'Aucun fichier reçu'}
              </h2>
              {!nombre && (
                <p className="mt-2 text-sm text-slate-500">
                  Depuis une autre application, choisissez « Partager » puis « ClairDossier ». Vous pouvez aussi choisir
                  des fichiers ici.
                </p>
              )}
              {nombre > 0 && parPartage && (
                <p className="mt-2 text-sm text-slate-600">
                  Fichiers reçus d’une autre application. Vérifiez-les, puis choisissez le dossier où les déposer.
                </p>
              )}
              {nombre > 0 && (
                <ul className="mt-4 space-y-2">
                  {fichiers!.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream-100 px-4 py-3 text-sm">
                      <span className="min-w-0 break-words font-medium text-navy-900">{f.name}</span>
                      <span className="shrink-0 font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">
                        {envoi
                          ? avancement[f.name] === 100
                            ? 'Déposé'
                            : avancement[f.name] != null
                              ? `Envoi… ${avancement[f.name]} %`
                              : 'Envoi…'
                          : tailleLisible(f.size)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {refus.length > 0 && (
                <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {refus.slice(0, 3).join(' ')}
                  {refus.length > 3 ? ` … et ${refus.length - 3} autre(s) fichier(s) refusé(s).` : ''}
                </p>
              )}
              {!envoi && (
                <label className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center rounded-full border hairline-strong bg-white px-4 text-sm font-medium text-navy-900 transition-colors hover:bg-cream-100">
                  Choisir des fichiers
                  <input
                    type="file"
                    multiple
                    accept={ACCEPT_ATTR}
                    className="sr-only"
                    onChange={(e) => {
                      void accueillir(Array.from(e.target.files ?? []));
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              )}

              <fieldset className="mt-8" disabled={envoi}>
                <legend className="font-display text-2xl font-semibold text-navy-900">Dans quel dossier ?</legend>
                <div className="mt-4 space-y-2">
                  {dossiers!.map((d) => (
                    <label key={d.id} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-2xl border hairline bg-white p-4">
                      <input type="radio" name="dossier" value={d.id} checked={selection === d.id} onChange={() => setChoix(d.id)} />
                      <span className="min-w-0">
                        <span className="block break-words font-medium text-navy-900">{d.title || d.typology}</span>
                        <span className="mt-0.5 block font-mono text-[0.7rem] uppercase tracking-[0.14em] text-slate-500">
                          Créé le {new Date(d.created_at).toLocaleDateString('fr-FR')}
                        </span>
                      </span>
                    </label>
                  ))}
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-2xl border hairline bg-white p-4">
                    <input type="radio" name="dossier" value={NOUVEAU} checked={selection === NOUVEAU} onChange={() => setChoix(NOUVEAU)} />
                    <span>
                      <span className="block font-medium text-navy-900">Créer un nouveau dossier</span>
                      <span className="mt-0.5 block text-sm text-slate-500">
                        Vos fichiers seront déjà joints à l’étape des pièces.
                      </span>
                    </span>
                  </label>
                </div>
              </fieldset>

              {erreur && (
                <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {erreur}
                </p>
              )}

              <div className="mt-8 flex flex-col gap-3 border-t hairline pt-6 sm:flex-row sm:items-center sm:justify-between">
                <Link to="/compte" className="text-sm font-medium text-navy-900 border-b hairline-gold pb-0.5 hover:text-gold-700 sm:self-center">
                  ← Mes dossiers
                </Link>
                <button
                  type="button"
                  disabled={!nombre || !selection || envoi}
                  onClick={() => void deposer()}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 shadow-gold transition-all duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {envoi ? 'Dépôt en cours…' : selection === NOUVEAU ? 'Continuer' : 'Déposer dans ce dossier'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
