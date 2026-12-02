import { Seo, orgSchema, websiteSchema } from '../../lib/seo';
import { homeFaq } from '../../data/faq';
import { FaqBlock } from '../sections/FaqBlock';
import { HeroCinematic } from './HeroCinematic';
import { DemoParcours } from './DemoParcours';
import { AssistantChapter, AutomationChapter, SuiviChapter } from './ProductChapters';
import { TrustChapter } from './TrustChapter';
import { PricingCinematic } from './PricingCinematic';
import { FinalCinematic } from './FinalCinematic';
import { OffreClairNova } from './OffreClairNova';

/**
 * Accueil « ClairDossier Ultra-Tech » (02/12/2026) — vendre le temps gagné :
 *   1. Hero : promesse, deux CTA, mention courte du pilote, aperçu des six documents
 *   2. Démonstration du parcours (#demonstration) : cinq étapes, dossier fictif
 *   3. Automatisation : ce qui est fait pour vous / ce qui attend votre accord
 *   4. ClairDossier IA : capacités réelles, limites, pilote
 *   5. Suivi des dossiers
 *   6. Sécurité
 *   7. Tarifs (composant gelé, tests/paiements-geles.test.ts), FAQ, appel final
 *
 * Plus de 3D ni de scènes épinglées au scroll sur l'accueil. Le nom du
 * fichier est conservé (drapeau HOME_CINEMATIC, src/pages/Home.tsx).
 * Décisions et preuves : docs/homepage/SUIVI_ULTRATECH.md (V2 : textes simplifiés,
 * condition du pilote dite une fois en haut et en entier dans la FAQ).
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
