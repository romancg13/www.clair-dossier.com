import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Seo } from '../lib/seo';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { CONTACT_EMAIL } from '../data/contact';
import { DOCS_BUCKET, downloadName } from '../lib/document-links';
import { buildZip } from '../lib/deliverables-zip';
import { messageErreurSuppression, requeteSuppression } from '../lib/suppression-compte';
import { appelerEssai, AVIS_MAX, echeanceLisible, lireJeton, messageRefus, sourcesExport, validerAvis, type FichierTesteur } from '../lib/essai';

const URL_SUPABASE = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
const CLE_PUBLIQUE = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';

type Statut = { status: string; expires_at: string; dossier_limit: number; ai_pages_month: number; ai_actions_month: number };

const carte = 'rounded-2xl border hairline bg-white p-7 shadow-card';
const boutonPrincipal =
  'rounded-full bg-navy-900 px-6 py-3 text-sm font-semibold text-cream-50 transition-colors hover:bg-navy-800 disabled:opacity-60';
const lienDiscret = 'text-sm font-semibold text-navy-900 underline decoration-gold-500/60 underline-offset-4 disabled:opacity-60';

/** Information du testeur, courte : affichée au premier passage avant toute création de compte. */
function Information({ echeance }: { echeance: string }) {
  return (
    <ul className="mt-5 space-y-3 text-sm leading-relaxed text-slate-500">
      <li>
        <strong className="text-navy-900">Traitement par IA.</strong> Les pièces déposées sont lues par un modèle d’IA
        d’Anthropic (États-Unis), sous-traitant de ClairDossier, pour produire les rendus.
      </li>
      <li>
        <strong className="text-navy-900">Documents fictifs ou réellement anonymisés uniquement.</strong> Aucune donnée
        permettant d’identifier une personne : remplacer un nom par un pseudonyme ne suffit pas.
      </li>
      <li>
        <strong className="text-navy-900">7 jours, puis effacement.</strong> Compte, pièces et rendus sont supprimés
        automatiquement{echeance ? ` le ${echeance}` : ' à l’échéance'}.
      </li>
      <li>
        <strong className="text-navy-900">Vos droits.</strong> Exporter ou supprimer vos données à tout moment depuis
        cette page ; accès, rectification, opposition : {CONTACT_EMAIL} ; réclamation possible auprès de la CNIL.
      </li>
    </ul>
  );
}

