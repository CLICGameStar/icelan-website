# Admins NICeLAN

Les commandes de gestion sont accessibles aux membres du rôle Discord `Staff` et aux administrateurs du serveur. L'accès au site reste réservé aux administrateurs Discord pour l'attribution et le retrait; `/list_website_access` est accessible au Staff. `/sql_query` et `/clear_database` restent réservées aux administrateurs.

## Tournois

- `/create_tournament name:<nom> team_size:<taille>` crée un tournoi (`1` = solo).
- Après confirmation des inscriptions, `/start_tournament tournoi:<nom> format:<format>` lance le tournoi : simple/double, round robin, poules + finale, FFA ou manuel. Les équipes non confirmées sont retirées.
- Options : `poules`/`qualifies_par_poule`; `journees` réduit le round robin; `lobbies` répartit le FFA; `matchs` fixe le nombre de matchs par lobby.
- `/bracket tournoi:<nom>` affiche les matchs. `/set_match_result match:<numéro> gagnant:<équipe ou participant>` enregistre/corrige un résultat (les deux scores ou aucun). Correction bloquée si un match suivant est joué.
- Manuel : `/set_ranking tournoi:<nom> classement:<1er, 2e, ...>` (séparez par des virgules).
- FFA : pas de finale ni de qualification. `/set_ffa_scores` saisit les scores par lobby et par match; le classement est la somme des scores.
- `/end_tournament tournoi:<nom>` officialise le classement et attribue les points (tous les matchs doivent être joués). Les points sont visibles par le Staff et les administrateurs. `/get_ranking_points number_of_teams:<nombre>` prévisualise le barème.

## Speedruns

- `/create_speedrun name:<nom> team_size:<taille>` (taille par défaut : 1).
- `/set_speedrun_time speedrun:<nom> participant:@personne temps:<temps>`; mentionnez les membres dans `equipiers` pour une équipe. Le meilleur temps est gardé; `remplacer:true` force la correction.
- `/remove_speedrun_time speedrun:<nom> participant:@personne` retire un temps; pour une équipe, sélectionnez n'importe lequel de ses membres pour retirer l'équipe entière. `/speedrun_info` est public; `/speedrun_data` affiche tout le classement au Staff et aux admins.

## Administration du site

- `/website_admin_access participant:@personne action:Attribuer l'accès` donne l'accès admin du site à un participant ayant le rôle `Staff`. Seuls les administrateurs Discord peuvent attribuer ou retirer un accès; un admin peut aussi retirer l'accès à un ancien membre du Staff.
- `/list_website_access` liste les comptes qui ont actuellement accès. Les autorisations sont conservées dans la base de données et doivent être retirées avec `/website_admin_access` si nécessaire; retirer le rôle Discord `Staff` ne les révoque pas automatiquement.

## Points bonus et bingo

- Le Staff et les admins peuvent gérer les points bonus : `/give_bonus_points participant:@personne points:<nombre> justification:<raison>`; consultez avec `/bonus_points` ou `/list_bonus_points`, retirez avec `/remove_bonus_points`.

## Notifications

- `/ping_team` envoie un message aux membres d'une équipe; `/ping_tim` envoie un message à Tim. Ces commandes sont accessibles au Staff et aux admins.
- `/nicelan/admin` : valider/retirer les défis, modifier points et positions, et régler le bonus des lignes/colonnes. Le bingo alimente le classement.

## Maintenance

- `/clear_database` demande une confirmation dans le salon admin par un second administrateur. Avant de vider les données, le bot crée une copie SQLite dans `database-archives/` à côté du fichier de base; les tables et vues sont conservées et les défis Bingo par défaut sont recréés. Le chemin de l'archive est renvoyé après succès. En développement, un marqueur empêche `seed.sql` de repeupler la base au redémarrage; supprimer le fichier de base pour réactiver le seed.
