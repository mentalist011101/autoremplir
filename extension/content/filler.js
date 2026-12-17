// Injecté à la demande dans l'onglet actif (clic sur « Remplir » ou raccourci).
// Ne soumet jamais le formulaire : il remplit, surligne et vous laisse vérifier.
// La valeur de la dernière expression (la promesse) est renvoyée au popup.

(async () => {
  const RULES = globalThis.AF_RULES || [];
  const THIRD_PARTY = globalThis.AF_THIRD_PARTY || [];
  const AUTOCOMPLETE = globalThis.AF_AUTOCOMPLETE || {};
  const LABELS = Object.fromEntries((globalThis.AF_PROFILE_FIELDS || []).map(f => [f.key, f.label]));
  LABELS.birthDatePlace = "Date et lieu de naissance";

  const stored = await chrome.storage.local.get(["profile", "custom", "settings"]);
  const profile = stored.profile || {};
  const custom = stored.custom || [];
  const settings = Object.assign({ overwrite: false, highlight: true }, stored.settings || {});

  // ---------- Texte ----------
  const norm = (s) => (s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const has = (text, kw) => (" " + text + " ").includes(" " + norm(kw) + " ");
  const hasAny = (text, list) => (list || []).some(kw => has(text, kw));

  // ---------- Valeurs du profil ----------
  const pad = (n) => String(n).padStart(2, "0");
  function formatDate(iso, forDateInput) {
    if (!iso) return "";
    if (forDateInput) return iso;               // <input type="date"> attend AAAA-MM-JJ
    const [y, m, d] = iso.split("-");
    return y && m && d ? `${pad(d)}/${pad(m)}/${y}` : iso;
  }
  function valueFor(key, el) {
    const isDateInput = el && el.type === "date";
    switch (key) {
      case "fullName":
        return profile.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(" ");
      case "birthDate":
        return formatDate(profile.birthDate, isDateInput);
      case "birthDatePlace": {
        if (isDateInput) return formatDate(profile.birthDate, true);
        const d = formatDate(profile.birthDate, false);
        return d && profile.birthPlace ? `${d} à ${profile.birthPlace}` : (d || profile.birthPlace || "");
      }
      default:
        return profile[key] || "";
    }
  }

  // ---------- Champs à traiter ----------
  const TEXT_TYPES = new Set(["", "text", "email", "tel", "url", "search", "date"]);
  function isVisible(el) {
    if (el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  }
  function isFillable(el) {
    if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return isVisible(el);
    if (el.tagName === "INPUT") return TEXT_TYPES.has((el.getAttribute("type") || "").toLowerCase()) && isVisible(el);
    return false;
  }

  // Texte qui décrit le champ : labels, aria, placeholder, titre de question Google Forms...
  function describe(el) {
    const parts = [];
    parts.push(el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.getAttribute("title"));
    if (el.id) {
      document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach(l => parts.push(l.textContent));
    }
    const wrapLabel = el.closest("label");
    if (wrapLabel) parts.push(wrapLabel.textContent);
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      labelledBy.split(/\s+/).forEach(id => {
        const n = document.getElementById(id);
        if (n) parts.push(n.textContent);
      });
    }
    // Google Forms : chaque question est un [role=listitem] avec un [role=heading].
    const question = el.closest('[role="listitem"]');
    if (question) {
      const heading = question.querySelector('[role="heading"]');
      if (heading) parts.push(heading.textContent);
    }
    let primary = norm(parts.filter(Boolean).join(" "));

    // Repli : texte du plus petit conteneur qui ne contient que ce champ.
    if (!primary) {
      let node = el.parentElement;
      for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
        if (node.querySelectorAll("input, textarea, select").length > 1) break;
        const t = norm(node.textContent).slice(0, 200);
        if (t) { primary = t; break; }
      }
    }
    // Attributs techniques : on découpe le camelCase (firstName -> first name).
    // Pas sur les libellés, sinon « WhatsApp » deviendrait « whats app ».
    const splitCamel = (s) => (s || "").replace(/([a-z])([A-Z])/g, "$1 $2");
    const secondary = norm([el.getAttribute("name"), el.id].filter(Boolean).map(splitCamel).join(" "));
    return { primary, secondary };
  }

  function matchRules(text) {
    if (!text) return null;
    // 1. Champs personnalisés en premier (pas de filtre « tiers » : vous décidez).
    for (const c of custom) {
      const kws = (c.keywords || "").split(",").map(s => s.trim()).filter(Boolean);
      if (c.value && kws.length && hasAny(text, kws)) return { key: "custom", value: c.value, label: c.label || kws[0] };
    }
    // 2. Champ concernant une autre personne : on ne touche pas.
    if (hasAny(text, THIRD_PARTY)) return { key: "thirdParty" };
    // 3. Règles du profil.
    for (const rule of RULES) {
      if (rule.exclude && hasAny(text, rule.exclude)) continue;
      const anyOk = rule.any ? hasAny(text, rule.any) : false;
      const allOk = rule.all ? rule.all.every(group => hasAny(text, group)) : false;
      if (anyOk || allOk) return { key: rule.key };
    }
    return null;
  }

  function classify(el) {
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/).pop();
    const { primary, secondary } = describe(el);
    let m = matchRules(primary);
    if (!m && AUTOCOMPLETE[ac]) m = { key: AUTOCOMPLETE[ac] };
    if (!m) m = matchRules(secondary);
    if (!m && el.type === "email") m = { key: "email" };
    if (!m && el.type === "tel") m = { key: "phone" };
    return m;
  }

  // ---------- Écriture ----------
  function setNativeValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus({ preventScroll: true });
    setter.call(el, value);   // contourne le suivi de valeur de React/Vue
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
  }
  function setSelect(el, value) {
    const target = norm(value);
    const opts = Array.from(el.options);
    const opt = opts.find(o => norm(o.textContent) === target || norm(o.value) === target)
      || opts.find(o => target && norm(o.textContent).startsWith(target));
    if (!opt) return false;
    el.value = opt.value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  // ---------- Passage sur la page ----------
  const filled = [];
  let skippedThirdParty = 0, skippedNotEmpty = 0, unknown = 0, missingValue = 0;

  const fields = Array.from(document.querySelectorAll("input, textarea, select")).filter(isFillable);
  for (const el of fields) {
    const m = classify(el);
    if (!m) { unknown++; continue; }
    if (m.key === "thirdParty") { skippedThirdParty++; continue; }
    const value = m.key === "custom" ? m.value : valueFor(m.key, el);
    if (!value) { missingValue++; continue; }
    if (el.value && !settings.overwrite) { skippedNotEmpty++; continue; }

    const ok = el.tagName === "SELECT" ? setSelect(el, value) : (setNativeValue(el, value), true);
    if (!ok) { unknown++; continue; }
    if (settings.highlight) {
      el.style.outline = "2px solid #16a34a";
      el.style.outlineOffset = "1px";
    }
    filled.push(m.key === "custom" ? m.label : (LABELS[m.key] || m.key));
  }

  // ---------- Bandeau de confirmation ----------
  try {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;z-index:2147483647;right:16px;bottom:16px;";
    const shadow = host.attachShadow({ mode: "open" });
    const extra = [];
    if (skippedThirdParty) extra.push(`${skippedThirdParty} concernant un tiers (parent, tuteur…) laissé(s) vide(s)`);
    if (skippedNotEmpty) extra.push(`${skippedNotEmpty} déjà rempli(s), non modifié(s)`);
    shadow.innerHTML = `
      <style>
        .t{font:14px/1.4 system-ui,sans-serif;background:#111827;color:#f9fafb;padding:12px 14px;
           border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:320px}
        .t b{color:#86efac} .s{color:#d1d5db;font-size:12px;margin-top:4px}
      </style>
      <div class="t"><b>AutoRemplir</b> : ${filled.length} champ(s) rempli(s).
        <div class="s">${extra.join("<br>")}${extra.length ? "<br>" : ""}Vérifiez avant d'envoyer.</div>
      </div>`;
    document.documentElement.appendChild(host);
    setTimeout(() => host.remove(), 5000);
  } catch (_) { /* page qui refuse l'ajout d'éléments : le popup affiche le résumé */ }

  return { filled, skippedThirdParty, skippedNotEmpty, unknown, missingValue, total: fields.length };
})();