/** Entrée par le lien privé : accord au premier passage, puis connexion et espace client ORIGINAL. */
function Entree({ jeton }: { jeton: string }) {
  const navigate = useNavigate();
  const [etat, setEtat] = useState<'verification' | 'consentement' | 'connexion' | 'refus'>('verification');
  const [echeance, setEcheance] = useState('');
  const [accord, setAccord] = useState(false);
  const [refus, setRefus] = useState('');
  const lance = useRef(false);

  async function entrer(consentement: boolean) {
    setEtat('verification');
    const r = await appelerEssai({ fetch: (...a) => fetch(...a), supabaseUrl: URL_SUPABASE, anonKey: CLE_PUBLIQUE }, jeton, consentement);
    if (r.etat === 'consentement') {
      setEcheance(echeanceLisible(r.expiresAt));
      setEtat('consentement');
      return;
    }
    if (r.etat === 'refus') {
      setRefus(messageRefus(r.code));
      setEtat('refus');
      return;
    }
    setEtat('connexion');
    const { error } = await supabase.auth.verifyOtp({ token_hash: r.tokenHash, type: 'magiclink' });
    if (error) {
      setRefus(messageRefus('erreur'));
      setEtat('refus');
      return;
    }
    navigate('/compte', { replace: true });
  }

  useEffect(() => {
    if (lance.current) return;
    lance.current = true;
    void entrer(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (etat === 'verification' || etat === 'connexion') {
    return <p role="status" className="mt-8 text-sm text-slate-500">{etat === 'connexion' ? 'Ouverture de votre espace…' : 'Vérification du lien…'}</p>;
  }
  if (etat === 'refus') {
    return (
      <div className={`mt-8 ${carte}`}>
        <p role="alert" className="text-sm text-navy-900">{refus}</p>
      </div>
    );
  }
  return (
    <form
      className={`mt-8 ${carte}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (accord) void entrer(true);
      }}
    >
      <h2 className="font-display text-2xl font-semibold text-navy-900">Avant de commencer</h2>
      <Information echeance={echeance} />
      <label className="mt-6 flex items-start gap-3 text-sm text-navy-900">
        <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} className="mt-1" />
        <span>J’ai lu ces informations et je n’utiliserai que des documents fictifs ou réellement anonymisés.</span>
      </label>
      <button type="submit" disabled={!accord} className={`mt-6 ${boutonPrincipal}`}>
        Commencer l’essai
      </button>
    </form>
  );
}

/** Espace du testeur connecté : échéance, export, suppression, avis — une action principale (l’avis). */
function EspaceTesteur({ statut }: { statut: Statut }) {
  const { signOut } = useAuth();
  const [message, setMessage] = useState('');
  const [note, setNote] = useState<number | null>(null);
  const [retour, setRetour] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [supprime, setSupprime] = useState(false);

  async function envoyerAvis(e: FormEvent) {
    e.preventDefault();
    const v = validerAvis({ message, note });
    if (!v.ok) return setRetour(v.erreur);
    setOccupe(true);
    const { error } = await supabase.from('tester_feedback').insert({ ...v.avis, page: '/essai' });
    setOccupe(false);
    if (error) return setRetour('Votre avis n’a pas pu être envoyé. Réessayez.');
    setMessage('');
    setNote(null);
    setRetour('Merci, votre avis est transmis à ClairDossier.');
  }

  async function exporter() {
    setOccupe(true);
    setRetour('Préparation de l’archive…');
    try {
      const { data, error } = await supabase.from('dossier_documents').select('file_path,file_name,kind,deleted_at');
      if (error) throw error;
      const sources = sourcesExport((data ?? []) as FichierTesteur[], async (path) => {
        const { data: s, error: e } = await supabase.storage.from(DOCS_BUCKET).createSignedUrl(path, 120);
        if (e || !s?.signedUrl) throw new Error('lien indisponible');
        const r = await fetch(s.signedUrl);
        if (!r.ok) throw new Error('fichier indisponible');
        return r.blob();
      }, downloadName);
      if (!sources.length) return setRetour('Aucun fichier à exporter pour le moment.');
      const { zip, failed } = await buildZip(sources);
      if (!zip) return setRetour('L’archive n’a pas pu être préparée. Réessayez.');
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'clairdossier-essai.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setRetour(failed.length ? `${failed.length} fichier(s) non inclus : ${failed.join(', ')}.` : 'Archive téléchargée.');
    } catch {
      setRetour('L’archive n’a pas pu être préparée. Réessayez.');
    } finally {
      setOccupe(false);
    }
  }

  async function supprimer() {
    setOccupe(true);
    const { data } = await supabase.auth.getSession();
    const jeton = data.session?.access_token ?? '';
    let status: number | undefined;
    try {
      const { url, init } = requeteSuppression(URL_SUPABASE, CLE_PUBLIQUE, jeton);
      status = (await fetch(url, init)).status;
    } catch {
      status = undefined;
    }
    setOccupe(false);
    if (status !== 200) return setRetour(messageErreurSuppression(status, CONTACT_EMAIL));
    setSupprime(true);
    await signOut();
  }

  if (supprime) {
    return (
      <div className={`mt-8 ${carte}`}>
        <p role="status" className="text-sm text-navy-900">Vos données de test sont supprimées : compte, pièces et rendus.</p>
      </div>
    );
  }
  return (
    <>
      <p className="mt-4 text-sm text-slate-500">
        Essai ouvert jusqu’au {echeanceLisible(statut.expires_at)} — {statut.dossier_limit} dossier, {statut.ai_pages_month} pages
        lues, {statut.ai_actions_month} questions à Max. <Link to="/compte" className={lienDiscret}>Retour à mon espace</Link>
      </p>
      <form onSubmit={(e) => void envoyerAvis(e)} className={`mt-8 ${carte}`}>
        <h2 className="font-display text-2xl font-semibold text-navy-900">Donner mon avis</h2>
        <fieldset className="mt-5 flex flex-wrap gap-2" aria-label="Note de 1 à 5 (facultative)">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={note === n}
              onClick={() => setNote(note === n ? null : n)}
              className={`h-10 w-10 rounded-full border hairline text-sm font-semibold ${note === n ? 'bg-navy-900 text-cream-50' : 'bg-cream-50 text-navy-900'}`}
            >
              {n}
            </button>
          ))}
        </fieldset>
        <label className="mt-5 block">
          <span className="font-mono text-[0.7rem] uppercase tracking-[0.16em] text-slate-500">Ce qui vous a aidé, gêné ou manqué</span>
          <textarea
            value={message}
            maxLength={AVIS_MAX}
            onChange={(e) => setMessage(e.target.value)}
            rows={5}
            className="mt-2 w-full rounded-xl border hairline bg-cream-50 px-4 py-3 text-sm text-navy-900 focus:border-gold-500 focus:bg-white focus:outline-none"
          />
        </label>
        <button type="submit" disabled={occupe} className={`mt-5 ${boutonPrincipal}`}>Envoyer mon avis</button>
      </form>
      {retour && <p role="status" className="mt-4 text-sm text-slate-500">{retour}</p>}
      <details className="mt-8 text-sm text-slate-500">
        <summary className="cursor-pointer font-semibold text-navy-900">Mes données de test</summary>
        <Information echeance={echeanceLisible(statut.expires_at)} />
        <div className="mt-5 flex flex-wrap items-center gap-6">
          <button type="button" onClick={() => void exporter()} disabled={occupe} className={lienDiscret}>
            Exporter mes données (.zip)
          </button>
          {confirmer ? (
            <span className="flex flex-wrap items-center gap-3">
              <span className="text-navy-900">Supprimer définitivement compte, pièces et rendus ?</span>
              <button type="button" onClick={() => void supprimer()} disabled={occupe} className={lienDiscret}>Oui, supprimer</button>
              <button type="button" onClick={() => setConfirmer(false)} className={lienDiscret}>Annuler</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmer(true)} disabled={occupe} className={lienDiscret}>
              Supprimer mes données de test
            </button>
          )}
        </div>
      </details>
    </>
  );
}

/** Sans jeton : l'espace du testeur connecté, sinon une indication courte. */
function SansJeton() {
  const { user, loading } = useAuth();
  const [statut, setStatut] = useState<Statut | null | undefined>(undefined);
  useEffect(() => {
    if (loading) return;
    if (!user) return setStatut(null);
    void supabase.rpc('my_tester_status').then(({ data }) => {
      const s = (Array.isArray(data) ? data[0] : null) as Statut | null;
      setStatut(s && s.status === 'active' ? s : null);
    });
  }, [user, loading]);
  if (statut === undefined) return <p role="status" className="mt-8 text-sm text-slate-500">Chargement…</p>;
  if (!statut) {
    return <p className="mt-8 text-sm text-slate-500">Cet espace est réservé aux testeurs invités : ouvrez le lien privé reçu de ClairDossier.</p>;
  }
  return <EspaceTesteur statut={statut} />;
}

export function Essai() {
  // Jeton lu une fois, puis retiré de la barre d'adresse (ni historique, ni partage involontaire).
  const [jeton] = useState(() => (typeof window === 'undefined' ? null : lireJeton(window.location.search)));
  useEffect(() => {
    if (jeton) window.history.replaceState(null, '', '/essai');
  }, [jeton]);
  return (
    <>
      <Seo title="Essai privé" description="Accès privé à l’essai ClairDossier." path="/essai" noindex />
      <section className="bg-cream-50">
        <div className="mx-auto max-w-xl px-5 py-16 sm:px-8 lg:py-24">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">Essai privé</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] text-navy-900">Votre essai ClairDossier</h1>
          {jeton ? <Entree jeton={jeton} /> : <SansJeton />}
        </div>
      </section>
    </>
  );
}
