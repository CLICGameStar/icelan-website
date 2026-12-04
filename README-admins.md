# Admins NICeLAN

## Tournois

- `/create_tournament name:<nom> team_size:<taille>` crée un tournoi (`1` = solo).
- Après confirmation des inscriptions, `/start_tournament tournoi:<nom> format:<format>` lance le tournoi : simple/double, round robin, poules + finale, FFA ou manuel. Les équipes non confirmées sont retirées.
- Options : `poules`/`qualifies_par_poule`; `journees` réduit le round robin; `lobbies` répartit le FFA; `matchs` fixe le nombre de matchs par lobby.
- `/bracket tournoi:<nom>` affiche les matchs. `/set_match_result match:<numéro> gagnant:<équipe ou participant>` enregistre/corrige un résultat (les deux scores ou aucun). Correction bloquée si un match suivant est joué.
- Manuel : `/set_ranking tournoi:<nom> classement:<1er, 2e, ...>` (séparez par des virgules).
- FFA : pas de finale ni de qualification. `/set_ffa_scores` saisit les scores par lobby et par match; le classement est la somme des scores.
- `/end_tournament tournoi:<nom>` officialise le classement et attribue les points (tous les matchs doivent être joués). Les points sont réservés aux admins. `/get_ranking_points number_of_teams:<nombre>` prévisualise le barème.

## Speedruns

- `/create_speedrun name:<nom> team_size:<taille>` (taille par défaut : 1).
- `/set_speedrun_time speedrun:<nom> participant:@personne temps:<temps>`; mentionnez les membres dans `equipiers` pour une équipe. Le meilleur temps est gardé; `remplacer:true` force la correction.
- `/remove_speedrun_time speedrun:<nom> participant:@personne` retire un temps; pour une équipe, sélectionnez n'importe lequel de ses membres pour retirer l'équipe entière. `/speedrun_info` est public; `/speedrun_data` affiche tout le classement aux admins.

## Administration du site

- `/website_admin_access action:Activer mon accès` donne à l'admin Discord connecté l'accès admin au site via OAuth. `action:Retirer mon accès` le révoque. Les accès sont conservés dans la base de données; `ICELAN_ADMIN_DISCORD_IDS` n'est plus utilisé.

## Points bonus et bingo

- `/give_bonus_points participant:@personne points:<nombre> justification:<raison>`; consultez avec `/bonus_points` ou `/list_bonus_points`, retirez avec `/remove_bonus_points`.
- `/nicelan/admin` : valider/retirer les défis, modifier points et positions, et régler le bonus des lignes/colonnes. Le bingo alimente le classement.

## Maintenance

- `/clear_database` demande une confirmation dans le salon admin par un second administrateur. Avant de vider les données, le bot crée une copie SQLite dans `database-archives/` à côté du fichier de base; les tables et vues sont conservées et les défis Bingo par défaut sont recréés. Le chemin de l'archive est renvoyé après succès. En développement, un marqueur empêche `seed.sql` de repeupler la base au redémarrage; supprimer le fichier de base pour réactiver le seed.
