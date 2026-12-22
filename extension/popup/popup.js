const FILES = ["shared/fields.js", "shared/storage.js", "content/filler.js"];
const $ = (id) => document.getElementById(id);

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let profileFilled = false;

async function showProfileStatus() {
  const state = await globalThis.AF_loadState({ migrate: true });
  const active = globalThis.AF_activeProfile(state);

  // Sélecteur de profil : affiché seulement s'il y en a plusieurs.
  const row = $("profile-row");
  const select = $("profile-select");
  row.hidden = state.profiles.length < 2;
  select.innerHTML = "";
  for (const p of state.profiles) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    select.append(opt);
  }
  select.value = active.id;

  const count = Object.values(active.data).filter(v => v && String(v).trim()).length;
  profileFilled = count > 0 || active.custom.some(c => c.keywords && c.value);
  $("profile-status").textContent = count
    ? `${count} information(s) dans le profil « ${active.name} ».`
    : `Le profil « ${active.name} » est vide : remplissez-le d'abord.`;
  $("fill").disabled = !profileFilled;
}

$("profile-select").addEventListener("change", async (e) => {
  await chrome.storage.local.set({ activeProfileId: e.target.value });
  $("result").hidden = true;
  await showProfileStatus();
});

async function showShortcut() {
  const cmds = await chrome.commands.getAll();
  const cmd = cmds.find(c => c.name === "fill-form");
  $("shortcut").textContent = cmd && cmd.shortcut ? cmd.shortcut : "non défini";
}

function render(res) {
  const box = $("result");
  box.hidden = false;
  box.className = "";
  if (!res) {
    box.className = "error";
    box.textContent = "Aucun résultat : la page n'a peut-être pas de formulaire accessible.";
    return;
  }
  if (res.busy && !res.total) {
    box.textContent = "Un remplissage est déjà en cours sur cette page.";
    return;
  }
  const lines = [];
  lines.push(`<span class="ok">${res.filled.length} champ(s) rempli(s)</span> sur ${res.total} détecté(s)`
    + (res.profileName ? ` avec le profil « ${escapeHtml(res.profileName)} ».` : "."));
  if (res.filled.length) lines.push("<ul>" + res.filled.map(f => `<li>${escapeHtml(f)}</li>`).join("") + "</ul>");
  const notes = [];
  if (res.skippedThirdParty) notes.push(`${res.skippedThirdParty} champ(s) sur un tiers (parent, tuteur…) laissé(s) vide(s).`);
  if (res.skippedNotEmpty) notes.push(`${res.skippedNotEmpty} champ(s) déjà rempli(s), non modifié(s).`);
  if (res.noOption) notes.push(`${res.noOption} question(s) à choix sans option correspondant à votre profil.`);
  if (res.missingValue) notes.push(`${res.missingValue} champ(s) reconnu(s) mais absent(s) de votre profil.`);
  if (res.unknown) notes.push(`${res.unknown} champ(s) non reconnu(s).`);
  if (notes.length) lines.push(`<p class="small">${notes.join("<br>")}</p>`);
  lines.push(`<p class="small">Vérifiez avant d'envoyer.</p>`);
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
    box.className = "error";
    box.textContent = "Impossible de remplir cette page (page interne de Chrome, Web Store, PDF…).";
    console.warn(err);
  } finally {
    $("fill").disabled = !profileFilled;
  }
});

$("open-options").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

showProfileStatus();
showShortcut();
