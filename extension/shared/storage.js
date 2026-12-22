// Lecture et écriture de l'état de l'extension dans chrome.storage.local.
//
// Format actuel :
//   profiles        [{ id, name, data: { firstName, ... }, custom: [{ label, keywords, value }] }]
//   activeProfileId id du profil utilisé pour remplir
//   snippets        [{ id, title, text }]  réponses longues insérées par clic droit
//   settings        { overwrite, highlight }
//
// Ancien format (v0.1) : { profile, custom, settings }. Il est converti en un profil
// « Principal » à la lecture, et réécrit au nouveau format par les pages de l'extension.
//
// Pas de const/let au niveau global : ce fichier est réinjecté à chaque remplissage.

globalThis.AF_KEYS = ["profiles", "activeProfileId", "snippets", "settings", "profile", "custom"];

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
  const seenIds = new Set();
  profiles = profiles.map((p) => {
    let id = String(p.id || globalThis.AF_newId());
    if (seenIds.has(id)) id = globalThis.AF_newId();
    seenIds.add(id);
    return {
      id,
      name: String(p.name || "Sans nom").trim() || "Sans nom",
      data: isObj(p.data) ? p.data : {},
      custom: Array.isArray(p.custom) ? p.custom.filter(isObj) : []
    };
  });

  const activeProfileId = profiles.some(p => p.id === raw.activeProfileId) ? raw.activeProfileId : profiles[0].id;

  const snippets = Array.isArray(raw.snippets)
    ? raw.snippets.filter(s => isObj(s) && String(s.text || "").trim()).map(s => ({
        id: String(s.id || globalThis.AF_newId()),
        title: String(s.title || "").trim() || String(s.text).trim().slice(0, 40),
        text: String(s.text)
      }))
    : [];

  const settings = Object.assign({ overwrite: false, highlight: true }, isObj(raw.settings) ? raw.settings : {});
  return { profiles, activeProfileId, snippets, settings };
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
