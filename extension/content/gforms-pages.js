// Enregistré seulement si vous activez « Continuer sur les pages suivantes des Google Forms »
// (et accordez l'accès à docs.google.com/forms). Tourne sur les pages Google Forms.
//
// Ce script ne lit pas votre profil et ne remplit rien lui-même : il signale au service
// worker qu'une page (ou une nouvelle section) de formulaire est affichée. Le service worker
// ne remplit que si vous avez déjà rempli ce même formulaire dans cet onglet.

if (!globalThis.__AF_gformWatcher) {
  globalThis.__AF_gformWatcher = globalThis.AF_watchGformPages(location.href, (formKey) => {
    chrome.runtime.sendMessage({ type: "af-gform-page", formKey }).catch(() => {});
  });
}
