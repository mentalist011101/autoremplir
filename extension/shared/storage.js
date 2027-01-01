// Lecture et écriture de l'état de l'extension dans chrome.storage.local.
//
// Format actuel :
//   profiles        [{ id, name, data: { firstName, ... }, custom: [{ label, keywords, value }] }]
//   activeProfileId id du profil utilisé pour remplir
//   snippets        [{ id, title, text }]  réponses longues insérées par clic droit
//   suggestions     [{ id, kind, key, label, keywords, value, site, date }]  saisies à valider
//                   kind : "profile" (champ du profil vide), "custom" (nouveau champ), "snippet" (réponse longue)
//   ignoredLabels   libellés normalisés pour lesquels ne plus rien proposer
//   settings        { overwrite, highlight, learn, continuePages }
//                   continuePages : remplir les pages suivantes d'un Google Forms (voir shared/gforms.js)
//
// Ancien format (v0.1) : { profile, custom, settings }. Il est converti en un profil
// « Principal » à la lecture, et réécrit au nouveau format par les pages de l'extension.
//
// Pas de const/let au niveau global : ce fichier est réinjecté à chaque remplissage.

globalThis.AF_KEYS = ["profiles", "activeProfileId", "snippets", "suggestions", "ignoredLabels", "settings", "profile", "custom"];

// Nombre maximal de suggestions gardées en attente (les plus anciennes partent).
globalThis.AF_MAX_SUGGESTIONS = 40;

globalThis.AF_newId = function () {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
};

globalThis.AF_normalizeState = function (raw) {
  raw = raw || {};
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

  let profiles = Array.isArray(raw.profiles) ? raw.profiles.filter(isObj) : [];
  if (!profiles.length) {
    profiles = [{
      id: "principal",
      name: "Principal",
      data: isObj(raw.profile) ? raw.profile : {},
      custom: Array.isArray(raw.custom) ? raw.custom : []
    }];
  }
  // Identifiant unique et STABLE : deux lectures du même stockage doivent donner les mêmes
  // identifiants (le menu du clic droit et son gestionnaire lisent le stockage séparément).
  const uniqueId = (wanted, seen, fallback) => {
    const base = String(wanted ?? "").trim() || fallback;
    let id = base, n = 2;
    while (seen.has(id)) id = `${base}-${n++}`;
    seen.add(id);
    return id;
  };

  const seenIds = new Set();
  profiles = profiles.map((p, index) => {
    const id = uniqueId(p.id, seenIds, `profil-${index + 1}`);
    // Valeurs du profil : uniquement du texte (un import édité à la main peut contenir autre chose).
    const data = {};
    if (isObj(p.data)) {
      for (const [k, v] of Object.entries(p.data)) {
        if (typeof v === "string" || typeof v === "number") data[k] = String(v);
      }
    }
    const custom = Array.isArray(p.custom)
      ? p.custom.filter(isObj).map(c => ({
          label: String(c.label ?? ""),
          keywords: Array.isArray(c.keywords) ? c.keywords.join(", ") : String(c.keywords ?? ""),
          value: String(c.value ?? "")
        }))
      : [];
    return { id, name: String(p.name || "Sans nom").trim() || "Sans nom", data, custom };
  });

  const wantedActive = raw.activeProfileId == null ? "" : String(raw.activeProfileId);
  const activeProfileId = profiles.some(p => p.id === wantedActive) ? wantedActive : profiles[0].id;

  const seenSnippets = new Set();
  const snippets = Array.isArray(raw.snippets)
    ? raw.snippets.filter(s => isObj(s) && String(s.text ?? "").trim()).map((s, index) => {
        const id = uniqueId(s.id, seenSnippets, `reponse-${index + 1}`);
        return {
          id,
          title: String(s.title ?? "").trim() || String(s.text).trim().slice(0, 40),
          text: String(s.text)
        };
      })
    : [];

  const KINDS = ["profile", "custom", "snippet"];
  const seenSuggestions = new Set();
  const suggestions = Array.isArray(raw.suggestions)
    ? raw.suggestions
        .filter(s => isObj(s) && KINDS.includes(s.kind) && String(s.value ?? "").trim())
        .map((s, index) => ({
          id: uniqueId(s.id, seenSuggestions, `suggestion-${index + 1}`),
          kind: s.kind,
          key: String(s.key ?? ""),
          label: String(s.label ?? "").trim().slice(0, 120),
          keywords: String(s.keywords ?? "").trim(),
          value: String(s.value),
          site: String(s.site ?? "").slice(0, 100),
          date: String(s.date ?? "")
        }))
        .slice(-globalThis.AF_MAX_SUGGESTIONS)
    : [];
  const ignoredLabels = Array.isArray(raw.ignoredLabels)
    ? [...new Set(raw.ignoredLabels.map(x => String(x).trim()).filter(Boolean))].slice(-300)
    : [];

  // Réglages : seuls de vrais booléens comptent (« "false" » ne doit pas activer l'écrasement).
  const rawSettings = isObj(raw.settings) ? raw.settings : {};
  const settings = {
    overwrite: rawSettings.overwrite === true,
    highlight: rawSettings.highlight !== false,
    learn: rawSettings.learn !== false,
    continuePages: rawSettings.continuePages === true
  };
  return { profiles, activeProfileId, snippets, suggestions, ignoredLabels, settings };
};

