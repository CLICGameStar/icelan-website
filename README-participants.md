# Guide NICeLAN — participant·es

*Message prêt à copier-coller dans Discord.*

## Tournois

- `/list_tournaments` : voir les tournois et leur état.
- `/tournament_info tournoi:<nom>` : consulter les inscrit·es et, après la fin, le classement.
- **En solo** : inscris-toi avec `/register tournoi:<nom>`, puis confirme avec `/confirm tournoi:<nom>`. `/unregister` permet de te désinscrire avant le lancement.
- **En équipe** : le capitaine utilise `/create_team tournoi:<nom> nom_equipe:<nom>`, puis `/invite tournoi:<nom> participant:@personne`. La personne invitée accepte ou refuse avec les boutons reçus. Une fois l’équipe complète, le capitaine la confirme avec `/confirm_team tournoi:<nom>` : elle ne pourra alors plus être modifiée.
- `/team_info tournoi:<nom> equipe:<nom>` : voir les détails d’une équipe. Avant confirmation, un membre peut la quitter avec `/leave`; le capitaine peut retirer un membre avec `/kick` ou supprimer l’équipe avec `/delete_team`.

## Matchs

- `/bracket tournoi:<nom>` : voir les matchs, les adversaires et les scores.
- Après un match, chaque équipe déclare le même résultat avec `/report_score tournoi:<nom> mon_score:<score> score_adverse:<score>`.
- Si plusieurs matchs sont à jouer, ajoute `match:<numéro>` (numéro visible avec `/bracket`). En cas de désaccord, les admins sont prévenus.
- En FFA, les admins saisissent le score de chaque match; le classement final additionne tous les scores.

## Speedruns et bingo

- `/list_speedruns` et `/speedrun_info speedrun:<nom>` : consulter les speedruns et les meilleurs temps. Le classement complet est aussi visible sur le site en ouvrant la carte du speedrun.
- `/bingo` : consulter ta grille et tes défis validés.

## Classement

- `/rank` : voir ta position; `/top_20` : voir les 20 premières personnes.
- Les points ne sont pas affichés aux participant·es. Le site NICeLAN affiche également les classements.
