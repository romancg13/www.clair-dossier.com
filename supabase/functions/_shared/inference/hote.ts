// Garde unique des adresses du moteur local et de l'OCR : rien ne sort du réseau du client.
const SUFFIXES_INTERNES = /\.(internal|local|lan)$/;

function ipv4Privee(hote: string): boolean {
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(hote);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** Nom sans point, suffixe .internal/.local/.lan, boucle locale ou IP privée. */
export function hoteInterne(hote: string): boolean {
  // IPv6 : boucle locale et adresses locales uniques (fc00::/7) seulement ; les adresses « ::ffff: » sont refusées.
  if (hote.startsWith('[')) return hote === '[::1]' || /^\[f[cd][0-9a-f]{2}:/.test(hote);
  if (/^[\d.]+$/.test(hote)) return ipv4Privee(hote);
  return /^[a-z0-9_-]+$/.test(hote) || SUFFIXES_INTERNES.test(hote);
}

/** Adresse interne valide, sinon une erreur (sans l'adresse : elle peut contenir un secret). Aucune valeur par défaut. */
export function urlInterne(valeur: string | undefined | null): URL {
  let url: URL;
  try {
    url = new URL((valeur ?? '').trim());
  } catch {
    throw new Error('ADRESSE_INTERNE_ABSENTE_OU_INVALIDE');
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password || !hoteInterne(url.hostname)) throw new Error('ADRESSE_NON_INTERNE');
  return url;
}
