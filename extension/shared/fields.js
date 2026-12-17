// Champs du profil et règles de reconnaissance (français + anglais).
// Les mots-clés sont comparés après normalisation : minuscules, sans accents,
// ponctuation remplacée par des espaces. "Adresse e-mail" devient "adresse e mail".
// Un mot-clé ne correspond qu'à des mots entiers : "nom" ne correspond pas à "prenom".

globalThis.AF_PROFILE_FIELDS = [
  { key: "firstName", label: "Prénom(s)" },
  { key: "lastName", label: "Nom" },
  { key: "fullName", label: "Nom complet", hint: "Vide = Prénom + Nom. Ex. « DUPONT Jean » si vous préférez l'ordre Nom Prénom." },
  { key: "email", label: "Adresse e-mail", type: "email" },
  { key: "phone", label: "Téléphone", type: "tel", hint: "Avec l'indicatif, ex. +237 6XX XX XX XX" },
  { key: "birthDate", label: "Date de naissance", type: "date" },
  { key: "birthPlace", label: "Lieu de naissance" },
  { key: "nationality", label: "Nationalité" },
  { key: "address", label: "Adresse / quartier" },
  { key: "city", label: "Ville" },
  { key: "postalCode", label: "Code postal / BP" },
  { key: "country", label: "Pays" },
  { key: "profession", label: "Profession" },
  { key: "organization", label: "Établissement / entreprise" },
  { key: "educationLevel", label: "Niveau d'études / dernier diplôme" },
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
  "recommandation", "father", "mother", "guardian", "emergency", "referee", "spouse",
  "supervisor", "sponsor", "recommender", "child", "children"
];

// Règles testées dans l'ordre : la première qui correspond l'emporte.
//   any     : au moins un de ces mots-clés est présent
//   all     : chaque groupe contient au moins un mot-clé présent
//   exclude : aucun de ces mots-clés ne doit être présent
globalThis.AF_RULES = [
  { key: "email", any: ["e mail", "email", "courriel", "adresse electronique", "mail", "gmail"] },
  { key: "phone", any: ["telephone", "tel", "phone", "mobile", "portable", "whatsapp", "cellulaire", "numero de contact", "contact telephonique", "phone number"] },
  { key: "birthDatePlace", all: [["date"], ["lieu", "place"], ["naissance", "birth"]] },
  { key: "birthDate", any: ["date de naissance", "ne le", "nee le", "ne e le", "birth date", "date of birth", "birthday", "dob", "birthdate"] },
  { key: "birthPlace", any: ["lieu de naissance", "place of birth", "birthplace", "ne a", "nee a", "ne e a"] },
  { key: "nationality", any: ["nationalite", "nationality", "citizenship"] },
  { key: "postalCode", any: ["code postal", "postal code", "zip", "zip code", "postcode", "boite postale", "bp"] },
  { key: "city", any: ["ville", "city", "localite", "town"] },
  { key: "country", any: ["pays", "country"] },
  { key: "address", any: ["adresse", "address", "domicile", "lieu de residence", "residence", "quartier", "street", "rue"], exclude: ["ip", "web", "url", "site", "internet"] },
  { key: "linkedin", any: ["linkedin"] },
  { key: "github", any: ["github"] },
  { key: "website", any: ["site web", "site internet", "portfolio", "website", "personal website", "page web"] },
  { key: "organization", any: ["etablissement", "universite", "ecole", "institution", "institut", "faculte", "organisation", "organization", "organisme", "entreprise", "employeur", "societe", "structure", "company", "employer", "university", "school", "college"] },
  { key: "profession", any: ["profession", "metier", "occupation", "fonction", "poste", "job title", "job", "statut professionnel", "activite professionnelle", "emploi"] },
  { key: "educationLevel", any: ["niveau d etude", "niveau d etudes", "niveau academique", "niveau scolaire", "dernier diplome", "diplome", "education level", "level of education", "level of study", "highest degree", "degree"] },
  { key: "fieldOfStudy", any: ["filiere", "specialite", "domaine d etude", "domaine d etudes", "domaine de formation", "field of study", "major", "discipline", "parcours"] },
  // Noms : l'ordre compte. "Nom et prénom" -> nom complet ; "Prénom" -> prénom ; "Nom" -> nom.
  { key: "fullName", any: ["nom complet", "full name", "fullname", "nom et prenom", "noms et prenoms", "prenom et nom", "prenoms et nom"] },
  { key: "fullName", all: [["prenom", "prenoms", "first name", "firstname", "given name"], ["nom", "noms", "last name", "lastname", "surname", "family name"]] },
  { key: "firstName", any: ["prenom", "prenoms", "first name", "firstname", "given name", "forename"] },
  { key: "lastName", any: ["nom de famille", "last name", "lastname", "surname", "family name", "nom", "noms"], exclude: ["utilisateur", "pseudo", "username", "user"] },
  { key: "fullName", any: ["name", "your name", "names", "identite"], exclude: ["user", "username", "utilisateur", "pseudo"] }
];

// Valeurs de l'attribut HTML autocomplete -> clé du profil.
globalThis.AF_AUTOCOMPLETE = {
  "given-name": "firstName",
  "family-name": "lastName",
  "name": "fullName",
  "email": "email",
  "tel": "phone",
  "tel-national": "phone",
  "bday": "birthDate",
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
