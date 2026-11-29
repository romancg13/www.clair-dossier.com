import { Link } from 'react-router-dom';
import { Reveal, Stagger, StaggerItem } from '../primitives/Reveal';
import { ArrowRightIcon, AuditIcon, BackupIcon, ComplianceRinIcon, RgpdIcon } from '../icons';

/**
 * Sécurité et confiance — quatre faits vérifiables dans le dépôt (règles
 * d'accès en base et test d'accès croisé, stockage privé et liens signés,
 * CGV art. 6, délais RGPD). Le détail daté, y compris ce qui reste « à
 * confirmer » (sous-traitants, localisation), vit sur /securite — un seul
 * lien y mène (l'état du produit est lié depuis « Comment ça marche »).
 */
const FACTS = [
  {
    Icon: AuditIcon,
    title: 'Chaque compte est cloisonné',
    body: 'Un compte ne voit que ses propres dossiers ; l’isolation est appliquée par la base de données.',
  },
  {
    Icon: BackupIcon,
    title: 'Pièces en stockage privé',
    body: 'Elles s’ouvrent par des liens signés temporaires, jamais par une adresse publique.',
  },
  {
    Icon: ComplianceRinIcon,
    title: 'Rien ne part sans vous',
    body: 'Aucun envoi automatique à un tiers : vous transmettez le dossier vous-même.',
  },
  {
    Icon: RgpdIcon,
    title: 'Vos droits RGPD',
    body: 'Suppression de votre compte depuis « Mon compte » ; accès et export sur demande, sous 30 jours.',
  },
];

export function TrustChapter() {
  return (
    <Reveal as="section" id="confiance" className="border-y hairline bg-cream-100/40">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24 lg:px-12 lg:py-32">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-gold-700">Sécurité &amp; confiance</p>
            <h2 className="mt-3 font-display text-[clamp(2.1rem,4.4vw,3.75rem)] font-semibold leading-[1.04] tracking-[-0.015em] text-navy-900">
              Un espace privé, sous votre contrôle.
            </h2>
            <Link
              to="/securite"
              className="group mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-navy-900 underline decoration-gold-500 decoration-[1.5px] underline-offset-4 transition-colors hover:text-gold-700"
            >
              Tout le détail sur la page Sécurité
              <ArrowRightIcon width={14} height={14} strokeWidth={2} className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>

          <Stagger inView className="divide-y hairline border-y hairline sm:grid sm:grid-cols-2 sm:gap-x-10 sm:divide-y-0 sm:border-y-0">
            {FACTS.map((item) => (
              <StaggerItem key={item.title} className="sm:border-b sm:hairline">
                <div className="flex gap-4 py-6">
                  <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-md bg-white text-navy-900 ring-1 ring-navy-900/8">
                    <item.Icon width={18} height={18} />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-semibold leading-snug text-navy-900">{item.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{item.body}</p>
                  </div>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </div>
    </Reveal>
  );
}
