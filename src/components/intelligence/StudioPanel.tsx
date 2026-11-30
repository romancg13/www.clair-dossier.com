// Studio de Max — documents de travail du dossier (migration 20261204130000) : aperçu, modification manuelle,
// « Demander à Max de modifier » (modifications simples par règles), versions et téléchargements.
// Discret : rien n'est affiché tant que le dossier n'a aucun document de travail ; s'ouvre aussi depuis Max
// après l'enregistrement d'un document (événement STUDIO_EVENT). Table absente : rien n'est affiché.
import { useCallback, useEffect, useRef, useState } from "react";
import { STUDIO_EVENT, enregistrerArtefact, listerArtefacts, telechargerArtefact } from "../../lib/studio";
import { sectionEnTexte, seriesDe, texteEnSection, type ArtefactLigne, type Serie } from "../../lib/studio-modele";
import {
  EXEMPLES_MODIFICATION,
  FORMATS_TYPE,
  LIBELLE_FORMAT,
  LIBELLE_TYPE,
  MENTION,
  champsEnTexte,
  evenementsEnTexte,
  modifierContenu,
  tableauEnTexte,
  texteEnChamps,
  texteEnEvenements,
  texteEnTableau,
  validerContenu,
  type ArtefactContenu,
} from "../../../supabase/functions/_shared/intelligence/studio.ts";

type Props = { dossierId: string; dossierTitre: string };
type Brouillon = { titre: string; sections: { titre: string; texte: string }[]; tableaux: { titre: string; texte: string }[]; evenements: string; champs: string };

const jour = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const versBrouillon = (c: ArtefactContenu): Brouillon => ({
  titre: c.titre,
  sections: c.sections.map((s) => ({ titre: s.titre, texte: sectionEnTexte(s) })),
  tableaux: c.tableaux.map((t) => ({ titre: t.titre, texte: tableauEnTexte(t) })),
  evenements: evenementsEnTexte(c.evenements),
  champs: champsEnTexte(c.champs),
});
const depuisBrouillon = (b: Brouillon) => ({
  titre: b.titre,
  sections: b.sections.map((s) => texteEnSection(s.titre, s.texte)),
  tableaux: b.tableaux.map((t) => texteEnTableau(t.titre, t.texte)),
  evenements: texteEnEvenements(b.evenements),
  champs: texteEnChamps(b.champs),
});

