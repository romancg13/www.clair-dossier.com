// « Recevoir les notifications sur cet appareil » : interrupteur de Mon compte.
// Rien n'est affiché sans la variable de build VITE_VAPID_PUBLIC_KEY ; la permission n'est demandée qu'au clic.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { activerPush, cleVapid, desactiverPush, lireEtatPush, type EtatPush } from '../../lib/push';

const TEXTE: Record<Exclude<EtatPush, 'masque'>, string> = {
  active: 'Activées sur cet appareil. Le message ne contient jamais le détail de vos dossiers.',
  inactive: 'Soyez prévenu ici quand vos documents sont prêts ou qu’une échéance approche.',
  refuse: 'Votre navigateur bloque les notifications de ClairDossier. Autorisez-les dans les réglages du navigateur, puis revenez ici.',
  non_pris_en_charge: 'Ce navigateur ne permet pas les notifications.',
  ios_a_installer: 'Sur iPhone et iPad, les notifications sont disponibles une fois l’application ajoutée à l’écran d’accueil.',
};

export function PushToggle() {
  const [etat, setEtat] = useState<EtatPush>('masque');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    if (cleVapid()) void lireEtatPush(supabase).then(setEtat);
  }, []);
  if (etat === 'masque') return null;
  const active = etat === 'active';
  const basculer = async () => {
    setOccupe(true);
    setErreur(false);
    try {
      setEtat(await (active ? desactiverPush(supabase) : activerPush(supabase)));
    } catch {
      setErreur(true);
    } finally {
      setOccupe(false);
    }
  };
  return (
    <section aria-labelledby="push-titre" className="mt-4 rounded-2xl border border-cream-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="push-titre" className="text-[15px] font-medium text-navy-900">Recevoir les notifications sur cet appareil</h2>
          <p className="mt-1 text-[13.5px] text-slate-500">{TEXTE[etat]}</p>
        </div>
        {(active || etat === 'inactive') && (
          <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-labelledby="push-titre"
            disabled={occupe}
            onClick={() => void basculer()}
            className={`relative inline-flex h-11 w-[4.5rem] shrink-0 items-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-60 ${active ? 'border-navy-900 bg-navy-900' : 'border-navy-900/15 bg-cream-200'}`}
          >
            <span aria-hidden="true" className={`inline-block h-8 w-8 rounded-full bg-white shadow transition ${active ? 'translate-x-9' : 'translate-x-1'}`} />
          </button>
        )}
      </div>
      {erreur && (
        <p role="alert" className="mt-2 text-[13.5px] text-red-700">
          Le réglage n’a pas pu être enregistré. Vérifiez votre connexion, puis réessayez.
        </p>
      )}
    </section>
  );
}
