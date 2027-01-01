const FIELDS = globalThis.AF_PROFILE_FIELDS;
const $ = (id) => document.getElementById(id);

let state = null;          // état en mémoire
let editingId = null;      // profil affiché dans le formulaire
let knownSnippetIds = new Set();   // réponses affichées ici (pour fusionner avec un autre onglet)
let dirty = false;         // modifications non enregistrées
let writing = false;       // écriture en cours par cette page (ignorée par onChanged)

// Regroupement des champs du profil par thème.
const GROUPS = [
  ["Identité", ["firstName", "lastName", "fullName", "gender", "birthDate", "birthPlace", "nationality", "maritalStatus"]],
  ["Contact", ["email", "phone", "address", "city", "postalCode", "country"]],
  ["Parcours", ["profession", "organization", "educationLevel", "fieldOfStudy", "languages"]],
  ["En ligne", ["linkedin", "github", "website"]]
];
const SUGGESTION_KINDS = { custom: "Nouveau champ", profile: "Champ du profil", snippet: "Réponse réutilisable" };

// ---------- Construction des éléments ----------
function buildProfileFields() {
  const box = $("profile-fields");
  const placed = new Set();
  const makeField = (f) => {
    const wrap = document.createElement("div");
    wrap.className = "field";
    const label = document.createElement("label");
    label.htmlFor = "p-" + f.key;
    label.textContent = f.label;
    const input = document.createElement("input");
    input.className = "input";
    input.type = f.type || "text";
    input.id = "p-" + f.key;
    input.dataset.key = f.key;
    input.autocomplete = "off";
    wrap.append(label, input);
    if (f.hint) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = f.hint;
      wrap.append(hint);
    }
    placed.add(f.key);
    return wrap;
  };
  const addGroup = (title, fields) => {
    if (!fields.length) return;
    const group = document.createElement("div");
    group.className = "group";
    const t = document.createElement("span");
    t.className = "label-mono";
    t.textContent = title;
    const grid = document.createElement("div");
    grid.className = "grid";
    fields.forEach(f => grid.append(makeField(f)));
    group.append(t, grid);
    box.append(group);
  };
  for (const [title, keys] of GROUPS) addGroup(title, keys.map(k => FIELDS.find(f => f.key === k)).filter(Boolean));
  addGroup("Autres", FIELDS.filter(f => !placed.has(f.key)));   // champ ajouté plus tard sans groupe
}

function removeButton(onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "icon-btn";
  btn.title = "Supprimer";
  btn.setAttribute("aria-label", "Supprimer");
  btn.textContent = "×";
  btn.addEventListener("click", () => { onClick(); markDirty(); });
  return btn;
}

function textInput(name, placeholder, value) {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "input";
  input.dataset.name = name;
  input.placeholder = placeholder;
  input.value = value || "";
  return input;
}

function addCustomRow(item = {}) {
  const tr = document.createElement("tr");
  for (const [name, placeholder] of [["label", "Ex. Matricule"], ["keywords", "matricule, numero etudiant"], ["value", "Votre valeur"]]) {
    const td = document.createElement("td");
    td.append(textInput(name, placeholder, item[name]));
    tr.append(td);
  }
  const td = document.createElement("td");
  td.append(removeButton(() => tr.remove()));
  tr.append(td);
  document.querySelector("#custom-table tbody").append(tr);
}