globalThis.AF_activeProfile = function (state) {
  return state.profiles.find(p => p.id === state.activeProfileId) || state.profiles[0];
};

// migrate : réécrire au nouveau format si l'ancien est trouvé (pages de l'extension seulement).
globalThis.AF_loadState = async function (options) {
  const raw = await chrome.storage.local.get(globalThis.AF_KEYS);
  const state = globalThis.AF_normalizeState(raw);
  if (options && options.migrate && !Array.isArray(raw.profiles)) {
    await chrome.storage.local.set(state);
    await chrome.storage.local.remove(["profile", "custom"]);
  }
  return state;
};

globalThis.AF_saveState = async function (state) {
  const clean = globalThis.AF_normalizeState(state);
  await chrome.storage.local.set(clean);
  return clean;
};

// Lance le remplissage dans l'onglet, cadres (iframes) compris, et additionne les résultats.
// Un cadre d'un autre site peut être inaccessible : dans ce cas on remplit au moins la page.
// Utilisé par le popup et le service worker (pas par le script injecté).
//
// options.auto : remplissage lancé seul sur la page suivante d'un Google Forms (bandeau adapté,
// aucun bandeau si la page n'a rien à remplir). Sans options.auto, c'est vous qui avez demandé
// le remplissage : l'onglet est alors armé pour les pages suivantes si l'option est active.
globalThis.AF_fillTab = async function (tabId, files, options) {
  const auto = !!(options && options.auto);
  const run = async (target) => {
    await chrome.scripting.executeScript({ target, func: (a) => { globalThis.__AF_auto = a; }, args: [auto] });
    return chrome.scripting.executeScript({ target, files });
  };
  let results;
  try {
    results = await run({ tabId, allFrames: true });
  } catch (err) {
    results = await run({ tabId });
  }
  if (!auto && globalThis.AF_armGformTab) {
    try {
      const state = await globalThis.AF_loadState();
      await globalThis.AF_armGformTab(tabId, state.settings);
    } catch (err) {
      console.warn("AutoRemplir : pages suivantes non activées pour cet onglet.", err);
    }
  }
  const parts = (results || []).map(r => r && r.result).filter(Boolean);
  if (!parts.length) return null;
  const sum = { filled: [], skippedThirdParty: 0, skippedNotEmpty: 0, unknown: 0, missingValue: 0, noOption: 0, total: 0, frames: parts.length, busy: false };
  for (const r of parts) {
    if (r.busy) { sum.busy = true; continue; }
    sum.filled.push(...(r.filled || []));
    for (const k of ["skippedThirdParty", "skippedNotEmpty", "unknown", "missingValue", "noOption", "total"]) sum[k] += r[k] || 0;
    sum.profileName = sum.profileName || r.profileName;
  }
  return sum;
};
