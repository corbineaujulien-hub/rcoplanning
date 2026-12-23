# Évolutions ADV
- [x] Recalibrer la barre de filtres du planning de charge et vérifier les écrans larges et étroits.
- [x] Ajouter l’affectation Chargé d’études et les affichages fourniture seule.
- [x] Ajouter le filtre CDE cumulatif du planning et préserver sauvegardes/imports.
- [x] Tester les règles et le parcours connecté du chargé d’études.
- [x] Affichage optimiste des statuts/dates, confirmation et annulation sans rechargement.
- [x] Synchronisation ADV et temps réel sans écraser les saisies ; tests du parcours.
- [x] Garantie de paiement ST, statut Levée, scores, relances et historique.
- [x] Focus cautions : dates, filtres, tri, export et navigation vers les archives.
- [x] Sauvegardes et réimportations rétrocompatibles.
- [x] Tests et vérification du parcours connecté.
- [x] Reconstituer les dates manquantes depuis l’historique ADV sans écraser les valeurs existantes, avec rapport et contrôle d’idempotence.
- [x] Vérifier les transitions Demandée / Obtenue depuis un chantier de test et leur affichage dans le focus.
- [x] Corriger Samuel LALLOUE et Mickael CHAMORET dans la liste des chargés d’études et renommer les chantiers déjà affectés.
- [x] Aligner le filtre CDE sur CDA : aucune case par défaut, réinitialisation vide, options indisponibles décochées et vérification connectée.
- [x] Renommer la colonne CDT en CDT/CDE dans le Gantt du planning de charge, son export Excel, le tableau ADV et son export Excel ; filtres et bloc Charge inchangés.
# Lot 1 — corrections urgentes (audit du 23/12/2026)
- [x] Jours fériés mobiles calculés en heure locale.
- [x] Semaine ISO rattachée à l’année ISO (fonctions uniques, 8 fichiers) et lundi de semaine exact.
- [x] Catégorie forcée prioritaire dans l’export Base de données et les listes de camions.
- [x] Tri par id des lectures paginées.
- [x] % de planification calculé sur tous les camions, quel que soit le filtre produit.
- [x] Vraies dates Excel dans l’archive ZIP et le tableau de bord ADV.
- [x] Tests Vitest en fuseau Europe/Paris.

# Lot 2 — dates, jours ouvrés et noms de fichiers
- [x] Module dates.ts (lecture/écriture locales, formats, dates Excel) et remplacement des copies, dont la fonction de base project_progress_summary.
- [x] Module workingDays.ts et remplacement des copies (jours ouvrés, masquage des week-ends, en-têtes de jours).
- [x] Module fileNames.ts et remplacement des règles de noms de fichiers, sauvegarde automatique incluse.
- [x] Règle ESLint interdisant new Date('…') et toISOString() pour les dates de jour hors dates.ts.
- [x] Tests Vitest (fuseau Europe/Paris) et vérification connectée.

# Sécurité — correction des accès exposés
- [x] Supprimer la fonction extract-reperes et l’espace backups vide.
- [x] Réserver les indicateurs d’avancement aux utilisateurs connectés et retirer les droits anonymes inutiles.
- [x] Réserver les sauvegardes au compte propriétaire, y compris le déclenchement manuel et l’affichage du bouton.
- [x] Réécrire les règles d’accès avec un contrôle explicite de connexion, sans changer le partage entre utilisateurs connectés.
- [x] Tester les accès, classer les alertes restantes et vérifier l’application.

# Lot 3 — règles métier
- [x] Catégorie de transport : fonction unique, seuils lus dans TRANSPORT_CATEGORIES.
- [x] Indicateurs du chantier : % de planification et date de démarrage communs.
- [x] Prévisionnel : fonction pure computeForecast (planning de charge et Compo camion).
- [x] ADV : seuil, niveau d'alerte, statuts et création des relances uniques.
- [x] Conducteur / poseur : lignes d'en-tête et libellés uniques.
- [x] Types de produits nettoyés à l'import et département unique (Corse incluse).
- [x] Tests et comparaison avant / après.
