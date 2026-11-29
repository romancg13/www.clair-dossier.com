import { Seo, orgSchema, websiteSchema } from '../../lib/seo';
import { homeFaq } from '../../data/faq';
import { FaqBlock } from '../sections/FaqBlock';
import { HeroCinematic } from './HeroCinematic';
import { TroisTemps } from './TroisTemps';
import { TrustChapter } from './TrustChapter';
import { PricingCinematic } from './PricingCinematic';
import { FinalCinematic } from './FinalCinematic';
import { OffreClairNova } from './OffreClairNova';

/**
 * Accueil — quatre temps de lecture (pages publiques plus simples, 2026-11-29) :
 *   1. Hero : quoi, pour qui, pourquoi, une action
 *   2. Comment ça marche : trois temps et les six documents (TroisTemps)
 *   3. Sécurité et confiance : faits vérifiables + lien
 *   4. Offres et action : tarifs (gelés), questions fréquentes, CTA final
 *
 * Montée derrière le flag HOME_CINEMATIC (src/lib/flags.ts) depuis
 * src/pages/Home.tsx, dont la composition historique reste intacte.
 * Chapitres retirés de l'accueil, fichiers conservés : StoryScene,
 * ChapterStructure, ChapterDeadlines, ChapterOverview (les « trois gestes »
 * du 2026-11-04, remplacés par TroisTemps ; leur contenu reste décrit par
 * les fiches /fonctionnalites/*). Sur /fonctionnalites : suivi
 * (ChapterTimeline), transmission, bento, avant / avec, pour qui.
 */

// Aligné sur src/pages/Home.tsx (composition historique) — ne pas diverger.
const softwareSchema = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'ClairDossier',
  applicationCategory: 'LegalService',
  operatingSystem: 'Web',
  offers: {
    '@type': 'Offer',
    price: '19',
    priceCurrency: 'EUR',
    description: 'Création de compte gratuite, abonnement à partir de 19 €/mois HT.',
  },
  description:
    'Plateforme legaltech française. Transforme les demandes juridiques en dossiers structurés, suivis et transmis par l\'utilisateur.',
};

const HOME_FAQ_IDS = ['donnees-securisees', 'refus-avocat', 'obligation-avocat', 'export-possible'];
const faqEntries = homeFaq.filter((entry) => HOME_FAQ_IDS.includes(entry.id));

const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faqEntries.map((entry) => ({
    '@type': 'Question',
    name: entry.question,
    acceptedAnswer: { '@type': 'Answer', text: entry.answer },
  })),
};

export function HomeCinematic() {
  return (
    <>
      <Seo
        title="ClairDossier — Vos dossiers administratifs et juridiques, clairs et suivis"
        description="ClairDossier réunit vos pièces dans un espace privé, structure votre dossier administratif ou juridique en cinq étapes, affiche vos échéances et ne transmet rien sans votre validation. Pour PME, artisans, indépendants et professions libérales."
        path="/"
        jsonLd={[orgSchema, websiteSchema, softwareSchema, faqSchema]}
      />

      {/* Bandeau partenaire ClairNova (DROIT10_2026) : dans le flux, sous la navigation, avant la Hero. */}
      <OffreClairNova />

      <HeroCinematic />

      {/* Comment ça marche — une section, trois temps, sur le fond cinéma */}
      <div className="cd-cinema cd-grain text-cream-50">
        <div aria-hidden="true" className="h-24 bg-gradient-to-b from-cream-50 to-transparent" />
        <TroisTemps />
        <div aria-hidden="true" className="h-24 bg-gradient-to-t from-cream-50 to-transparent" />
      </div>

      {/* Sections claires : rendu différé hors écran (.cd-cv) — aucune ne pilote
          une animation par sa propre hauteur. */}
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 900px' }}>
        <TrustChapter />
      </div>
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 1000px' }}>
        <PricingCinematic />
      </div>
      <div className="cd-cv" style={{ containIntrinsicSize: 'auto 600px' }}>
        <FaqBlock entries={faqEntries} />
      </div>
      <FinalCinematic />
    </>
  );
}
