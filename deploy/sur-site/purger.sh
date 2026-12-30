#!/usr/bin/env bash
# Durées de conservation décidées par le client. Sans --appliquer : compte seulement, n'efface rien.
#   purger.sh [--instance D] [--corbeille-jours N] [--journal-jours N] [--sauvegardes N] [--appliquer]
#     --corbeille-jours N   efface pour de bon les dossiers et pièces mis à la corbeille depuis plus de N jours (≥ 1)
#     --journal-jours N     efface les lignes du journal d'accès de plus de N jours (≥ 30) ; la chaîne reste vérifiable
#     --sauvegardes N       garde les N dernières sauvegardes locales (≥ 1)
# Les sauvegardes déjà faites gardent les pièces effacées jusqu'à leur propre effacement.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
CORBEILLE='' JOURNAL='' GARDER='' APPLIQUER=non
while [ $# -gt 0 ]; do
  [ "$1" != --appliquer ] || { APPLIQUER=oui; shift; continue; }
  valeur "$1" "${2:-}"
  case "$1" in
    --instance) INSTANCE="$2"; shift 2; continue ;;
    --corbeille-jours | --journal-jours | --sauvegardes) [[ "$2" =~ ^[1-9][0-9]{0,4}$ ]] || mourir "$1 : nombre attendu" ;;
    *) mourir "option inconnue : $1" ;;
  esac
  case "$1" in --corbeille-jours) CORBEILLE="$2" ;; --journal-jours) JOURNAL="$2" ;; --sauvegardes) GARDER="$2" ;; esac
  shift 2
done
exiger_outils; charger_instance; verrouiller

if [ -n "$CORBEILLE" ]; then
  # Listes figées dans une table : ce qui est compté est exactement ce qui est effacé.
  CIBLES="create temp table d on commit drop as select id from public.dossiers where deleted_at < now() - interval '$CORBEILLE days';
    create temp table p on commit drop as select id, file_path from public.dossier_documents
      where deleted_at < now() - interval '$CORBEILLE days' or dossier_id in (select id from d);
    create temp table f on commit drop as select o.name from storage.objects o where o.bucket_id = 'documents'
      and (o.name in (select file_path from p) or string_to_array(o.name, '/') && (select coalesce(array_agg(id::text), '{}') from d));"
  dire "corbeille de plus de $CORBEILLE jours (dossiers|pièces|fichiers) : $(psql_admin -1 -At -c "$CIBLES" -c "select (select count(*) from d), (select count(*) from p), (select count(*) from f)")"
  if [ "$APPLIQUER" = oui ]; then
    # Fichiers d'abord, par le service de stockage ; les lignes ne partent que si tous les fichiers sont partis.
    psql_admin -1 -At -c "$CIBLES" -c "select json_build_object('action', 'effacer-fichiers', 'chemins', coalesce(json_agg(name), '[]')) from f" |
      compose exec -T fonctions deno run --no-prompt --cached-only --allow-env --allow-net=facade:8000 gestion.ts >/dev/null
    psql_admin -1 -c "$CIBLES" -c "do \$\$ begin if exists (select 1 from f) then raise exception 'FICHIERS_RESTANTS'; end if; end \$\$" \
      -c "delete from public.dossier_documents where id in (select id from p)" -c "delete from public.dossiers where id in (select id from d)"
    dire "corbeille effacée"
  fi
fi
if [ -n "$JOURNAL" ]; then
  [ "$JOURNAL" -ge 30 ] || mourir "--journal-jours : 30 au moins"
  dire "journal de plus de $JOURNAL jours : $(psql_admin -At -c "select count(*) from public.journal_acces where at < now() - interval '$JOURNAL days'") ligne(s)"
  [ "$APPLIQUER" = non ] || psql_admin -At -c "select public.journal_purger(now() - interval '$JOURNAL days')" >/dev/null
fi
if [ -n "$GARDER" ]; then
  mapfile -t anciennes < <(find "$INSTANCE/sauvegardes" -mindepth 1 -maxdepth 1 -type d -name '20*Z' 2>/dev/null | sort -r | tail -n +"$((GARDER + 1))")
  dire "sauvegardes au-delà des $GARDER dernières : ${#anciennes[@]}"
  [ "$APPLIQUER" = non ] || for s in "${anciennes[@]}"; do find "$s" -delete; done
fi
[ "$APPLIQUER" = oui ] || dire "simulation : rien n'a été effacé (ajouter --appliquer)"
