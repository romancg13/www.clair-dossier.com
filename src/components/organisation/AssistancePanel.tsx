import { useEffect, useId, useRef, useState } from 'react';
import {
  accepter,
  accorder,
  classer,
  delaiRelecture,
  dureeEnClair,
  DUREES,
  dureesPermises,
  issue,
  lireAssistance,
  lireIntervenants,
  MAX_DOSSIERS,
  MOTIF_MAX,
  MOTIF_MIN,
  refuser,
  revoquer,
  type AccesAssistance,
  type Intervenant,
} from '../../lib/assistance';
import { dateHeure, lireDossiers, nomDossier, reference, type Compte, type DossierCompte } from '../../lib/organisation';
import { aide, Bascule, bouton, boutonPrincipal, CasesDossiers, champ, encart, EtatLecture, etiquette, Retour, useAction, useLecture, Volet, type Action } from './commun';

/** Accès temporaires de l'assistance, dans « Mon compte » sous le titre « Assistance ». Réservé aux responsables. */
export function AssistancePanel({ compte, userId }: { compte: Compte; userId: string }) {
  const lecture = useLecture(compte.titulaireId, async () => {
    const [acces, dossiers] = await Promise.all([lireAssistance(compte.titulaireId), lireDossiers(compte)]);
    return acces && { acces, dossiers };
  });
  const { valeur, relire } = lecture;
  const action = useAction(relire);

  // À l'heure de fin, l'écran se met à jour sans attendre un geste.
  useEffect(() => {
    const delai = delaiRelecture(valeur?.acces ?? [], Date.now());
    if (delai === null) return;
    const t = setTimeout(() => void relire(), delai);
    return () => clearTimeout(t);
  }, [valeur, relire]);

  if (valeur === null) return null; // migration absente
  return (
    <div className="space-y-4">
      <EtatLecture lecture={lecture} quoi="accès de l'assistance" />
      {valeur && <VueAssistance compte={compte} userId={userId} {...valeur} maintenant={Date.now()} action={action} />}
    </div>
  );
}

