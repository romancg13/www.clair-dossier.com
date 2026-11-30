// Bouton micro du champ de Max (voir src/lib/studio-dictee.ts) : masqué sans reconnaissance vocale ; local quand le
// navigateur le garantit ; sinon activé seulement après la mention claire, pour la durée du panneau.
import { useEffect, useRef, useState } from "react";
import { DICTEE_DUREE_MAX_MS, MENTION_DICTEE, constructeurDictee, modeDictee, type ModeDictee, type ReconnaissanceVocale } from "../../lib/studio-dictee";

export function Dictee({ onTexte }: { onTexte: (texte: string) => void }) {
  const [mode, setMode] = useState<ModeDictee>("masque");
  const [accord, setAccord] = useState(false);
  const [demande, setDemande] = useState(false);
  const [ecoute, setEcoute] = useState(false);
  const rec = useRef<ReconnaissanceVocale | null>(null);

  useEffect(() => {
    let vivant = true;
    void modeDictee(constructeurDictee(window)).then((m) => vivant && setMode(m));
    return () => {
      vivant = false;
      rec.current?.abort();
    };
  }, []);
  if (mode === "masque") return null;

  const demarrer = () => {
    const C = constructeurDictee(window);
    if (!C) return;
    const r = new C();
    r.lang = "fr-FR";
    r.continuous = false;
    r.interimResults = false;
    r.maxAlternatives = 1;
    if (mode === "local") r.processLocally = true;
    const limite = setTimeout(() => r.stop(), DICTEE_DUREE_MAX_MS);
    r.onresult = (e) => onTexte(Array.from(e.results, (x) => x[0]?.transcript ?? "").join(" "));
    r.onend = r.onerror = () => {
      clearTimeout(limite);
      setEcoute(false);
      rec.current = null;
    };
    rec.current = r;
    try {
      r.start();
      setEcoute(true);
    } catch {
      setEcoute(false);
    }
  };
  const clic = () => {
    if (ecoute) return rec.current?.stop();
    if (mode === "sur_demande" && !accord) return setDemande(true);
    demarrer();
  };

  return (
    <span className="relative">
      <button
        type="button"
        onClick={clic}
        aria-pressed={ecoute}
        aria-label={ecoute ? "Arrêter la dictée" : "Dicter votre demande"}
        title={mode === "local" ? "Dictée sur cet appareil" : "Dictée par votre navigateur"}
        className={`grid min-h-11 min-w-11 place-items-center rounded-full border ${ecoute ? "border-gold-500 bg-gold-500/20" : "hairline-strong bg-white"} text-navy-900 hover:border-gold-500/60`}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
      {demande && (
        <span role="group" aria-label="Activer la dictée" className="absolute bottom-full right-0 z-10 mb-2 block w-72 rounded-xl border border-gold-500/50 bg-white p-3 text-left text-xs leading-relaxed text-navy-900 shadow-card">
          {MENTION_DICTEE}
          <span className="mt-2 flex gap-2">
            <button type="button" onClick={() => (setAccord(true), setDemande(false), demarrer())} className="inline-flex min-h-11 items-center rounded-full bg-navy-900 px-3 font-semibold text-cream-50">
              Activer la dictée
            </button>
            <button type="button" onClick={() => setDemande(false)} className="inline-flex min-h-11 items-center rounded-full border hairline-strong px-3 font-semibold">
              Annuler
            </button>
          </span>
        </span>
      )}
    </span>
  );
}
