// Injecté à la demande dans l'onglet actif (clic sur « Remplir », raccourci ou clic droit),
// dans la page et dans ses cadres (iframes) accessibles. Avec l'option « pages suivantes »,
// aussi sur la page suivante d'un Google Forms que vous avez commencé à remplir.
// Ne soumet jamais le formulaire : il remplit, surligne et vous laisse vérifier.
// La valeur de la dernière expression (la promesse) est renvoyée au popup.
//
// Deux passages :
//   1. champs texte (input, textarea, select natif) ;
//   2. questions à choix : boutons radio, cases à cocher, listes déroulantes,
//      en HTML natif et dans Google Forms (rôles ARIA radio / checkbox / listbox).
//
// Principe : un champ laissé vide vaut mieux qu'un champ rempli à tort. Dans le doute
// (question ouverte, autre personne, option ambiguë, piège anti-spam), on ne touche à rien.

(async () => {
  // Lancé seul sur la page suivante d'un Google Forms (voir shared/gforms.js) ? Le drapeau est
  // posé juste avant l'injection par AF_fillTab, et effacé aussitôt pour le remplissage suivant.
  const auto = globalThis.__AF_auto === true;
  globalThis.__AF_auto = false;

  // Deux remplissages en même temps (raccourci puis popup) se gêneraient : un seul à la fois.
  if (globalThis.__AF_running) {
    return { busy: true, filled: [], skippedThirdParty: 0, skippedNotEmpty: 0, unknown: 0, missingValue: 0, noOption: 0, total: 0 };
  }
  globalThis.__AF_running = true;
  try {
    return await run();
  } finally {
    globalThis.__AF_running = false;
  }

  async function run() {
  const RULES = globalThis.AF_RULES || [];
  const THIRD_PARTY = globalThis.AF_THIRD_PARTY || [];
  const OPEN_QUESTION = globalThis.AF_OPEN_QUESTION || [];
  const NEGATIONS = globalThis.AF_NEGATIONS || [];
  const SENSITIVE = globalThis.AF_SENSITIVE || [];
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
  const norm = (s) => String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const has = (text, kw) => (" " + text + " ").includes(" " + norm(kw) + " ");
  const hasAny = (text, list) => (list || []).some(kw => has(text, kw));
  const splitCamel = (s) => (s || "").replace(/([a-z])([A-Z])/g, "$1 $2");

  // Champ piège anti-spam (« laisser vide ») : ne jamais le remplir.
  const TRAP_WORDS = ["laisser vide", "laissez vide", "ne pas remplir", "ne rien ecrire", "leave blank", "leave empty",
    "leave this empty", "leave this blank", "leave this field empty", "leave this field blank", "do not fill", "dont fill", "honeypot"];

  // ---------- Valeurs du profil ----------
  const pad = (n) => String(n).padStart(2, "0");
  // "Master 2 | M2 | Bac+5" : la première formulation sert aux champs texte.
  const firstAlt = (v) => String(v || "").split("|")[0].trim();

  // Format de date demandé dans le libellé : JJ/MM/AAAA (défaut), MM/DD/YYYY, AAAA-MM-JJ...
  function dateFormatOf(rawLabel) {
    const t = rawLabel || "";
    let m = t.match(/\b(?:mm)\s*([\/.\-])\s*(?:dd|jj)\s*[\/.\-]\s*(?:yyyy|aaaa)\b/i);
    if (m) return { order: "mdy", sep: m[1] };
    m = t.match(/\b(?:yyyy|aaaa)\s*([\/.\-])\s*(?:mm)\s*[\/.\-]\s*(?:dd|jj)\b/i);
    if (m) return { order: "ymd", sep: m[1] };
    m = t.match(/\b(?:dd|jj)\s*([\/.\-])\s*(?:mm)\s*[\/.\-]\s*(?:yyyy|aaaa)\b/i);
    if (m) return { order: "dmy", sep: m[1] };
    return { order: "dmy", sep: "/" };
  }
  function formatDate(iso, el, rawLabel) {
    if (!iso) return "";
    if (el && el.type === "date") return iso;     // <input type="date"> attend AAAA-MM-JJ
    const [y, m, d] = iso.split("-");
    if (!(y && m && d)) return iso;
    const f = dateFormatOf(rawLabel);
    if (f.order === "mdy") return [pad(m), pad(d), y].join(f.sep);
    if (f.order === "ymd") return [y, pad(m), pad(d)].join(f.sep);
    return [pad(d), pad(m), y].join(f.sep);
  }
  function ageFrom(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-").map(Number);
    const now = new Date();
    let age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
    return age > 0 ? String(age) : "";
  }
  // Téléphone adapté au champ : chiffres seuls si le champ l'impose (type=number, pattern
  // numérique), indicatif retiré si le champ est trop court pour lui.
  const COUNTRY_CODES = ["237", "225", "221", "229", "241", "242", "243", "234", "233", "228", "226", "223", "227", "235", "236", "240", "33", "32", "41", "1", "44", "49"];
  function fitPhone(el, value) {
    if (!el || el.tagName !== "INPUT") return value;
    const pattern = el.getAttribute("pattern") || "";
    let maxLen = el.maxLength > 0 ? el.maxLength : 0;
    const pm = pattern.match(/\{(\d+)(?:,(\d+))?\}\$?$/);
    if (pm) maxLen = Number(pm[2] || pm[1]);
    const digitsOnly = el.type === "number" || /^\^?(\[0-9\]|\\d)/.test(pattern);
    let v = value;
    if (digitsOnly || (maxLen && v.length > maxLen)) v = v.replace(/\D/g, "");
    if (maxLen && v.length > maxLen) {
      const cc = COUNTRY_CODES.find(c => v.startsWith(c) && v.length - c.length <= maxLen);
      v = cc ? v.slice(cc.length) : v.slice(-maxLen);
    }
    return v;
  }
  // Valeur brute (avec ses alternatives « | ») pour une clé.
  function rawValue(key, el, rawLabel) {
    switch (key) {
      case "fullName":
        return profile.fullName || [firstAlt(profile.firstName), firstAlt(profile.lastName)].filter(Boolean).join(" ");
      case "birthDate":
        return formatDate(profile.birthDate, el, rawLabel);
      case "birthDatePlace": {
        if (el && el.type === "date") return formatDate(profile.birthDate, el, rawLabel);
        const d = formatDate(profile.birthDate, el, rawLabel);
        const p = firstAlt(profile.birthPlace);
        return d && p ? `${d} à ${p}` : (d || p || "");
      }
      case "age":
        return ageFrom(profile.birthDate);
      case "phone":
        return profile.phone ? fitPhone(el, firstAlt(profile.phone)) : "";
      default:
        return profile[key] || "";
    }
  }

  // ---------- Reconnaissance d'une question ----------
  // Renvoie { key } ; key vaut "thirdParty" (autre personne) ou "skip" (à ne pas remplir).
  function matchRules(text) {
    if (!text) return null;
    // 1. Champs personnalisés en premier : vous décidez.
    for (const c of custom) {
      const kws = String(c.keywords ?? "").split(",").map(s => s.trim()).filter(Boolean);
      if (c.value && kws.length && hasAny(text, kws)) return { key: "custom", value: c.value, label: c.label || kws[0] };
    }
    // 2. Pièges anti-spam et questions ouvertes (réponse rédigée) : on ne touche pas.
    if (hasAny(text, TRAP_WORDS)) return { key: "skip", reason: "trap" };
    if (hasAny(text, OPEN_QUESTION)) return { key: "skip", reason: "open" };
    // 3. Champ concernant une autre personne : on ne touche pas.
    if (hasAny(text, THIRD_PARTY)) return { key: "thirdParty" };
    // 4. Règles du profil.
    for (const rule of RULES) {
      if (rule.exclude && hasAny(text, rule.exclude)) continue;
      const anyOk = rule.any ? hasAny(text, rule.any) : false;
      const allOk = rule.all ? rule.all.every(group => hasAny(text, group)) : false;
      if (anyOk || allOk) return rule.key === "skip" ? { key: "skip", reason: "rule" } : { key: rule.key };
    }
    return null;
  }
  const valueOf = (m, el, rawLabel) => (m.key === "custom" ? m.value : rawValue(m.key, el, rawLabel));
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
  // Refuse une option niée (« Non marié(e) ») et un ex aequo (« Licence 1 / 2 / 3 » pour « Licence »).
  function bestOption(optionTexts, value) {
    const opts = optionTexts.map(norm);
    for (const cand of candidates(value)) {
      let bestScore = 0, best = [];
      opts.forEach((o, i) => {
        if (!o || NEVER_PICK.includes(o)) return;
        if (NEGATIONS.some(n => has(o, n) && !has(cand, n))) return;
        const score = o === cand ? 3
          : (cand.length > 1 && has(o, cand)) ? 2
          : (o.length > 1 && has(cand, o)) ? 1 : 0;
        if (!score) return;
        if (score > bestScore) { bestScore = score; best = [i]; }
        else if (score === bestScore) best.push(i);
      });
      if (best.length === 1) return best[0];
      if (best.length > 1 && bestScore === 3) return best[0];   // options identiques
      // ambigu : on essaie la formulation suivante
    }
    return -1;
  }
  // Tranches d'âge : « 18-25 ans », « Moins de 18 ans », « 35 ans et plus », « 26+ ».
  function ageOption(optionTexts, age) {
    const n = Number(age);
    if (!n) return -1;
    const hits = [];
    optionTexts.forEach((raw, i) => {
      const t = String(raw).toLowerCase();
      let lo = null, hi = null, m;
      if ((m = t.match(/(\d{1,3})\s*(?:-|–|—|à|a|to)\s*(\d{1,3})/))) { lo = +m[1]; hi = +m[2]; }
      else if ((m = t.match(/(?:moins de|under|below|less than|<)\s*(\d{1,3})/))) { lo = 0; hi = +m[1] - 1; }
      else if ((m = t.match(/(?:plus de|over|above|more than|>)\s*(\d{1,3})/))) { lo = +m[1] + 1; hi = 200; }
      else if ((m = t.match(/(\d{1,3})\s*(?:\+|ans et plus|et plus|and over|and above|or more|or older)/))) { lo = +m[1]; hi = 200; }
      else if ((m = t.match(/^\s*(\d{1,3})\s*(?:ans|years?)?\s*$/))) { lo = hi = +m[1]; }
      if (lo !== null && n >= lo && n <= hi) hits.push(i);
    });
    return hits.length === 1 ? hits[0] : -1;
  }
  const pickIndex = (key, texts, value) => (key === "age" ? ageOption(texts, value) : bestOption(texts, value));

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
  const TEXT_TYPES = new Set(["", "text", "email", "tel", "url", "date", "number"]);   // pas « search »
  // Champs qu'une réponse courte du profil ne doit jamais remplir s'ils sont un paragraphe.
  const NOT_IN_TEXTAREA = new Set(["organization", "profession", "fieldOfStudy", "educationLevel", "gender", "maritalStatus", "age", "nationality", "firstName", "lastName"]);

  function isVisible(el) {
    if (el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") return false;
    return true;
  }
  // Champ caché aux humains mais présent pour les robots (pot de miel anti-spam).
  function looksLikeTrap(el) {
    if (el.closest('[aria-hidden="true"]')) return true;
    // (tabindex=-1 seul n'est pas un indice fiable : certains vrais champs l'utilisent.)
    for (let n = el, depth = 0; n && n.nodeType === 1 && depth < 8; n = n.parentElement, depth++) {
      if (getComputedStyle(n).opacity === "0") return true;
    }
    const r = el.getBoundingClientRect();
    const left = r.left + window.scrollX, top = r.top + window.scrollY;
    if (left + r.width < 0 || top + r.height < 0) return true;
    if (left > document.documentElement.scrollWidth + 50) return true;
    return false;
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
    if (el.tagName === "SELECT") return isVisible(el) && !looksLikeTrap(el);
    if (el.tagName === "TEXTAREA") return isVisible(el) && !looksLikeTrap(el) && !insideChoiceQuestion(el);
    if (el.tagName === "INPUT") {
      return TEXT_TYPES.has((el.getAttribute("type") || "").toLowerCase())
        && isVisible(el) && !looksLikeTrap(el) && !insideChoiceQuestion(el);
    }
    return false;
  }

  // Texte qui décrit le champ : labels, aria, placeholder, titre de question Google Forms...
  // raw garde la casse et la ponctuation (pour lire un format de date « MM/DD/YYYY »).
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
    let raw = parts.filter(Boolean).join(" ");
    let primary = norm(raw);

    // Repli : texte du plus petit conteneur qui ne contient que ce champ.
    if (!primary) {
      let node = el.parentElement;
      for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
        if (node.querySelectorAll("input, textarea, select").length > 1) break;
        const t = norm(node.textContent).slice(0, 200);
        if (t) { primary = t; raw = node.textContent; break; }
      }
    }
    // Attributs techniques : on découpe le camelCase (firstName -> first name).
    // Pas sur les libellés, sinon « WhatsApp » deviendrait « whats app ».
    const secondary = norm([el.getAttribute("name"), el.id].filter(Boolean).map(splitCamel).join(" "));
    return { primary, secondary, raw };
  }

  function classify(el, d) {
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/).pop();
    let m = matchRules(d.primary);
    if (!m && AUTOCOMPLETE[ac]) m = { key: AUTOCOMPLETE[ac] };
    if (!m) m = matchRules(d.secondary);
    if (!m && el.type === "email") m = { key: "email" };
    if (!m && el.type === "tel") m = { key: "phone" };
    if (m && el.tagName === "TEXTAREA" && NOT_IN_TEXTAREA.has(m.key)) m = { key: "skip", reason: "open" };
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
  function setSelect(el, key, value) {
    const opts = Array.from(el.options);
    const i = pickIndex(key, opts.map(o => o.textContent || o.value), value);
    if (i < 0) return false;
    el.value = opts[i].value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  // Champs laissés vides que l'utilisateur remplira peut-être à la main (apprentissage).
  const toWatch = [];
  const textFields = Array.from(document.querySelectorAll("input, textarea, select")).filter(isFillable);
  for (const el of textFields) {
    total++;
    const d = describe(el);
    const m = classify(el, d);
    if (!m || m.key === "skip") {
      unknown++;
      if (el.tagName !== "SELECT" && !(m && m.reason === "trap")) toWatch.push({ el, mode: m && m.reason === "open" ? "open" : "unknown" });
      continue;
    }
    if (m.key === "thirdParty") { skippedThirdParty++; continue; }
    const raw = valueOf(m, el, d.raw);
    if (!raw) {
      missingValue++;
      if (el.tagName !== "SELECT" && m.key !== "custom") toWatch.push({ el, mode: "missing", key: m.key });
      continue;
    }
    const isSelect = el.tagName === "SELECT";
    if (!isSelect && el.value && !settings.overwrite) { skippedNotEmpty++; continue; }
    if (isSelect && el.selectedIndex > 0 && !settings.overwrite) { skippedNotEmpty++; continue; }

    const ok = isSelect ? setSelect(el, m.key, raw) : setNativeValue(el, LIST_KEYS.has(m.key) ? raw : firstAlt(raw));
    if (!ok) { isSelect ? noOption++ : unknown++; continue; }
    highlight(el);
    filled.push(labelOf(m));
  }

  // ======================================================================
  // 2. Questions à choix
  // ======================================================================
  // Chaque groupe : { container, kind: "radio" | "checkbox" | "listbox", options: [el], native }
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
  const CONTROLS = 'input:not([type="hidden"]), select, textarea, [role="radio"], [role="checkbox"], [role="listbox"]';
  // Le nœud ne contient-il que les options de ce groupe (pas d'autre question) ?
  // Le champ texte « Autre : … » placé dans le libellé d'une option fait partie du groupe.
  const onlyGroup = (node, optionEls) =>
    Array.from(node.querySelectorAll(CONTROLS)).every(c =>
      optionEls.includes(c)
      || optionEls.some(o => o.contains(c) || c.contains(o))
      || (() => { const l = c.closest("label"); return !!(l && optionEls.some(o => l.contains(o))); })());
  // Texte de la question d'un groupe d'options.
  function groupText(container, optionEls, optionTexts) {
    const parts = [];
    parts.push(container.getAttribute("aria-label"), textOfIds(container.getAttribute("aria-labelledby")));
    const item = questionItem(container);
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
  // Question Google Forms qui contient l'élément : le [role=listitem] qui a un titre.
  // (Dans Google Forms, chaque case à cocher a aussi son propre listitem, sans titre.)
  function questionItem(el) {
    let n = el.closest('[role="listitem"]');
    while (n) {
      if (n.querySelector('[role="heading"]')) return n;
      n = n.parentElement && n.parentElement.closest('[role="listitem"]');
    }
    return null;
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
  // Cases à cocher ARIA : regroupées par question (listitem titré), sinon par groupe ou parent.
  const ariaBoxes = Array.from(document.querySelectorAll('[role="checkbox"]')).filter(o => !seen.has(o));
  const byContainer = new Map();
  for (const box of ariaBoxes) {
    const c = questionItem(box) || box.closest('[role="group"], fieldset, [role="list"]') || box.parentElement;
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
    // Options d'origine seulement (pas celles d'une fenêtre surgissante déjà ouverte).
    const options = Array.from(lb.querySelectorAll('[role="option"]')).filter(o => !o.closest('[role="presentation"]'));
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
  const isShown = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  // Attend qu'une condition soit vraie (la page peut mettre à jour l'état en différé).
  async function waitFor(test, ms = 400) {
    for (let t = 0; t <= ms; t += 50) {
      if (test()) return true;
      await sleep(50);
    }
    return test();
  }

  // Sélectionne une option et vérifie que la page l'a bien prise en compte.
  async function choose(g, index) {
    const o = g.options[index];
    if (g.kind === "listbox") {
      const wanted = norm(optionText(o));
      const selected = () => Array.from(g.container.querySelectorAll('[role="option"]'))
        .some(x => x.getAttribute("aria-selected") === "true" && norm(optionText(x)) === wanted);
      if (selected()) return true;
      // Ouvrir la liste, puis cliquer l'option visible portant le même texte : d'abord près
      // de la question, sinon n'importe où (fenêtres surgissantes ajoutées à <body>).
      realClick(g.container);
      await sleep(350);
      const match = (scope) => Array.from(scope.querySelectorAll('[role="option"]'))
        .filter(x => isShown(x) && norm(optionText(x)) === wanted);
      const near = match(questionItem(g.container) || g.container);
      const target = near[near.length - 1] || match(document).pop();
      if (target) realClick(target);
      const ok = await waitFor(selected, 500);
      if (!ok) {   // refermer la liste restée ouverte
        document.activeElement && document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }
      return ok;
    }
    if (isChecked(o)) return true;
    if (g.native) o.click(); else realClick(o);
    return waitFor(() => isChecked(o), g.native ? 0 : 400);
  }

  for (const g of groups) {
    const texts = g.options.map(o => g.native ? nativeOptionText(o) : optionText(o));
    // Question non affichée (display:none) ou masquée aux lecteurs d'écran : ignorée.
    // (Pas de test de taille : une case Google Forms peut être un élément vide sans taille.)
    if (!g.native && (g.container.getClientRects().length === 0 || g.container.closest('[aria-hidden="true"]'))) continue;
    total++;
    const text = groupText(g.container, g.options, texts);
    const m = matchRules(text);
    if (!m || m.key === "skip") { unknown++; continue; }
    if (m.key === "thirdParty") { skippedThirdParty++; continue; }
    const raw = valueOf(m, null, "");
    if (!raw) { missingValue++; continue; }
    if (answered(g) && !settings.overwrite) { skippedNotEmpty++; continue; }

    const items = g.kind === "checkbox" ? itemsFor(m, raw) : [raw];
    let picked = 0;
    for (const item of items) {
      const i = pickIndex(m.key, texts, item);
      if (i < 0) continue;
      if (await choose(g, i)) { picked++; highlight(g.native ? (g.options[i].closest("label") || g.options[i]) : g.options[i]); }
    }
    if (!picked) { noOption++; continue; }
    filled.push(labelOf(m) + " (choix)");
  }

  // ======================================================================
  // 3. Apprentissage : ce que vous tapez à la main dans un champ laissé vide
  // ======================================================================
  // Rien n'est ajouté au profil : une suggestion est enregistrée, à valider sur la page
  // des profils. Jamais pour un mot de passe, une carte, un numéro d'identité, un tiers.
  if (settings.learn) {
    const watched = globalThis.__AF_watched || (globalThis.__AF_watched = new WeakSet());
    for (const w of toWatch) {
      if (watched.has(w.el)) continue;
      watched.add(w.el);
      w.el.addEventListener("change", () => { learnFrom(w).catch(() => {}); });
    }
  }

  // Libellé lisible d'un champ (pour la suggestion), sans « * » ni « Votre réponse ».
  function humanLabel(el) {
    const candidatesText = [];
    if (el.id) document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`).forEach(l => candidatesText.push(l.textContent));
    const wrap = el.closest("label");
    if (wrap) candidatesText.push(wrap.textContent);
    candidatesText.push(textOfIds(el.getAttribute("aria-labelledby")));
    const item = questionItem(el);
    if (item) { const h = item.querySelector('[role="heading"]'); if (h) candidatesText.push(h.textContent); }
    candidatesText.push(el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.getAttribute("title"));
    const clean = (t) => String(t || "").replace(/[*:]+/g, " ").replace(/\s+/g, " ").trim();
    const bad = ["votre reponse", "your answer", "reponse", "answer"];
    const label = candidatesText.map(clean).find(t => t && !bad.includes(norm(t)));
    return (label || "").slice(0, 80);
  }
  // Numéro de carte bancaire (contrôle de Luhn sur 13 à 19 chiffres).
  function looksLikeCard(value) {
    const digits = value.replace(/[\s-]/g, "");
    if (!/^\d{13,19}$/.test(digits)) return false;
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let n = Number(digits[digits.length - 1 - i]);
      if (i % 2) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
    }
    return sum % 10 === 0;
  }
  async function learnFrom(w) {
    const el = w.el;
    const value = el.value.trim();
    if (value.length < 2) return;
    const label = humanLabel(el);
    const normLabel = norm(label);
    if (!normLabel || hasAny(normLabel, SENSITIVE) || hasAny(normLabel, THIRD_PARTY) || hasAny(normLabel, TRAP_WORDS)) return;
    if (looksLikeCard(value)) return;

    // Quel type de suggestion ?
    let kind, key = "";
    const isLong = value.length >= 80;
    if (w.mode === "open") {
      if (!isLong) return;                       // réponse courte à une question ouverte : rien
      kind = "snippet";
    } else if (w.mode === "missing") {
      if (["age", "birthDatePlace"].includes(w.key)) return;   // valeurs calculées
      kind = "profile"; key = w.key;
    } else {
      kind = el.tagName === "TEXTAREA" && isLong ? "snippet" : "custom";
    }
    if (kind === "custom" && value.length > 150) return;

    const latest = globalThis.AF_normalizeState(await chrome.storage.local.get(globalThis.AF_KEYS));
    if (!latest.settings.learn || latest.ignoredLabels.includes(normLabel)) return;
    // Déjà connu (même valeur dans un profil, un champ personnalisé ou une réponse) : rien.
    const known = new Set();
    for (const p of latest.profiles) {
      Object.values(p.data).forEach(v => known.add(norm(v)));
      p.custom.forEach(c => known.add(norm(c.value)));
    }
    latest.snippets.forEach(sn => known.add(norm(sn.text)));
    if (known.has(norm(value))) return;

    const keywords = normLabel.split(" ").slice(0, 6).join(" ");
    const suggestion = {
      id: globalThis.AF_newId(), kind, key, label: label || keywords, keywords, value,
      site: location.hostname, date: new Date().toISOString()
    };
    // Une seule suggestion par libellé et par type : la plus récente remplace l'ancienne.
    const others = latest.suggestions.filter(x => !(x.kind === kind && norm(x.label) === normLabel && x.key === key));
    const suggestions = [...others, suggestion].slice(-globalThis.AF_MAX_SUGGESTIONS);
    await chrome.storage.local.set({ suggestions });
  }

  // ---------- Bandeau de confirmation ----------
  // Dans un cadre (iframe) sans formulaire, pas de bandeau : celui de la page suffit.
  // Remplissage automatique (page suivante) : un bandeau seulement si des champs ont été remplis.
  const isTop = window.top === window;
  if (auto ? filled.length > 0 : (isTop || total > 0)) {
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
      const profileTag = state.profiles.length > 1 ? ` · ${esc(active.name)}` : "";
      shadow.innerHTML = `
        <style>
          .t{font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;background:#16181d;color:#f7f3ea;
             padding:12px 16px 13px;border-radius:6px;border-left:4px solid #e0661c;max-width:330px;
             box-shadow:3px 3px 0 rgba(22,24,29,.28),0 12px 28px -12px rgba(22,24,29,.6)}
          .k{display:block;font:600 10px/1 ui-monospace,"Cascadia Mono",monospace;letter-spacing:.16em;
             text-transform:uppercase;color:#e0661c;margin-bottom:6px}
          .n{font-weight:700;font-size:18px;color:#f2ce1b}
          .s{color:#c9c4b8;font-size:12px;margin-top:6px}
          .c{font-style:italic;color:#f7f3ea;margin-top:6px;font-family:Georgia,serif}
        </style>
        <div class="t"><span class="k">AutoRemplir${auto ? " · page suivante" : ""}${profileTag}</span>
          <span class="n">${filled.length}</span> champ(s) rempli(s).
          ${extra.length ? `<div class="s">${extra.join("<br>")}</div>` : ""}
          <div class="c">Relisez avant d'envoyer.</div>
        </div>`;
      document.documentElement.appendChild(host);
      setTimeout(() => host.remove(), 5000);
    } catch (_) { /* page qui refuse l'ajout d'éléments : le popup affiche le résumé */ }
  }

  return { filled, skippedThirdParty, skippedNotEmpty, unknown, missingValue, noOption, total, profileName: active.name, auto };
  }
})();
