import { CONFIDENTIALITE } from '../data/trust';
import { Seo } from '../lib/seo';

/**
 * Installation sur les serveurs du client : remplace /securite et les pages légales publiques,
 * qui décrivent l'offre hébergée (éditeur, hébergeur, paiement) et seraient fausses ici.
 * La phrase commerciale « au cas par cas » n'y a pas sa place.
 */
export function NoticeSurSite() {
  return (
    <>
      <Seo title="Sécurité et confidentialité" description="Notice de cette installation de ClairDossier." path="/securite" noindex />
      <div className="mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <h1 className="font-display text-3xl font-semibold leading-tight text-navy-900 sm:text-4xl">
          Sécurité et confidentialité de cette installation
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600">
          ClairDossier fonctionne ici sur les serveurs de votre organisation.
        </p>
        {CONFIDENTIALITE.map((r) => (
          <section key={r.id} aria-labelledby={r.id} className="mt-10">
            <h2 id={r.id} className="font-display text-2xl font-semibold text-navy-900">{r.title}</h2>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-base leading-relaxed text-slate-600">
              {r.surSite.filter((t) => !t.includes('cas par cas')).map((t) => <li key={t}>{t}</li>)}
            </ul>
          </section>
        ))}
        <section aria-labelledby="contact-installation" className="mt-10">
          <h2 id="contact-installation" className="font-display text-2xl font-semibold text-navy-900">Vos questions et vos droits</h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Votre organisation fixe la durée de conservation, les sauvegardes et les règles d’usage. Pour une question, un accès ou un
            effacement, adressez-vous à son administrateur. Les conditions applicables sont celles du contrat signé avec ClairDossier.
          </p>
          <p className="mt-3 text-base leading-relaxed text-slate-600">
            Aucune mesure d’audience n’est faite. Votre session est conservée dans votre navigateur.
          </p>
        </section>
      </div>
    </>
  );
}
