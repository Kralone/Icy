# Accès SSH au serveur : règle obligatoire

Le VPS applique fail2ban (jail `sshd` : 5 échecs en 10 minutes, bannissement d'1 h, doublé à chaque récidive jusqu'à 4 semaines). Insister avec une clé refusée bannit l'adresse de Florian et le coupe de son propre serveur.

- Une seule tentative de connexion par clé. Au premier refus (`Permission denied (publickey)`), ne plus rien tenter : ni nouvel essai, ni autre clé, ni autre outil, ni autre compte.
- S'arrêter immédiatement et demander à Florian de renouveler l'accès, en lui donnant la commande PowerShell exacte à taper :

  ```powershell
  cd C:\Users\floga\IdeaProjects\IceForge; .\ops\production\renew-ops-ssh-access.ps1 -AdminIdentityFile "$env:USERPROFILE\.ssh\iceforge_admin_ed25519"
  ```

- Attendre qu'il confirme que c'est fait avant toute nouvelle connexion. La clé d'exploitation expire tous les 7 jours : un refus signifie presque toujours qu'elle a expiré.
- `Connection reset` ou `kex_exchange_identification` au lieu d'un refus de clé : l'adresse est déjà bannie. Ne rien retenter. Florian la débloque depuis la console Hostinger avec `fail2ban-client set sshd unbanip <IP>`.
- Ne jamais utiliser la clé administrateur (`iceforge_admin_ed25519`) à la place de Florian.

# Interface IceForge

- Écrire en français, avec des titres courts et factuels.
- Éviter les slogans, introductions et compteurs qui répètent une information déjà visible. Conserver les explications nécessaires au calcul, aux erreurs ou à une action.
- Utiliser les images et couleurs des modèles du catalogue. Donner du contraste aux actions, aux statuts et aux montants, sans multiplier les effets décoratifs.
- Adapter les écrans à la largeur disponible, y compris les écrans 4K, et vérifier le mobile.
- Ne pas présenter une donnée absente comme une valeur réelle. Ne pas déduire une grille cargo de sa capacité en SCU.
- Pour le minage, rendre explicites les frais avancés, leur remboursement et les versements entre participants.
