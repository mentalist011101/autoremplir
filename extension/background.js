// Raccourci clavier (Alt+Shift+F par défaut) : remplit l'onglet actif.
// Le raccourci donne la permission « activeTab » sur cet onglet, comme un clic.

const FILES = ["shared/fields.js", "content/filler.js"];

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "fill-form" || !tab || !tab.id) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES });
  } catch (err) {
    // Pages internes de Chrome, Chrome Web Store, PDF... : injection interdite.
    console.warn("AutoRemplir : impossible de remplir cette page.", err);
  }
});

// Premier lancement : ouvrir la page du profil.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.runtime.openOptionsPage();
});
