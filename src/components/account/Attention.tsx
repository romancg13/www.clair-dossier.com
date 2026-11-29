// « Ce qui nécessite mon attention » : UN seul bloc pour les échéances en retard ou proches, les notifications
// non lues et les points à décider — sans doublon, trois éléments visibles, le reste sous « Tout voir ».
// Rien à signaler : « Tout est à jour. » sur une ligne. Tout est lu sous RLS ; une table ou une fonction absente
// (migration non installée) donne une liste vide, jamais une erreur.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { ATTENTION_VISIBLES, ETATS, type Automatisation, type Echeance, type Element, type EtatBrut, type Note } from '../../lib/compte-accueil';

// Notifications et automatisations : build VITE_INTELLIGENCE=1 + migration 20261126120000.
const INTELLIGENCE = import.meta.env.VITE_INTELLIGENCE === '1';

/** `pret` : les échéances ont réellement été lues (sinon le bloc reste masqué : jamais de « Tout est à jour. » par défaut). */
type Donnees = { pret: boolean; echeances: Echeance[]; notes: Note[]; automatisations: Automatisation[]; etats: Record<string, EtatBrut> };
/** Intervalle de relecture tant qu'un dossier est en cours d'analyse. */
const SUIVI_MS = 4_000;
const VIDE: Donnees = { pret: false, echeances: [], notes: [], automatisations: [], etats: {} };
const lignes = <T,>(r: { data: unknown; error: unknown } | null): T[] => (!r || r.error ? [] : ((r.data ?? []) as T[]));

/** Charge, en requêtes groupées (aucune par dossier), ce que la page d'accueil doit savoir. */
export function useAttention(reloadKey: number) {
  const [donnees, setDonnees] = useState<Donnees>(VIDE);
  const charger = useCallback(async () => {
    try {
      const [e, s, n, a] = await Promise.all([
        supabase.from('dossier_deadlines').select('id,dossier_id,title,due_date').eq('done', false).order('due_date').limit(20),
        supabase.rpc('my_dossiers_state'),
        INTELLIGENCE ? supabase.from('client_notifications').select('id,title,body,link,created_at,dedupe_key').is('read_at', null).order('created_at', { ascending: false }).limit(8) : null,
        INTELLIGENCE ? supabase.from('client_automations').select('id,title,motif').eq('status', 'arretee') : null,
      ]);
      setDonnees({
        pret: !e.error,
        echeances: lignes<Echeance>(e),
        notes: lignes<Note>(n),
        automatisations: lignes<Automatisation>(a),
        etats: Object.fromEntries(lignes<EtatBrut>(s).map((x) => [x.dossier_id, x])),
      });
    } catch {
      setDonnees(VIDE); // réseau coupé : la liste des dossiers signale déjà l'erreur
    }
  }, []);
  useEffect(() => void charger(), [charger, reloadKey]);
  // Une analyse est en cours sur l'un des dossiers : l'état est relu jusqu'à sa fin (jamais de libellé resté en arrière),
  // puis le suivi s'arrête de lui-même. Rien n'est relu quand la page n'est pas affichée.
  const enCours = Object.values(donnees.etats).some((e) => e.en_cours > 0);
  useEffect(() => {
    if (!enCours) return;
    const id = setInterval(() => {
      if (!document.hidden) void charger();
    }, SUIVI_MS);
    return () => clearInterval(id);
  }, [enCours, charger]);
  const marquerLu = useCallback(async () => {
    await supabase.rpc('mark_client_notifications_read');
    await charger();
  }, [charger]);
  return { ...donnees, marquerLu, recharger: charger };
}

const lien = 'flex min-h-11 flex-col justify-center gap-x-4 py-2 text-sm text-navy-900 hover:text-gold-700 sm:flex-row sm:items-center sm:justify-between';
const discret = 'inline-flex min-h-11 items-center text-sm font-medium text-navy-900 underline underline-offset-4 hover:text-gold-700';

export function Attention({ elements, aDesNotes, onLu, onOuvrir }: { elements: Element[]; aDesNotes: boolean; onLu: () => void; onOuvrir: (to: string) => void }) {
  const [tout, setTout] = useState(false);
  const urgents = elements.filter((x) => x.niveau === 'attention');
  const visibles = tout ? elements : urgents.slice(0, ATTENTION_VISIBLES);
  const reste = elements.length - visibles.length;
  const liste = visibles.length > 0 && (
    <ul className="mt-2 divide-y divide-cream-200">
      {visibles.map((x) => (
        <li key={x.cle}>
          <Link to={x.to} onClick={() => onOuvrir(x.to)} className={lien}>
            <span className="min-w-0 break-words font-medium">{x.titre}</span>
            <span className="min-w-0 break-words text-slate-600 sm:text-right">{x.detail}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
  const bascule = (reste > 0 || tout) && (
    <button type="button" onClick={() => setTout((v) => !v)} aria-expanded={tout} className={discret}>
      {tout ? 'Réduire' : urgents.length > 0 ? `Tout voir (${elements.length})` : `Prochaines échéances (${elements.length})`}
    </button>
  );

  if (urgents.length === 0) {
    return (
      <div className="mt-8">
        <p className="flex flex-wrap items-center gap-x-4 text-sm text-slate-600">
          {ETATS.a_jour}
          {bascule}
        </p>
        {liste}
      </div>
    );
  }
  return (
    <section id="attention" aria-labelledby="attention-titre" className="mt-8 rounded-2xl border hairline-gold bg-gold-500/10 p-5">
      <h2 id="attention-titre" className="font-display text-xl font-semibold text-navy-900">
        Ce qui nécessite mon attention
      </h2>
      {liste}
      {(bascule || aDesNotes) && (
        <div className="mt-1 flex flex-wrap gap-x-6">
          {bascule}
          {aDesNotes && (
            <button type="button" onClick={onLu} className={discret}>
              Marquer les nouveautés comme lues
            </button>
          )}
        </div>
      )}
    </section>
  );
}
