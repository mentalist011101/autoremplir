// Service worker : raccourci clavier et menu du clic droit.
// Le raccourci et le menu donnent la permission « activeTab » sur l'onglet, comme un clic
// sur l'icône : l'extension n'accède à une page que lorsque vous le demandez.

importScripts("shared/storage.js");

const FILL_FILES = ["shared/fields.js", "shared/storage.js", "content/filler.js"];

// Remplit la page et ses cadres (iframes) accessibles ; résultats additionnés.
async function fillTab(tabId) {
  return globalThis.AF_fillTab(tabId, FILL_FILES);
}

// Insère une réponse longue dans le champ où l'on a fait le clic droit.
async function insertSnippet(tab, frameId, snippetId) {
  const state = await globalThis.AF_loadState();
  const snippet = state.snippets.find(s => s.id === snippetId);
  const target = { tabId: tab.id, frameIds: [frameId || 0] };
  await chrome.scripting.executeScript({ target, files: ["shared/insert.js"] });
  if (!snippet) {
    const reason = "cette réponse n'existe plus (supprimée entre-temps).";
    await chrome.scripting.executeScript({ target, func: (m) => globalThis.AF_toast(m, "error"), args: [reason] });
    return { ok: false, reason };
  }
  const [res] = await chrome.scripting.executeScript({
    target,
    func: (text) => globalThis.AF_insertText(text),
    args: [snippet.text]
  });
  return res && res.result;
}

// ---------- Menu du clic droit ----------
const MENU_ROOT = "af-root";
const MENU_FILL = "af-fill";
const MENU_SNIPPETS = "af-snippets";
const MENU_ADD = "af-add-snippet";
const SNIPPET_PREFIX = "af-snip:";

const shorten = (t, n = 45) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
const createMenu = (props) => new Promise((resolve) => {
  chrome.contextMenus.create(props, () => { void chrome.runtime.lastError; resolve(); });
});

async function rebuildMenus() {
  await chrome.contextMenus.removeAll();
  const state = await globalThis.AF_loadState();
  await createMenu({ id: MENU_ROOT, title: "AutoRemplir", contexts: ["page", "editable"] });
  await createMenu({ id: MENU_FILL, parentId: MENU_ROOT, title: "Remplir cette page", contexts: ["page", "editable"] });
  if (state.snippets.length) {
    await createMenu({ id: MENU_SNIPPETS, parentId: MENU_ROOT, title: "Insérer une réponse", contexts: ["editable"] });
    for (const s of state.snippets) {
      await createMenu({ id: SNIPPET_PREFIX + s.id, parentId: MENU_SNIPPETS, title: shorten(s.title), contexts: ["editable"] });
    }
  } else {
    await createMenu({ id: MENU_ADD, parentId: MENU_ROOT, title: "Ajouter des réponses réutilisables…", contexts: ["editable"] });
  }
}

// Reconstructions en série : deux reconstructions simultanées créeraient des doublons.
let menuQueue = Promise.resolve();
function scheduleMenuRebuild() {
  menuQueue = menuQueue.then(rebuildMenus).catch((e) => console.warn("AutoRemplir : menu", e));
  return menuQueue;
}

async function handleMenuClick(info, tab) {
  try {
    if (info.menuItemId === MENU_FILL) return await fillTab(tab.id);
    if (info.menuItemId === MENU_ADD) return chrome.runtime.openOptionsPage();
    if (String(info.menuItemId).startsWith(SNIPPET_PREFIX)) {
      const res = await insertSnippet(tab, info.frameId, String(info.menuItemId).slice(SNIPPET_PREFIX.length));
      if (res && !res.ok) console.warn("AutoRemplir :", res.reason);
      return res;
    }
  } catch (err) {
    // Pages internes de Chrome, Chrome Web Store, PDF, cadre d'un autre site : injection interdite.
    console.warn("AutoRemplir : action impossible sur cette page.", err);
    return { ok: false, reason: String(err && err.message || err) };
  }
}
// Exposé pour les tests automatiques (appel direct depuis le service worker).
globalThis.AF_handleMenuClick = handleMenuClick;
globalThis.AF_rebuildMenus = scheduleMenuRebuild;

chrome.contextMenus.onClicked.addListener((info, tab) => { handleMenuClick(info, tab); });

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "fill-form" || !tab || !tab.id) return;
  try {
    await fillTab(tab.id);
  } catch (err) {
    console.warn("AutoRemplir : impossible de remplir cette page.", err);
  }
});

// ---------- Pastille : nombre de suggestions à valider ----------
async function updateBadge() {
  const state = await globalThis.AF_loadState();
  const n = state.suggestions.length;
  await chrome.action.setBadgeBackgroundColor({ color: "#b4400f" });
  if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: "#fffdf8" });
  await chrome.action.setBadgeText({ text: n ? String(Math.min(n, 99)) : "" });
  await chrome.action.setTitle({ title: n ? `AutoRemplir : ${n} suggestion(s) à valider` : "AutoRemplir" });
}
globalThis.AF_updateBadge = updateBadge;

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.snippets) scheduleMenuRebuild();
  if (changes.suggestions) updateBadge().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => { scheduleMenuRebuild(); updateBadge().catch(() => {}); });

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await globalThis.AF_loadState({ migrate: true });   // v0.1 -> profils multiples
  await scheduleMenuRebuild();
  await updateBadge().catch(() => {});
  if (reason === "install") chrome.runtime.openOptionsPage();
});
