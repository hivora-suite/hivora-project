# Changelog

## [Non publié]

- Budget : nouvel onglet des managers. Résumé (heures, main-d'œuvre, postes, récurrent, aléas, HT, TVA, TTC, écart au plafond, par phase), Main-d'œuvre (heures du WBS × taux horaire, par défaut ou par colonne), Postes (matériel, licences, abonnements : ponctuel, mensuel ou annuel, inclus ou non), Devis en PDF ou CSV avec le nom et le logo de l'entreprise, réglés par l'administrateur dans la page Entreprise.
- Date de fin du projet, facultative, dans ses paramètres : le Gantt s'arrête ce jour-là, le Planning grise les jours d'après et rien ne peut plus être daté après. Ce qui l'était déjà reste, encadré en rouge dans le Gantt.
- Onglet Export : Gantt, WBS, Kanban, Planning ou membres en aperçu, puis export en PDF (impression du navigateur, en paysage), en CSV pour Excel ou en image PNG.
- Date de début du projet, dans ses paramètres (par défaut, le jour de sa création) : le Gantt commence ce jour-là et occupe la page jusqu'en bas ; le Planning s'ouvre sur ce jour si le projet n'a pas commencé et grise les jours d'avant ; rien ne peut plus être daté avant. Ce qui l'était déjà reste, encadré en rouge dans le Gantt.
- WBS et Gantt : deux nouveaux onglets de chaque projet, indépendants du Kanban. Le WBS range les phases et les étapes avec leur fréquence, les heures de chaque personne (membre du projet ou nom libre), les hypothèses et les totaux en heures et en jours. Le Gantt reprend ces étapes, sans les heures : dates à la souris ou au clavier, jalons, dépendances fléchées qui poussent les étapes suivantes.
- Valider ou dévalider une tâche : un statut, la carte ne bouge pas ; la poser dans Terminé la valide ; noté dans son journal.
- Planning : un élément sur plusieurs jours est une seule barre ; au-delà de 3 lignes, « +N » ouvre un menu des autres éléments ; les cartes prennent la couleur de leur première étiquette.
- Kanban : les déplacements et validations partent un par un, dans l'ordre (deux gestes rapides pouvaient s'inverser).
- Kanban : l'onglet Tableau devient Kanban ; « Mon kanban » réunit mes cartes de tous les projets, que je range parmi mes tâches perso dans mes propres colonnes, dans un seul ordre ; fond sombre sous les confirmations ouvertes depuis une carte.
- Planning : calendrier du mois de chaque projet, cartes de leur début à leur échéance, événements du projet avec heures ou sur la journée, vues jour, semaine, mois et année, glisser pour créer, un même événement sur plusieurs jours choisis avec Ctrl + clic ; « Mon planning » avec mes cartes de tous mes projets et mes événements privés.
- Projets : suppression définitive ; épinglage par compte dans le menu, depuis la page Projets ou le titre du projet ouvert.
- Étiquettes : 12 couleurs ; confirmations et saisies dans le style de l'application.
- Sécurité : limitation des essais étendue aux requêtes parallèles et aux vérifications depuis une session ; désactiver le TOTP ferme les autres sessions ; en-têtes contre l'affichage dans un cadre ; avertissement en mode `public` sans proxy de confiance ; l'historique ne garde plus le texte des commentaires.
- Historique des modifications de chaque carte.
- Commentaires sur les cartes.
- Cartes : dates, checklist, étiquettes, plusieurs membres ; animations fluides du Kanban.
- Navigation : onglets du projet dans la barre latérale ; accès aux projets choisi depuis les comptes.
- Tableau Kanban : glisser-déposer des tâches, déplacement au clavier, ordre des colonnes.
- Tâches et colonnes : création, assignation, colonnes par défaut.
- Projets : création, membres et rôles par projet, archivage.
- Comptes et connexion : mots de passe, sessions, double authentification, codes de secours, rôles.

## [0.1.0-rc.1]

- Socle de l'application : route de santé et page d'accueil.
- Image Docker amd64 et arm64, installation par Docker Compose.
