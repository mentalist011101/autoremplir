// Pages suivantes d'un Google Forms : outils partagés par le service worker, le popup,
// la page des réglages et le script qui surveille les pages docs.google.com/forms.
//
// Fonctionnement (option « Continuer sur les pages suivantes des Google Forms ») :
//   1. Vous remplissez vous-même une page d'un Google Forms (bouton, raccourci, clic droit).
//      L'onglet est alors « armé » pour CE formulaire (chrome.storage.session, effacé à la
//      fermeture du navigateur).
//   2. Après « Suivant », le script content/gforms-pages.js signale la nouvelle page au
//      service worker. Il ne lit ni le profil ni les réponses.
//   3. Si l'onglet est armé pour le même formulaire, le service worker lance le remplissage,
//      exactement comme un clic sur « Remplir cette page ». Jamais d'envoi du formulaire.
//
// Un autre formulaire ouvert dans l'onglet désarme l'onglet. Un Google Forms que vous
// n'avez pas rempli vous-même n'est jamais rempli automatiquement.
//
// Pas de const/let au niveau global : ce fichier peut être chargé plusieurs fois.

globalThis.AF_GFORMS_ORIGIN = "https://docs.google.com/forms/*";
globalThis.AF_GFORMS_SCRIPT_ID = "af-gforms-pages";

// Identifiant du formulaire dans l'adresse, ou null si ce n'est pas un Google Forms.
//   https://docs.google.com/forms/d/e/<id>/viewform      (lien public)
//   https://docs.google.com/forms/d/e/<id>/formResponse  (page suivante, après « Suivant »)
//   https://docs.google.com/forms/d/<id>/viewform
//   https://docs.google.com/forms/u/1/d/e/<id>/viewform  (compte Google secondaire)
globalThis.AF_gformKey = function (url) {
  let u;
  try { u = new URL(String(url || "")); } catch (_) { return null; }
  if (u.protocol !== "https:" || u.hostname !== "docs.google.com") return null;
  const m = u.pathname.match(/^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?([A-Za-z0-9_-]{10,})\/(viewform|formResponse)\/?$/);
  return m ? m[1] : null;
};

// Signature de la page affichée : les titres des questions. Elle change quand Google Forms
// affiche une autre section, pas quand l'extension surligne un champ ou affiche son bandeau.
globalThis.AF_gformSignature = function (doc) {
  const titles = [];
  (doc || document).querySelectorAll('[role="listitem"] [role="heading"]').forEach(h => {
    const t = (h.textContent || "").replace(/\s+/g, " ").trim();
    if (t) titles.push(t);
  });
  return titles.join("\u241e");
};

// Surveille la page : signale une fois chaque nouvelle section qui contient des questions.
// `send(formKey)` est appelé au chargement (dès que les questions sont là), puis à chaque
// changement de section sans rechargement. Renvoie une fonction qui arrête la surveillance.
globalThis.AF_watchGformPages = function (url, send, options) {
  const formKey = globalThis.AF_gformKey(url);
  if (!formKey) return () => {};
  const opts = Object.assign({ settleMs: 600, debounceMs: 400, doc: document }, options || {});
  const doc = opts.doc;
  let lastSent = "";
  let timer = null;
  let stopped = false;

  const check = () => {
    timer = null;
    if (stopped) return;
    const sig = globalThis.AF_gformSignature(doc);
    if (!sig || sig === lastSent) return;
    lastSent = sig;
    try { send(formKey); } catch (_) { /* extension rechargée : plus de destinataire */ }
  };
  const schedule = (ms) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(check, ms);
  };

  // Laisser Google Forms finir d'installer ses scripts avant le premier remplissage :
  // une case cochée trop tôt peut ne pas être prise en compte par la page.
  schedule(opts.settleMs);
  const observer = new MutationObserver(() => schedule(opts.debounceMs));
  observer.observe(doc.body || doc.documentElement, { childList: true, subtree: true });

  return () => {
    stopped = true;
    observer.disconnect();
    if (timer) clearTimeout(timer);
  };
};

// ---------- Côté extension (service worker, popup, page des réglages) ----------

globalThis.AF_gformsPermitted = async function () {
  try {
    return await chrome.permissions.contains({ origins: [globalThis.AF_GFORMS_ORIGIN] });
  } catch (_) { return false; }
};

// Clé de l'onglet armé dans chrome.storage.session (mémoire du navigateur, jamais sur disque).
globalThis.AF_armKey = (tabId) => "gformArmed:" + tabId;

// Après un remplissage demandé par vous : arme l'onglet si c'est un Google Forms et que
// l'option est active (et autorisée). Sans effet sinon.
globalThis.AF_armGformTab = async function (tabId, settings) {
  if (!settings || settings.continuePages !== true || !chrome.storage.session) return null;
  if (!(await globalThis.AF_gformsPermitted())) return null;
  let tab;
  try { tab = await chrome.tabs.get(tabId); } catch (_) { return null; }
  const formKey = globalThis.AF_gformKey(tab && tab.url);
  if (!formKey) return null;
  await chrome.storage.session.set({ [globalThis.AF_armKey(tabId)]: formKey });
  return formKey;
};

globalThis.AF_disarmGformTab = async function (tabId) {
  if (chrome.storage.session) await chrome.storage.session.remove(globalThis.AF_armKey(tabId));
};

// Décide si une nouvelle page signalée doit être remplie : même onglet, même formulaire.
// Un autre formulaire dans l'onglet le désarme.
globalThis.AF_shouldFillGformPage = async function (tabId, formKey, settings) {
  if (!settings || settings.continuePages !== true || !chrome.storage.session) return false;
  const key = globalThis.AF_armKey(tabId);
  const armed = (await chrome.storage.session.get(key))[key];
  if (!armed) return false;
  if (armed !== formKey) { await chrome.storage.session.remove(key); return false; }
  return true;
};
