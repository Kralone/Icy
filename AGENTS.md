# Règle absolue : accès SSH au VPS

Une connexion SSH refusée (clé expirée, « Permission denied (publickey) », timeout, « Connection reset ») = **on s'arrête et on demande. On ne réessaie jamais.**

- Avant un déploiement, un seul test de connexion avec la clé d'exploitation (`iceforge_ops_ed25519`, utilisateur `iceforge-ops`).
- S'il échoue : plus aucune commande `ssh`/`scp`, ni aucun script qui en lance (`publish-release.ps1`, `configure-*-from-windows.ps1`…). Donner à Florian la commande à taper dans PowerShell et attendre qu'il réponde « fait » :
  ```powershell
  cd C:\Users\floga\IdeaProjects\IceForge; .\ops\production\renew-ops-ssh-access.ps1 -AdminIdentityFile "$env:USERPROFILE\.ssh\iceforge_admin_ed25519"
  ```
- Après son « fait », un seul nouveau test. S'il échoue encore, on s'arrête et on lui explique.
- « Connection reset » ou « kex_exchange_identification » : la connexion est coupée avant même la clé (IP bannie ou blocage en amont). Ne rien retenter ; donner à Florian les commandes de diagnostic à lancer en root depuis la console Hostinger (`fail2ban-client status sshd`, `fail2ban-client get sshd ignoreip`, journal sshd) et, si l'IP est bannie, `fail2ban-client set sshd unbanip <IP>`.
- Ne jamais essayer une autre clé, un autre compte ou un autre outil pour contourner le refus, et ne jamais utiliser la clé admin à la place de Florian.

Pourquoi : la clé d'exploitation expire au bout de 7 jours, et fail2ban bannit l'adresse IP après 5 échecs en 10 minutes (1 h, doublé à chaque récidive jusqu'à 4 semaines). Le 5 décembre 2026, des essais répétés avec une clé expirée ont fait bannir l'IP de Florian, qui ne pouvait même plus renouveler la clé.

# Interface IceForge

- Écrire en français, avec des titres courts et factuels.
- Éviter les slogans, introductions et compteurs qui répètent une information déjà visible.
- Aucun texte explicatif : ne jamais écrire de phrase qui explique l'interface, un calcul ou une donnée, y compris dans une infobulle. L'écran se comprend par ses libellés, ses valeurs et sa mise en page. Restent permis : libellés, valeurs, états vides courts, messages d'erreur, confirmations, pages légales et contenu des guides.
- Utiliser les images et couleurs des modèles du catalogue. Donner du contraste aux actions, aux statuts et aux montants, sans multiplier les effets décoratifs.
- Adapter les écrans à la largeur disponible, y compris les écrans 4K, et vérifier le mobile.
- Ne pas présenter une donnée absente comme une valeur réelle. Ne pas déduire une grille cargo de sa capacité en SCU.
- Pour le minage, rendre explicites les frais avancés, leur remboursement et les versements entre participants.
