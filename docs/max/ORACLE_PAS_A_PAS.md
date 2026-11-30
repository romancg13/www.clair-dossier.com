# Palier C — Max sur Oracle Cloud « Always Free » (décision du fondateur, 30/11/2026)

Coût : 0 €. Données de démonstration fictives uniquement (Oracle Corporation est une société américaine : à
réévaluer avant toute donnée réelle — AIPD, transferts, art. 28 RGPD).

## Ce que le fondateur fait (une seule fois, ≈ 15 min)

1. Créer le compte : https://www.oracle.com/cloud/free/ — adresse e-mail, téléphone, carte bancaire de vérification
   (aucun débit pour l'offre gratuite). **Région de rattachement : France Central (Paris) ou France South
   (Marseille)** — choix définitif.
2. Créer l'instance : Menu → Compute → Instances → « Create instance » :
   - Nom : `clairdossier-max` ;
   - Image : **Canonical Ubuntu 24.04** ;
   - Shape : **Ampere → VM.Standard.A1.Flex, 2 OCPU, 12 Go** (badge « Always Free eligible ») ;
   - Réseau : laisser le VCN par défaut, « Assign a public IPv4 address » coché ;
   - Clés SSH : « Paste public keys » et coller EXACTEMENT :
     `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJVGheyh5WYji/4mY8bJGTiqB/mr7/vp6BJXfkk5aF/W clairdossier-max-oracle`
     (la clé privée correspondante reste sur le Mac, `~/.ssh/clairdossier_max_oracle`, jamais transmise) ;
   - Disque de démarrage : 50 Go (dans l'offre gratuite).
   Si Oracle répond « Out of capacity », réessayer plus tard ou dans l'autre domaine de disponibilité.
3. Ouvrir les ports web : page de l'instance → Subnet → Security List par défaut → « Add Ingress Rules » :
   source `0.0.0.0/0`, TCP, ports **80** et **443** (rien d'autre ; SSH 22 est déjà ouvert).
4. Transmettre l'**adresse IP publique** de l'instance.

## Ce que fait ensuite l'orchestrateur (aucune autre intervention)

1. Nom d'hôte sans toucher au DNS de production : `<ip-avec-tirets>.sslip.io` (service de résolution publique
   sslip.io ; certificat Let's Encrypt obtenu par Caddy).
2. `deploy/max-serveur/envoyer.sh` puis `sudo bash installer.sh --domaine <ip>.sslip.io --appliquer` : plan B CPU
   (Ministral 3 8B GGUF Q4_K_M officiel, llama.cpp), passerelle sur 127.0.0.1, Caddy seul exposé, pare-feu,
   SSH par clé, fail2ban, mises à jour automatiques.
3. `verifier.sh` (TLS, 401 sans jeton, 404 hors API, génération de test), banc des 62 cas, mesures de débit.
4. `brancher-recette.mjs` : MAX_PROVIDER=souverain sur la RECETTE uniquement, puis essai réel d'un dossier et de Max.
5. Mac éteint : vérifier que la démo répond toujours.

## Limites annoncées

- Lent : estimation 10 à 25 min par analyse complète sur 2 cœurs ARM (à mesurer) ; les réponses de Max prendront
  de l'ordre de la minute.
- Aucune garantie de service ; Oracle peut récupérer une instance « inactive » (CPU, réseau et mémoire < 20 %
  pendant 7 jours) : l'usage du moteur l'évite en pratique, à surveiller.
- En cas d'indisponibilité, la recette retombe sur le moteur par règles (jamais sur une API propriétaire).
