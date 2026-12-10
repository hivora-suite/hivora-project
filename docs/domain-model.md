# Modèle de domaine (V1)

Modèle conceptuel. Le schéma réel vit dans les migrations Alembic, à partir du lot 3. Propriétaire de chaque table : `bounded-contexts.md`.

## Glossaire

| Terme | Sens |
|---|---|
| Instance | Une installation, pour une équipe |
| Utilisateur | Compte de l'instance |
| Membre | Utilisateur rattaché à un projet avec un rôle |
| Projet | Espace de travail contenant un tableau |
| Colonne | Étape ordonnée du Kanban d'un projet |
| Tâche | Unité de travail, placée dans une colonne |
| Commentaire | Message attaché à une tâche |

## Entités

| Entité | Attributs |
|---|---|
| `user` | identifiant, nom d'utilisateur, empreinte du mot de passe, rôle d'instance, désactivé, mot de passe à changer, secret TOTP chiffré, TOTP actif, empreintes des codes de secours |
| `session` | identifiant, utilisateur, empreinte du jeton, jeton CSRF, création, expiration |
| `project` | identifiant, nom, description, dates de début (D42) et de fin facultative (D44), créateur, création, archivage (réversible), propriétaire (projet personnel de Mon kanban, sinon vide) |
| `project_member` | projet, utilisateur, rôle de projet |
| `project_pin` | projet, utilisateur : projets épinglés dans le menu du compte |
| `task_placement` | compte, carte d'un projet, colonne perso, position : mon classement dans Mon kanban, sans toucher la carte |
| `calendar_event` | projet ou propriétaire (événement personnel, privé), titre, dates et heures (`HH:MM`, vides : journée entière) de début et de fin, couleur d'étiquette, note, auteur : élément daté du calendrier, hors Kanban (une création « Ajouter au Kanban » donne une `task`, D39) |
| `plan_item` | identifiant, projet, parent (phase d'une étape ou d'un jalon), genre (`phase`, `step`, `milestone`), titre, position, fréquence, hypothèses, début, fin : ligne du WBS et du Gantt (D41) |
| `plan_link` | étape ou jalon précédent, suivant : dépendance fin → début |
| `plan_person` | identifiant, projet, membre ou nom libre, position : colonne d'heures du WBS |
| `plan_effort` | ligne, personne, heures |
| `plan_setting` | projet, heures par jour (7) |
| `budget_setting` | projet, taux par défaut, TVA, aléas %, plafond, devise, client, n° de devis, validité (jours), conditions (D45) |
| `budget_rate` | colonne du WBS, taux horaire |
| `budget_line` | projet, catégorie, libellé, quantité, prix unitaire, rythme (`once`, `month`, `year`), inclus, note, position |
| `company` | nom, adresse, mentions légales, logo : identité de l'instance |
| `board_column` | identifiant, projet, nom, position, Terminé (une par kanban : y être = validée) |
| `task` | identifiant, projet, colonne, titre, description, position, début, échéance, étiquettes, créateur, création, mise à jour, validée |
| `task_assignee` | tâche, utilisateur |
| `checklist_item` | identifiant, tâche, titre, fait, position |
| `task_event` | identifiant, tâche, utilisateur, action, détail, date |
| `comment` | identifiant, tâche, auteur, texte, création, modification |

Une tâche V1 n'a ni estimation ni dépendance : le WBS et le Gantt sont indépendants du Kanban.

## Invariants

**Comptes**

- Il reste toujours au moins un administrateur actif.
- Mots de passe, jetons et codes de secours ne sont stockés que sous forme d'empreinte.

**Projets**

- Un projet actif a toujours au moins un `manager`.
- Un projet archivé est en lecture seule.
- Supprimer un projet, archivé ou non, efface définitivement ses colonnes, cartes, commentaires, historique et membres.
- Un nouveau projet reçoit des colonnes par défaut, dans la langue de son créateur.

**Tâches**

- La colonne d'une tâche appartient au projet de la tâche.
- Les assignés d'une tâche sont membres de son projet.
- L'échéance n'est pas antérieure au début.
- Retirer un membre d'un projet libère ses tâches assignées.
- Une colonne non vide ne peut pas être supprimée, ni la dernière d'un tableau.
- L'ordre des colonnes et des tâches est déterminé par `position`.

**Commentaires**

- Un commentaire ne peut être modifié que par son auteur.
- Un commentaire appartient à une seule tâche et disparaît avec elle.

**WBS et Gantt**

- Une phase est à la racine ; une étape est dans une phase ; un jalon est à la racine ou dans une phase. Numéros calculés : phases à partir de 0, étapes `phase.n`.
- Total d'une étape : fréquence × somme des heures ; jours : heures ÷ heures par jour.
- Une étape a deux dates ou aucune, la fin pas avant le début ; un jalon a une date. Une phase n'a pas de dates : sa barre couvre ses étapes et jalons.
- Une dépendance relie deux étapes ou jalons du projet, sans cycle. Le suivant commence après la fin du précédent : un changement de dates pousse les suivants, durée gardée.
- Supprimer une phase supprime ses étapes et jalons ; supprimer une personne, ses heures.
