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
 *   1. Hero : promesse, deux CTA, aperçu des six documents
 *   2. Démonstration du parcours (#demonstration) : cinq temps, dossier fictif
 *   3. Automatisation : ce qui est fait pour vous / ce qui attend votre accord
 *   4. ClairDossier IA : capacités réelles, limites, pilote
 *   5. Suivi des dossiers
 *   6. Sécurité
 *   7. Tarifs (composant gelé, tests/paiements-geles.test.ts), FAQ, appel final
 *
 * Plus de 3D ni de scènes épinglées au scroll sur l'accueil. Le nom du
 * fichier est conservé (drapeau HOME_CINEMATIC, src/pages/Home.tsx).
 * Décisions et preuves : docs/homepage/SUIVI_ULTRATECH.md.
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

const HOME_TITLE = 'ClairDossier — Vos dossiers organisés, votre temps retrouvé';
const HOME_DESCRIPTION =
  'ClairDossier centralise, organise et analyse vos documents : informations essentielles, échéances et résultats de votre dossier, dans un seul espace privé.';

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
