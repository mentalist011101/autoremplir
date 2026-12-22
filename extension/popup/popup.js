const FILES = ["shared/fields.js", "shared/storage.js", "content/filler.js"];
const $ = (id) => document.getElementById(id);

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

let profileFilled = false;

async function showProfileStatus() {
  const state = await globalThis.AF_loadState({ migrate: true });
  const active = globalThis.AF_activeProfile(state);

  // Plusieurs profils : liste déroulante ; un seul : son nom.
  const select = $("profile-select");
  select.hidden = state.profiles.length < 2;
  $("profile-name").hidden = state.profiles.length >= 2;
  $("profile-name").textContent = active.name;
  select.innerHTML = "";
  for (const p of state.profiles) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    select.append(opt);
  }
  select.value = active.id;

  // Jauge : part des champs du profil renseignés.
  const totalFields = globalThis.AF_PROFILE_FIELDS.length;
  const count = globalThis.AF_PROFILE_FIELDS.filter(f => String(active.data[f.key] || "").trim()).length;
  const customs = active.custom.filter(c => c.keywords && c.value).length;
  $("profile-count").textContent = `${count} / ${totalFields}`;
  $("meter-fill").style.width = `${Math.round((count / totalFields) * 100)}%`;
  profileFilled = count > 0 || customs > 0;
  $("profile-status").textContent = profileFilled
    ? `${plural(count, "information", "informations")}${customs ? `, ${plural(customs, "champ personnalisé", "champs personnalisés")}` : ""}.`
    : "Profil vide : complétez-le d'abord.";
  $("fill").disabled = !profileFilled;

  // Suggestions apprises en attente.
  const n = state.suggestions.length;
  $("suggestions-link").hidden = n === 0;
  $("suggestions-text").textContent = `${plural(n, "suggestion apprise", "suggestions apprises")} à valider`;
}

$("profile-select").addEventListener("change", async (e) => {
  await chrome.storage.local.set({ activeProfileId: e.target.value });
  $("result").hidden = true;
  await showProfileStatus();
});

async function showShortcut() {
  const cmds = await chrome.commands.getAll();
  const cmd = cmds.find(c => c.name === "fill-form");
  $("shortcut").textContent = cmd && cmd.shortcut ? cmd.shortcut : "—";
}

function render(res) {
  const box = $("result");
  box.hidden = false;
  box.className = "ticket";
  if (!res) {
    box.className = "ticket error";
    box.innerHTML = `<p class="label-mono">Rien à remplir</p><p class="notes">La page n'a pas de formulaire accessible.</p>`;
    return;
  }
  if (res.busy && !res.total) {
    box.innerHTML = `<p class="label-mono">Patience</p><p class="notes">Un remplissage est déjà en cours sur cette page.</p>`;
    return;
  }
  const lines = [];
  lines.push(`<div class="head"><span class="label-mono">Rempli${res.profileName ? ` · ${escapeHtml(res.profileName)}` : ""}</span>`
    + `<span><span class="big">${res.filled.length}</span><span class="muted small"> / ${res.total}</span></span></div>`);
  if (res.filled.length) lines.push("<ul>" + res.filled.map(f => `<li>${escapeHtml(f)}</li>`).join("") + "</ul>");
  const notes = [];
  if (res.skippedThirdParty) notes.push(`${plural(res.skippedThirdParty, "champ", "champs")} sur un tiers (parent, tuteur…) laissé(s) vide(s).`);
  if (res.skippedNotEmpty) notes.push(`${plural(res.skippedNotEmpty, "champ déjà rempli", "champs déjà remplis")}, non modifié(s).`);
  if (res.noOption) notes.push(`${plural(res.noOption, "question à choix", "questions à choix")} sans option correspondante.`);
  if (res.missingValue) notes.push(`${plural(res.missingValue, "champ reconnu", "champs reconnus")} mais absent(s) du profil.`);
  if (res.unknown) notes.push(`${plural(res.unknown, "champ non reconnu", "champs non reconnus")}.`);
  if (notes.length) lines.push(`<div class="notes">${notes.map(n => `<p>${n}</p>`).join("")}</div>`);
  lines.push(`<p class="check">Relisez avant d'envoyer.</p>`);
  box.innerHTML = lines.join("");
}

$("fill").addEventListener("click", async () => {
  $("fill").disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    render(await globalThis.AF_fillTab(tab.id, FILES));
  } catch (err) {
    const box = $("result");
    box.hidden = false;
    box.className = "ticket error";
    box.innerHTML = `<p class="label-mono">Page inaccessible</p><p class="notes">Chrome n'autorise pas les extensions sur cette page (pages internes, Web Store, PDF…).</p>`;
    console.warn(err);
  } finally {
    $("fill").disabled = !profileFilled;
  }
});

const openOptions = (hash) => chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html" + (hash || "")) });
$("open-options").addEventListener("click", (e) => { e.preventDefault(); openOptions(""); });
$("suggestions-link").addEventListener("click", (e) => { e.preventDefault(); openOptions("#suggestions"); });

$("version").textContent = "v" + chrome.runtime.getManifest().version;
showProfileStatus();
showShortcut();
