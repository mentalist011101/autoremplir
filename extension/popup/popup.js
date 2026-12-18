const FILES = ["shared/fields.js", "content/filler.js"];
const $ = (id) => document.getElementById(id);

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function showProfileStatus() {
  const { profile = {} } = await chrome.storage.local.get("profile");
  const count = Object.values(profile).filter(v => v && String(v).trim()).length;
  $("profile-status").textContent = count
    ? `${count} information(s) enregistrée(s) dans votre profil.`
    : "Votre profil est vide : remplissez-le d'abord.";
  if (!count) $("fill").disabled = true;
}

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
  const lines = [];
  lines.push(`<span class="ok">${res.filled.length} champ(s) rempli(s)</span> sur ${res.total} détecté(s).`);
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
    const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES });
    render(results && results[0] && results[0].result);
  } catch (err) {
    const box = $("result");
    box.hidden = false;
    box.className = "error";
    box.textContent = "Impossible de remplir cette page (page interne de Chrome, Web Store, PDF…).";
    console.warn(err);
  } finally {
    $("fill").disabled = false;
  }
});

$("open-options").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

showProfileStatus();
showShortcut();
