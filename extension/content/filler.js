// Injecté à la demande dans l'onglet actif (clic sur « Remplir » ou raccourci).
// Ne soumet jamais le formulaire : il remplit, surligne et vous laisse vérifier.
// La valeur de la dernière expression (la promesse) est renvoyée au popup.
//
// Deux passages :
//   1. champs texte (input, textarea, select natif) ;
//   2. questions à choix : boutons radio, cases à cocher, listes déroulantes,
//      en HTML natif et dans Google Forms (rôles ARIA radio / checkbox / listbox).

(async () => {
  const RULES = globalThis.AF_RULES || [];
  const THIRD_PARTY = globalThis.AF_THIRD_PARTY || [];
  const AUTOCOMPLETE = globalThis.AF_AUTOCOMPLETE || {};
  const SYNONYMS = globalThis.AF_SYNONYMS || [];
  const NEVER_PICK = globalThis.AF_NEVER_PICK || [];
  const LIST_KEYS = new Set(globalThis.AF_LIST_KEYS || []);
  const LABELS = Object.fromEntries((globalThis.AF_PROFILE_FIELDS || []).map(f => [f.key, f.label]));
  LABELS.birthDatePlace = "Date et lieu de naissance";
  LABELS.age = "Âge";

  // Profil actif (shared/storage.js lit aussi l'ancien format v0.1).
  const state = globalThis.AF_normalizeState(await chrome.storage.local.get(globalThis.AF_KEYS));
  const active = globalThis.AF_activeProfile(state);
  const profile = active.data;
  const custom = active.custom;
  const settings = state.settings;

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  // ---------- Texte ----------
  const norm = (s) => (s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const has = (text, kw) => (" " + text + " ").includes(" " + norm(kw) + " ");
  const hasAny = (text, list) => (list || []).some(kw => has(text, kw));
  const splitCamel = (s) => (s || "").replace(/([a-z])([A-Z])/g, "$1 $2");

  // ---------- Valeurs du profil ----------
  const pad = (n) => String(n).padStart(2, "0");
  // "Master 2 | M2 | Bac+5" : la première formulation sert aux champs texte.
  const firstAlt = (v) => String(v || "").split("|")[0].trim();
  function formatDate(iso, forDateInput) {
    if (!iso) return "";
    if (forDateInput) return iso;               // <input type="date"> attend AAAA-MM-JJ
    const [y, m, d] = iso.split("-");
    return y && m && d ? `${pad(d)}/${pad(m)}/${y}` : iso;
  }
  function ageFrom(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-").map(Number);
    const now = new Date();
    let age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
    return age > 0 ? String(age) : "";
  }
  // Valeur brute (avec ses alternatives « | ») pour une clé.
  function rawValue(key, el) {
    const isDateInput = el && el.type === "date";
    switch (key) {
      case "fullName":
        return profile.fullName || [firstAlt(profile.firstName), firstAlt(profile.lastName)].filter(Boolean).join(" ");
      case "birthDate":
        return formatDate(profile.birthDate, isDateInput);
      case "birthDatePlace": {
        if (isDateInput) return formatDate(profile.birthDate, true);
        const d = formatDate(profile.birthDate, false);
        const p = firstAlt(profile.birthPlace);
        return d && p ? `${d} à ${p}` : (d || p || "");
      }
      case "age":
        return ageFrom(profile.birthDate);
      default:
        return profile[key] || "";
    }
  }

  // ---------- Reconnaissance d'une question ----------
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
  const valueOf = (m, el) => (m.key === "custom" ? m.value : rawValue(m.key, el));
  const labelOf = (m) => (m.key === "custom" ? m.label : (LABELS[m.key] || m.key));

  const textOfIds = (ids) => (ids || "").split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(n => n.textContent).join(" ");

  // ---------- Choix d'une option ----------
  // Formulations acceptées pour une valeur : alternatives « | » puis synonymes connus.
  function candidates(value) {
    const out = [];
    for (const alt of String(value).split("|").map(norm).filter(Boolean)) {
      if (!out.includes(alt)) out.push(alt);
    }
    for (const c of [...out]) {
      for (const group of SYNONYMS) {
        if (group.map(norm).includes(c)) group.map(norm).forEach(g => { if (!out.includes(g)) out.push(g); });
      }
    }
    return out;
  }
  // Indice de la meilleure option pour une valeur, ou -1.
  // Égalité > option contenant la valeur > valeur contenant l'option.
  function bestOption(optionTexts, value) {
    const opts = optionTexts.map(norm);
    for (const cand of candidates(value)) {
      let best = -1, bestScore = 0;
      opts.forEach((o, i) => {
        if (!o || NEVER_PICK.includes(o)) return;
        const score = o === cand ? 3
          : (cand.length > 1 && has(o, cand)) ? 2
          : (o.length > 1 && has(cand, o)) ? 1 : 0;
        if (score > bestScore) { best = i; bestScore = score; }
      });
      if (best >= 0) return best;
    }
    return -1;
  }
  // Valeurs à cocher : une par élément pour une liste (langues), sinon la valeur entière.
  const itemsFor = (m, value) => (m.key !== "custom" && LIST_KEYS.has(m.key))
    ? String(value).split(",").map(s => s.trim()).filter(Boolean)
    : [value];

  // Clic complet : certains formulaires (dont Google Forms) écoutent mousedown/mouseup.
  function realClick(el) {
    const opts = { bubbles: true, cancelable: true, view: window };
    el.dispatchEvent(new PointerEvent("pointerdown", opts));
    el.dispatchEvent(new MouseEvent("mousedown", opts));
    el.dispatchEvent(new PointerEvent("pointerup", opts));
    el.dispatchEvent(new MouseEvent("mouseup", opts));
    el.click();
  }

  function highlight(el) {
    if (!settings.highlight || !el) return;
    el.style.outline = "2px solid #16a34a";
    el.style.outlineOffset = "2px";
  }

  // ---------- Résultats ----------
  const filled = [];
  let skippedThirdParty = 0, skippedNotEmpty = 0, unknown = 0, missingValue = 0, noOption = 0, total = 0;

  // ======================================================================
  // 1. Champs texte
  // ======================================================================
  const TEXT_TYPES = new Set(["", "text", "email", "tel", "url", "search", "date", "number"]);
  function isVisible(el) {
    if (el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  }
  // Le champ texte « Autre : ... » d'une question à choix n'est pas une question en soi.
  function insideChoiceQuestion(el) {
    if (el.closest('[role="radiogroup"]')) return true;
    const item = el.closest('[role="listitem"]');               // question Google Forms
    if (item && item.querySelector('[role="radio"], [role="checkbox"]')) return true;
    const label = el.closest("label");                           // <label><input radio> Autre : <input text></label>
    return !!(label && label.querySelector('input[type="radio"], input[type="checkbox"]'));
  }
  function isFillable(el) {
    if (el.tagName === "TEXTAREA") return isVisible(el) && !insideChoiceQuestion(el);
    if (el.tagName === "SELECT") return isVisible(el);
    if (el.tagName === "INPUT") {
      return TEXT_TYPES.has((el.getAttribute("type") || "").toLowerCase()) && isVisible(el) && !insideChoiceQuestion(el);
    }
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
    parts.push(textOfIds(el.getAttribute("aria-labelledby")));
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
    const secondary = norm([el.getAttribute("name"), el.id].filter(Boolean).map(splitCamel).join(" "));
    return { primary, secondary };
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

  function setNativeValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus({ preventScroll: true });
    setter.call(el, value);   // contourne le suivi de valeur de React/Vue
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
    return el.value !== "";   // un input type=number refuse le texte : rien n'est écrit
  }
  function setSelect(el, value) {
    const opts = Array.from(el.options);
    const i = bestOption(opts.map(o => o.textContent || o.value), value);
    if (i < 0) return false;
    el.value = opts[i].value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  const textFields = Array.from(document.querySelectorAll("input, textarea, select")).filter(isFillable);
  for (const el of textFields) {
    total++;
    const m = classify(el);
    if (!m) { unknown++; continue; }
    if (m.key === "thirdParty") { skippedThirdParty++; continue; }
    const raw = valueOf(m, el);
    if (!raw) { missingValue++; continue; }
    const isSelect = el.tagName === "SELECT";
    if (!isSelect && el.value && !settings.overwrite) { skippedNotEmpty++; continue; }
    if (isSelect && el.selectedIndex > 0 && !settings.overwrite) { skippedNotEmpty++; continue; }

    const ok = isSelect ? setSelect(el, raw) : setNativeValue(el, LIST_KEYS.has(m.key) ? raw : firstAlt(raw));
    if (!ok) { isSelect ? noOption++ : unknown++; continue; }
    highlight(el);
    filled.push(labelOf(m));
  }

  // ======================================================================
  // 2. Questions à choix
  // ======================================================================
  // Chaque groupe : { container, kind: "radio" | "checkbox" | "listbox", options: [el], text }
  const optionText = (o) => o.getAttribute("aria-label") || o.getAttribute("data-value")
    || o.getAttribute("data-answer-value") || o.textContent || "";
  const nativeOptionText = (input) => {
    if (input.id) {
      const l = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (l) return l.textContent;
    }
    const wrap = input.closest("label");
    if (wrap) return wrap.textContent;
    return input.getAttribute("aria-label") || input.value || "";
  };
  // Texte de la question d'un groupe d'options.
  const CONTROLS = 'input:not([type="hidden"]), select, textarea, [role="radio"], [role="checkbox"], [role="listbox"]';
  // Le nœud ne contient-il que les options de ce groupe (pas d'autre question) ?
  const onlyGroup = (node, optionEls) =>
    Array.from(node.querySelectorAll(CONTROLS)).every(c => optionEls.includes(c) || optionEls.some(o => o.contains(c) || c.contains(o)));
  function groupText(container, optionEls, optionTexts) {
    const parts = [];
    parts.push(container.getAttribute("aria-label"), textOfIds(container.getAttribute("aria-labelledby")));
    const item = container.closest('[role="listitem"]');
    if (item) {
      const h = item.querySelector('[role="heading"]');
      if (h) parts.push(h.textContent);
    }
    // Légende d'un fieldset seulement s'il ne contient que cette question.
    const fs = container.closest("fieldset");
    if (fs && onlyGroup(fs, optionEls)) {
      const lg = fs.querySelector("legend");
      if (lg) parts.push(lg.textContent);
    }
    let text = norm(parts.filter(Boolean).join(" "));
    // Repli : texte du conteneur (ou d'un parent proche) moins le texte des options.
    let node = container;
    for (let depth = 0; !text && node && depth < 4; depth++, node = node.parentElement) {
      if (!onlyGroup(node, optionEls)) break;
      let t = " " + norm(node.textContent) + " ";
      for (const ot of optionTexts.map(norm).filter(Boolean)) t = t.split(" " + ot + " ").join(" ");
      text = norm(t).slice(0, 200);
    }
    return text;
  }
  // Plus petit ancêtre commun d'une liste d'éléments.
  function commonAncestor(els) {
    let node = els[0].parentElement;
    while (node && !els.every(e => node.contains(e))) node = node.parentElement;
    return node || document.body;
  }

  const groups = [];
  const seen = new Set();

  // 2a. Google Forms et autres formulaires à base de rôles ARIA.
  document.querySelectorAll('[role="radiogroup"]').forEach(rg => {
    const options = Array.from(rg.querySelectorAll('[role="radio"]'));
    if (options.length) { groups.push({ container: rg, kind: "radio", options }); options.forEach(o => seen.add(o)); }
  });
  // Cases à cocher ARIA : regroupées par question (listitem), sinon par parent commun.
  const ariaBoxes = Array.from(document.querySelectorAll('[role="checkbox"]')).filter(o => !seen.has(o));
  const byContainer = new Map();
  for (const box of ariaBoxes) {
    const c = box.closest('[role="listitem"], [role="group"], fieldset') || box.parentElement;
    if (!byContainer.has(c)) byContainer.set(c, []);
    byContainer.get(c).push(box);
  }
  // Une case seule (« J'accepte… », « M'envoyer une copie ») n'est jamais cochée par l'extension.
  byContainer.forEach((options, container) => {
    if (options.length < 2) return;
    groups.push({ container, kind: "checkbox", options });
    options.forEach(o => seen.add(o));
  });
  document.querySelectorAll('[role="listbox"]').forEach(lb => {
    if (lb.closest("select")) return;
    const options = Array.from(lb.querySelectorAll('[role="option"]'));
    if (options.length) groups.push({ container: lb, kind: "listbox", options });
  });

  // 2b. HTML natif : radios et cases regroupés par attribut name.
  const byName = new Map();
  document.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach(inp => {
    if (inp.disabled) return;
    const k = inp.type + ":" + (inp.name || inp.id);
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(inp);
  });
  byName.forEach((options) => {
    const kind = options[0].type;
    // Une case à cocher seule (« J'accepte les conditions ») n'est jamais cochée par l'extension.
    if (kind === "checkbox" && options.length < 2) return;
    groups.push({ container: commonAncestor(options), kind, options, native: true });
  });

  const isChecked = (o) => o.tagName === "INPUT" ? o.checked
    : (o.getAttribute("aria-checked") === "true" || o.getAttribute("aria-selected") === "true");
  const answered = (g) => g.kind === "listbox"
    ? g.options.some(o => o.getAttribute("aria-selected") === "true" && norm(optionText(o)) && !NEVER_PICK.includes(norm(optionText(o))))
    : g.options.some(isChecked);

  async function choose(g, index) {
    const o = g.options[index];
    if (g.kind === "listbox") {
      // Ouvrir la liste, puis cliquer l'option visible portant le même texte.
      const wanted = norm(optionText(o));
      realClick(g.container);
      await sleep(350);
      const scope = g.container.closest('[role="listitem"]') || document;
      const visible = Array.from(scope.querySelectorAll('[role="option"]')).filter(x => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && norm(optionText(x)) === wanted;
      });
      realClick(visible[visible.length - 1] || o);
      await sleep(250);
      return true;
    }
    if (isChecked(o)) return true;
    if (g.native) o.click(); else realClick(o);
    await sleep(60);
    return isChecked(o) || !g.native;   // ARIA : certains formulaires mettent à jour en différé
  }

  for (const g of groups) {
    total++;
    const texts = g.options.map(o => g.native ? nativeOptionText(o) : optionText(o));
    const text = groupText(g.container, g.options, texts);
    const m = matchRules(text);
    if (!m) { unknown++; continue; }
    if (m.key === "thirdParty") { skippedThirdParty++; continue; }
    const raw = valueOf(m, null);
    if (!raw) { missingValue++; continue; }
    if (answered(g) && !settings.overwrite) { skippedNotEmpty++; continue; }

    const items = g.kind === "checkbox" ? itemsFor(m, raw) : [raw];
    let picked = 0;
    for (const item of items) {
      const i = bestOption(texts, item);
      if (i < 0) continue;
      if (await choose(g, i)) { picked++; highlight(g.native ? (g.options[i].closest("label") || g.options[i]) : g.options[i]); }
    }
    if (!picked) { noOption++; continue; }
    filled.push(labelOf(m) + " (choix)");
  }

  // ---------- Bandeau de confirmation ----------
  try {
    document.getElementById("autoremplir-toast")?.remove();   // un seul bandeau à la fois
    const host = document.createElement("div");
    host.id = "autoremplir-toast";
    host.style.cssText = "position:fixed;z-index:2147483647;right:16px;bottom:16px;";
    const shadow = host.attachShadow({ mode: "open" });
    const extra = [];
    if (skippedThirdParty) extra.push(`${skippedThirdParty} concernant un tiers (parent, tuteur…) laissé(s) vide(s)`);
    if (skippedNotEmpty) extra.push(`${skippedNotEmpty} déjà rempli(s), non modifié(s)`);
    if (noOption) extra.push(`${noOption} question(s) à choix sans option correspondant à votre profil`);
    const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const profileTag = state.profiles.length > 1 ? ` (profil ${esc(active.name)})` : "";
    shadow.innerHTML = `
      <style>
        .t{font:14px/1.4 system-ui,sans-serif;background:#111827;color:#f9fafb;padding:12px 14px;
           border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:320px}
        .t b{color:#86efac} .s{color:#d1d5db;font-size:12px;margin-top:4px}
      </style>
      <div class="t"><b>AutoRemplir</b>${profileTag} : ${filled.length} champ(s) rempli(s).
        <div class="s">${extra.join("<br>")}${extra.length ? "<br>" : ""}Vérifiez avant d'envoyer.</div>
      </div>`;
    document.documentElement.appendChild(host);
    setTimeout(() => host.remove(), 5000);
  } catch (_) { /* page qui refuse l'ajout d'éléments : le popup affiche le résumé */ }

  return { filled, skippedThirdParty, skippedNotEmpty, unknown, missingValue, noOption, total, profileName: active.name };
})();
