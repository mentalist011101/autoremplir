# AutoRemplir

[![Tests](https://github.com/mentalist011101/autoremplir/actions/workflows/tests.yml/badge.svg)](https://github.com/mentalist011101/autoremplir/actions/workflows/tests.yml)

Extension Chrome (Manifest V3) qui remplit les formulaires avec votre profil : Google Forms, candidatures, inscriptions administratives. Les données restent dans le navigateur (`chrome.storage.local`), rien n'est envoyé à un serveur.

## Installation (mode développeur)

1. Clonez le dépôt : `git clone https://github.com/mentalist011101/autoremplir`.
2. Ouvrez `chrome://extensions` et activez le **Mode développeur** (en haut à droite).
3. Cliquez sur **Charger l'extension non empaquetée** et choisissez le dossier **`extension/`** du dépôt.
4. La page « Profils et réponses » s'ouvre : remplissez votre profil et cliquez sur **Enregistrer**.
5. Épinglez l'icône dans la barre d'outils (icône puzzle, puis punaise).

## Utilisation

- Sur un formulaire, cliquez sur l'icône puis **Remplir cette page**, ou utilisez **Alt+Shift+F**.
- Les champs remplis sont entourés en vert. **L'extension ne soumet jamais le formulaire** : vérifiez, puis envoyez vous-même.
- Les champs déjà remplis ne sont pas modifiés (réglable).
- Clic droit sur une page : **AutoRemplir → Remplir cette page**.

## Google Forms à plusieurs pages

Par défaut, il faut relancer le remplissage après chaque **Suivant**. Pour que l'extension continue seule, cochez **Continuer sur les pages suivantes des Google Forms** dans les réglages (page des profils, section 05), acceptez la demande d'accès de Chrome, puis **Enregistrer**.

- Remplissez vous-même la première page (bouton, raccourci ou clic droit) : l'onglet est alors suivi **pour ce formulaire seulement**.
- À chaque page suivante (ou nouvelle section affichée), l'extension remplit ce qu'elle reconnaît, avec les mêmes garde-fous, et affiche le bandeau « page suivante ». **Elle ne clique jamais sur Suivant ni sur Envoyer.**
- Un Google Forms que vous n'avez pas commencé à remplir dans l'onglet n'est **jamais** rempli automatiquement. Ouvrir un autre formulaire dans l'onglet, fermer l'onglet ou le navigateur arrête le suivi.
- L'accès demandé est limité à `https://docs.google.com/forms/*`. Il est rendu à Chrome quand vous décochez l'option et enregistrez.

## Profils multiples

Créez plusieurs profils pour plusieurs contextes, par exemple « Étudiant » (e-mail personnel, école, statut étudiant) et « Pro » (e-mail professionnel, entreprise, poste). Boutons Nouveau, Dupliquer, Renommer, Supprimer sur la page des profils ; le profil utilisé pour remplir se choisit dans le popup. Les champs personnalisés sont propres à chaque profil.

Les données de la v0.1 (un seul profil) sont converties automatiquement en un profil « Principal ».

## Réponses réutilisables

Pour les textes longs qui reviennent d'une candidature à l'autre (présentation, motivation, biographie courte ou longue…). Enregistrez-les sur la page des profils, puis dans n'importe quel champ : **clic droit → AutoRemplir → Insérer une réponse → titre de la réponse**. Le texte est inséré à l'endroit du curseur (ou remplace la sélection). L'extension ne les insère jamais d'elle-même. Si le champ a une limite de caractères plus courte que le texte, l'insertion est faite et un avertissement est noté dans la console.

## Comment les champs sont reconnus

Pour chaque champ, l'extension lit le texte qui le décrit : `<label>`, `aria-label`, `aria-labelledby`, placeholder, titre de la question (Google Forms), puis `name`/`id` en dernier recours. Le texte est normalisé (minuscules, sans accents) et comparé à des mots-clés français et anglais (`shared/fields.js`). La première règle qui correspond l'emporte.

Principe : **un champ laissé vide vaut mieux qu'un champ rempli à tort.** Dans le doute, l'extension ne touche à rien. Quelques garde-fous :

- Un champ qui mentionne une autre personne (père, mère, tuteur, frère, contact d'urgence, personne à prévenir, référent, directeur de mémoire, mentor…) n'est **jamais** rempli avec votre profil.
- Les **questions ouvertes** (« Pourquoi… ? », « Décrivez… », « Tell us about… ») ne sont jamais remplies avec une valeur du profil : utilisez les réponses réutilisables.
- Les noms qui ne sont pas des personnes (« Nom du projet », « Team name », « Nom de la banque », numéro de pièce d'identité…) sont ignorés, de même que « tel que sur la CNI » (ce n'est pas un téléphone).
- Les **champs pièges anti-spam** (cachés aux humains, ou « laisser vide ») ne sont jamais remplis, sinon le site rejetterait l'envoi.
- Les infos absentes du profil ne sont pas remplacées par une voisine : « Pays de naissance » n'est pas rempli avec votre pays de résidence.
- Le format demandé est respecté : date « MM/DD/YYYY » ou « AAAA-MM-JJ » si le libellé l'indique, téléphone en chiffres seuls (et sans indicatif si le champ est trop court) quand le champ l'impose.
- Les formulaires intégrés dans un cadre (iframe) du même site sont remplis aussi.
- « Nom et prénom » → nom complet ; « Prénom » → prénom ; « Nom » → nom ; « Nom de l'entreprise » → établissement.
- « Date et lieu de naissance » → `25/01/2004 à Ville` ; un champ de type date reçoit `AAAA-MM-JJ`.
- Les **champs personnalisés** (page Mon profil) passent avant tout le reste : utile pour un matricule, un numéro d'étudiant, une réponse que vous retapez souvent.
- L'âge est calculé à partir de la date de naissance.

## Apprendre de vos saisies

Après un remplissage, si vous tapez vous-même une valeur dans un champ que l'extension a laissé vide, elle l'enregistre comme **suggestion**, jamais directement dans le profil. Une pastille sur l'icône indique le nombre de suggestions en attente ; vous les validez dans la section « Suggestions » de la page des profils :

- **Nouveau champ** : une question inconnue (« Numéro d'inscription ») devient un champ personnalisé, avec des mots-clés modifiables.
- **Champ du profil** : une question reconnue mais vide dans votre profil (« Nationalité ») complète le profil choisi.
- **Réponse réutilisable** : une longue réponse tapée dans une question ouverte peut rejoindre vos réponses.

Pour chacune : **Ajouter**, **Ignorer** ou **Ne plus proposer pour cette question**. Ne sont jamais proposés : mots de passe, numéros de carte bancaire (contrôle de Luhn), numéros d'identité, codes de vérification, champs concernant un tiers, valeurs déjà connues. L'apprentissage se désactive dans les réglages.

## Questions à choix

Boutons radio, cases à cocher et listes déroulantes sont pris en charge, en HTML natif comme dans Google Forms (rôles ARIA `radio`, `checkbox`, `listbox`). L'extension lit le titre de la question, puis choisit l'option qui correspond à votre profil :

- **Synonymes connus** : « Homme » sélectionne aussi Masculin, Male ou M ; « Célibataire » sélectionne Single ; « Français » sélectionne French ; « Master » sélectionne Master's degree ou Bac+5, etc. (`AF_SYNONYMS` dans `shared/fields.js`).
- **Plusieurs formulations** : dans le profil, séparez-les par `|`, de la plus précise à la plus générale. Exemple : `Master 2 | M2 | Bac+5`. La première sert aussi aux champs texte.
- **Listes** : « Langues parlées » (`Français, Anglais`) coche une case par langue.
- **Tranches d'âge** : « 18-25 ans », « Moins de 18 ans », « 35 ans et plus » sont choisies d'après votre date de naissance.
- L'extension ne choisit jamais « Autre », ni une option niée (« Non marié(e) » quand vous êtes « Marié(e) »), ne coche jamais une case isolée (« J'accepte les conditions », « M'envoyer une copie ») et ne décoche rien.
- Si plusieurs options correspondent autant (« Licence 1 / 2 / 3 » pour « Licence »), elle ne choisit pas : précisez votre valeur (`Licence 3 | L3`).
- Chaque sélection est vérifiée : une option que la page n'a pas prise en compte n'est pas annoncée comme remplie.
- Si aucune option ne correspond, la question est laissée telle quelle et signalée dans le résumé.

## Limites connues

- Grilles à choix multiples, échelles linéaires et questions de fichier ne sont pas remplies.
- Cases à cocher natives qui n'ont pas le même `name`, et questions dont le libellé est dans une autre cellule d'un tableau : non reconnues (rien n'est coché).
- « Niveau » seul n'est pas reconnu comme niveau d'études (il attraperait « Niveau d'anglais »).
- Un formulaire dans un cadre d'un **autre** site (par exemple un Google Forms intégré au site d'une école) n'est pas rempli : ouvrez le formulaire directement.
- Le support de Google Forms repose sur sa structure actuelle (rôles ARIA) : si Google la modifie, il faudra adapter le script.
- Pages interdites aux extensions : `chrome://`, Chrome Web Store, PDF.
- La reconnaissance repose sur des mots-clés : un libellé inhabituel peut ne pas être reconnu. Ajoutez alors un champ personnalisé.

## Interface

La charte reprend celle du portfolio de l'auteur : papier, encre et rouille, ombres franches, polices Archivo, Inter, JetBrains Mono et Newsreader. Les polices sont **embarquées** dans l'extension (`extension/fonts/`, licence SIL Open Font License 1.1, fichiers de licence fournis) : aucune requête vers Google Fonts. Le mode sombre suit le réglage du système.

## Permissions

- `storage` : enregistrer le profil localement.
- `activeTab` + `scripting` : injecter le script **uniquement** dans l'onglet où vous cliquez, utilisez le raccourci ou le menu du clic droit. L'extension ne lit aucune autre page.
- `contextMenus` : le menu du clic droit (remplir, insérer une réponse).
- `https://docs.google.com/forms/*` (**facultative**, demandée seulement si vous activez les pages suivantes des Google Forms) : repérer l'affichage d'une nouvelle page de formulaire et la remplir. Le script qui tourne sur ces pages ne lit ni votre profil ni vos réponses ; il prévient seulement l'extension qu'une page est affichée.

## Structure

```
extension/                   dossier à charger dans Chrome
  manifest.json
  background.js              raccourci clavier, menu du clic droit
  shared/fields.js           champs du profil, règles FR/EN, termes « tiers », synonymes
  shared/storage.js          format du stockage (profils, réponses), migration v0.1
  shared/insert.js           insertion d'une réponse au curseur, bandeau d'information
  shared/gforms.js           pages suivantes des Google Forms : identifiant du formulaire, onglet suivi
  ui/theme.css               charte commune (couleurs, polices, boutons, champs, mode sombre)
  fonts/                     polices embarquées et leurs licences
  content/filler.js          reconnaissance et remplissage (injecté à la demande)
  content/gforms-pages.js    signale une nouvelle page de Google Forms (seulement si l'option est active)
  popup/                     bouton « Remplir cette page » et résumé
  options/                   page « Profils et réponses », export / import JSON
  icons/
tests/
  pages/                     formulaires d'essai : Google Forms, classique, anglais, questions à choix,
                             77 libellés pièges FR/EN, questions ouvertes, pots de miel, formats,
                             apprentissage des saisies, Google Forms à plusieurs pages…
  run.mjs                    exécute l'extension sur chaque page et vérifie chaque champ
.github/workflows/tests.yml  lance les tests à chaque push et pull request
```

## Tests

Chaque champ des pages de `tests/pages/` porte un attribut `data-expect` (valeur attendue, ou vide s'il ne doit pas être rempli). Chaque question à choix porte `data-expect-choice` (options attendues séparées par `;`, ou vide). Pour lancer les tests :

```bash
cd tests
npm install
npm test                      # CHROME_PATH=/chemin/vers/chrome si Chrome n'est pas trouvé
```

Les tests vérifient aussi l'apprentissage (`learning.html` : ils tapent au clavier dans chaque champ, puis contrôlent les suggestions enregistrées), l'insertion des réponses (`snippets.html`), la lecture de l'ancien format de stockage et la réparation de données abîmées, ainsi que les pages suivantes des Google Forms (`gforms-pages.html` : reconnaissance des adresses, signal à chaque nouvelle section, bandeau « page suivante », onglet suivi seulement pour le formulaire rempli à la main). Ils sont relancés automatiquement par GitHub Actions à chaque push.

Pour ajouter un cas : copiez un formulaire réel qui pose problème dans `tests/pages/`, ajoutez les `data-expect`, corrigez `shared/fields.js` jusqu'à ce que `npm test` passe.
