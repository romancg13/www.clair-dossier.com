import { Seo, orgSchema, websiteSchema } from '../../lib/seo';
import { homeFaq } from '../../data/faq';
import { FaqBlock } from '../sections/FaqBlock';
import { HeroCinematic } from './HeroCinematic';
import { StoryScene } from './StoryScene';
import { DemoParcours } from './DemoParcours';
import { AssistantChapter, AutomationChapter } from './ProductChapters';
import { TrustChapter } from './TrustChapter';
import { PricingCinematic } from './PricingCinematic';
import { FinalCinematic } from './FinalCinematic';
import { OffreClairNova } from './OffreClairNova';
import { ACCES_IA } from '../../data/acces-ia';

/**
 * Accueil « ClairDossier Ultra-Tech » — vendre le temps gagné :
 *   1. Hero : promesse, deux CTA, condition de l'analyse, aperçu des six documents,
 *      couche 3D d'origine (HeroScene) en amélioration progressive (V3)
 *   2. Séquence cinématique (V3, StoryScene) : documents dispersés → traitement →
 *      organisation → analyse → dossier actualisé → résultats disponibles
 *   3. Démonstration du parcours (#demonstration) : cinq étapes, dossier fictif
 *   4. Automatisation : ce qui est fait pour vous / ce qui attend votre accord
 *   5. ClairDossier IA : capacités réelles, limites, condition
 *   6. Sécurité (le suivi est montré par la démonstration : plus de chapitre séparé)
 *   7. Tarifs (composant gelé, tests/paiements-geles.test.ts), FAQ, bandeau ClairNova, appel final (signature)
 *
 * Une seule séquence épinglée (StoryScene, ordinateur uniquement) ; la 3D n'est
 * jamais sur le chemin critique (CinematicGate). Le nom du fichier est conservé
 * (drapeau HOME_CINEMATIC, src/pages/Home.tsx).
 * Décisions et preuves : docs/homepage/SUIVI_ULTRATECH.md (V2 : textes simplifiés ;
 * V3 : cinématiques historiques réintégrées).
 */

const softwareSchema = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'ClairDossier',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  offers: {
    '@type': 'Offer',
    price: '19',
    priceCurrency: 'EUR',
    description: 'Création de compte gratuite, abonnement à partir de 19 €/mois, prix net.',
  },
  description:
    'Espace privé qui centralise et organise les documents d’un dossier administratif ou juridique, ses échéances et ses résultats. Analyse automatique par un moteur local, dans une installation sur les serveurs du client.',
};

const HOME_FAQ_IDS = ['analyse-automatique', 'refus-avocat', 'donnees-securisees', 'export-possible', 'obligation-avocat'];
const faqEntries = HOME_FAQ_IDS.map((id) => homeFaq.find((entry) => entry.id === id)).filter((e) => e !== undefined);

const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqEntries.map((entry) => ({
    '@type': 'Question',
    name: entry.question,
    acceptedAnswer: { '@type': 'Answer', text: entry.answer },
  })),
};

const HOME_TITLE = 'ClairDossier — Gestion de vos dossiers administratifs et juridiques';
const HOME_DESCRIPTION =
  'Réunissez vos documents, vos échéances et l’avancement de chaque dossier. Analyse automatique dans une installation sur vos serveurs.';

export function HomeCinematic() {
  return (
    <>
      <Seo title={HOME_TITLE} description={HOME_DESCRIPTION} path="/" jsonLd={[orgSchema, websiteSchema, softwareSchema, faqSchema]} />

      <HeroCinematic />
      <StoryScene />
      <DemoParcours />
      <AutomationChapter />
      <AssistantChapter />

      {/* Rendu différé hors écran (.cd-cv) : sections statiques, sans calcul lié au scroll. */}
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 700px' }}>
        <TrustChapter />
      </div>
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 1000px' }}>
        <PricingCinematic />
      </div>
      {/* Accès à l'analyse et volume (PricingCinematic est gelé) : dit une fois, sous les formules. */}
      <div className="bg-cream-50">
        <p className="relative z-10 mx-auto -mt-8 max-w-3xl px-5 pb-16 text-center text-[0.85rem] leading-relaxed text-slate-500 sm:-mt-10 sm:px-8 lg:-mt-16 lg:pb-24">
          {ACCES_IA}
        </p>
      </div>
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 700px' }}>
        <FaqBlock entries={faqEntries} />
      </div>
      {/* Bandeau partenaire ClairNova (DROIT10_2026) : en bas de page, avant l'appel final — l'accueil s'ouvre sur ClairDossier. */}
      <OffreClairNova />
      <FinalCinematic />
    </>
  );
}
