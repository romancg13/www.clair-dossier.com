# Contexte : le code source du dépôt. Résultat : les fichiers statiques de l'application, sans clé ni adresse
# réelles ; installer.sh y inscrit celles de l'instance (les clés naissent chez le client).
ARG SOCLE_NODE
FROM ${SOCLE_NODE} AS construction
WORKDIR /src
ENV CI=1 npm_config_audit=false npm_config_fund=false npm_config_update_notifier=false
COPY package.json package-lock.json ./
COPY packages packages
RUN npm ci --ignore-scripts
COPY . .
ENV VITE_INSTALLATION=sur_site \
    VITE_AI_ENGINE=1 \
    VITE_INTELLIGENCE=1 \
    VITE_NOINDEX=1 \
    VITE_SUPABASE_URL=https://adresse-instance.invalid \
    VITE_SUPABASE_ANON_KEY=CLE_PUBLIQUE_INSTANCE \
    VITE_PLAUSIBLE_HOST=https://adresse-instance.invalid
RUN npm run build

FROM scratch
COPY --from=construction /src/dist /
