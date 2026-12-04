---
type: runbook
projet: SocialBrand Studio
date: 2026-11-13
---

# Reprendre SocialBrand Studio sans IA

[Retour à la mémoire](README.md)

## 1. Récupérer le code

```powershell
git clone https://github.com/codescooper/socialbrand-studio.git
cd socialbrand-studio
git switch master
git status -sb
```

Résultat attendu : branche `master`, aucun fichier modifié. Au 13 novembre 2026, le commit attendu est `e98e46c`.

Sur ce poste, les sources sont déjà dans :

```text
C:\Users\BEJ technologie\Documents\AWEMA - SBS (Social Brand Studio)
```

## 2. Installer les dépendances

Prérequis documenté : Node.js 22 et npm. Node 24.16.0/npm 11.13.0 étaient installés sur le poste le 13 novembre.

```powershell
& "C:\Program Files\nodejs\npm.cmd" ci
```

`npm ci` lit `package-lock.json`, remplace l'installation locale et ne doit pas modifier `package.json` ou le lockfile. Le 13 novembre, cette commande n'a pas terminé après plus de cinq minutes et a été interrompue ; aucune conclusion sur le code ne doit être tirée de cet incident.

En cas de nouvelle lenteur :

```powershell
& "C:\Program Files\nodejs\npm.cmd" cache verify
& "C:\Program Files\nodejs\npm.cmd" ci --verbose
```

Noter la dernière ligne affichée, vérifier le réseau et l'espace disque, puis éviter de lancer plusieurs installations en parallèle.

## 3. Valider le projet

```powershell
& "C:\Program Files\nodejs\npm.cmd" run verify
```

Cette commande enchaîne versions, PWA, fondation cloud, typage, lint, formatage, couverture, tests et build. Une réussite doit se terminer par le build Vite, sans test en échec.

Contrôles isolés utiles :

```powershell
& "C:\Program Files\nodejs\npm.cmd" run typecheck
& "C:\Program Files\nodejs\npm.cmd" test
& "C:\Program Files\nodejs\npm.cmd" run build
```

Le résultat complet rapporté le 18 juillet était de 17 fichiers de tests et 73 tests réussis. Ce nombre est historique tant qu'un nouveau run complet n'est pas terminé.

## 4. Lancer en développement

```powershell
& "C:\Program Files\nodejs\npm.cmd" run dev
```

Ouvrir l'URL indiquée par Vite, historiquement `http://127.0.0.1:1420/`. Ce processus reste attaché au terminal : fermer la session arrête le serveur. Ce comportement n'est pas une fermeture de la PWA installée.

Pour vérifier le build de production :

```powershell
& "C:\Program Files\nodejs\npm.cmd" run build
& "C:\Program Files\nodejs\npm.cmd" run preview
```

## 5. Tester le parcours fonctionnel

### Sans cloud

1. Choisir « Essayer en local sans compte ».
2. Créer ou importer un Brand Kit JSON.
3. Importer une image, choisir un format, déplacer et zoomer.
4. Modifier logo, textes et bandeau.
5. Exporter en PNG puis JPG et comparer avec l'aperçu.
6. Enregistrer un projet, recharger la page et le rouvrir.
7. Exécuter un petit lot, télécharger le ZIP et vérifier son rapport.
8. Exporter une sauvegarde avant de vider les données du navigateur.

### Avec Supabase

Ne jamais placer une clé `service_role`, une clé de chiffrement ou un secret fournisseur dans une variable `VITE_*`.

1. Copier `.env.example` vers `.env.local` et renseigner uniquement l'URL et la clé publique.
2. Utiliser un projet Supabase de développement distinct.
3. Appliquer la migration selon `docs/CLOUD_BACKEND.md`.
4. Déployer/servir `business-workspaces` avec ses secrets côté serveur.
5. Recevoir un lien magique réel.
6. Créer l'espace et le premier Brand Kit.
7. Vérifier qu'un second utilisateur sans adhésion ne voit aucune donnée du premier.

Le test manuel du lien magique et de l'isolation complète n'a pas été rejoué pendant cette transmission.

## 6. Publier la PWA

Le workflow `.github/workflows/deploy-pwa.yml` se déclenche sur un push dans `master` :

1. `npm ci` ;
2. `npm run verify` ;
3. upload de `dist/` ;
4. déploiement GitHub Pages.

Après fusion, vérifier :

- le workflow Validation ;
- le workflow Deploy PWA ;
- l'URL publique ;
- l'installation navigateur ;
- le rechargement et le mode hors connexion.

La publication Web ne demande aucun certificat de signature Windows.

## 7. Diagnostiquer les problèmes courants

| Symptôme                                                    | Vérification                                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `tsc` non reconnu                                           | `node_modules` absent ou incomplet ; terminer `npm ci`                                      |
| Application locale inaccessible après fermeture du terminal | le serveur Vite s'est arrêté ; utiliser la PWA publiée ou relancer `npm run dev`            |
| Données absentes                                            | même navigateur, même profil et même domaine ? Restaurer la sauvegarde si nécessaire        |
| Bouton Installer absent                                     | HTTPS, service worker chargé, application pas déjà installée                                |
| Image/export incorrect                                      | reprendre le même projet, vérifier ratio, zoom, positions et comparer au fichier exporté    |
| Connexion sociale impossible                                | normal dans 0.4.0 : aucun connecteur API réel n'est livré                                   |
| Lien magique non reçu                                       | vérifier projet Supabase, URL de redirection, SMTP/quota et dossier spam                    |
| Accès cloud refusé                                          | vérifier l'adhésion et le rôle ; ne jamais contourner RLS avec une clé frontend privilégiée |

## 8. Avant de développer le Lot 6

Lire `STATUS.md`, cette transmission, `docs/CLOUD_BACKEND.md` et la migration. Créer une branche `codex/lot-6-multi-clients`. Faire valider le modèle Client/Marque/Espace et les permissions avant toute migration ou refonte d'interface.
