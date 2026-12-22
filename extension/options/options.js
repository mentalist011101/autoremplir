const FIELDS = globalThis.AF_PROFILE_FIELDS;
const $ = (id) => document.getElementById(id);

let state = null;          // état en mémoire
let editingId = null;      // profil affiché dans le formulaire
let knownSnippetIds = new Set();   // réponses affichées ici (pour fusionner avec un autre onglet)
let dirty = false;         // modifications non enregistrées
let writing = false;       // écriture en cours par cette page (ignorée par onChanged)

// ---------- Construction des éléments ----------
function buildProfileFields() {
  const box = $("profile-fields");
  for (const f of FIELDS) {
    const wrap = document.createElement("div");
    wrap.className = "field";
    const label = document.createElement("label");
    label.htmlFor = "p-" + f.key;
    label.textContent = f.label;
    const input = document.createElement("input");
    input.type = f.type || "text";
    input.id = "p-" + f.key;
    input.dataset.key = f.key;
    input.autocomplete = "off";
    wrap.append(label, input);
    if (f.hint) {
      const hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent = f.hint;
      wrap.append(hint);
    }
    box.append(wrap);
  }
}

function removeButton(onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "remove";
  btn.title = "Supprimer";
  btn.textContent = "×";
  btn.addEventListener("click", onClick);
  return btn;
}

function addCustomRow(item = {}) {
  const tr = document.createElement("tr");
  for (const [name, placeholder] of [["label", "Ex. Matricule"], ["keywords", "matricule, numero etudiant"], ["value", "Votre valeur"]]) {
    const td = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.name = name;
    input.placeholder = placeholder;
    input.value = item[name] || "";
    td.append(input);
    tr.append(td);
  }
  const td = document.createElement("td");
  td.append(removeButton(() => tr.remove()));
  tr.append(td);
  document.querySelector("#custom-table tbody").append(tr);
}

function addSnippetRow(item = {}) {
  const box = document.createElement("div");
  box.className = "snippet";
  box.dataset.id = item.id || globalThis.AF_newId();
  const head = document.createElement("div");
  head.className = "snippet-head";
  const title = document.createElement("input");
  title.type = "text";
  title.dataset.name = "title";
  title.placeholder = "Titre affiché dans le menu, ex. Présentation courte";
  title.value = item.title || "";
  head.append(title, removeButton(() => box.remove()));
  const text = document.createElement("textarea");
  text.dataset.name = "text";
  text.rows = 4;
  text.placeholder = "Le texte à insérer";
  text.value = item.text || "";
  const count = document.createElement("div");
  count.className = "hint";
  const updateCount = () => { count.textContent = `${text.value.length} caractères`; };
  text.addEventListener("input", updateCount);
  updateCount();
  box.append(head, text, count);
  $("snippets").append(box);
}

// ---------- État <-> formulaire ----------
const activeProfile = () => state.profiles.find(p => p.id === editingId) || globalThis.AF_activeProfile(state);

function renderProfileSelect() {
  const select = $("profile-select");
  select.innerHTML = "";
  for (const p of state.profiles) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    select.append(opt);
  }
  select.value = activeProfile().id;
  $("profile-delete").disabled = state.profiles.length < 2;
  $("profile-name-title").textContent = `« ${activeProfile().name} »`;
}

function profileToForm() {
  const p = activeProfile();
  document.querySelectorAll("#profile-fields input").forEach(i => { i.value = p.data[i.dataset.key] || ""; });
  document.querySelector("#custom-table tbody").innerHTML = "";
  p.custom.forEach(addCustomRow);
  if (!p.custom.length) addCustomRow();
}

function formToProfile() {
  const p = activeProfile();
  const data = {};
  document.querySelectorAll("#profile-fields input").forEach(i => {
    const v = i.value.trim();
    if (v) data[i.dataset.key] = v;
  });
  const custom = [];
  document.querySelectorAll("#custom-table tbody tr").forEach(tr => {
    const get = (n) => tr.querySelector(`[data-name="${n}"]`).value.trim();
    const item = { label: get("label"), keywords: get("keywords"), value: get("value") };
    if (item.keywords && item.value) custom.push(item);
  });
  p.data = data;
  p.custom = custom;
}

function snippetsToForm() {
  $("snippets").innerHTML = "";
  state.snippets.forEach(addSnippetRow);
  knownSnippetIds = new Set(state.snippets.map(s => s.id));
}

function formToSnippets() {
  state.snippets = Array.from(document.querySelectorAll("#snippets .snippet"))
    .map(box => ({
      id: box.dataset.id,
      title: box.querySelector('[data-name="title"]').value.trim(),
      text: box.querySelector('[data-name="text"]').value
    }))
    .filter(s => s.text.trim());
}

function settingsToForm() {
  $("set-overwrite").checked = !!state.settings.overwrite;
  $("set-highlight").checked = state.settings.highlight !== false;
}

function formToSettings() {
  state.settings = { overwrite: $("set-overwrite").checked, highlight: $("set-highlight").checked };
}

function renderAll() {
  if (!state.profiles.some(p => p.id === editingId)) editingId = state.activeProfileId;
  renderProfileSelect();
  profileToForm();
  snippetsToForm();
  settingsToForm();
  dirty = false;
  $("stale").hidden = true;
}

// Écrit l'état en ignorant l'événement onChanged que cette écriture déclenche.
async function write(next) {
  writing = true;
  try {
    state = await globalThis.AF_saveState(next);
  } finally {
    setTimeout(() => { writing = false; }, 100);
  }
}

