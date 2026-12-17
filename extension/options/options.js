const FIELDS = globalThis.AF_PROFILE_FIELDS;
const $ = (id) => document.getElementById(id);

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
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "remove";
  btn.title = "Supprimer";
  btn.textContent = "×";
  btn.addEventListener("click", () => tr.remove());
  td.append(btn);
  tr.append(td);
  document.querySelector("#custom-table tbody").append(tr);
}

function fillForm({ profile = {}, custom = [], settings = {} }) {
  document.querySelectorAll("#profile-fields input").forEach(i => { i.value = profile[i.dataset.key] || ""; });
  document.querySelector("#custom-table tbody").innerHTML = "";
  custom.forEach(addCustomRow);
  if (!custom.length) addCustomRow();
  $("set-overwrite").checked = !!settings.overwrite;
  $("set-highlight").checked = settings.highlight !== false;
}

function readForm() {
  const profile = {};
  document.querySelectorAll("#profile-fields input").forEach(i => {
    const v = i.value.trim();
    if (v) profile[i.dataset.key] = v;
  });
  const custom = [];
  document.querySelectorAll("#custom-table tbody tr").forEach(tr => {
    const get = (n) => tr.querySelector(`[data-name="${n}"]`).value.trim();
    const item = { label: get("label"), keywords: get("keywords"), value: get("value") };
    if (item.keywords && item.value) custom.push(item);
  });
  const settings = { overwrite: $("set-overwrite").checked, highlight: $("set-highlight").checked };
  return { profile, custom, settings };
}

async function load() {
  fillForm(await chrome.storage.local.get(["profile", "custom", "settings"]));
}

$("profile-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await chrome.storage.local.set(readForm());
  $("saved").hidden = false;
  setTimeout(() => { $("saved").hidden = true; }, 2000);
});

$("add-custom").addEventListener("click", () => addCustomRow());

$("export").addEventListener("click", async () => {
  const data = await chrome.storage.local.get(["profile", "custom", "settings"]);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "autoremplir-profil.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$("import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const clean = {
      profile: typeof data.profile === "object" && data.profile ? data.profile : {},
      custom: Array.isArray(data.custom) ? data.custom : [],
      settings: typeof data.settings === "object" && data.settings ? data.settings : {}
    };
    await chrome.storage.local.set(clean);
    fillForm(clean);
    $("import-msg").textContent = "Profil importé ✓";
  } catch (err) {
    $("import-msg").textContent = "Fichier invalide : ce n'est pas un export AutoRemplir.";
  }
  e.target.value = "";
});

buildProfileFields();
load();
