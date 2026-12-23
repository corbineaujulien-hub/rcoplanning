# Conventions de développement — RCO Planning

Ces règles s'appliquent à toutes les évolutions futures du projet.

## 1. Centralisation des règles métier

Toute règle métier vit dans son module de `src/utils/` et n'est jamais réécrite dans un composant.

Cela concerne notamment :

- les dates et les semaines ;
- les jours ouvrés ;
- les catégories de transport ;
- le prévisionnel ;
- les indicateurs ;
- l'ADV ;
- l'affichage du conducteur et du poseur ;
- les noms de fichiers.

Les composants appellent ces modules et présentent leurs résultats : ils ne dupliquent ni les calculs ni les règles de décision.

## 2. Tests des règles métier

Toute nouvelle règle, et toute modification d'une règle existante, est accompagnée de tests Vitest.

Les tests vérifient le comportement attendu de la règle, y compris ses cas limites. Tous les tests doivent passer avant publication.

## 3. Dates de jour

Les dates de jour se lisent et s'écrivent uniquement avec les fonctions de `src/utils/dates.ts`.

Aucune lecture, écriture, conversion ou mise en forme d'une date de jour ne doit contourner ce module. La règle ESLint déjà en place fait partie de cette convention et doit être conservée.

## 4. Pagination des lectures de données

Toute lecture de données susceptible de dépasser 1 000 lignes passe par la fonction de pagination partagée de `src/utils/fetchAll.ts`.

La fonction utilisée impose un tri stable, terminé par une clé unique, afin qu'aucune ligne ne soit omise ou lue deux fois entre les pages.

## 5. Constantes partagées

Les listes fixes, statuts, libellés et couleurs sont des constantes partagées, jamais du texte ou des valeurs écrits en dur dans les composants.

Toute valeur réutilisée ou représentative d'une règle métier doit avoir une source unique dans le module de constantes ou de règles métier approprié.

## 6. Compte rendu des évolutions

Chaque réponse à une demande d'évolution indique :

1. les règles métier ou conventions touchées ;
2. les tests ajoutés ou modifiés ;
3. le résultat de la suite de tests.
