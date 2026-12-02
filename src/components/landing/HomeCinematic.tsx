import { Seo, orgSchema, websiteSchema } from '../../lib/seo';
import { homeFaq } from '../../data/faq';
import { FaqBlock } from '../sections/FaqBlock';
import { HeroCinematic } from './HeroCinematic';
import { StoryScene } from './StoryScene';
import { DemoParcours } from './DemoParcours';
import { AssistantChapter, AutomationChapter, SuiviChapter } from './ProductChapters';
import { TrustChapter } from './TrustChapter';
import { PricingCinematic } from './PricingCinematic';
import { FinalCinematic } from './FinalCinematic';
import { OffreClairNova } from './OffreClairNova';

/**
 * Accueil « ClairDossier Ultra-Tech » — vendre le temps gagné :
 *   1. Hero : promesse, deux CTA, mention courte du pilote, aperçu des six documents,
 *      couche 3D d'origine (HeroScene) en amélioration progressive (V3)
 *   2. Séquence cinématique (V3, StoryScene) : documents dispersés → traitement →
 *      organisation → analyse → dossier actualisé → résultats disponibles
 *   3. Démonstration du parcours (#demonstration) : cinq étapes, dossier fictif
 *   4. Automatisation : ce qui est fait pour vous / ce qui attend votre accord
 *   5. ClairDossier IA : capacités réelles, limites, pilote
 *   6. Suivi des dossiers
 *   7. Sécurité
 *   8. Tarifs (composant gelé, tests/paiements-geles.test.ts), FAQ, appel final (signature)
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
    description: 'Création de compte gratuite, abonnement à partir de 19 €/mois HT.',
  },
  description:
    'Espace privé qui centralise et organise les documents d’un dossier administratif ou juridique, ses échéances et ses résultats. Analyse automatique en ouverture progressive, sur acceptation expresse.',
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

const HOME_TITLE = 'ClairDossier — Dossiers juridiques organisés, temps retrouvé';
const HOME_DESCRIPTION =
  'ClairDossier organise et analyse vos documents administratifs et juridiques pour vous faire gagner du temps. Analyse automatique en ouverture progressive.';

export function HomeCinematic() {
  return (
    <>
      <Seo title={HOME_TITLE} description={HOME_DESCRIPTION} path="/" jsonLd={[orgSchema, websiteSchema, softwareSchema, faqSchema]} />

      {/* Bandeau partenaire ClairNova (DROIT10_2026) : dans le flux, sous la navigation, avant la Hero. */}
      <OffreClairNova />

      <HeroCinematic />
      <StoryScene />
      <DemoParcours />
      <AutomationChapter />
      <AssistantChapter />
      <SuiviChapter />

      {/* Rendu différé hors écran (.cd-cv) : sections statiques, sans calcul lié au scroll. */}
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 700px' }}>
        <TrustChapter />
      </div>
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 1000px' }}>
        <PricingCinematic />
      </div>
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 700px' }}>
        <FaqBlock entries={faqEntries} />
      </div>
      <FinalCinematic />
    </>
  );
}
