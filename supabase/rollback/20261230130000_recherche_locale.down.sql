-- Retour arrière de 20261230130000 : la recherche dans le texte n'est plus appelable ni lisible.
-- Le texte indexé reste en base (aucune donnée effacée) ; rejouer la migration rétablit la recherche.
revoke execute on function public.rechercher_pieces(text, uuid, integer) from authenticated;
revoke select on public.piece_textes from authenticated;
