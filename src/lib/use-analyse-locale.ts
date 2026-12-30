import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { erreurAnalyse, lireAnalyse, type AnalyseLocale } from './analyse-locale';

/** État de l'analyse pour le compte connecté, et commande de pause / reprise (installation sur site seulement). */
export function useAnalyseLocale(userId: string | undefined) {
  /** undefined = lecture en cours. */
  const [analyse, setAnalyse] = useState<AnalyseLocale | null | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let actif = true;
    void lireAnalyse((nom, args) => supabase.rpc(nom, args)).then((a) => actif && setAnalyse(a));
    return () => {
      actif = false;
    };
  }, [userId]);

  const titulaire = analyse?.reglage?.titulaireId;
  const regler = useCallback(
    async (active: boolean) => {
      if (!titulaire) return;
      setPending(true);
      setError(null);
      const { error: e } = await supabase.rpc('analyse_compte_regler', { p_titulaire: titulaire, p_active: active });
      if (e) setError(erreurAnalyse(e.message));
      setAnalyse(await lireAnalyse((nom, args) => supabase.rpc(nom, args)));
      setPending(false);
    },
    [titulaire],
  );

  return { analyse, pending, error, regler };
}
