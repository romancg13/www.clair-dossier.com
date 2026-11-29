// Trois documents fictifs prêts à déposer, pour le parcours « Créer mon premier dossier » : composés dans le
// navigateur par le même générateur que le jeu de données (src/demo/seed/dossiers/pieces.ts). Dates relatives au jour.
import { calendrier, fabriquer } from '../seed/dossiers/pieces';

export async function documentsExemple(): Promise<File[]> {
  const c = calendrier(new Date());
  const pieces = [
    {
      nom: 'Devis D-0203.pdf',
      depot: -30,
      contenu: [
        [
          'Lefèvre Conseil (fictif)', 'Siège : 8 rue du Modèle, 00000 Ville-Fictive.', 'Téléphone : 01 23 45 67 30.', 'Devis n° D-0203', `Fait à Ville-Fictive, le ${c.long(-30)}`,
          'Client : Société Exemple Services SAS, 2 avenue du Test, 00000 Ville-Fictive.',
          'Objet : mission de conseil en organisation, quatre journées.',
          'Montant total TTC de 4 800,00 €.',
          `Bon pour accord, signé par le client le ${c.long(-28)}.`,
        ].join('\n'),
      ],
    },
    {
      nom: 'Facture F-0118.pdf',
      depot: -14,
      contenu: [
        [
          'Lefèvre Conseil (fictif)', 'Siège : 8 rue du Modèle, 00000 Ville-Fictive.', 'Téléphone : 01 23 45 67 30.', 'Facture n° F-0118', `Fait à Ville-Fictive, le ${c.long(-14)}`,
          'Client : Société Exemple Services SAS.',
          'Objet : mission de conseil réalisée selon le devis n° D-0203.',
          'Montant total TTC de 4 800,00 €.',
          `La facture est à régler au plus tard le ${c.long(6)}.`,
        ].join('\n'),
      ],
    },
    {
      // Texte et non courriel (.eml) : le dépôt du site n'accepte pas ce format.
      nom: 'Réponse du client.txt',
      depot: -2,
      contenu: [
        'Société Exemple Services SAS', 'Siège : 2 avenue du Test, 00000 Ville-Fictive.', `Ville-Fictive, le ${c.long(-2)}`,
        'Objet : votre facture F-0118',
        'Monsieur,',
        'Nous avons bien reçu votre facture n° F-0118.',
        'Selon notre bon de commande, le montant convenu est de 4 500,00 €.',
        `Une réponse de votre part est attendue avant le ${c.long(4)}.`,
        'Mme Alice Modèle, comptabilité',
      ].join('\n'),
    },
  ];
  const fichiers = await Promise.all(pieces.map((p) => fabriquer(p, c)));
  return fichiers.map((f) => new File([f.octets as BlobPart], f.nom, { type: f.mime }));
}