export function VueAssistance({ compte, userId, acces, dossiers, maintenant, action }: {
  compte: Compte;
  userId: string;
  acces: AccesAssistance[];
  dossiers: DossierCompte[];
  maintenant: number;
  action: Action;
}) {
  const [formulaire, setFormulaire] = useState(false);
  const retour = useRef<HTMLDivElement>(null);
  const { demandes, enCours, historique } = classer(acces, maintenant);
  const noms = new Map(dossiers.map((d) => [d.id, nomDossier(d)]));
  const faire = async (appel: () => Promise<unknown>, succes: string) => {
    const ok = await action.lancer(appel, succes);
    if (ok) retour.current?.focus();
    return ok;
  };

  return (
    <div className="space-y-4">
      <Retour action={action} cible={retour} />

      {demandes.map((a) => (
        <Demande
          key={a.id}
          demande={a}
          dossiers={dossiers}
          encours={action.encours}
          onAccepter={(ids, minutes) => void faire(() => accepter(a.id, ids, minutes), `Accès accordé à ${a.intervenant} pour ${dureeEnClair(minutes)}.`)}
          onRefuser={() => void faire(() => refuser(a.id), `Demande de ${a.intervenant} refusée.`)}
        />
      ))}

      {enCours.length === 0 ? (
        <p className="font-medium text-navy-900">Aucun accès en cours</p>
      ) : (
        <ul className="space-y-3">
          {enCours.map((a) => (
            <li key={a.id} className="space-y-3 rounded-xl border hairline-gold bg-gold-500/10 p-4 text-sm text-navy-900">
              <p>
                <strong className="break-words">{a.intervenant}</strong> peut consulter {a.dossiers.length} dossier{a.dossiers.length > 1 ? 's' : ''}
                {a.expire_at ? ` jusqu'au ${dateHeure(a.expire_at)}` : ''}.
              </p>
              <Perimetre acces={a} noms={noms} />
              <button
                type="button"
                className={boutonPrincipal}
                aria-label={`Révoquer l'accès de ${a.intervenant}`}
                aria-disabled={action.encours || undefined}
                onClick={() => void faire(() => revoquer(a.id), `Accès de ${a.intervenant} révoqué.`)}
              >
                Révoquer
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className={aide}>
        L'assistance ne voit le contenu d'aucun dossier sans votre accord. Vous choisissez la personne, les dossiers et la durée. Elle consulte sans
        télécharger les fichiers d'origine, et chaque consultation est inscrite au journal.
      </p>
      {dossiers.length > 0 && <Bascule ouvert={formulaire} texte="Accorder un accès temporaire" onClick={() => setFormulaire(!formulaire)} />}
      {formulaire && (
        <Accord
          compte={compte}
          userId={userId}
          dossiers={dossiers}
          encours={action.encours}
          onAccorder={async (intervenant, motif, minutes, ids) => {
            const appel = () => accorder(compte.titulaireId, intervenant.intervenant_id, motif, minutes, ids);
            if (await faire(appel, `Accès accordé à ${intervenant.nom} pour ${dureeEnClair(minutes)}.`)) setFormulaire(false);
          }}
        />
      )}

      {historique.length > 0 && (
        <Volet titre={`Accès passés (${historique.length})`}>
          <ul className="divide-y divide-cream-200">
            {historique.map((a) => (
              <li key={a.id} className="space-y-1 py-3 text-sm text-navy-900">
                <p>
                  <strong className="font-medium break-words">{a.intervenant}</strong> — {issue(a)} le {dateHeure(a.clos_at ?? a.expire_at ?? a.demande_at)}
                </p>
                <Perimetre acces={a} noms={noms} />
              </li>
            ))}
          </ul>
        </Volet>
      )}
    </div>
  );
}

function Perimetre({ acces, noms }: { acces: AccesAssistance; noms: ReadonlyMap<string, string> }) {
  return (
    <div className="space-y-1 text-slate-600">
      <p className="break-words">Motif : {acces.motif}</p>
      {acces.dossiers.length > 0 && (
        <p className="break-words">Dossiers : {acces.dossiers.map((id) => noms.get(id) ?? `référence ${reference(id)}`).join(', ')}</p>
      )}
    </div>
  );
}

function ChoixDuree({ durees, minutes, onChange }: { durees: typeof DUREES; minutes: number; onChange: (m: number) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={etiquette}>
        Durée
      </label>
      <select id={id} value={minutes} onChange={(e) => onChange(Number(e.target.value))} className={champ}>
        {durees.map((d) => (
          <option key={d.minutes} value={d.minutes}>
            {d.nom}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Message si le périmètre n'est pas valable ; null sinon. */
const perimetreInvalide = (ids: string[]): string | null =>
  ids.length === 0 ? 'Choisissez au moins un dossier.' : ids.length > MAX_DOSSIERS ? `Choisissez ${MAX_DOSSIERS} dossiers au plus.` : null;

function Alerte({ texte }: { texte: string | null }) {
  return texte ? (
    <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
      {texte}
    </p>
  ) : null;
}

function Demande({ demande, dossiers, encours, onAccepter, onRefuser }: {
  demande: AccesAssistance;
  dossiers: DossierCompte[];
  encours: boolean;
  onAccepter: (dossiers: string[], minutes: number) => void;
  onRefuser: () => void;
}) {
  const [ids, setIds] = useState(() => demande.dossiers.filter((id) => dossiers.some((d) => d.id === id)));
  const [minutes, setMinutes] = useState(demande.duree_minutes);
  const [alerte, setAlerte] = useState<string | null>(null);
  const titre = useId();
  return (
    <form
      aria-labelledby={titre}
      aria-busy={encours}
      className="space-y-4 rounded-xl border hairline-gold bg-gold-500/10 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const invalide = perimetreInvalide(ids);
        setAlerte(invalide);
        if (!invalide) onAccepter(ids, minutes);
      }}
    >
      <div className="space-y-1 text-sm text-navy-900">
        <p id={titre} className="font-semibold break-words">
          {demande.intervenant} demande un accès de {dureeEnClair(demande.duree_minutes)}
        </p>
        <p className="break-words">Motif : {demande.motif}</p>
      </div>
      <CasesDossiers dossiers={dossiers} choisis={ids} onChange={setIds} />
      <ChoixDuree durees={dureesPermises(demande.duree_minutes)} minutes={minutes} onChange={setMinutes} />
      <Alerte texte={alerte} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={boutonPrincipal} aria-disabled={encours || undefined}>
          Accepter
        </button>
        <button type="button" className={bouton} aria-disabled={encours || undefined} onClick={onRefuser}>
          Refuser
        </button>
      </div>
    </form>
  );
}

function Accord({ compte, userId, dossiers, encours, onAccorder }: {
  compte: Compte;
  userId: string;
  dossiers: DossierCompte[];
  encours: boolean;
  onAccorder: (intervenant: Intervenant, motif: string, minutes: number, dossiers: string[]) => Promise<void>;
}) {
  // Nul ne s'accorde un accès à soi-même (refusé aussi par la base).
  const intervenants = useLecture(compte.titulaireId, async () =>
    (await lireIntervenants(compte.titulaireId)).filter((i) => i.intervenant_id !== userId),
  );
  if (!intervenants.valeur) return <EtatLecture lecture={intervenants} quoi="intervenants" />;
  return (
    <FormulaireAccord intervenants={intervenants.valeur} dossiers={dossiers} encours={encours} onAccorder={onAccorder} />
  );
}

export function FormulaireAccord({ intervenants, dossiers, encours, onAccorder }: {
  intervenants: Intervenant[];
  dossiers: DossierCompte[];
  encours: boolean;
  onAccorder: (intervenant: Intervenant, motif: string, minutes: number, dossiers: string[]) => Promise<void>;
}) {
  const [qui, setQui] = useState('');
  const [motif, setMotif] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(DUREES[0].minutes);
  const [alerte, setAlerte] = useState<string | null>(null);
  const id = useId();
  if (intervenants.length === 0) {
    return (
      <p role="status" className={aide}>
        Aucun intervenant de l'assistance n'est déclaré sur cette installation.
      </p>
    );
  }
  return (
    <form
      className={encart}
      aria-busy={encours}
      onSubmit={(e) => {
        e.preventDefault();
        const intervenant = intervenants.find((i) => i.intervenant_id === qui);
        const invalide = !intervenant
          ? 'Choisissez un intervenant.'
          : motif.trim().length < MOTIF_MIN
            ? `Indiquez un motif d'au moins ${MOTIF_MIN} caractères.`
            : perimetreInvalide(ids);
        setAlerte(invalide);
        if (intervenant && !invalide) void onAccorder(intervenant, motif.trim(), minutes, ids);
      }}
    >
      <div>
        <label htmlFor={`${id}-qui`} className={etiquette}>
          Intervenant
        </label>
        <select id={`${id}-qui`} required value={qui} onChange={(e) => setQui(e.target.value)} className={champ}>
          <option value="">Choisir une personne</option>
          {intervenants.map((i) => (
            <option key={i.intervenant_id} value={i.intervenant_id}>
              {i.nom}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-motif`} className={etiquette}>
          Motif
        </label>
        <textarea
          id={`${id}-motif`}
          required
          rows={2}
          minLength={MOTIF_MIN}
          maxLength={MOTIF_MAX}
          value={motif}
          onChange={(e) => setMotif(e.target.value)}
          aria-describedby={`${id}-aide`}
          className={champ}
        />
        <p id={`${id}-aide`} className={`mt-1.5 ${aide}`}>
          Inscrit au journal : n'y mettez aucun contenu de dossier.
        </p>
      </div>
      <CasesDossiers dossiers={dossiers} choisis={ids} onChange={setIds} />
      <ChoixDuree durees={DUREES} minutes={minutes} onChange={setMinutes} />
      <Alerte texte={alerte} />
      <button type="submit" className={boutonPrincipal} aria-disabled={encours || undefined}>
        Accorder l'accès
      </button>
    </form>
  );
}
