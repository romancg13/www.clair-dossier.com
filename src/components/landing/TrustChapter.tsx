import { Link } from 'react-router-dom';
import { ArrowRightIcon, ComplianceRinIcon, EncryptionIcon, LockIcon, VaultIcon } from '../icons';

/**
 * Sécurité — quatre faits vérifiables (src/data/trust.ts, SecurityBlock,
 * information du 30/12/2026 dans les CGV). Aucune pièce ne part vers une IA externe ;
 * l'assistance exige un accord du client ; la limite de l'offre hébergée est dite, avec le détail sur /securite.
 * Rendu statique (pas de Reveal) : lisible dans le HTML pré-rendu.
 */
const FACTS = [
  {
    Icon: LockIcon,
    title: 'Vous choisissez qui accède',
    body: 'Droits par dossier, refusés par défaut. L’administration de ClairDossier peut y accéder pour vous aider, avec votre accord. Hors de l’application, un accès technique exceptionnel ne peut pas être exclu.',
  },
  {
    Icon: VaultIcon,
    title: 'Pièces en stockage privé',
    body: 'L’accès est vérifié à chaque ouverture et peut être retiré. Échanges chiffrés (HTTPS).',
  },
  {
    Icon: EncryptionIcon,
    title: 'Données hébergées dans l’UE',
    body: 'Offre hébergée : base de données et pièces à Francfort (Allemagne).',
  },
  {
    Icon: ComplianceRinIcon,
    title: 'Aucune pièce envoyée à une IA externe',
    body: 'C’est le cas depuis le 30 décembre 2026. Dans une installation sur vos serveurs, l’analyse reste sur place. Secret professionnel : à apprécier avant dépôt.',
  },
];

export function TrustChapter() {
  return (
    <section id="confiance" aria-labelledby="confiance-titre" className="border-y hairline bg-cream-100/40">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24 lg:px-12 lg:py-28">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
          <div>
            <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">Sécurité</p>
            <h2 id="confiance-titre" className="mt-3 font-display text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.015em] text-navy-900">
              Un espace privé, sous votre contrôle.
            </h2>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-600">
              Accès, export ou suppression de vos données sur demande, sous 30 jours. Conditions :{' '}
              <Link to="/cgv/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">
                CGV
              </Link>{' '}
              et{' '}
              <Link to="/politique-confidentialite/" className="underline decoration-gold-500 underline-offset-2 hover:text-navy-900">
                politique de confidentialité
              </Link>
              .
            </p>
            <p className="mt-3 max-w-lg text-base leading-relaxed text-slate-600">
              ClairDossier n’est pas un cabinet d’avocats et ne donne pas de conseil juridique.
            </p>
            <Link
              to="/securite/"
              className="group mt-8 inline-flex items-center gap-1.5 rounded-full bg-navy-900 px-5 py-3 text-sm font-medium text-cream-50 transition-colors hover:bg-navy-800"
            >
              Centre de confiance
              <ArrowRightIcon width={14} height={14} strokeWidth={2} className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>

          <ul className="divide-y divide-navy-900/8 border-y border-navy-900/8 sm:grid sm:grid-cols-2 sm:gap-x-10 sm:divide-y-0 sm:border-y-0">
            {FACTS.map((item) => (
              <li key={item.title} className="flex gap-4 py-6 sm:border-b sm:border-navy-900/8">
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-md bg-white text-navy-900 ring-1 ring-navy-900/8">
                  <item.Icon width={18} height={18} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-semibold leading-snug text-navy-900">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
