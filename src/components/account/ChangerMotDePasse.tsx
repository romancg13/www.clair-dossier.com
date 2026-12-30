import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { aide, boutonPrincipal, champ, etiquette } from '../organisation/commun';

const LONGUEUR_MIN = 12; // même règle que GOTRUE_PASSWORD_MIN_LENGTH (deploy/sur-site/compose.yml)
type Retour = { ok: boolean; texte: string };

/** Installation sur site : aucun e-mail n'est envoyé, le mot de passe provisoire se change ici. */
export default function ChangerMotDePasse({ email }: { email: string }) {
  const [encours, setEncours] = useState(false);
  const [retour, setRetour] = useState<Retour | null>(null);

  async function changer(formulaire: HTMLFormElement): Promise<Retour> {
    const lu = new FormData(formulaire);
    const [actuel, nouveau, encore] = ['actuel', 'nouveau', 'encore'].map((n) => String(lu.get(n) ?? ''));
    if (nouveau.length < LONGUEUR_MIN) return { ok: false, texte: `Choisissez au moins ${LONGUEUR_MIN} caractères.` };
    if (nouveau !== encore) return { ok: false, texte: 'Les deux nouveaux mots de passe sont différents.' };
    // Une session laissée ouverte ne suffit pas à prendre le compte : le mot de passe actuel est vérifié d'abord.
    const verification = await supabase.auth.signInWithPassword({ email, password: actuel });
    if (verification.error) return { ok: false, texte: verification.error.status === 400 ? 'Le mot de passe actuel est incorrect.' : 'La vérification n’a pas abouti. Réessayez.' };
    const { error } = await supabase.auth.updateUser({ password: nouveau });
    if (error) return { ok: false, texte: error.code === 'same_password' ? 'Choisissez un mot de passe différent de l’actuel.' : 'Le mot de passe n’a pas été changé. Réessayez.' };
    const autres = await supabase.auth.signOut({ scope: 'others' });
    formulaire.reset();
    return { ok: true, texte: autres.error ? 'Mot de passe changé. Déconnectez vos autres appareils.' : 'Mot de passe changé. Vos autres appareils sont déconnectés.' };
  }

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (encours) return;
    const formulaire = e.currentTarget;
    setEncours(true);
    setRetour(null);
    setRetour(await changer(formulaire).catch((): Retour => ({ ok: false, texte: 'La connexion a échoué. Réessayez.' })));
    setEncours(false);
  }

  return (
    <details className="mt-6 rounded-2xl border hairline bg-white p-6 shadow-card">
      <summary className="cursor-pointer font-display text-xl font-semibold text-navy-900">Changer mon mot de passe</summary>
      <form onSubmit={(e) => void envoyer(e)} className="mt-5 max-w-md space-y-4">
        <label className={etiquette}>
          Mot de passe actuel
          <input name="actuel" type="password" required autoComplete="current-password" className={champ} />
        </label>
        <label className={etiquette}>
          Nouveau mot de passe ({LONGUEUR_MIN} caractères au moins)
          <input name="nouveau" type="password" required minLength={LONGUEUR_MIN} autoComplete="new-password" className={champ} />
        </label>
        <label className={etiquette}>
          Nouveau mot de passe, une seconde fois
          <input name="encore" type="password" required autoComplete="new-password" className={champ} />
        </label>
        <button type="submit" aria-disabled={encours} className={boutonPrincipal}>{encours ? 'Enregistrement…' : 'Changer le mot de passe'}</button>
        <p role={retour && !retour.ok ? 'alert' : 'status'} className={aide}>{retour?.texte}</p>
      </form>
    </details>
  );
}
