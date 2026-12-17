# AutoRemplir

Extension Chrome (Manifest V3) qui remplit les formulaires avec votre profil : Google Forms, candidatures, inscriptions administratives. Les données restent dans le navigateur (`chrome.storage.local`), rien n'est envoyé à un serveur.

## Installation (mode développeur)

1. Clonez le dépôt : `git clone <url-du-depot>`.
2. Ouvrez `chrome://extensions` et activez le **Mode développeur** (en haut à droite).
3. Cliquez sur **Charger l'extension non empaquetée** et choisissez le dossier **`extension/`** du dépôt.
4. La page « Mon profil » s'ouvre : remplissez-la et cliquez sur **Enregistrer**.
5. Épinglez l'icône dans la barre d'outils (icône puzzle, puis punaise).

## Utilisation

- Sur un formulaire, cliquez sur l'icône puis **Remplir cette page**, ou utilisez **Alt+Shift+F**.
- Les champs remplis sont entourés en vert. **L'extension ne soumet jamais le formulaire** : vérifiez, puis envoyez vous-même.
- Les champs déjà remplis ne sont pas modifiés (réglable).

## Comment les champs sont reconnus

Pour chaque champ, l'extension lit le texte qui le décrit : `<label>`, `aria-label`, `aria-labelledby`, placeholder, titre de la question (Google Forms), puis `name`/`id` en dernier recours. Le texte est normalisé (minuscules, sans accents) et comparé à des mots-clés français et anglais (`shared/fields.js`). La première règle qui correspond l'emporte.

Quelques garde-fous :

- Un champ qui mentionne une autre personne (père, mère, tuteur, contact d'urgence, encadreur, responsable…) n'est **jamais** rempli avec votre profil.
- « Nom et prénom » → nom complet ; « Prénom » → prénom ; « Nom » → nom ; « Nom de l'entreprise » → établissement.
- « Date et lieu de naissance » → `25/01/2004 à Ville` ; un champ de type date reçoit `AAAA-MM-JJ`.
- Les **champs personnalisés** (page Mon profil) passent avant tout le reste : utile pour un matricule, un numéro d'étudiant, une réponse que vous retapez souvent.

## Limites connues (V1)

- Cases à cocher, boutons radio et listes déroulantes de Google Forms (qui ne sont pas de vrais `<select>`) ne sont pas remplis.
- Un formulaire intégré dans une autre page (iframe) n'est pas rempli : ouvrez-le directement.
- Pages interdites aux extensions : `chrome://`, Chrome Web Store, PDF.
- La reconnaissance repose sur des mots-clés : un libellé inhabituel peut ne pas être reconnu. Ajoutez alors un champ personnalisé.

## Permissions

- `storage` : enregistrer le profil localement.
- `activeTab` + `scripting` : injecter le script **uniquement** dans l'onglet où vous cliquez ou utilisez le raccourci. L'extension ne lit aucune autre page.

## Structure

```
extension/                   dossier à charger dans Chrome
  manifest.json
  background.js              raccourci clavier
  shared/fields.js           champs du profil, règles FR/EN, termes « tiers »
  content/filler.js          reconnaissance et remplissage (injecté à la demande)
  popup/                     bouton « Remplir cette page » et résumé
  options/                   page « Mon profil », export / import JSON
  icons/
tests/
  pages/                     formulaires d'essai (type Google Forms, classique, anglais)
  run.mjs                    exécute l'extension sur chaque page et vérifie chaque champ
```

## Tests

Chaque champ des pages de `tests/pages/` porte un attribut `data-expect` (valeur attendue, ou vide s'il ne doit pas être rempli). Pour lancer les tests :

```bash
cd tests
npm install
npm test                      # CHROME_PATH=/chemin/vers/chrome si Chrome n'est pas trouvé
```

Pour ajouter un cas : copiez un formulaire réel qui pose problème dans `tests/pages/`, ajoutez les `data-expect`, corrigez `shared/fields.js` jusqu'à ce que `npm test` passe.
