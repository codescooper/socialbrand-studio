# SocialBrand Studio

**Dernière MAJ : 2026-12-03**

## 🎯 Phase

Lot 6 « multi-clients » : PR 6A (socle cloud, migration non appliquée) et PR 6B (sélecteur et portefeuille local) en revue.

## ✅ Fait

- [x] PR #6 fusionnée dans `master` le 18 juillet 2026 (`e98e46c`).
- [x] Brand Kits JSON, éditeur fidèle, formats sociaux, exports PNG/JPG, projets, historique, sauvegardes et traitement par lot.
- [x] Fiches Facebook, Instagram, TikTok et LinkedIn liées localement à chaque Brand Kit, sans données simulées.
- [x] Fondation Supabase : authentification par lien magique, espaces business, quatre rôles, liaison Brand Kit, neuf tables protégées par RLS et Edge Function dédiée.
- [x] Connexion avant le tableau de bord, onboarding de l'espace et du premier Brand Kit, avec mode local explicite.
- [x] PWA GitHub Pages accessible en HTTP 200 au contrôle du 13 novembre 2026.
- [x] Mémoire et procédure de reprise créées dans `docs/transmission/2026-11-13/`.
- [x] Cadrage du Lot 6 validé : `docs/LOT_6_CADRAGE.md`.
- [x] Lot 6A écrit : 6 tables avec RLS, invitations, accès par client, bucket privé des logos, tests SQL d'isolation réussis sur une base Supabase locale.
- [x] Lot 6B écrit : clients et marques locaux, sélecteur Client › Marque, page Clients, filtrage par marque active, sauvegardes compatibles.

## 🚧 À faire après cadrage

- [ ] Appliquer la migration 6A sur Supabase (feu vert requis).
- [ ] Lot 6C : membres, envoi des invitations, synchronisation des Brand Kits et journal dans l'interface.
- [ ] Studio éditorial, calendrier, validation client et médiathèque.
- [ ] OAuth, programmation/publication, métriques et rapports réels.

## ⚠️ Points connus

- Aucun connecteur social réel n'est livré ; `UnavailableSocialConnector` refuse explicitement les opérations.
- Les types de brouillon et de publication existent, mais ne sont reliés à aucune interface ou persistance.
- Dépendances réinstallées le 3 décembre 2026 (`npm ci`).
- Mise en page mobile cassée (antérieure au Lot 6) : la règle `@media (max-width: 800px)` de `.app-shell` est placée avant la règle de base et se fait écraser.
- Les titres utilisent la police Manrope, jamais chargée et sans police de secours : affichage en Times sous Windows.
- Le test manuel actuel du lien magique, l'état distant Supabase et l'isolation multi-utilisateur n'ont pas été revalidés pendant la transmission.
- La couverture historique est d'environ 39 % et le bundle principal dépassait 500 kB après minification.

## ⏭️ Prochaine action

Relire et fusionner les PR 6A puis 6B, appliquer la migration sur Supabase avec feu vert explicite, puis attaquer le Lot 6C (membres, invitations, synchronisation).
