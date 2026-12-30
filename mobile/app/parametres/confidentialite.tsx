/**
 * Mes données — information claire et actions concrètes (RGPD, §29).
 * Aucune affirmation de conformité n'est inventée ici : on décrit ce que
 * l'application fait techniquement et on renvoie aux documents officiels.
 */
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ScreenHeader } from '../../src/features/ScreenHeader';
import { Button, Card, ListRow, Screen, SectionHeader, Text } from '../../src/ui';
import { useAuth } from '../../src/lib/auth';
import { requestDataExport } from '../../src/lib/account';
import { openWeb } from '../../src/lib/links';
import { WEB_LINKS } from '../../src/lib/config';
import { spacing } from '../../src/theme/tokens';

const RUBRIQUES: { titre: string; faits: string[] }[] = [
  {
    titre: 'Stockage et analyse',
    faits: [
      "Vos pièces sont stockées dans un espace privé ; l'isolation par compte est appliquée en base de données.",
      "Aucune pièce n'est transmise à une IA externe. Cette application ne lance aucune analyse automatique : vos dossiers et les résultats existants restent accessibles.",
      "L'application ne conserve sur l'appareil que votre session (dans le magasin sécurisé du système) et vos préférences.",
      'Aucune pièce téléchargée pour être consultée ou partagée ne reste sur votre appareil : la copie est effacée après usage.',
      "Aucun traceur publicitaire, aucune mesure d'audience tierce dans l'application.",
    ],
  },
  {
    titre: "Droits d'accès",
    faits: [
      'Par défaut, aucun autre client ne voit vos dossiers. La base de données l’impose, y compris pour les pièces.',
      'Vous réglez les équipes et les droits par dossier sur le site. Cette application n’affiche que vos propres dossiers.',
    ],
  },
  {
    titre: 'Assistance',
    faits: [
      'Par défaut, l’équipe ClairDossier ne voit ni le titre, ni les réponses, ni les pièces de vos dossiers. Elle voit votre compte et un suivi sans contenu : numéro, statut, dates et nombre de pièces.',
      'Pour consulter un dossier, l’assistance doit avoir votre accord, donné sur le site pour une durée de 48 heures au plus. Vous pouvez le retirer à tout moment.',
      'Limite à connaître : ClairDossier administre la base de données et le stockage chez son hébergeur. Une intervention technique exceptionnelle reste possible hors de l’application, sans cet accord et sans trace dans votre journal.',
      "Joignez l'assistance depuis « Aide et diagnostic ». Ne joignez aucune pièce de dossier à votre message.",
    ],
  },
];

export default function Confidentialite() {
  const router = useRouter();
  const { user } = useAuth();

  return (
    <Screen>
      <ScreenHeader title="Mes données" onBack={() => router.back()} />

      <Card>
        <SectionHeader title="La confidentialité de vos données" />
        <View style={{ gap: spacing.lg, marginTop: spacing.sm }}>
          {RUBRIQUES.map(({ titre, faits }) => (
            <View key={titre} style={{ gap: spacing.sm }}>
              <Text variant="smallStrong" accessibilityRole="header">
                {titre}
              </Text>
              {faits.map((fait) => (
                <Text key={fait} variant="small" tone="secondary">
                  • {fait}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </Card>

      <View style={{ marginTop: spacing.xxl, gap: spacing.md }}>
        <SectionHeader title="Exercer vos droits" caption="Accès, rectification, effacement, portabilité." />
        <Card padded={false}>
          <ListRow
            title="Demander l'export de mes données"
            subtitle="Dossiers, pièces, échéances, journal d'activité"
            icon="download"
            onPress={() => void requestDataExport(user?.email)}
          />
          <ListRow
            title="Supprimer mon compte"
            subtitle="Suppression définitive du compte et des données"
            icon="trash"
            danger
            onPress={() => router.push('/parametres/supprimer')}
          />
        </Card>
        <Button label="Politique de confidentialité" variant="secondary" icon="file" onPress={() => void openWeb(WEB_LINKS.privacy)} />
        <Button label="Sécurité et hébergement" variant="secondary" icon="lock" onPress={() => void openWeb(WEB_LINKS.security)} />
      </View>
    </Screen>
  );
}
