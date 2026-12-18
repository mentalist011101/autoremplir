// Champs du profil et règles de reconnaissance (français + anglais).
// Les mots-clés sont comparés après normalisation : minuscules, sans accents,
// ponctuation remplacée par des espaces. "Adresse e-mail" devient "adresse e mail".
// Un mot-clé ne correspond qu'à des mots entiers : "nom" ne correspond pas à "prenom".

// Pas de const/let au niveau global : le fichier est réinjecté à chaque remplissage
// dans le même contexte, et une deuxième déclaration provoquerait une erreur.

globalThis.AF_PROFILE_FIELDS = [
  { key: "firstName", label: "Prénom(s)" },
  { key: "lastName", label: "Nom" },
  { key: "fullName", label: "Nom complet", hint: "Vide = Prénom + Nom. Ex. « DUPONT Jean » si vous préférez l'ordre Nom Prénom." },
  { key: "email", label: "Adresse e-mail", type: "email" },
  { key: "phone", label: "Téléphone", type: "tel", hint: "Avec l'indicatif, ex. +237 6XX XX XX XX" },
  { key: "birthDate", label: "Date de naissance", type: "date", hint: "Sert aussi à calculer l'âge." },
  { key: "birthPlace", label: "Lieu de naissance" },
  { key: "gender", label: "Sexe", hint: "Ex. Homme ou Femme. Reconnaît aussi Masculin/Féminin, Male/Female, M/F." },
  { key: "maritalStatus", label: "Situation matrimoniale", hint: "Ex. Célibataire (reconnaît aussi Single)." },
  { key: "nationality", label: "Nationalité" },
  { key: "address", label: "Adresse / quartier" },
  { key: "city", label: "Ville" },
  { key: "postalCode", label: "Code postal / BP" },
  { key: "country", label: "Pays" },
  { key: "languages", label: "Langues parlées", hint: "Séparées par des virgules : Français, Anglais. Cochées une par une dans les cases à cocher." },
  { key: "profession", label: "Profession" },
  { key: "organization", label: "Établissement / entreprise" },
  { key: "educationLevel", label: "Niveau d'études / dernier diplôme", hint: "Ex. Master 2 | M2 | Bac+5 | Master's degree. Pour les questions à choix, plusieurs formulations séparées par | (la première sert aux champs texte)." },
  { key: "fieldOfStudy", label: "Filière / spécialité" },
  { key: "linkedin", label: "LinkedIn (URL)", type: "url" },
  { key: "github", label: "GitHub (URL)", type: "url" },
  { key: "website", label: "Site web / portfolio (URL)", type: "url" }
];

// Termes qui indiquent que le champ concerne quelqu'un d'autre (parent, tuteur,
// encadreur...). Ces champs ne sont jamais remplis avec votre profil.
globalThis.AF_THIRD_PARTY = [
  "pere", "mere", "parent", "parents", "tuteur", "tutrice", "urgence", "referent", "referente",
  "garant", "conjoint", "conjointe", "epoux", "epouse", "enfant", "enfants", "encadreur",
  "encadrant", "encadrante", "superviseur", "responsable", "temoin", "parrain", "marraine",
  "recommandation", "father", "mother", "guardian", "emergency", "referee", "referees", "spouse",
  "supervisor", "sponsor", "recommender", "child", "children", "next of kin", "kin",
  "reference person", "husband", "wife"
];

