#!/usr/bin/env bash
# Comptes de l'instance (l'inscription publique est fermée et aucun courriel n'est envoyé).
#   compte.sh titulaire A@B.fr    compte qui peut ouvrir ses propres dossiers (organisation du client)
#   compte.sh membre A@B.fr       compte sans droit propre ; le titulaire l'invite ensuite dans l'application
#   compte.sh assistance A@B.fr   compte d'assistance : ne voit rien tant que le titulaire n'a pas accordé un accès daté
#   compte.sh mot-de-passe | desactiver | reactiver A@B.fr
# Mot de passe provisoire : écrit dans secrets/comptes/, jamais affiché ; à remettre puis à changer.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
[ "${1:-}" != --instance ] || { valeur "$1" "${2:-}"; INSTANCE="$2"; shift 2; }
[ $# = 2 ] || mourir "usage : compte.sh titulaire|membre|assistance|mot-de-passe|desactiver|reactiver ADRESSE"
ACTION="$1"; EMAIL="$(tr '[:upper:]' '[:lower:]' <<<"$2")"
[[ "$EMAIL" =~ ^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z0-9-]{2,}$ ]] || mourir "adresse invalide"
charger_instance
gestion() { compose exec -T fonctions deno run --no-prompt --cached-only --allow-env --allow-net=facade:8000 gestion.ts; }
MDP=''
case "$ACTION" in
  titulaire | membre | assistance | mot-de-passe)
    MDP="$(openssl rand -base64 18 | tr '+/' '-_')"
    a=creer; [ "$ACTION" != mot-de-passe ] || a=mot-de-passe
    ID="$(printf '{"action":"%s","email":"%s","motDePasse":"%s","nom":""}' "$a" "$EMAIL" "$MDP" | gestion)"
    ;;
  desactiver | reactiver) ID="$(printf '{"action":"%s","email":"%s"}' "$ACTION" "$EMAIL" | gestion)" ;;
  *) mourir "action inconnue : $ACTION" ;;
esac
[[ "$ID" =~ ^[0-9a-f-]{36}$ ]] || mourir "réponse inattendue"
if [ "$ACTION" = titulaire ]; then
  # Droit d'usage de l'installation : ni abonnement ni paiement en ligne sur site.
  psql_admin -c "insert into public.entitlement_overrides (user_id, mode, reason) values ('$ID', 'unlimited', 'Installation sur site') on conflict do nothing"
elif [ "$ACTION" = assistance ]; then
  psql_admin -c "insert into public.app_admins (user_id, role) values ('$ID', 'support') on conflict do nothing"
fi
if [ -n "$MDP" ]; then
  mkdir -p "$INSTANCE/secrets/comptes"
  printf '%s\n%s\n%s\n' "$CD_ADRESSE" "$EMAIL" "$MDP" > "$INSTANCE/secrets/comptes/$ID"
  dire "compte prêt ; mot de passe provisoire dans $INSTANCE/secrets/comptes/$ID (à effacer après remise)"
else dire "compte : $ACTION"; fi
