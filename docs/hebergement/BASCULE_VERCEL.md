# Bascule de www.clair-dossier.com de GitHub Pages vers Vercel (projet `clairdossier-production`)

> **Rien n'est basculé.** Ce document prépare la bascule ; chaque action DNS ou de déploiement
> est une décision du fondateur. Rédigé et vérifié le 02/12/2026.
> Fichiers : `deploy/vercel-production/vercel.json` (configuration de sortie),
> `deploy/vercel-production/deployer.sh` (build + garde-fous + envoi),
> `deploy/vercel-production/garde-fous.mjs` (contrôles bloquants).
> Le `vercel.json` à la racine reste celui des **prévisualisations** (`noindex`) et n'est pas utilisé ici.

## 1. Inventaire DNS actuel (relevé `dig +norec @ns1.whois.com`, 02/12/2026)

Zone `clair-dossier.com`, serveurs `ns1`–`ns4.whois.com`, SOA série `2026112604`.

| Nom | Type | Valeur | TTL | Rôle | Bascule |
|---|---|---|---|---|---|
| `clair-dossier.com` | NS | ns1, ns2, ns3, ns4.whois.com | 38400 | délégation | **inchangé** |
| `clair-dossier.com` | A | 185.199.108.153, .109.153, .110.153, .111.153 | 7200 | GitHub Pages (apex) | **remplacé** |
| `clair-dossier.com` | AAAA | — (aucun) | | | inchangé (ne pas en créer) |
| `clair-dossier.com` | MX | — (aucun) | | pas de messagerie sur l'apex | inchangé |
| `clair-dossier.com` | TXT | — (aucun : ni SPF ni vérification) | | | inchangé |
| `clair-dossier.com` | CAA | — (aucun : toute autorité, dont Let's Encrypt utilisée par Vercel) | | | inchangé |
| `www` | CNAME | `romancg13.github.io.` | 7200 | site public | **remplacé** |
| `_dmarc` | TXT | `v=DMARC1; p=none;` | 28800 | DMARC | **inchangé** |
| `resend._domainkey` | TXT | clé DKIM Resend (`p=MIGfMA0…`) | 28800 | signature des e-mails | **inchangé** |
| `send` | MX | `10 feedback-smtp.eu-west-1.amazonses.com.` | 28800 | retours d'envoi Resend | **inchangé** |
| `send` | TXT | `v=spf1 include:amazonses.com ~all` | 28800 | SPF d'envoi Resend | **inchangé** |
| `mail` | MX | `10 receive-euw1.forge.rmta.net.` | 28800 | réception Resend (dépôt par e-mail) | **inchangé** |

Interrogés sans réponse (NXDOMAIN) : `_vercel`, `bounce`, `recoit` (MX/TXT/A/CNAME), `mail` (A/CNAME/TXT),
`_github-pages-challenge-romancg13`, `google-site-verification`, `_domainconnect`, `autodiscover`, `ftp`,
`webmail`, et un nom au hasard (pas d'enregistrement générique `*`).
Sous-domaines cités dans le dépôt (`grep clair-dossier.com`) : `www` (site), `mail` (réception Resend,
`VITE_INBOUND_EMAIL_DOMAIN` prévu), `recoit` (seulement dans des tests et un exemple de doc — **absent du DNS**).

**Changements minimaux : 2 enregistrements sur 9.** Tout le reste — en particulier e-mail (`send`, `mail`,
`_dmarc`, `resend._domainkey`) — n'est pas touché ; la messagerie n'est donc pas concernée par la bascule.

## 2. Ce que sert la configuration Vercel (comportement identique à GitHub Pages / `netlify.toml`)

| Sujet | Règle |
|---|---|
| Barre oblique finale | `trailingSlash: true` : `/tarifs` → 308 `/tarifs/`, comme les 36 canoniques du build (toutes en `/`). Fichiers à extension (`/sw.js`, `/tarifs.md`, `/version.json`) inchangés. |
| Apex | `clair-dossier.com/*` → 301 `https://www.clair-dossier.com/*` (règle `has: host`) ; **en plus**, régler l'apex en « Redirect to www » dans Vercel → Domains (redirection avant tout routage, un seul saut). |
| Anciens slugs | 5 × 301 `/fonctionnalites/<ancien>/` et `<ancien>.md` → slug actuel (carte `LEGACY_FEATURE_SLUGS`, identique à `netlify.toml`). |
| Espace client | `/compte/dossier/:id/` réécrit en 200 vers `/compte/index.html` (coquille `noindex`). Sur GitHub Pages ce motif répondait 404 avec la même page : Vercel corrige ce seul écart. |
| Inconnu | `dist/404.html` avec un vrai statut 404 (pas de repli global en 200 : `netlify.toml` n'en a pas non plus ; `spa-shell.html` reste un fichier servi tel quel). |
| Indexation | **Aucun noindex global.** Seul `/investisseurs/*` reçoit `X-Robots-Tag: noindex, nofollow, noarchive` (repris de `netlify.toml` ; la page du deck porte déjà ce `noindex` en balise, l'en-tête couvre aussi le PDF). |
| Sécurité | HSTS `max-age=31536000` (sans `includeSubDomains` ni `preload`, comme `netlify.toml`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. |
| CSP | En-tête limité à `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`. La politique complète reste la balise `<meta>` posée au build (`scripts/lib/csp.ts`) : elle couvre Supabase **production** (`https`/`wss` `buzgokfmxpmyceppvjpp.supabase.co`), Plausible (`connect-src https://plausible.io`, envoi par `fetch`), les polices (auto-hébergées, `font-src 'self'`) ; Stripe n'est que de la navigation (liens `buy.stripe.com`, hors CSP). **La CSP de `netlify.toml` n'est volontairement pas recopiée** : son `script-src 'self'` sans empreinte bloquerait le script en ligne autorisé par `sha256-…` dans la balise (deux politiques s'appliquent toutes les deux). L'en-tête apporte ce qu'une balise ne peut pas porter : `frame-ancestors`. |
| Cache | `/assets/*` (noms hachés) : `public, max-age=31536000, immutable`. Tout le reste (HTML, `sw.js`, `manifest.webmanifest`, `pwa.json`, `version.json`, icônes) : `public, max-age=0, must-revalidate` (revalidation à chaque visite, 304 si inchangé). |

Vérification hors ligne : table de routage compilée avec `@vercel/routing-utils` 5.0.0 (bibliothèque de
Vercel) et simulée sur `dist/` — `/` 200, `/tarifs` 308 → `/tarifs/` 200, apex `/tarifs/` 301 → www,
`/fonctionnalites/pieces-ocr/` 301, `/compte/dossier/abc-123/` 200 (coquille compte), `/page-inexistante/`
et `/blog/slug-inconnu/` 404, `/sw.js` et `/manifest.webmanifest` 200 `max-age=0`, `/assets/*.js` immuable,
PDF investisseurs `noindex`. Un premier jet (`/:path*`) ne redirigeait ni `/` ni les chemins en `/` de
l'apex : corrigé en `/(.*)`. **Non vérifié** : réponse réelle de Vercel (aucun déploiement fait).

## 3. Déploiement (`deploy/vercel-production/deployer.sh`)

```
deploy/vercel-production/deployer.sh --sec          # build + garde-fous, rien n'est envoyé
deploy/vercel-production/deployer.sh --production   # depuis main à jour, arbre propre
```

- Variables : lues dans l'étape *Build* de `.github/workflows/deploy.yml` (valeurs littérales) et, pour
  `vars.*`, par `gh variable list -R romancg13/www.clair-dossier.com` — rien n'est recopié dans le script.
  Relevé du 02/12/2026 : `VITE_INTELLIGENCE=1`, `VITE_AI_ENGINE=1` ; `VITE_STRIPE_PORTAL_URL` et
  `VITE_INBOUND_EMAIL_DOMAIN` non posées (vides, comme en CI). Échec si `gh` ne répond pas.
- `--production` : arbre propre **et** HEAD contenu dans `origin/main` (Vercel sert ce que sert le secours
  GitHub Pages), puis `npm ci`, typecheck, tests, build — comme la CI.
- `version.json` : `{"commit","builtAt","hebergeur":"vercel"}` — le champ `hebergeur` dit quel hôte répond
  pendant la propagation DNS (GitHub Pages n'a pas ce champ).
- Garde-fous bloquants (`garde-fous.mjs`) : `CNAME` = `www.clair-dossier.com` ; commit de `version.json` ;
  aucune page du sitemap en `noindex` et canonique = URL du sitemap ; `robots.txt` sans `Disallow: /` ;
  `X-Robots-Tag` seulement sous `/investisseurs/` ; aucun bandeau de prévisualisation ; liens Stripe servis
  **exactement** égaux aux 12 de `src/data/pricing.ts` (ni inconnu, ni manquant) ; aucune trace de la base de
  **recette** `vqtqlctjgfjngkqzvtzx`, Supabase production présent dans le bundle ; CSP d'en-tête limitée aux
  3 directives sûres ; fichiers PWA présents ; aucun doublon « fichier 2.ext » (constaté le 02/12 dans un
  `dist/` partagé par deux builds simultanés : le script vide `dist/` avant de construire).
  Chaque garde-fou a été vérifié en échec sur une copie altérée de `dist/` (noindex, lien Stripe, recette,
  CNAME, CSP, doublon, noindex global).
- Envoi : `npx -y vercel@65.17.0 deploy dist --prod --yes --scope clair-dossier --project clairdossier-production --create-if-missing`
  (déploiement statique, `dist/` sans `package.json` : aucun build côté Vercel). Le premier envoi crée le
  projet. Le build régénère `public/sitemap.xml` : le script le remet en l'état.

**Après la bascule, Vercel n'est pas relié à git** : une fusion sur `main` redéploie GitHub Pages
(`deploy.yml`) mais pas Vercel. Relancer `deployer.sh --production` après chaque fusion (contrôle :
`/version.json` = commit de `main`, que `scripts/surveillance-site.mjs` compare déjà). Le cron de fin de
campagne du 09/11/2027 (`deploy.yml`) ne reconstruit que GitHub Pages : **redéployer Vercel ce jour-là**.

## 4. Ordre de bascule

1. **Prérequis** : branche fusionnée sur `main` ; `vercel login` (compte membre de l'équipe Pro
   `clair-dossier`) ; `gh auth status` OK.
   **Bloquant — textes légaux avant tout changement DNS** : une fois Vercel en service, l'hébergeur réel
   du site public est Vercel Inc. (États-Unis), qui reçoit les journaux de connexion (adresses IP). Avant
   l'étape 5, mettre à jour, faire valider par le fondateur, puis fusionner sur `main` :
   - `src/data/legal.ts` (mentions légales, identification de l'hébergeur — LCEN, texte exact À CONFIRMER
     sur Légifrance) : Vercel Inc., adresse À CONFIRMER sur le site de Vercel ;
   - `src/data/legal.ts` (politique de confidentialité, sous-traitants et transferts hors UE) : Vercel,
     journaux techniques, États-Unis, encadrement du transfert (DPA, clauses contractuelles types ou DPF)
     À CONFIRMER ;
   - `src/data/trust.ts` (page /securite, liste des sous-traitants et transferts) et `public/llms.txt`
     (section « Sécurité et données ») ;
   - garder la mention GitHub tant que GitHub Pages reste le secours (§5).
   `deployer.sh --production` refuse l'envoi tant que `src/data/legal.ts` ne cite pas Vercel.
2. **J-1 — TTL** : dans whois.com, passer `www` (CNAME) et l'apex (A) de 7200 à **300** s. Attendre au moins
   2 h (ancien TTL) avant l'étape 5.
3. **Déployer** : `deploy/vercel-production/deployer.sh --production` → URL `clairdossier-production-….vercel.app`.
   Vercel → projet → *Settings → Deployment Protection* : laisser **Standard Protection** (protège les URL
   `*.vercel.app`, **jamais** le domaine de production) ; ne pas choisir « All Deployments ». Recette
   connecté à Vercel sur l'URL `.vercel.app` : `/version.json`, `/tarifs/`, `/compte/dossier/x/`,
   une URL inconnue (404), `curl -sI` des en-têtes sur `/`, `/tarifs` (308), `/assets/<fichier>.js`
   (immuable), `/investisseurs/clairdossier-pitch-deck.pdf` (`X-Robots-Tag`), `/compte/dossier/test/` (200),
   `/vercel.json` (attendu : 404). Avant le premier envoi, vérifier que `npx -y vercel@65.17.0 deploy --help`
   connaît `--project` et `--create-if-missing`. Après l'étape 4, vérifier que la redirection apex de
   `/v?utm_content=t` conserve la chaîne de requête. Non vérifiés à ce jour sur la vraie plateforme. La connexion client ne se teste qu'après l'étape 6
   (l'URL `.vercel.app` n'est pas dans les redirections Supabase, et ne doit pas y être ajoutée pour rien).
4. **Domaines** : Vercel → projet → *Settings → Domains* : ajouter `www.clair-dossier.com` (production)
   puis `clair-dossier.com` en **« Redirect to www.clair-dossier.com »** (301). Vercel affiche
   « Invalid Configuration » et les valeurs attendues. S'il demande une preuve de propriété, créer le seul
   TXT `_vercel` qu'il indique (ajout, rien de supprimé).
5. **Bascule** (whois.com, zone `clair-dossier.com`) — **reprendre les valeurs exactes affichées par Vercel** :
   - `www` : CNAME `romancg13.github.io.` → `cname.vercel-dns.com.` (ou la cible propre au projet affichée,
     de forme `…vercel-dns….com`) ;
   - apex : supprimer les 4 A `185.199.108-111.153`, créer `A 76.76.21.21` (ou l'adresse affichée, p. ex.
     `216.198.79.1`) ; ne créer **aucun** AAAA.
   - Ne rien toucher d'autre (tableau §1).
6. **Contrôles** (dans l'ordre) :
   - `dig +short @ns1.whois.com www.clair-dossier.com CNAME` et `… clair-dossier.com A` = nouvelles valeurs ;
     puis `dig +short www.clair-dossier.com @1.1.1.1` / `@8.8.8.8` ;
   - Vercel → Domains : « Valid Configuration », certificat émis (Let's Encrypt ; pas de CAA bloquant) ;
   - `curl -sI https://www.clair-dossier.com/` : `server: Vercel`, `strict-transport-security`,
     `content-security-policy: frame-ancestors 'none'…` ; `curl -s https://www.clair-dossier.com/version.json`
     → `"hebergeur":"vercel"` et commit de `main` ;
   - `curl -sI http://clair-dossier.com/` et `https://clair-dossier.com/tarifs/` → 301/308 vers
     `https://www.clair-dossier.com/…` ; `curl -sI https://www.clair-dossier.com/tarifs` → 308 `/tarifs/` ;
     `…/fonctionnalites/coffre-fort/` → 301 `/fonctionnalites/donnees-protegees/` ;
   - `npm run check:routes https://www.clair-dossier.com` puis `-- --all` ; `node scripts/surveillance-site.mjs` ;
   - connexion réelle à un compte, ouverture d'un dossier (`/compte/dossier/<id>/` en 200), les 12 liens
     Stripe de `/tarifs/` identiques à `tests/paiements-geles.json` ; e-mail de test reçu (rien n'a changé) ;
   - PWA (§6).
7. **J+2** : si tout est stable, remonter les TTL à 3600–7200 s.

## 5. Secours GitHub Pages et retour arrière

- **Conserver** `deploy.yml` actif et le domaine personnalisé dans GitHub → *Settings → Pages* (ne pas le
  retirer : le remettre exigerait une nouvelle vérification et un nouveau certificat). `public/CNAME` reste
  dans le build (contrôlé par les garde-fous).
- **Retour arrière** (whois.com) : `www` CNAME → `romancg13.github.io.` ; apex : supprimer l'A Vercel, recréer
  les 4 A `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`. Effet en ≤ 5 min tant
  que le TTL est à 300. Le projet Vercel peut rester en place.
- Limite : si le domaine reste plusieurs semaines hors de GitHub Pages, son certificat Pages n'est plus
  renouvelé ; un retour tardif peut afficher une erreur HTTPS le temps qu'il soit réémis (minutes à 1 h).

## 6. Supabase, e-mail et PWA

- **Supabase** : même domaine → `site_url` et URL de redirection d'authentification inchangées
  (`supabase/config.toml` : `https://www.clair-dossier.com`, `https://clair-dossier.com`). Rien à faire.
- **E-mail** : aucun enregistrement de messagerie n'est modifié (§1).
- **PWA** (vérifié sur le build du 02/12/2026) : même origine, donc les installations existantes restent
  valides. `manifest.webmanifest` (`id`, `scope: /`, icônes 180/192/512/maskable 512 présentes),
  `sw.js` et `pwa.json` sont servis à la racine avec `max-age=0, must-revalidate` ; l'enregistrement
  utilise `updateViaCache: 'none'` et `pwa.json` est lu en `no-store` (`src/lib/pwa.ts`) : la détection
  d'une nouvelle version et le coupe-circuit fonctionnent comme sur GitHub Pages, sans dépendre du cache.
  `sw.js` ne met en cache que `/hors-connexion.html` et `/icon-192.png` ; navigations toujours réseau,
  `/api`, `/oauth`, `/mcp`, `/.well-known` exclus : **aucune pièce, réponse d'API ou lien signé en cache**.
  Aucun en-tête `Service-Worker-Allowed` n'est nécessaire (portée `/`).

## 7. À confirmer / non vérifié

- Valeurs DNS exactes : celles que Vercel affiche au moment de l'ajout du domaine (À CONFIRMER).
- Le déploiement réel, la réponse de Vercel et `vercel deploy --dry` n'ont **pas** été exécutés ; le routage
  a été validé par simulation (§2).
- Plan Vercel Pro de l'équipe `clair-dossier` : indiqué actif par le fondateur (le connecteur ne le lit pas).
- `includeSubDomains` / `preload` HSTS : décision ultérieure (sous-domaines `send`/`mail` sans HTTP).
- Après la bascule (en-tête `X-Robots-Tag` servi aussi sur le PDF) : retirer `Disallow: /investisseurs/` de
  `public/robots.txt` pour que le `noindex` soit lu. Rien à changer avant : sur GitHub Pages, cette ligne
  est la seule protection du PDF.
