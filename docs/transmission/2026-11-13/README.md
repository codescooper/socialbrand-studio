---
type: memoire-session
projet: SocialBrand Studio
date: 2026-11-13
timezone: Europe/Paris
version-documentee: 0.4.0
skill: awema-memoire
tags: [awema, socialbrand-studio, memoire, transmission, pwa]
---

# Mémoire et passation — SocialBrand Studio

Cette transmission permet de reprendre le projet sans relire le chat et sans dépendre d'une IA. Elle couvre la création du studio visuel, son pivot Desktop vers PWA, les comptes sociaux locaux, le backend Supabase du lot 5B et la feuille de route vers un outil de community management multi-clients.

## Lire dans cet ordre

1. [Session et décisions](<02 - Session et decisions.md>) — demandes, réalisations, annulations et raisons des choix.
2. [Architecture et feuille de route](<03 - Architecture et feuille de route.md>) — fonctionnement actuel et lots encore nécessaires.
3. [Reprise sans IA](<04 - Reprise sans IA.md>) — installation, tests, exploitation, déploiement et dépannage.
4. [Preuves et limites](<05 - Preuves et limites.md>) — distinction entre contrôles du jour, résultats historiques et inconnues.

La [fiche projet](<01 - Projet SocialBrand Studio.md>) donne le résumé le plus court.

## Situation transmise

SocialBrand Studio 0.4.0 est une PWA React/TypeScript permettant de créer des Brand Kits, composer des visuels fidèles à leur aperçu, décliner des formats sociaux, traiter jusqu'à 50 images par lot, sauvegarder les projets et associer des profils sociaux publics. Le stockage de travail reste local dans IndexedDB. Un backend Supabase facultatif ajoute l'authentification par lien magique, les espaces business, quatre rôles et la liaison sécurisée d'un Brand Kit local.

La branche `master` locale et distante pointe sur `e98e46c`, fusion de la PR #6 du 18 juillet 2026. Le dépôt est propre au contrôle du 13 novembre. La PWA publique répond en HTTP 200 à l'adresse suivante :

<https://codescooper.github.io/socialbrand-studio/>

Le produit ne publie encore sur aucun réseau social. Les comptes Facebook, Instagram, TikTok et LinkedIn sont aujourd'hui des fiches locales ; les connecteurs API refusent explicitement les opérations. Des types de brouillon et de cible de publication existent, mais ils ne sont pas reliés à une interface, une persistance ou un calendrier.

## Prochaine action unique

**Cadrer puis valider le Lot 6 “gestion multi-clients” : modèle Client/Marque/Espace, sélecteur de client actif, invitations et droits, avant toute implémentation du calendrier ou des connecteurs sociaux.**

Ce choix évite de construire des contenus, validations et publications sans rattachement fiable au bon client.

## Emplacements

| Élément                  | Emplacement                                                            |
| ------------------------ | ---------------------------------------------------------------------- |
| Sources                  | `C:\Users\BEJ technologie\Documents\AWEMA - SBS (Social Brand Studio)` |
| Mémoire canonique        | `docs/transmission/2026-11-13/` dans le dépôt                          |
| Dépôt GitHub             | `https://github.com/codescooper/socialbrand-studio`                    |
| PWA publiée              | `https://codescooper.github.io/socialbrand-studio/`                    |
| Version Desktop archivée | branche `codex/archive-desktop-v0.1.0`                                 |
| Copie Obsidian           | `MonCoffre/AwemA-Dev/Projets/SocialBrand Studio/Sessions/2026-11-13/`  |

## Projets à ne pas confondre

- **SocialBrand Studio** : ce dépôt, PWA de création visuelle et future gestion de comptes clients.
- **AWEMA Social Hub** : autre application locale Node/SQLite, documentée séparément dans Obsidian.
- **AWEMA Social Pilot** : autre prototype reposant sur Postiz.
- **AwemA—Agence Web Marketing Africaine** : ancien dépôt privé dont les idées ont été étudiées ; ce n'est pas le code source de SocialBrand Studio.
- **CineLight Studio** : projet cinéma inspecté par erreur pendant le chat ; aucune modification n'y a été faite dans cette session.

## Réutiliser la commande mémoire

Après une nouvelle étape importante, invoquer `$awema-memoire`. Le skill se trouve dans `C:\Users\BEJ technologie\.codex\skills\awema-memoire\SKILL.md`. Il faut ajouter une synthèse datée, conserver les anciennes transmissions et distinguer les preuves actuelles des résultats rapportés.
