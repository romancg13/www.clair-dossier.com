type Props = { caption: string; head: readonly string[]; rows: readonly (readonly string[])[] };

/** Au-delà, le tableau garde une largeur minimale et défile dans son cadre (accessible au clavier). */
const COLONNES_SANS_DEFILEMENT = 3;

/** Tableau de données simple, légende hors du cadre défilant pour rester lisible sur téléphone. */
export function DataTable({ caption, head, rows }: Props) {
  const defile = head.length > COLONNES_SANS_DEFILEMENT;
  return (
    <figure className="my-8 overflow-hidden rounded-2xl border hairline bg-white">
      <figcaption className="border-b hairline px-4 py-3 text-sm leading-relaxed text-slate-500">{caption}</figcaption>
      <div {...(defile ? { role: 'region', 'aria-label': caption, tabIndex: 0 } : {})} className="overflow-x-auto">
        <table aria-label={caption} className={`w-full text-left text-sm leading-relaxed text-navy-900 ${defile ? 'min-w-[41rem]' : ''}`}>
          <thead>
            <tr className="bg-cream-100/60">
              {head.map((h) => (
                <th key={h} scope="col" className="px-4 py-2.5 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t hairline align-top">
                {r.map((c, j) => (
                  <td key={j} className={`px-4 py-2.5 ${/^\d{4}-\d{2}-\d{2}$/.test(c) ? 'whitespace-nowrap' : ''}`}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
