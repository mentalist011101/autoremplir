// Insère un texte dans le champ qui a le focus (celui sur lequel on a fait un clic droit),
// à la position du curseur, en remplaçant la sélection éventuelle.
// Utilisé par le menu contextuel « Insérer une réponse ».
// Pas de const/let au niveau global : ce fichier peut être réinjecté.

globalThis.AF_insertText = function (text) {
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  if (!el || el === document.body) return { ok: false, reason: "Aucun champ sélectionné." };

  // Éditeurs riches (contenteditable) : insertion native, qui garde l'annulation (Ctrl+Z).
  if (el.isContentEditable) {
    el.focus();
    const ok = document.execCommand("insertText", false, text);
    return ok ? { ok: true } : { ok: false, reason: "L'éditeur a refusé l'insertion." };
  }

  const TYPES = ["", "text", "search", "email", "url", "tel"];
  const isTextField = el.tagName === "TEXTAREA"
    || (el.tagName === "INPUT" && TYPES.includes((el.getAttribute("type") || "").toLowerCase()));
  if (!isTextField) return { ok: false, reason: "Ce n'est pas un champ de texte." };
  if (el.disabled || el.readOnly) return { ok: false, reason: "Ce champ n'est pas modifiable." };

  // selectionStart vaut null pour type=email : on ajoute alors à la fin.
  const len = el.value.length;
  const start = typeof el.selectionStart === "number" ? el.selectionStart : len;
  const end = typeof el.selectionEnd === "number" ? el.selectionEnd : len;
  const next = el.value.slice(0, start) + text + el.value.slice(end);

  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, next);   // compatible React/Vue
  try { el.setSelectionRange(start + text.length, start + text.length); } catch (_) { /* type=email */ }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));

  const maxLength = el.maxLength > 0 ? el.maxLength : 0;
  if (maxLength && next.length > maxLength) {
    return { ok: true, warning: `Le champ accepte ${maxLength} caractères ; le texte en fait ${next.length}.` };
  }
  return { ok: true };
};
