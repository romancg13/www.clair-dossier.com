# Contexte : le code source du dépôt. Mêmes fonctions que la version hébergée, sans notify-lead ni Stripe.
ARG SOCLE_DENO
FROM ${SOCLE_DENO}
ENV DENO_NO_UPDATE_CHECK=1 DENO_NO_PROMPT=1
WORKDIR /app/deploy/sur-site/fonctions
COPY supabase/functions/_shared /app/supabase/functions/_shared
COPY supabase/functions/ai-worker /app/supabase/functions/ai-worker
COPY supabase/functions/assistant /app/supabase/functions/assistant
COPY supabase/functions/fichier /app/supabase/functions/fichier
COPY supabase/functions/delete-account /app/supabase/functions/delete-account
COPY deploy/sur-site/fonctions/deno.json deploy/sur-site/fonctions/deno.lock deploy/sur-site/fonctions/*.ts ./
# Dépendances figées dans l'image (deno.lock) : --cached-only interdit ensuite tout téléchargement.
RUN deno cache --frozen serveur.ts ordonnanceur.ts gestion.ts
USER 1000:1000
EXPOSE 8000
CMD ["deno", "run", "--no-prompt", "--cached-only", "--allow-env", "--allow-net=0.0.0.0:8000,facade:8000,ocr:8090,moteur:8080", "serveur.ts"]
