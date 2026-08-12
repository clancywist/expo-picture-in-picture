# 06 — Désarmer pour de bon

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un utilisateur dépingle le contenu, repasse en arrière-plan, et **la fenêtre ne se rouvre pas**. Sans ce ticket, elle revient à chaque sortie de l'app, indéfiniment, et l'utilisateur ne peut plus s'en débarrasser.

**Bloqué par :** 04 — Rendre la vue à l'app (le chemin de restitution idempotent).

**Statut :** ready-for-agent

**Ce qu'il faut avoir compris avant d'écrire une ligne :**

> **Armer est un abonnement permanent, pas une commande.** Un seul armement rouvre la fenêtre à *chaque* passage en arrière-plan, indéfiniment, et **survit à une fermeture demandée par l'utilisateur**.

> **`stopPictureInPicture()` ne désarme pas.** Il ferme la fenêtre en cours — en passant par le délégué de restitution — et **elle se rouvre à la sortie suivante**. Le désarmement n'est donc surtout pas un passe-plat vers cet appel.

- [ ] Le désarmement repose le drapeau d'auto-inline à faux.
- [ ] Le désarmement **détruit le contrôleur** — seul désarmement réel établi.
- [ ] Le désarmement rend la vue projetée à son parent React, par le chemin idempotent du ticket 04.
- [ ] **Le test qui compte** : désarmer, puis repasser en arrière-plan, et vérifier que **rien ne s'ouvre**. Vérifier la fermeture de la fenêtre ne prouve rien — c'est précisément le piège que ce ticket existe pour éviter.
- [ ] Désarmer alors qu'aucune fenêtre n'est ouverte est légal et sans effet de bord.
- [ ] Le chemin de restitution reste idempotent quelle que soit l'origine — tap utilisateur ou désarmement programmatique.