function addSnippetRow(item = {}) {
  const box = document.createElement("div");
  box.className = "item snippet";
  box.dataset.id = item.id || globalThis.AF_newId();
  const head = document.createElement("div");
  head.className = "item-head";
  head.append(textInput("title", "Titre affiché dans le menu, ex. Présentation courte", item.title), removeButton(() => box.remove()));
  const text = document.createElement("textarea");
  text.className = "input";
  text.dataset.name = "text";
  text.rows = 4;
  text.placeholder = "Le texte à insérer";
  text.value = item.text || "";
  const count = document.createElement("div");
  count.className = "counter";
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
  $("set-learn").checked = state.settings.learn !== false;
  $("set-continue").checked = state.settings.continuePages === true;
  $("continue-note").hidden = true;
  // Option active mais accès retiré entre-temps (par exemple depuis chrome://extensions).
  if (state.settings.continuePages) {
    globalThis.AF_gformsPermitted().then((ok) => {
      if (ok) return;
      $("set-continue").checked = false;
      showContinueNote("L'accès à docs.google.com/forms a été retiré : l'option est désactivée. Cochez-la pour la réactiver.");
      markDirty();
    });
  }
}

function formToSettings() {
  state.settings = {
    overwrite: $("set-overwrite").checked,
    highlight: $("set-highlight").checked,
    learn: $("set-learn").checked,
    continuePages: $("set-continue").checked
  };
}

function renderCounts() {
  $("nav-snippets").textContent = state.snippets.length || "";
  $("nav-suggestions").textContent = state.suggestions.length || "";
}

// ---------- Suggestions apprises ----------
const fieldLabel = (key) => (FIELDS.find(f => f.key === key) || {}).label || key;

function renderSuggestions() {
  const list = $("suggestion-list");
  list.innerHTML = "";
  $("suggestion-empty").hidden = state.suggestions.length > 0;
  for (const s of [...state.suggestions].reverse()) {     // les plus récentes en haut
    const card = document.createElement("div");
    card.className = "item suggestion";
    card.dataset.id = s.id;

    const meta = document.createElement("div");
    meta.className = "meta";
    const chip = document.createElement("span");
    chip.className = "chip chip-rust";
    chip.textContent = s.kind === "profile" ? `${SUGGESTION_KINDS.profile} · ${fieldLabel(s.key)}` : SUGGESTION_KINDS[s.kind];
    const site = document.createElement("span");
    site.className = "site";
    const when = s.date ? new Date(s.date) : null;
    site.textContent = [s.site, when && !isNaN(when) ? when.toLocaleDateString("fr-FR") : ""].filter(Boolean).join(" · ");
    meta.append(chip, site);

    const question = document.createElement("p");
    question.className = "question";
    question.textContent = `« ${s.label} »`;

    // Champs modifiables avant validation.
    const fields = document.createElement("div");
    fields.className = "fields";
    const addField = (labelText, el, wide) => {
      const wrap = document.createElement("div");
      if (wide) wrap.className = "wide";
      const l = document.createElement("label");
      l.textContent = labelText;
      wrap.append(l, el);
      fields.append(wrap);
    };
    if (s.kind === "snippet") {
      addField("Titre dans le menu", textInput("title", "Titre", s.label.slice(0, 45)), true);
      const ta = document.createElement("textarea");
      ta.className = "input";
      ta.dataset.name = "value";
      ta.rows = 4;
      ta.value = s.value;
      addField("Texte", ta, true);
    } else {
      if (s.kind === "custom") {
        addField("Nom", textInput("label", "Nom", s.label));
        addField("Mots-clés", textInput("keywords", "mots-clés", s.keywords));
      }
      addField("Valeur", textInput("value", "Valeur", s.value), s.kind === "profile");
      // Profil destinataire.
      const sel = document.createElement("select");
      sel.className = "input";
      sel.dataset.name = "profile";
      for (const p of state.profiles) {
        const o = document.createElement("option");
        o.value = p.id;
        o.textContent = p.name;
        sel.append(o);
      }
      sel.value = state.activeProfileId;
      addField("Dans le profil", sel, s.kind === "profile");
    }

    const actions = document.createElement("div");
    actions.className = "row-actions";
    const btn = (text, cls, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-sm " + cls;
      b.textContent = text;
      b.addEventListener("click", () => fn(card, s));
      return b;
    };
    actions.append(
      btn(s.kind === "snippet" ? "Ajouter aux réponses" : "Ajouter au profil", "btn-primary", acceptSuggestion),
      btn("Ignorer", "btn-ghost", (c, sg) => dropSuggestion(sg, false)),
      btn("Ne plus proposer pour cette question", "btn-ghost", (c, sg) => dropSuggestion(sg, true))
    );
    card.append(meta, question, fields, actions);
    list.append(card);
  }
  renderCounts();
}

