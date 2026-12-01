-- Index des réceptions par dossier (onglet Pièces : dernière réception et nombre de réceptions d'un
-- dossier, filtrés par dossier_id et triés par date). Sert aussi la clé étrangère dossier_id
-- (« on delete set null ») à la suppression d'un dossier. Additive, sans effet sur les données.
-- Retour arrière : supabase/rollback/20261205130000_index_inbound_emails_dossier.down.sql
create index if not exists inbound_emails_dossier_created_idx
  on public.inbound_emails (dossier_id, created_at desc);
