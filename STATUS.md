# SocialBrand Studio

**Dernière MAJ : 2026-11-13**

## 🎯 Phase

PWA 0.4.0 et lot 5B fusionnés ; cadrage du prochain socle multi-clients avant le calendrier éditorial et les connecteurs sociaux.

## ✅ Fait

- [x] PR #6 fusionnée dans `master` le 18 juillet 2026 (`e98e46c`).
- [x] Brand Kits JSON, éditeur fidèle, formats sociaux, exports PNG/JPG, projets, historique, sauvegardes et traitement par lot.
- [x] Fiches Facebook, Instagram, TikTok et LinkedIn liées localement à chaque Brand Kit, sans données simulées.
- [x] Fondation Supabase : authentification par lien magique, espaces business, quatre rôles, liaison Brand Kit, neuf tables protégées par RLS et Edge Function dédiée.
- [x] Connexion avant le tableau de bord, onboarding de l'espace et du premier Brand Kit, avec mode local explicite.
- [x] PWA GitHub Pages accessible en HTTP 200 au contrôle du 13 novembre 2026.
- [x] Mémoire et procédure de reprise créées dans `docs/transmission/2026-11-13/`.

## 🚧 À faire après cadrage

- [ ] Portefeuille multi-clients, invitations, permissions et synchronisation cloud des Brand Kits.
- [ ] Studio éditorial, calendrier, validation client et médiathèque.
- [ ] OAuth, programmation/publication, métriques et rapports réels.

## ⚠️ Points connus

- Aucun connecteur social réel n'est livré ; `UnavailableSocialConnector` refuse explicitement les opérations.
- Les types de brouillon et de publication existent, mais ne sont reliés à aucune interface ou persistance.
- Le test complet historique du 18 juillet rapportait 73 tests réussis. Le 13 novembre, les contrôles version/PWA/cloud ont réussi, puis le run s'est arrêté car les dépendances locales étaient absentes ; `npm ci` n'a pas terminé et a été interrompu.
- Le test manuel actuel du lien magique, l'état distant Supabase et l'isolation multi-utilisateur n'ont pas été revalidés pendant la transmission.
- La couverture historique est d'environ 39 % et le bundle principal dépassait 500 kB après minification.

## ⏭️ Prochaine action

Cadrer puis faire valider le Lot 6 « gestion multi-clients » — modèle Client/Marque/Espace, sélecteur actif, invitations et droits — avant toute implémentation du calendrier ou des connecteurs sociaux.
