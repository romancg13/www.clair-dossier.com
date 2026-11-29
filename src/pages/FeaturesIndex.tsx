import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Seo, breadcrumbSchema } from "../lib/seo";
import { useAuth } from "../lib/auth";
import { newDossierHref } from "../lib/cta";
import { Reveal } from "../components/primitives/Reveal";
import { features } from "../data/features";
import { ENTERPRISE_NOTE, planned } from "../data/product-status";
import { ArrowRightIcon } from "../components/icons";
import { SortingFlow } from "../components/features/SortingFlow";
import { TroisResultats } from "../components/clarte/HomeClarte";
import { FeaturesBento } from "../components/landing/FeaturesBento";
import { TroisTemps } from "../components/landing/TroisTemps";
import { ChapterTimeline } from "../components/landing/ChapterTimeline";
import { ChapterTransmission } from "../components/landing/ChapterTransmission";
import { AudienceSwitcher } from "../components/landing/AudienceSwitcher";
import { AVANT, AVEC } from "../components/sections/AvantApres";
import { Disclosure, revealHashTarget } from "../components/security/Disclosure";

/**
 * /fonctionnalites — pages publiques plus simples (2026-11-29) :
 *   1. en-tête : une phrase, un bouton principal, un lien secondaire ;
 *   2. les neuf fiches, par besoin (FeaturesBento) ;
 *   3. comment ça marche (TroisTemps), le suivi et la transmission ;
 *   4. second niveau, replié mais présent dans le HTML : avant / avec,
 *      pour qui, ce qui n'est pas encore disponible ;
 *   5. même bouton principal qu'en tête.
 */

const serviceSchemas = features.map((f) => ({
  "@context": "https://schema.org",
  "@type": "Service",
  serviceType: f.title,
  name: f.title,
  description: f.blurb,
  provider: { "@type": "Organization", name: "ClairDossier" },
}));

