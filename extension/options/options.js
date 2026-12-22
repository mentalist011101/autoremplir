const FIELDS = globalThis.AF_PROFILE_FIELDS;
const $ = (id) => document.getElementById(id);

let state = null;   // état complet en mémoire, écrit par save()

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
const activeProfile = () => globalThis.AF_activeProfile(state);

function renderProfileSelect() {
  const select = $("profile-select");
  select.innerHTML = "";
  for (const p of state.profiles) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    select.append(opt);
  }
  select.value = state.activeProfileId;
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
  renderProfileSelect();
  profileToForm();
  snippetsToForm();
  settingsToForm();
}

// Lit tout le formulaire dans l'état puis l'enregistre.
async function save() {
  formToProfile();
  formToSnippets();
  formToSettings();
  state = await globalThis.AF_saveState(state);
}

function flashSaved(text = "Enregistré ✓") {
  $("saved").textContent = text;
  $("saved").hidden = false;
  setTimeout(() => { $("saved").hidden = true; }, 2000);
}

// ---------- Profils ----------
$("profile-select").addEventListener("change", async (e) => {
  await save();                              // garde les modifications du profil quitté
  state.activeProfileId = e.target.value;
  state = await globalThis.AF_saveState(state);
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
  state.profiles.push(profile);
  state.activeProfileId = profile.id;
  state = await globalThis.AF_saveState(state);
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
  state = await globalThis.AF_saveState(state);
  renderProfileSelect();
});

$("profile-delete").addEventListener("click", async () => {
  if (state.profiles.length < 2) return;
  const p = activeProfile();
  if (!confirm(`Supprimer définitivement le profil « ${p.name} » ? Cette action ne peut pas être annulée (pensez à exporter avant).`)) return;
  state.profiles = state.profiles.filter(x => x.id !== p.id);
  state.activeProfileId = state.profiles[0].id;
  state = await globalThis.AF_saveState(state);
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
    // Accepte le nouveau format et celui de la v0.1 ({ profile, custom, settings }).
    if (!data || typeof data !== "object" || !(data.profiles || data.profile)) throw new Error("format");
    if (!confirm("Remplacer tous vos profils et réponses par le contenu de ce fichier ?")) return;
    state = await globalThis.AF_saveState(globalThis.AF_normalizeState(data));
    await chrome.storage.local.remove(["profile", "custom"]);
    renderAll();
    $("import-msg").textContent = `Importé ✓ : ${state.profiles.length} profil(s), ${state.snippets.length} réponse(s).`;
  } catch (err) {
    $("import-msg").textContent = "Fichier invalide : ce n'est pas une sauvegarde AutoRemplir.";
  } finally {
    e.target.value = "";
  }
});

// ---------- Démarrage ----------
(async () => {
  buildProfileFields();
  state = await globalThis.AF_loadState({ migrate: true });
  renderAll();
})();