/** Aperçu lisible d'un contenu (texte et tableaux) : rendu React, aucun HTML interprété. */
function Apercu({ c }: { c: ArtefactContenu }) {
  return (
    <div className="space-y-3 rounded-xl border hairline bg-white p-4 text-sm leading-relaxed text-navy-900">
      <h3 className="font-display text-xl">{c.titre}</h3>
      {c.champs.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {c.champs.map((x, i) => (
            <div key={i} className="contents">
              <dt className="font-semibold">{x.libelle}</dt>
              <dd className="border-b hairline-strong">{x.valeur || " "}</dd>
            </div>
          ))}
        </dl>
      )}
      {c.sections.map((s, i) => (
        <section key={i}>
          {s.titre && <h4 className="mt-2 text-[0.7rem] font-semibold uppercase tracking-wide text-slate-600">{s.titre}</h4>}
          {s.texte.map((p, j) => (
            <p key={j} className="mt-1">
              {p}
            </p>
          ))}
          {s.puces.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {s.puces.map((p, j) => (
                <li key={j}>{p}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {c.tableaux.map((t, i) => (
        <div key={i}>
          {t.titre && <h4 className="text-[0.7rem] font-semibold uppercase tracking-wide text-slate-600">{t.titre}</h4>}
          <div className="mt-1 overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-navy-900 text-left text-cream-50">
                  {t.colonnes.map((col, j) => (
                    <th key={j} scope="col" className="px-2 py-1 font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.lignes.map((l, j) => (
                  <tr key={j} className="border-b hairline">
                    {l.map((v, k) => (
                      <td key={k} className="px-2 py-1 align-top">
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {c.evenements.length > 0 && (
        <ul className="space-y-1 text-xs">
          {c.evenements.map((e, i) => (
            <li key={i}>
              <span className="font-semibold">
                {jour(e.date)}
                {e.heure ? ` ${e.heure}` : ""}
              </span>{" "}
              — {e.titre}
              {e.detail && <span className="text-slate-500"> ({e.detail})</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[0.68rem] text-slate-500">{MENTION}</p>
    </div>
  );
}

const champ = "w-full rounded-xl border hairline-strong bg-cream-50 px-3 py-2 text-sm text-navy-900";
const bouton = "inline-flex min-h-11 items-center rounded-full px-4 text-xs font-semibold";

export function StudioPanel({ dossierId, dossierTitre }: Props) {
  const [lignes, setLignes] = useState<ArtefactLigne[] | null>(null);
  const [open, setOpen] = useState(false);
  const [serie, setSerie] = useState<string | null>(null);
  const [versionId, setVersionId] = useState<string | null>(null);
  const [edition, setEdition] = useState<Brouillon | null>(null);
  const [proposition, setProposition] = useState<{ contenu: ArtefactContenu; resume: string } | null>(null);
  const [demande, setDemande] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const charger = useCallback(async () => setLignes(await listerArtefacts(dossierId)), [dossierId]);
  useEffect(() => void charger(), [charger]);
  useEffect(() => {
    const ouvrir = (e: Event) => {
      const d = (e as CustomEvent<{ dossierId: string; serie?: string }>).detail;
      if (d?.dossierId !== dossierId) return;
      void charger();
      setSerie(d.serie ?? null);
      setVersionId(null);
      setOpen(true);
    };
    window.addEventListener(STUDIO_EVENT, ouvrir);
    return () => window.removeEventListener(STUDIO_EVENT, ouvrir);
  }, [charger, dossierId]);
  const fermer = useCallback(() => {
    setOpen(false);
    setEdition(null);
    setProposition(null);
    setMessage(null);
    trigger.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), fermer());
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [open, fermer]);

  if (lignes === null) return null;
  const series = seriesDe(lignes);
  const courante: Serie | undefined = series.find((s) => s.serie === serie);
  const vue = courante ? (courante.versions.find((v) => v.id === versionId) ?? courante.derniere) : undefined;

  const enregistrer = async (contenu: unknown) => {
    if (!vue) return;
    const v = validerContenu(vue.type, contenu);
    if (!v.ok) return setMessage(v.erreurs.join(" "));
    setBusy(true);
    const r = await enregistrerArtefact({ dossierId, dossierTitre, serie: vue.serie, proposition: { type: vue.type, contenu: v.contenu } });
    setBusy(false);
    if (!r.ok) return setMessage(r.message);
    setEdition(null);
    setProposition(null);
    setDemande("");
    setVersionId(null);
    setMessage(`Version ${r.ligne.version} enregistrée.`);
    await charger();
  };
  const demanderMax = () => {
    if (!vue || !demande.trim()) return;
    const r = modifierContenu(vue.contenu, demande);
    const v = r && validerContenu(vue.type, r.contenu);
    if (!r || !v) return setMessage(`Je n’ai pas compris cette modification. Exemples : ${EXEMPLES_MODIFICATION.slice(0, 4).join(" · ")}`);
    if (!v.ok) return setMessage(v.erreurs.join(" "));
    setProposition({ contenu: v.contenu, resume: r.resume });
    setMessage(null);
  };

  return (
    <>
      {series.length > 0 && (
        <button ref={trigger} type="button" onClick={() => (setSerie(null), setOpen(true))} className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-xs font-medium text-navy-900 underline decoration-gold-500/60 underline-offset-4 hover:decoration-gold-500 sm:min-h-0">
          Documents de travail ({series.length})
        </button>
      )}
      {open && (
        <div className="fixed inset-0 z-[60] flex justify-end" role="presentation">
          <button type="button" aria-label="Fermer le Studio" tabIndex={-1} onClick={fermer} className="absolute inset-0 hidden cursor-default bg-navy-900/25 sm:block" />
          <div role="dialog" aria-modal="true" aria-labelledby="studio-titre" className="relative flex h-full w-full flex-col bg-cream-50 shadow-2xl sm:w-[34rem] sm:border-l sm:border-gold-500/40">
            <header className="flex items-center justify-between gap-3 border-b hairline bg-navy-900 px-4 py-3 text-cream-50">
              <div>
                <h2 id="studio-titre" className="font-display text-lg leading-none">
                  Documents de travail
                </h2>
                <p className="mt-1 text-[0.68rem] text-cream-50/70">Préparés avec Max, enregistrés dans ce dossier</p>
              </div>
              <button type="button" onClick={fermer} autoFocus className="inline-flex min-h-11 items-center rounded-full px-3 text-sm text-cream-50 hover:bg-white/10">
                Fermer
              </button>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {message && (
                <p role="status" className="rounded-xl border border-gold-500/50 bg-gold-500/10 px-3 py-2 text-xs text-navy-900">
                  {message}
                </p>
              )}
              {!courante || !vue ? (
                series.length === 0 ? (
                  <p className="text-sm text-slate-600">Aucun document de travail. Demandez à Max, par exemple : « Crée un tableau des échéances ».</p>
                ) : (
                  <ul className="space-y-2">
                    {series.map((s) => (
                      <li key={s.serie}>
                        <button type="button" onClick={() => (setSerie(s.serie), setVersionId(null), setMessage(null))} className="min-h-11 w-full rounded-xl border hairline bg-white px-3.5 py-2.5 text-left text-sm text-navy-900 hover:border-gold-500/60">
                          <span className="font-medium">{s.derniere.titre}</span>
                          <span className="block text-[0.7rem] text-slate-500">
                            {LIBELLE_TYPE[s.derniere.type]} · version {s.derniere.version} · {jour(s.derniere.created_at)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => (setSerie(null), setEdition(null), setProposition(null), setMessage(null))} className="min-h-11 text-xs font-medium text-navy-900 underline underline-offset-4">
                      Tous les documents
                    </button>
                    {courante.versions.length > 1 && (
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        Version
                        <select value={vue.id} onChange={(e) => (setVersionId(e.target.value), setEdition(null), setProposition(null))} className="min-h-11 rounded-full border hairline-strong bg-white px-3 text-xs text-navy-900">
                          {courante.versions.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.version} — {jour(v.created_at)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  {edition ? (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void enregistrer(depuisBrouillon(edition));
                      }}
                    >
                      <label className="block text-xs font-semibold text-navy-900">
                        Titre
                        <input value={edition.titre} maxLength={160} onChange={(e) => setEdition({ ...edition, titre: e.target.value })} className={`${champ} mt-1`} />
                      </label>
                      {edition.sections.map((s, i) => (
                        <label key={i} className="block text-xs font-semibold text-navy-900">
                          {s.titre || `Texte ${i + 1}`} <span className="font-normal text-slate-500">(une ligne par paragraphe, « - » pour une liste)</span>
                          <textarea rows={5} value={s.texte} onChange={(e) => setEdition({ ...edition, sections: edition.sections.map((x, j) => (j === i ? { ...x, texte: e.target.value } : x)) })} className={`${champ} mt-1`} />
                        </label>
                      ))}
                      {edition.tableaux.map((t, i) => (
                        <label key={i} className="block text-xs font-semibold text-navy-900">
                          {t.titre || `Tableau ${i + 1}`} <span className="font-normal text-slate-500">(une ligne par rangée, cellules séparées par « ; », en-têtes en première ligne)</span>
                          <textarea rows={6} value={t.texte} onChange={(e) => setEdition({ ...edition, tableaux: edition.tableaux.map((x, j) => (j === i ? { ...x, texte: e.target.value } : x)) })} className={`${champ} mt-1 font-mono text-xs`} />
                        </label>
                      ))}
                      {(vue.contenu.evenements.length > 0 || vue.type === "calendrier") && (
                        <label className="block text-xs font-semibold text-navy-900">
                          Dates <span className="font-normal text-slate-500">(« JJ/MM/AAAA [HH:MM] ; titre ; détail », une par ligne)</span>
                          <textarea rows={5} value={edition.evenements} onChange={(e) => setEdition({ ...edition, evenements: e.target.value })} className={`${champ} mt-1 font-mono text-xs`} />
                        </label>
                      )}
                      {(vue.contenu.champs.length > 0 || vue.type === "formulaire") && (
                        <label className="block text-xs font-semibold text-navy-900">
                          Champs <span className="font-normal text-slate-500">(« Libellé : valeur », un par ligne)</span>
                          <textarea rows={5} value={edition.champs} onChange={(e) => setEdition({ ...edition, champs: e.target.value })} className={`${champ} mt-1`} />
                        </label>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button type="submit" disabled={busy} className={`${bouton} bg-navy-900 text-cream-50 hover:bg-navy-800 disabled:opacity-50`}>
                          Enregistrer la version {courante.derniere.version + 1}
                        </button>
                        <button type="button" onClick={() => setEdition(null)} className={`${bouton} border hairline-strong bg-white text-navy-900`}>
                          Annuler
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <Apercu c={proposition?.contenu ?? vue.contenu} />
                      {proposition ? (
                        <div className="rounded-xl border border-gold-500/50 bg-gold-500/10 p-3">
                          <p className="text-xs font-semibold text-navy-900">Proposition de Max : {proposition.resume}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button type="button" disabled={busy} onClick={() => void enregistrer(proposition.contenu)} className={`${bouton} bg-navy-900 text-cream-50 hover:bg-navy-800 disabled:opacity-50`}>
                              Enregistrer la version {courante.derniere.version + 1}
                            </button>
                            <button type="button" onClick={() => setProposition(null)} className={`${bouton} border hairline-strong bg-white text-navy-900`}>
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-2">
                            {FORMATS_TYPE[vue.type].map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => void telechargerArtefact(vue, f, dossierTitre).then((ok) => !ok && setMessage("Le fichier n’a pas pu être préparé. Réessayez."))}
                                className={`${bouton} bg-gold-500 text-navy-900 hover:bg-gold-400`}
                              >
                                Télécharger : {LIBELLE_FORMAT[f]}
                              </button>
                            ))}
                            <button type="button" onClick={() => (setEdition(versBrouillon(vue.contenu)), setMessage(null))} className={`${bouton} border hairline-strong bg-white text-navy-900`}>
                              Modifier
                            </button>
                          </div>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              demanderMax();
                            }}
                          >
                            <label htmlFor="studio-demande" className="text-xs font-semibold text-navy-900">
                              Demander à Max de modifier
                            </label>
                            <div className="mt-1 flex items-end gap-2">
                              <input id="studio-demande" value={demande} maxLength={2000} onChange={(e) => setDemande(e.target.value)} placeholder={EXEMPLES_MODIFICATION[3]} className={champ} />
                              <button type="submit" disabled={!demande.trim()} className={`${bouton} bg-navy-900 text-cream-50 hover:bg-navy-800 disabled:opacity-50`}>
                                Proposer
                              </button>
                            </div>
                            <p className="mt-1 text-[0.68rem] text-slate-500">Modifications simples (titre, paragraphe, section, ligne, date, champ), appliquées par règles : une nouvelle version, l’ancienne reste intacte.</p>
                          </form>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
