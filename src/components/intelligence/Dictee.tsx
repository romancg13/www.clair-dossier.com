// Bouton micro du champ de Max (voir src/lib/studio-dictee.ts) : affiché SEULEMENT quand le navigateur garantit la
// reconnaissance sur l'appareil (processLocally) ; sinon masqué.
import { useEffect, useRef, useState } from "react";
import { DICTEE_DUREE_MAX_MS, constructeurDictee, modeDictee, type ModeDictee, type ReconnaissanceVocale } from "../../lib/studio-dictee";

export function Dictee({ onTexte }: { onTexte: (texte: string) => void }) {
  const [mode, setMode] = useState<ModeDictee>("masque");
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
    r.processLocally = true;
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
    demarrer();
  };

  return (
    <span className="relative">
      <button
        type="button"
        onClick={clic}
        aria-pressed={ecoute}
        aria-label={ecoute ? "Arrêter la dictée" : "Dicter votre demande"}
        title="Dictée sur cet appareil"
        className={`grid min-h-11 min-w-11 place-items-center rounded-full border ${ecoute ? "border-gold-500 bg-gold-500/20" : "hairline-strong bg-white"} text-navy-900 hover:border-gold-500/60`}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
    </span>
  );
}