export function FeaturesIndex() {
  const { session } = useAuth();

  // Ancre vers un bloc replié (#pour-qui, #disponibilite) : on l'ouvre.
  useEffect(() => {
    const onHash = () => revealHashTarget(window.location.hash);
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <>
      <Seo
        title="Tout pour organiser et suivre vos dossiers"
        description="Créer et nommer un dossier en 5 étapes, déposer et retrouver vos pièces dans un espace privé, suivre étapes et échéances, valider puis transmettre vous-même : les fonctionnalités ClairDossier disponibles aujourd'hui."
        path="/fonctionnalites"
        jsonLd={[
          breadcrumbSchema([
            { name: "Accueil", path: "/" },
            { name: "Fonctionnalités", path: "/fonctionnalites" },
          ]),
          ...serviceSchemas,
        ]}
      />

      {/* Hero — contenu rendu immédiatement (aucun texte masqué en attente d'animation) */}
      <section className="bg-cream-50">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 pb-12 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-14 lg:px-12 lg:pt-24">
          <div className="max-w-3xl">
            <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">
              Fonctionnalités
            </p>
            <h1 className="mt-4 font-display text-5xl font-semibold leading-[1.05] text-navy-900 sm:text-6xl">
              Tout pour organiser et suivre vos dossiers
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-500 sm:text-lg">
              Déposez vos pièces, suivez chaque dossier, transmettez-le
              vous-même. Seul ce qui existe aujourd'hui est présenté ici.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link
                to={newDossierHref(Boolean(session))}
                className="sheen group inline-flex items-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 shadow-gold transition-all duration-300 hover:-translate-y-0.5"
              >
                Créer un dossier
                <ArrowRightIcon
                  width={14}
                  height={14}
                  strokeWidth={2}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </Link>
              <Link
                to="/rendez-vous"
                className="inline-flex min-h-11 items-center text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-[1.5px] underline-offset-4 transition-colors hover:text-gold-700"
              >
                Demander une démonstration
              </Link>
            </div>
          </div>
          <SortingFlow className="w-full max-w-xl lg:justify-self-end" />
        </div>
      </section>

      {/* Quatre besoins — bento (titre court, bénéfice, limite, fiche) */}
      <FeaturesBento />

      {/* Comment ça marche, puis le suivi et la transmission en mouvement */}
      <div className="cd-cinema cd-grain text-cream-50">
        <div aria-hidden="true" className="h-24 bg-gradient-to-b from-cream-50 to-transparent" />
        <TroisTemps />
        <ChapterTimeline />
        <ChapterTransmission />
        <div aria-hidden="true" className="h-24 bg-gradient-to-t from-cream-50 to-transparent" />
      </div>

      {import.meta.env.VITE_HOME_CLARTE === "1" && <TroisResultats />}

      {/* Second niveau : replié à l'écran, présent dans le HTML pré-rendu */}
      <section aria-labelledby="plus-loin-titre" className="border-t hairline bg-cream-100/40">
        <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8 sm:py-16 lg:px-12">
          <h2
            id="plus-loin-titre"
            className="font-display text-3xl font-semibold leading-tight text-navy-900 sm:text-4xl"
          >
            Pour aller plus loin
          </h2>
          <div className="mt-6 space-y-3">
            <Disclosure summary="Avant et avec ClairDossier">
              <ul className="space-y-4">
                {AVANT.map((before, i) => (
                  <li key={before}>
                    <p>
                      <span className="font-medium text-navy-900">Avant : </span>
                      {before}
                    </p>
                    <p className="mt-1">
                      <span className="font-medium text-gold-700">Avec : </span>
                      {AVEC[i]}
                    </p>
                  </li>
                ))}
              </ul>
            </Disclosure>
            <Disclosure id="pour-qui" summary="Pour qui ?">
              <AudienceSwitcher embedded />
            </Disclosure>
            <Disclosure id="disponibilite" summary="Ce qui n'est pas encore disponible">
              <p>
                Disponible aujourd'hui : les {features.length} fonctionnalités de
                cette page, dans votre espace client.
              </p>
              <div>
                <p className="font-medium text-navy-900">Projets, non disponibles aujourd'hui</p>
                <ul className="mt-2 space-y-1">
                  {planned.map((p) => (
                    <li key={p.label}>{p.label}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-medium text-navy-900">Offre Entreprise, sur devis</p>
                <p className="mt-2">{ENTERPRISE_NOTE}</p>
              </div>
            </Disclosure>
          </div>
          <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link
              to="/etat-du-produit"
              className="inline-flex min-h-11 items-center gap-1.5 font-medium text-navy-900 underline decoration-gold-500 decoration-[1.5px] underline-offset-4 hover:text-gold-700"
            >
              État du produit détaillé
              <ArrowRightIcon width={14} height={14} strokeWidth={2} />
            </Link>
            <Link
              to="/tarifs"
              className="inline-flex min-h-11 items-center gap-1.5 font-medium text-navy-900 underline decoration-gold-500 decoration-[1.5px] underline-offset-4 hover:text-gold-700"
            >
              Voir les tarifs
              <ArrowRightIcon width={14} height={14} strokeWidth={2} />
            </Link>
          </p>
        </div>
      </section>

      {/* CTA bas */}
      <Reveal
        as="section"
        className="border-t hairline bg-navy-900 text-cream-50"
      >
        <div className="mx-auto max-w-5xl px-5 py-20 text-center sm:px-8 lg:px-12">
          <h2 className="font-display text-4xl font-semibold leading-tight text-cream-50 sm:text-5xl">
            Essayez avec un vrai dossier.
          </h2>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            <Link
              to={newDossierHref(Boolean(session))}
              className="sheen inline-flex items-center gap-2 rounded-full bg-gold-500 px-6 py-3.5 text-sm font-semibold text-navy-900 shadow-gold hover:-translate-y-0.5"
            >
              Créer un dossier
              <ArrowRightIcon width={14} height={14} strokeWidth={2} />
            </Link>
            <Link
              to="/rendez-vous"
              className="inline-flex min-h-11 items-center text-sm font-medium text-cream-50 underline decoration-gold-500 decoration-[1.5px] underline-offset-4 hover:text-gold-400"
            >
              Demander une démonstration
            </Link>
          </div>
        </div>
      </Reveal>
    </>
  );
}
