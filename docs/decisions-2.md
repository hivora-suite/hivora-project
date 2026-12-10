# Décisions (suite)

Suite de `decisions.md`, même format. Toutes datées du 09/11/2026 sauf mention.

| # | Choix | Raison |
|---|---|---|
| D30 | Effets d'un contexte sur un autre par rappels fournis à l'assemblage, pas de bus d'événements en V1 | Pas de dépendance inverse, sans mécanisme de plus |
| D31 | Glisser-déposer natif du navigateur, sans bibliothèque ; alternative clavier Alt + flèches | Aucune dépendance, accessible |
| D32 | Projets en blocs ; menu : projets épinglés par compte, dépliables vers leurs onglets ; accès aux projets depuis les comptes | Demande |
| D33 | Dates, checklist, étiquettes et plusieurs assignés avancés en V1, sur la carte (contexte Task) | Demande |
| D34 | Historique des commentaires sans leur texte ; la migration 0008 efface le texte stocké | Revue de sécurité |
| D35 | 12 couleurs d'étiquettes en tokens `--label-<nom>`, hors couleurs d'état ; pas de couleur libre | Demande |
| D36 | Planning en V1 : vues jour à année ; événements `calendar_event` (heures `HH:MM` sans fuseau ou journée entière), créés en glissant ; « Mon planning » : mes cartes et mes événements privés | Demande |
| D37 | Mon kanban : mes cartes des projets, rangées à part (`task_placement`) dans mes colonnes perso ; projet perso caché (`project.owner_id`), à son seul propriétaire | Demande |
| D38 | Validée : un statut, la carte ne bouge pas ; posée en Terminé, validée | Demande |
| D39 | « Ajouter au Kanban » sur un nouvel événement journée : une carte dans la colonne choisie, à sa place | Demande |
| D40 | Image GHCR par release, digest en notes ; installable depuis le panel | Demande |
| D41 | WBS et Gantt en V1 (08/12/2026), outil indépendant du Kanban : phases et étapes saisies dans le WBS (fréquence, heures par personne, hypothèses, totaux en heures et en jours), reprises dans le Gantt sans les heures ; jalons et dépendances fin → début qui poussent les étapes suivantes. Personnes du WBS : membres du projet ou noms libres | Demande |
| D42 | Date de début de chaque projet partagé (`project.start_date`, migration 0018, par défaut sa création) : le Gantt commence ce jour-là, le Planning grise les jours d'avant ; cartes, lignes du WBS/Gantt et événements refusent une date antérieure (`before_project_start`). Ce qui était déjà daté avant reste, signalé dans le Gantt. Pas de limite sur un projet personnel | Demande |
| D43 | Onglet Export en V1 (10/12/2026) : menu Gantt, WBS, Kanban, Planning, Membres ; aperçu en lecture seule (composants existants, rôle lecteur) ; PDF par l'impression du navigateur, CSV `;` avec BOM (WBS, cartes, Planning, membres), PNG par `html-to-image` chargé au clic. Tout membre exporte ce qu'il lit ; aucune route | Demande |
| D44 | Date de fin facultative de chaque projet partagé (`project.end_date`, migration 0019, vide par défaut, jamais avant le début : `project_period`) : le Gantt s'arrête ce jour-là, le Planning grise les jours d'après ; cartes, lignes et événements refusent une date postérieure (`after_project_end`). Ce qui était déjà daté après reste, signalé dans le Gantt ; une dépendance peut pousser une ligne au-delà, signalée de même | Demande |
| D45 | Contexte **Budget** en V1 (10/12/2026, migration 0020) : onglet Budget des managers seuls (Résumé, Main-d'œuvre, Postes, Devis) ; heures lues dans le WBS × taux (défaut du projet, remplaçable par colonne : `budget_rate`) ; postes libres par catégorie (ponctuel, mensuel, annuel ; inclus ou non) ; aléas, TVA, plafond ; totaux calculés côté client. Identité de l'instance (`company` : nom, adresse, mentions, logo PNG/JPEG/WebP ≤ 256 Ko en base), modifiée par l'admin, sur le devis PDF/CSV | Demande |