// Règles testées dans l'ordre : la première qui correspond l'emporte.
//   any     : au moins un de ces mots-clés est présent
//   all     : chaque groupe contient au moins un mot-clé présent
//   exclude : aucun de ces mots-clés ne doit être présent
globalThis.AF_RULES = [
  { key: "email", any: ["e mail", "email", "courriel", "adresse electronique", "mail", "gmail"] },
  { key: "phone", any: ["telephone", "tel", "phone", "mobile", "portable", "whatsapp", "cellulaire", "numero de contact", "contact telephonique", "phone number", "contact number", "phone no", "mobile no", "tel no", "cell"] },
  { key: "gender", any: ["sexe", "genre", "gender", "sex"] },
  { key: "maritalStatus", any: ["situation matrimoniale", "statut matrimonial", "situation familiale", "marital status", "civil status", "relationship status"] },
  { key: "languages", any: ["langues", "langue", "langues parlees", "languages", "language", "languages spoken", "spoken languages"] },
  { key: "birthDatePlace", all: [["date"], ["lieu", "place"], ["naissance", "birth"]] },
  { key: "birthDate", any: ["date de naissance", "ne le", "nee le", "ne e le", "birth date", "date of birth", "birthday", "dob", "birthdate"] },
  { key: "birthPlace", any: ["lieu de naissance", "place of birth", "birthplace", "ne a", "nee a", "ne e a"] },
  { key: "age", any: ["age", "quel age", "how old", "your age"] },
  { key: "nationality", any: ["nationalite", "nationality", "citizenship"] },
  { key: "postalCode", any: ["code postal", "postal code", "zip", "zip code", "postcode", "boite postale", "bp"] },
  { key: "city", any: ["ville", "city", "localite", "town"] },
  { key: "country", any: ["pays", "country"] },
  { key: "address", any: ["adresse", "address", "domicile", "lieu de residence", "residence", "quartier", "street", "rue", "where do you live", "where you live"], exclude: ["ip", "web", "url", "site", "internet"] },
  { key: "linkedin", any: ["linkedin"] },
  { key: "github", any: ["github"] },
  { key: "website", any: ["site web", "site internet", "portfolio", "website", "personal website", "page web"] },
  { key: "organization", any: ["etablissement", "universite", "ecole", "institution", "institut", "faculte", "organisation", "organization", "organisme", "entreprise", "employeur", "societe", "structure", "company", "employer", "university", "school", "college", "affiliation", "workplace", "place of work"] },
  { key: "profession", any: ["profession", "metier", "occupation", "fonction", "poste", "job title", "job", "statut professionnel", "activite professionnelle", "emploi", "position", "current position", "role", "current role", "designation"] },
  { key: "educationLevel", any: ["niveau d etude", "niveau d etudes", "niveau academique", "niveau scolaire", "dernier diplome", "diplome", "education level", "level of education", "educational level", "level of study", "highest degree", "degree", "qualification", "highest qualification", "academic level", "education"] },
  { key: "fieldOfStudy", any: ["filiere", "specialite", "domaine d etude", "domaine d etudes", "domaine de formation", "field of study", "major", "discipline", "parcours", "course of study", "area of study", "programme of study", "program of study", "specialization", "specialisation"] },
  // Noms : l'ordre compte. "Nom et prénom" -> nom complet ; "Prénom" -> prénom ; "Nom" -> nom.
  { key: "fullName", any: ["nom complet", "full name", "fullname", "full names", "name in full", "names in full", "nom et prenom", "noms et prenoms", "prenom et nom", "prenoms et nom"] },
  { key: "fullName", all: [["prenom", "prenoms", "first name", "firstname", "given name", "given names", "other names"], ["nom", "noms", "last name", "lastname", "surname", "family name"]] },
  { key: "firstName", any: ["prenom", "prenoms", "first name", "first names", "firstname", "given name", "given names", "forename", "other names"] },
  { key: "lastName", any: ["nom de famille", "last name", "lastname", "surname", "family name", "nom", "noms"], exclude: ["utilisateur", "pseudo", "username", "user"] },
  { key: "fullName", any: ["name", "your name", "names", "identite"], exclude: ["user", "username", "utilisateur", "pseudo"] }
];

// Champs dont la valeur est une liste (une case cochée par élément).
globalThis.AF_LIST_KEYS = ["languages"];

// Formulations équivalentes pour les questions à choix. Si votre valeur est l'un de
// ces termes, les autres termes du même groupe sont aussi acceptés comme option.
globalThis.AF_SYNONYMS = [
  ["homme", "masculin", "male", "man", "m", "garcon", "h", "monsieur", "mr"],
  ["femme", "feminin", "female", "woman", "f", "fille", "madame", "mme", "mrs", "ms"],
  ["celibataire", "single", "never married", "not married"],
  ["marie", "mariee", "marie e", "married"],
  ["divorce", "divorcee", "divorce e", "divorced"],
  ["veuf", "veuve", "widowed", "widow", "widower"],
  ["francais", "french"],
  ["anglais", "english"],
  ["master", "masters", "master s degree", "master degree", "msc", "bac 5"],
  ["licence", "bachelor", "bachelor s degree", "bachelor degree", "bsc", "bac 3"],
  ["doctorat", "phd", "doctorate"],
  ["baccalaureat", "bac", "high school diploma"],
  ["cameroun", "cameroon"],
  ["camerounais", "camerounaise", "cameroonian"]
];

// Options à ne jamais choisir automatiquement.
globalThis.AF_NEVER_PICK = ["autre", "other", "choisir", "choose", "selectionner", "select", "aucun", "none"];

// Valeurs de l'attribut HTML autocomplete -> clé du profil.
globalThis.AF_AUTOCOMPLETE = {
  "given-name": "firstName",
  "family-name": "lastName",
  "name": "fullName",
  "email": "email",
  "tel": "phone",
  "tel-national": "phone",
  "bday": "birthDate",
  "sex": "gender",
  "street-address": "address",
  "address-line1": "address",
  "address-level2": "city",
  "postal-code": "postalCode",
  "country-name": "country",
  "country": "country",
  "organization": "organization",
  "organization-title": "profession",
  "url": "website"
};