async function acceptSuggestion(card, s) {
  const get = (n) => { const el = card.querySelector(`[data-name="${n}"]`); return el ? el.value.trim() : ""; };
  const value = s.kind === "snippet" ? card.querySelector('[data-name="value"]').value : get("value");
  if (!value.trim()) return;
  await save();                                     // ne pas perdre le formulaire en cours
  const latest = await globalThis.AF_loadState();
  if (s.kind === "snippet") {
    latest.snippets.push({ id: globalThis.AF_newId(), title: get("title") || s.label.slice(0, 45), text: value });
  } else {
    const target = latest.profiles.find(p => p.id === get("profile")) || globalThis.AF_activeProfile(latest);
    if (s.kind === "profile") target.data[s.key] = value;
    else target.custom.push({ label: get("label") || s.label, keywords: get("keywords") || s.keywords, value });
  }
  latest.suggestions = latest.suggestions.filter(x => x.id !== s.id);
  await write(latest);
  renderAll();
  flashSaved(s.kind === "snippet" ? "Réponse ajoutée ✓" : "Ajouté au profil ✓");
}

async function dropSuggestion(s, forever) {
  const latest = await globalThis.AF_loadState();
  latest.suggestions = latest.suggestions.filter(x => x.id !== s.id);
  if (forever) latest.ignoredLabels.push(normLabel(s.label));
  // Seules les suggestions changent dans la version stockée ; le formulaire en cours
  // d'édition n'est pas enregistré par cette action (il le sera par « Enregistrer »).
  await write(latest);
  renderSuggestions();
}

// Même normalisation que le script de remplissage (minuscules, sans accents ni ponctuation).
function normLabel(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// ---------- Rendu complet ----------
function renderAll() {
  if (!state.profiles.some(p => p.id === editingId)) editingId = state.activeProfileId;
  renderProfileSelect();
  profileToForm();
  snippetsToForm();
  settingsToForm();
  renderSuggestions();
  setDirty(false);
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
// un changement de profil actif fait dans le popup, une réponse ajoutée dans un autre
// onglet ou une suggestion apprise entre-temps ne sont pas écrasés.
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
    suggestions: latest.suggestions,
    ignoredLabels: latest.ignoredLabels,
    settings: state.settings
  });
  knownSnippetIds = new Set(state.snippets.map(s => s.id));
  setDirty(false);
  renderCounts();
  // Option désactivée : on rend aussi l'accès à docs.google.com/forms.
  if (!state.settings.continuePages && await globalThis.AF_gformsPermitted()) {
    chrome.permissions.remove({ origins: [globalThis.AF_GFORMS_ORIGIN] }).catch(() => {});
  }
}

function setDirty(value) {
  dirty = value;
  document.querySelector(".savebar").classList.toggle("dirty", value);
  $("dirty-state").textContent = value ? "Modifications non enregistrées" : "Tout est enregistré";
}
const markDirty = () => setDirty(true);

function flashSaved(text = "Enregistré ✓") {
  $("saved").textContent = text;
  $("saved").hidden = false;
  setTimeout(() => { $("saved").hidden = true; }, 2200);
}