// Lit le formulaire et l'enregistre en le fusionnant avec la dernière version stockée :
// un changement de profil actif fait dans le popup, ou une réponse ajoutée dans un autre
// onglet, ne sont pas écrasés.
async function save() {
  formToProfile();
  formToSnippets();
  formToSettings();
  const latest = await globalThis.AF_loadState();
  const edited = activeProfile();
  const profiles = latest.profiles.some(p => p.id === edited.id)
    ? latest.profiles.map(p => (p.id === edited.id ? edited : p))
    : [...latest.profiles, edited];
  const addedElsewhere = latest.snippets.filter(s => !knownSnippetIds.has(s.id) && !state.snippets.some(x => x.id === s.id));
  await write({
    profiles,
    activeProfileId: latest.activeProfileId,
    snippets: [...state.snippets, ...addedElsewhere],
    settings: state.settings
  });
  knownSnippetIds = new Set(state.snippets.map(s => s.id));
  dirty = false;
}

function flashSaved(text = "Enregistré ✓") {
  $("saved").textContent = text;
  $("saved").hidden = false;
  setTimeout(() => { $("saved").hidden = true; }, 2000);
}

// ---------- Profils ----------
// Choisir un profil ici l'affiche et en fait aussi le profil actif.
$("profile-select").addEventListener("change", async (e) => {
  await save();                              // garde les modifications du profil quitté
  editingId = e.target.value;
  await write({ ...state, activeProfileId: editingId });
  renderProfileSelect();
  profileToForm();
});

async function addProfile(base) {
  const name = prompt("Nom du nouveau profil :", base ? `${base.name} (copie)` : "");
  if (name === null || !name.trim()) return;
  await save();
  const profile = {
    id: globalThis.AF_newId(),
    name: name.trim(),
    data: base ? { ...base.data } : {},
    custom: base ? base.custom.map(c => ({ ...c })) : []
  };
  editingId = profile.id;
  await write({ ...state, profiles: [...state.profiles, profile], activeProfileId: profile.id });
  renderProfileSelect();
  profileToForm();
}

$("profile-new").addEventListener("click", () => addProfile(null));
$("profile-duplicate").addEventListener("click", async () => { formToProfile(); await addProfile(activeProfile()); });

$("profile-rename").addEventListener("click", async () => {
  const p = activeProfile();
  const name = prompt("Nouveau nom du profil :", p.name);
  if (name === null || !name.trim()) return;
  await save();
  activeProfile().name = name.trim();
  await write(state);
  renderProfileSelect();
});

$("profile-delete").addEventListener("click", async () => {
  if (state.profiles.length < 2) return;
  const p = activeProfile();
  if (!confirm(`Supprimer définitivement le profil « ${p.name} » ? Cette action ne peut pas être annulée (pensez à exporter avant).`)) return;
  await save();                              // garde les réponses et réglages modifiés
  const profiles = state.profiles.filter(x => x.id !== p.id);
  const activeProfileId = state.activeProfileId === p.id ? profiles[0].id : state.activeProfileId;
  editingId = activeProfileId;
  await write({ ...state, profiles, activeProfileId });
  renderAll();
});

// ---------- Formulaire ----------
$("profile-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await save();
  snippetsToForm();   // retire les réponses vides
  flashSaved();
});

$("add-custom").addEventListener("click", () => addCustomRow());
$("add-snippet").addEventListener("click", () => {
  addSnippetRow();
  const last = $("snippets").lastElementChild;
  if (last) last.querySelector("input").focus();
});

// ---------- Export / import ----------
$("export").addEventListener("click", async () => {
  await save();
  const blob = new Blob([JSON.stringify({ format: "autoremplir", version: 2, ...state }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "autoremplir-sauvegarde.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$("import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    // Accepte le nouveau format et celui de la v0.1 ({ profile, custom, settings }),
    // mais refuse un fichier qui viderait tout (aucun profil avec des informations).
    const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
    const looksNew = isObj(data) && (data.format === "autoremplir" || Array.isArray(data.profiles));
    const looksOld = isObj(data) && isObj(data.profile);
    if (!looksNew && !looksOld) throw new Error("format");
    const incoming = globalThis.AF_normalizeState(data);
    const nonEmpty = incoming.profiles.some(p => Object.keys(p.data).length || p.custom.length) || incoming.snippets.length;
    if (!nonEmpty) throw new Error("vide");
    const summary = `${incoming.profiles.length} profil(s) (${incoming.profiles.map(p => p.name).join(", ")}) et ${incoming.snippets.length} réponse(s)`;
    if (!confirm(`Ce fichier contient ${summary}.\n\nRemplacer TOUS vos profils et réponses actuels par ce contenu ?`)) return;
    editingId = incoming.activeProfileId;
    await write(incoming);
    await chrome.storage.local.remove(["profile", "custom"]);
    renderAll();
    $("import-msg").textContent = `Importé ✓ : ${state.profiles.length} profil(s), ${state.snippets.length} réponse(s).`;
  } catch (err) {
    $("import-msg").textContent = "Fichier invalide : ce n'est pas une sauvegarde AutoRemplir.";
  } finally {
    e.target.value = "";
  }
});

// ---------- Modifications faites ailleurs (popup, autre onglet) ----------
$("profile-form").addEventListener("input", () => { dirty = true; });

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || writing) return;
  const latest = await globalThis.AF_loadState();
  if (!dirty) {                              // rien à perdre : on affiche la nouvelle version
    state = latest;
    renderAll();
    return;
  }
  // Seul le profil actif a changé (popup) : rien à recharger, save() le conservera.
  if (Object.keys(changes).every(k => k === "activeProfileId")) return;
  $("stale").hidden = false;
});

$("reload").addEventListener("click", async () => {
  state = await globalThis.AF_loadState();
  renderAll();
});

// ---------- Démarrage ----------
(async () => {
  buildProfileFields();
  state = await globalThis.AF_loadState({ migrate: true });
  editingId = state.activeProfileId;
  renderAll();
})();
