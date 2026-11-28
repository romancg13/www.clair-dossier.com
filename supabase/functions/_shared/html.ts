// Échappement HTML partagé par les fonctions qui composent un e-mail (submit-prospect, notify-lead).
// Toute valeur venue d'un utilisateur (nom, objet, identifiant) passe par ici avant d'entrer dans
// du HTML, y compris dans un attribut entre guillemets doubles.

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
