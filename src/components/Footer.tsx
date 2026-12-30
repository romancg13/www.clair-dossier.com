import { Link } from "react-router-dom";
import { Logo } from "./Logo";
import { PHONE_DISPLAY, PHONE_HREF } from "../data/contact";
import { useAuth } from "../lib/auth";
import { newDossierHref } from "../lib/cta";
import { SUR_SITE } from "../lib/flags";
import { internalHref } from "../lib/seo";

const PRODUIT = [
  { to: "/fonctionnalites", label: "Fonctionnalités" },
  { to: "/tarifs", label: "Tarifs" },
  { to: "/securite", label: "Sécurité" },
  { to: "/etat-du-produit", label: "État du produit" },
];

const PARCOURS = [
  { to: "/cabinets-avocats", label: "Cabinets d'avocats" },
  { to: "/experts-comptables", label: "Experts-comptables" },
  { to: "/grands-comptes", label: "Grands comptes" },
  { to: "/artisans-btp", label: "Artisans du BTP" },
  { to: "/professionnels-immobilier", label: "Immobilier" },
  { to: "/rendez-vous", label: "Prendre rendez-vous" },
];

const RESSOURCES = [
  { to: "/blog", label: "Journal" },
  { to: "/contact", label: "Contact & démo" },
  { to: "/marseille", label: "ClairDossier à Marseille" },
  { to: "/securite#conformite", label: "Conformité" },
  { to: "/securite#dpa", label: "DPA" },
];

const LEGAL = [
  { to: "/mentions-legales", label: "Mentions légales" },
  { to: "/cgv", label: "CGV" },
  { to: "/politique-confidentialite", label: "Confidentialité" },
  { to: "/cookies", label: "Cookies" },
];

export function Footer() {
  const { session } = useAuth();
  if (SUR_SITE) {
    return (
      <footer className="border-t hairline bg-cream-100/60">
        <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-12">
          <FooterCol title="Informations" items={[{ to: "/securite", label: "Sécurité et confidentialité de cette installation" }]} />
        </div>
      </footer>
    );
  }
  return (
    <footer className="@container border-t hairline bg-cream-100/60">
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 lg:px-12">
        <div className="grid gap-12 sm:grid-cols-2 lg:@min-[63rem]:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div className="max-sm:min-w-0 sm:col-span-2 lg:@min-[63rem]:col-span-1">
            <Logo />
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-slate-500">
              ClairDossier structure vos dossiers administratifs et juridiques —
              du brouillon à la transmission, avec dépôt de pièces sécurisé,
              suivi de l'avancement et échéances réunies au même endroit.
            </p>
            <address className="mt-5 space-y-1.5 text-sm not-italic leading-relaxed text-slate-500">
              <p>Château-Gombert, 13013 Marseille</p>
              <p>
                <a href={PHONE_HREF} className="transition-colors hover:text-navy-900">
                  {PHONE_DISPLAY}
                </a>
              </p>
              <p>
                <a href="mailto:contact.clairdossier@icloud.com" className="transition-colors hover:text-navy-900">
                  contact.clairdossier@icloud.com
                </a>
              </p>
            </address>
          </div>

          <FooterCol
            title="Produit"
            items={[...PRODUIT, { to: newDossierHref(Boolean(session)), label: "Créer un dossier" }]}
          />
          <FooterCol title="Parcours dédiés" items={PARCOURS} />
          <FooterCol title="Ressources" items={RESSOURCES} />
          <FooterCol title="Légal" items={LEGAL} />
        </div>

        <aside
          className="mt-12 max-w-xl border-t hairline pt-6"
          aria-labelledby="footer-decouvrir"
        >
          <h2
            id="footer-decouvrir"
            className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-navy-900"
          >
            Découvrir aussi
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            <a
              href="https://clairnova.fr"
              rel="noopener"
              className="border-b hairline-gold text-navy-900 transition-colors hover:text-slate-500"
            >
              ClairNova
            </a>{" "}
            — Sites web, logiciels et IA sur mesure.
          </p>
        </aside>

        <div className="mt-12 flex flex-col gap-3 border-t hairline pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono">
            © 2026 ClairDossier · Édité par Roman Gomes · SIREN 105 490 734
          </span>
          <span>
            Offre hébergée : données dans l'UE (Francfort) · Pièces chiffrées au repos ·{" "}
            <Link
              to="/securite/"
              className="border-b hairline-gold hover:text-navy-900"
            >
              Charte de sécurité
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({
  title,
  items,
}: {
  title: string;
  items: { to: string; label: string }[];
}) {
  return (
    <div>
      <h2 className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-navy-900">
        {title}
      </h2>
      <ul className="mt-4 space-y-2.5">
        {items.map((item) => (
          <li key={item.to}>
            <Link
              to={internalHref(item.to)}
              className="text-sm text-slate-500 transition-colors hover:text-navy-900"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