// ---------- Profils ----------
// Choisir un profil ici l'affiche et en fait aussi le profil actif.
$("profile-select").addEventListener("change", async (e) => {
  await save();                              // garde les modifications du profil quitté
  editingId = e.target.value;
  await write({ ...state, activeProfileId: editingId });
  renderProfileSelect();
  profileToForm();
  renderSuggestions();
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
  renderSuggestions();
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
  renderSuggestions();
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

$("add-custom").addEventListener("click", () => {
  addCustomRow();
  const rows = document.querySelectorAll("#custom-table tbody tr");
  rows[rows.length - 1].querySelector("input").focus();
});
$("add-snippet").addEventListener("click", () => {
  addSnippetRow();
  const last = $("snippets").lastElementChild;
  if (last) last.querySelector("input").focus();
});

// Ctrl+S / Cmd+S : enregistrer.
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    $("profile-form").requestSubmit();
  }
});

// ---------- Export / import ----------
$("export").addEventListener("click", async () => {
  await save();
  const blob = new Blob([JSON.stringify({ format: "autoremplir", version: 3, ...state }, null, 2)], { type: "application/json" });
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

// ---------- Modifications non enregistrées ----------
// Les réglages sont rattachés au formulaire par l'attribut form="" : leurs événements
// ne remontent pas jusqu'au <form>, d'où l'écoute directe.
$("profile-form").addEventListener("input", markDirty);
["set-learn", "set-highlight", "set-overwrite"].forEach(id => $(id).addEventListener("change", markDirty));

// Pages suivantes des Google Forms : Chrome demande l'accès au moment où vous cochez.
// (La demande doit partir directement du clic, sans attente avant.)
function showContinueNote(text) {
  $("continue-note").textContent = text;
  $("continue-note").hidden = !text;
}
$("set-continue").addEventListener("change", (e) => {
  markDirty();
  showContinueNote("");
  if (!e.target.checked) return;
  chrome.permissions.request({ origins: [globalThis.AF_GFORMS_ORIGIN] }).then((granted) => {
    if (granted) {
      showContinueNote("Accès accordé. Cliquez sur Enregistrer pour activer l'option.");
    } else {
      e.target.checked = false;
      showContinueNote("Accès refusé : l'option reste désactivée.");
    }
  }).catch((err) => {
    e.target.checked = false;
    showContinueNote("Chrome n'a pas pu demander l'accès : l'option reste désactivée.");
    console.warn(err);
  });
});

window.addEventListener("beforeunload", (e) => {
  if (dirty) { e.preventDefault(); e.returnValue = ""; }
});

// ---------- Modifications faites ailleurs (popup, autre onglet, page web) ----------
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || writing) return;
  const latest = await globalThis.AF_loadState();
  const keys = Object.keys(changes);
  // Une suggestion apprise ou un changement de profil actif : on met à jour sans toucher au formulaire.
  if (keys.every(k => ["suggestions", "ignoredLabels", "activeProfileId"].includes(k))) {
    state.suggestions = latest.suggestions;
    state.ignoredLabels = latest.ignoredLabels;
    state.activeProfileId = latest.activeProfileId;
    renderSuggestions();
    return;
  }
  if (!dirty) {                              // rien à perdre : on affiche la nouvelle version
    state = latest;
    renderAll();
    return;
  }
  $("stale").hidden = false;
});

$("reload").addEventListener("click", async () => {
  state = await globalThis.AF_loadState();
  renderAll();
});

// ---------- Navigation : section visible surlignée ----------
function watchSections() {
  const links = Array.from(document.querySelectorAll(".side nav a"));
  const byId = new Map(links.map(a => [a.getAttribute("href").slice(1), a]));
  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      links.forEach(a => a.classList.remove("active"));
      const a = byId.get(e.target.id);
      if (a) a.classList.add("active");
    }
  }, { rootMargin: "-20% 0px -70% 0px" });
  byId.forEach((a, id) => { const s = document.getElementById(id); if (s) observer.observe(s); });
}

// ---------- Démarrage ----------
(async () => {
  $("version").textContent = "v" + chrome.runtime.getManifest().version;
  buildProfileFields();
  state = await globalThis.AF_loadState({ migrate: true });
  editingId = state.activeProfileId;
  renderAll();
  watchSections();
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
})();
