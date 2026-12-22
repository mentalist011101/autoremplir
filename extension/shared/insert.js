// Insère un texte dans le champ qui a le focus (celui sur lequel on a fait un clic droit),
// à la position du curseur, en remplaçant la sélection éventuelle.
// Utilisé par le menu contextuel « Insérer une réponse ».
// Pas de const/let au niveau global : ce fichier peut être réinjecté.

// Petit bandeau dans la page (succès partiel ou échec), qui disparaît seul.
globalThis.AF_toast = function (message, kind) {
  try {
    document.getElementById("autoremplir-toast")?.remove();
    const host = document.createElement("div");
    host.id = "autoremplir-toast";
    host.style.cssText = "position:fixed;z-index:2147483647;right:16px;bottom:16px;";
    const shadow = host.attachShadow({ mode: "open" });
    const box = document.createElement("div");
    box.style.cssText = "font:14px/1.4 system-ui,sans-serif;color:#f9fafb;padding:12px 14px;border-radius:10px;"
      + "box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:340px;background:" + (kind === "error" ? "#7f1d1d" : "#111827");
    const title = document.createElement("b");
    title.style.color = kind === "error" ? "#fecaca" : "#86efac";
    title.textContent = "AutoRemplir";
    box.append(title, document.createTextNode(" : " + message));   // textContent : pas d'injection HTML
    shadow.append(box);
    document.documentElement.appendChild(host);
    setTimeout(() => host.remove(), 6000);
  } catch (_) { /* page qui refuse l'ajout d'éléments */ }
};

globalThis.AF_insertText = function (text) {
  const fail = (reason) => { globalThis.AF_toast(reason, "error"); return { ok: false, reason }; };

  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  if (!el || el === document.body) return fail("cliquez d'abord dans le champ où insérer la réponse.");

  // Éditeurs riches (contenteditable) : insertion native, qui garde l'annulation (Ctrl+Z).
  if (el.isContentEditable) {
    el.focus();
    const ok = document.execCommand("insertText", false, text);
    return ok ? { ok: true } : fail("l'éditeur de cette page a refusé l'insertion.");
  }

  const TYPES = ["", "text", "search", "email", "url", "tel"];
  const isTextField = el.tagName === "TEXTAREA"
    || (el.tagName === "INPUT" && TYPES.includes((el.getAttribute("type") || "").toLowerCase()));
  if (!isTextField) return fail("ce champ n'accepte pas de texte libre.");
  if (el.disabled || el.readOnly) return fail("ce champ n'est pas modifiable.");

  // selectionStart vaut null pour type=email : on ajoute alors à la fin.
  const len = el.value.length;
  const start = typeof el.selectionStart === "number" ? el.selectionStart : len;
  const end = typeof el.selectionEnd === "number" ? el.selectionEnd : len;

  // Limite de caractères du champ : on coupe, et on prévient.
  let insert = text;
  let warning = "";
  if (el.maxLength > 0) {
    const room = el.maxLength - (len - (end - start));
    if (insert.length > room) {
      insert = insert.slice(0, Math.max(0, room));
      warning = `le champ est limité à ${el.maxLength} caractères : la réponse a été coupée (${insert.length} sur ${text.length} insérés). Relisez la fin.`;
    }
  }

  const next = el.value.slice(0, start) + insert + el.value.slice(end);
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, next);   // compatible React/Vue
  try { el.setSelectionRange(start + insert.length, start + insert.length); } catch (_) { /* type=email */ }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));

  if (warning) {
    globalThis.AF_toast(warning, "error");
    return { ok: true, warning };
  }
  return { ok: true };
};
