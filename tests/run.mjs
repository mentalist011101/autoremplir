// Tests de remplissage : ouvre chaque page de tests/pages dans Chrome headless,
// simule chrome.storage, exécute le script de l'extension et compare chaque champ
// à son attribut data-expect.
//   data-expect=""            -> le champ doit rester vide
//   data-expect="email"       -> valeur du profil pour cette clé
//   data-expect="clé:valeur"  -> valeur exacte attendue
//   data-expect-choice="A;B"  -> options qui doivent être sélectionnées (vide : aucune)
// Usage : npm install && CHROME_PATH=/chemin/vers/chrome npm test
import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.join(here, '..', 'extension');
const fieldsSrc = fs.readFileSync(path.join(ext, 'shared/fields.js'), 'utf8');
const storageSrc = fs.readFileSync(path.join(ext, 'shared/storage.js'), 'utf8');
const insertSrc = fs.readFileSync(path.join(ext, 'shared/insert.js'), 'utf8');
const fillerSrc = fs.readFileSync(path.join(ext, 'content/filler.js'), 'utf8');
const gformsSrc = fs.readFileSync(path.join(ext, 'shared/gforms.js'), 'utf8');

const defaultChrome = {
  linux: '/usr/bin/google-chrome',
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
}[process.platform];
const executablePath = process.env.CHROME_PATH || defaultChrome;

const profile = {
  firstName: 'Jean', lastName: 'DUPONT', email: 'jean@exemple.com', phone: '+237 600 00 00 00',
  birthDate: '2004-01-25', birthPlace: 'Mbouda', nationality: 'Camerounaise', address: 'Bastos',
  city: 'Yaoundé', postalCode: 'BP 8390', country: 'Cameroun', profession: 'Ingénieur IA',
  organization: 'ENSPY', educationLevel: 'Master 2 | M2 | Bac+5', fieldOfStudy: 'Data Science',
  linkedin: 'https://linkedin.com/in/jd', github: 'https://github.com/jd', website: 'https://jd.dev',
  gender: 'Homme', maritalStatus: 'Célibataire',
  languages: 'Français, Anglais'
};
const firstAlt = (v) => String(v).split('|')[0].trim();
function age(iso) {
  const [y, m, d] = iso.split('-').map(Number), now = new Date();
  let a = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a--;
  return String(a);
}
const custom = [{ label: 'Matricule', keywords: 'matricule', value: '21P001' }];
// Format actuel : plusieurs profils. Le profil « Pro » est actif et sert aux tests.
const storeFor = (p) => ({
  profiles: [
    { id: 'perso', name: 'Perso', data: { firstName: 'Autre', email: 'autre@exemple.com' }, custom: [] },
    { id: 'pro', name: 'Pro', data: p, custom }
  ],
  activeProfileId: 'pro',
  settings: {}
});
// Ancien format (v0.1) : doit donner exactement le même résultat.
const oldStoreFor = (p) => ({ profile: p, custom, settings: {} });
// Une page peut préciser son propre profil : <meta name="af-profile" content='{"gender":"F"}'>
function profileForPage(file) {
  const html = fs.readFileSync(path.join(here, 'pages', file), 'utf8');
  const m = html.match(/<meta name="af-profile" content='([^']*)'/);
  return m ? { ...profile, ...JSON.parse(m[1]) } : profile;
}

const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
let fails = 0, checks = 0;
const check = (ok, label) => {
  checks++; if (!ok) fails++;
  console.log(`  ${ok ? 'ok  ' : 'ÉCHEC'} ${label}`);
};

// Ouvre une page, simule chrome.storage avec `s`, lance le remplissage.
async function fillPage(file, s) {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(here, 'pages', file));
  await page.evaluate((st) => {
    window.chrome = window.chrome || {};
    window.chrome.storage = { local: { get: async (keys) => Object.fromEntries(Object.entries(st).filter(([k]) => !keys || keys.includes(k))) } };
  }, s);
  await page.evaluate(fieldsSrc);
  await page.evaluate(storageSrc);
  const res = await page.evaluate(fillerSrc);
  return { page, res };
}

const formPages = fs.readdirSync(path.join(here, 'pages')).filter(f => f.endsWith('.html') && !['snippets.html', 'learning.html', 'gforms-pages.html', 'vide.html'].includes(f));
for (const file of formPages) {
  const pageProfile = profileForPage(file);
  const { page, res } = await fillPage(file, storeFor(pageProfile));
  const rows = await page.$$eval('[data-expect]', els => els.map(el => ({
    id: el.id || el.getAttribute('aria-labelledby') || el.name,
    expect: el.dataset.expect,
    value: el.tagName === 'SELECT' ? (el.selectedOptions[0]?.textContent || '') : el.value
  })));
  console.log(`\n${file} : ${res.filled.length}/${res.total} rempli(s)`);
  for (const r of rows) {
    const want = r.expect === '' ? ''
      : r.expect.includes(':') ? r.expect.slice(r.expect.indexOf(':') + 1)
      : r.expect === 'fullName' ? `${pageProfile.firstName} ${pageProfile.lastName}`
      : r.expect === 'age' ? age(pageProfile.birthDate)
      : firstAlt(pageProfile[r.expect]);
    const ok = r.value === want;
    checks++; if (!ok) fails++;
    console.log(`  ${ok ? 'ok  ' : 'ÉCHEC'} ${String(r.id).padEnd(10)} attendu=${JSON.stringify(want)} obtenu=${JSON.stringify(r.value)}`);
  }
  // Questions à choix : options sélectionnées dans chaque conteneur marqué.
  const choices = await page.$$eval('[data-expect-choice]', els => els.map(el => {
    const picked = [];
    if (el.tagName === 'SELECT') { if (el.selectedIndex > 0) picked.push(el.selectedOptions[0].textContent.trim()); }
    el.querySelectorAll('[role=radio],[role=checkbox]').forEach(o => { if (o.getAttribute('aria-checked') === 'true') picked.push(o.getAttribute('aria-label')); });
    el.querySelectorAll('[role=option]').forEach(o => { if (o.getAttribute('aria-selected') === 'true' && o.dataset.value) picked.push(o.dataset.value); });
    el.querySelectorAll('input[type=radio],input[type=checkbox]').forEach(i => { if (i.checked) picked.push(i.closest('label').textContent.trim()); });
    const name = el.getAttribute('aria-labelledby') || el.id || el.querySelector('[role=heading],p,legend')?.textContent || '?';
    return { id: name, expect: el.dataset.expectChoice, value: picked.join(';') };
  }));
  for (const r of choices) {
    const ok = r.value === r.expect;
    checks++; if (!ok) fails++;
    console.log(`  ${ok ? 'ok  ' : 'ÉCHEC'} [choix] ${String(r.id).slice(0, 22).padEnd(22)} attendu=${JSON.stringify(r.expect)} obtenu=${JSON.stringify(r.value)}`);
  }
  // Même page avec l'ancien format de stockage : même nombre de champs remplis.
  const old = await fillPage(file, oldStoreFor(pageProfile));
  check(old.res.filled.length === res.filled.length, `[ancien format] ${old.res.filled.length} rempli(s), attendu ${res.filled.length}`);
  await old.page.close();
  await page.close();
}

// ---------- Réponses réutilisables (insertion au curseur) ----------
console.log('\nsnippets.html : insertion de réponses');
{
  const page = await browser.newPage();
  await page.goto('file://' + path.join(here, 'pages', 'snippets.html'));
  await page.evaluate(insertSrc);
  const insert = (selector, text, setup) => page.evaluate((sel, t, setupSrc) => {
    const el = document.querySelector(sel);
    el.focus();
    if (setupSrc) new Function('el', setupSrc)(el);
    const r = globalThis.AF_insertText(t);
    return { r, value: el.isContentEditable ? el.textContent : el.value };
  }, selector, text, setup || '');

  let x = await insert('#vide', 'Je suis étudiant.');
  check(x.r.ok && x.value === 'Je suis étudiant.', `textarea vide -> ${JSON.stringify(x.value)}`);
  check(await page.evaluate(() => window.__inputEvents) === 1, 'événement input déclenché');
  x = await insert('#milieu', 'Milieu. ', 'el.setSelectionRange(7, 7)');
  check(x.value === 'Début. Milieu. Fin.', `insertion au curseur -> ${JSON.stringify(x.value)}`);
  x = await insert('#milieu', 'X', 'el.setSelectionRange(0, 6)');
  check(x.value === 'X Milieu. Fin.', `remplace la sélection -> ${JSON.stringify(x.value)}`);
  x = await insert('#ligne', 'court');
  check(x.value === 'court', `input texte -> ${JSON.stringify(x.value)}`);
  x = await insert('#mail', 'z');
  check(x.r.ok && x.value === 'a@b.cz', `input email (sans curseur) ajoute à la fin -> ${JSON.stringify(x.value)}`);
  x = await insert('#limite', 'texte beaucoup trop long');
  check(x.r.ok && !!x.r.warning, `maxlength dépassé signalé -> ${JSON.stringify(x.r.warning)}`);
  x = await insert('#riche', 'inséré', 'const r=document.createRange(); r.selectNodeContents(el); r.collapse(false); const s=getSelection(); s.removeAllRanges(); s.addRange(r);');
  check(x.r.ok && x.value.endsWith('inséré'), `contenteditable -> ${JSON.stringify(x.value)}`);
  x = await insert('#bloque', 'non');
  check(!x.r.ok && x.value === 'fixe', `lecture seule refusée -> ${JSON.stringify(x.r.reason)}`);
  x = await insert('#case', 'non');
  check(!x.r.ok, `case à cocher refusée -> ${JSON.stringify(x.r.reason)}`);
  await page.close();
}

// ---------- Apprentissage : suggestions tirées des saisies manuelles ----------
console.log('\nlearning.html : apprentissage des saisies');
async function learningRun(learn, ignoredLabels = []) {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(here, 'pages', 'learning.html'));
  const initial = {
    profiles: [{ id: 'p', name: 'P', data: { firstName: 'Jean', lastName: 'DUPONT', email: 'jean@exemple.com' }, custom: [] }],
    activeProfileId: 'p', suggestions: [], ignoredLabels, settings: { learn }
  };
  // Stockage simulé qui accepte aussi les écritures.
  await page.evaluate((st) => {
    window.__store = st;
    window.chrome = window.chrome || {};
    window.chrome.storage = { local: {
      get: async (keys) => Object.fromEntries(Object.entries(window.__store).filter(([k]) => !keys || keys.includes(k))),
      set: async (obj) => { Object.assign(window.__store, obj); }
    } };
  }, initial);
  await page.evaluate(fieldsSrc);
  await page.evaluate(storageSrc);
  await page.evaluate(fillerSrc);
  // L'utilisateur tape lui-même, puis quitte le champ (Tab) : l'événement change part.
  const typed = {
    '#inscription': 'INS-2026-042', '#nat': 'Camerounaise', '#pere': 'Paul DUPONT',
    '#carte': '4970 1012 3456 7890', '#promo': '4111 1111 1111 1111', '#secondaire': 'jean@exemple.com',
    '#ignore': 'Rouge', '#prenom': 'Jeannot', '#court': 'Par goût.', '#mdp': 'secret123',
    '#motiv': 'Je souhaite participer pour approfondir mes compétences en science des données et rencontrer la communauté.'
  };
  for (const [sel, text] of Object.entries(typed)) {
    await page.click(sel, { clickCount: 3 });
    await page.keyboard.type(text);
    await page.keyboard.press('Tab');
  }
  await new Promise(r => setTimeout(r, 300));
  const sugg = await page.evaluate(() => window.__store.suggestions || []);
  await page.close();
  return sugg;
}
{
  const sugg = await learningRun(true, ['couleur preferee']);
  const find = (label) => sugg.find(s => s.label.startsWith(label));
  const ins = find("Numéro d'inscription");
  check(ins && ins.kind === 'custom' && ins.value === 'INS-2026-042' && ins.keywords === 'numero d inscription', `champ inconnu -> nouveau champ ${JSON.stringify(ins && { kind: ins.kind, keywords: ins.keywords })}`);
  const nat = find('Nationalité');
  check(nat && nat.kind === 'profile' && nat.key === 'nationality' && nat.value === 'Camerounaise', 'champ reconnu mais vide dans le profil -> champ du profil « nationality »');
  const motiv = find('Pourquoi voulez-vous participer');
  check(motiv && motiv.kind === 'snippet', 'longue réponse à une question ouverte -> réponse réutilisable');
  check(!find('Pourquoi ce choix'), 'réponse courte à une question ouverte : rien');
  check(!find('Nom du père'), 'champ sur un tiers : rien');
  check(!find('Numéro de carte'), 'libellé sensible (carte bancaire) : rien');
  check(!find('Code promo'), 'valeur qui ressemble à une carte bancaire : rien');
  check(!find('Contact secondaire'), 'valeur déjà dans le profil : rien');
  check(!find('Couleur préférée'), 'libellé marqué « ne plus proposer » : rien');
  check(!find('Prénom'), 'champ rempli par l\'extension puis corrigé : rien');
  check(!sugg.some(s => s.value === 'secret123'), 'mot de passe : jamais');
  check(sugg.length === 3, `exactement 3 suggestions (obtenu ${sugg.length})`);
  const off = await learningRun(false);
  check(off.length === 0, `apprentissage désactivé : aucune suggestion (obtenu ${off.length})`);
}

// ---------- Normalisation de l'état (migration, données abîmées) ----------
console.log('\nstorage.js : lecture de l\'état');
{
  const page = await browser.newPage();
  await page.goto('about:blank');
  await page.evaluate(storageSrc);
  const r = await page.evaluate(() => {
    const N = globalThis.AF_normalizeState;
    const migrated = N({ profile: { firstName: 'A' }, custom: [{ keywords: 'k', value: 'v' }], settings: { overwrite: true } });
    const empty = N(undefined);
    const broken = N({ profiles: [{ id: 'x', name: '' }, { id: 'x', name: 'Doublon' }, null, 'texte'], activeProfileId: 'inconnu', snippets: [{ text: '  ' }, { text: 'Bonjour le monde' }] });
    return { migrated, empty, broken };
  });
  check(r.migrated.profiles.length === 1 && r.migrated.profiles[0].data.firstName === 'A' && r.migrated.profiles[0].custom.length === 1, 'ancien format -> un profil « Principal »');
  check(r.migrated.settings.overwrite === true && r.migrated.settings.highlight === true, 'réglages conservés et complétés');
  check(r.empty.profiles.length === 1 && r.empty.activeProfileId === r.empty.profiles[0].id, 'stockage vide -> un profil vide actif');
  check(r.broken.profiles.length === 2 && r.broken.profiles[0].id !== r.broken.profiles[1].id, 'profils invalides retirés, identifiants dédoublonnés');
  check(r.broken.activeProfileId === r.broken.profiles[0].id, 'profil actif inconnu -> premier profil');
  check(r.broken.snippets.length === 1 && r.broken.snippets[0].title === 'Bonjour le monde', 'réponse vide retirée, titre par défaut');
  await page.close();
}
// ---------- Pages suivantes des Google Forms (shared/gforms.js) ----------
console.log('\ngforms.js : pages suivantes des Google Forms');
const GF = 'https://docs.google.com/forms/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/viewform';
{
  const page = await browser.newPage();
  await page.goto('about:blank');
  await page.evaluate(gformsSrc);
  const keys = await page.evaluate(() => [
    'https://docs.google.com/forms/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/viewform',
    'https://docs.google.com/forms/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/formResponse',
    'https://docs.google.com/forms/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/viewform?usp=sf_link#top',
    'https://docs.google.com/forms/u/1/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/viewform',
    'https://docs.google.com/forms/d/1AbCdEfGhIjKlMnOpQrStUv/viewform',
    'https://docs.google.com/forms/d/1AbCdEfGhIjKlMnOpQrStUv/edit',
    'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUv/edit',
    'http://docs.google.com/forms/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/viewform',
    'https://docs.google.com.exemple.net/forms/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/viewform',
    'https://forms.gle/AbCdEf', 'pas une adresse', ''
  ].map(u => globalThis.AF_gformKey(u)));
  const F = '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', F2 = '1AbCdEfGhIjKlMnOpQrStUv';
  check(keys[0] === F && keys[1] === F, 'viewform et formResponse -> même formulaire');
  check(keys[2] === F && keys[3] === F, 'paramètres, ancre et compte secondaire (/u/1/) ignorés');
  check(keys[4] === F2, 'ancienne adresse /forms/d/<id>/viewform reconnue');
  check(keys[5] === null, "page d'édition du formulaire (/edit) : jamais");
  check(keys.slice(6).every(k => k === null), `autres sites, http, faux domaine, lien court : rien (${JSON.stringify(keys.slice(6))})`);
  await page.close();
}
{
  // Surveillance : une page au chargement, une par nouvelle section, rien pour un surlignage.
  const page = await browser.newPage();
  await page.goto('file://' + path.join(here, 'pages', 'gforms-pages.html'));
  await page.evaluate(gformsSrc);
  await page.evaluate((url) => {
    window.__sent = [];
    window.__stop = globalThis.AF_watchGformPages(url, (k) => window.__sent.push(k), { settleMs: 80, debounceMs: 80 });
    window.__sentOther = [];
    globalThis.AF_watchGformPages('https://exemple.com/forms/d/e/1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st/viewform', (k) => window.__sentOther.push(k), { settleMs: 20 });
  }, GF);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await wait(250);
  let sent = await page.evaluate(() => window.__sent.slice());
  check(sent.length === 1 && sent[0] === '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', `première page signalée une fois (${JSON.stringify(sent)})`);
  await page.evaluate(() => {
    document.querySelector('input').style.outline = '2px solid green';
    const d = document.createElement('div'); d.id = 'autoremplir-toast'; document.body.appendChild(d);
  });
  await wait(250);
  sent = await page.evaluate(() => window.__sent.slice());
  check(sent.length === 1, `surlignage et bandeau : pas de nouveau signal (${sent.length})`);
  await page.evaluate(() => window.__nextPage());
  await wait(250);
  sent = await page.evaluate(() => window.__sent.slice());
  check(sent.length === 2, `section suivante sans rechargement : signalée (${sent.length})`);
  await page.evaluate(() => window.__confirmation());
  await wait(250);
  sent = await page.evaluate(() => window.__sent.slice());
  check(sent.length === 2, `page de confirmation sans question : rien (${sent.length})`);
  check((await page.evaluate(() => window.__sentOther.length)) === 0, 'adresse qui n\'est pas un Google Forms : aucune surveillance');
  await page.evaluate(() => window.__stop());
  await page.close();
}
{
  // Mode automatique du remplissage : bandeau « page suivante », rien si la page est vide.
  const runFill = async (file, auto) => {
    const page = await browser.newPage();
    await page.goto('file://' + path.join(here, 'pages', file));
    await page.evaluate((st, a) => {
      window.chrome = window.chrome || {};
      window.chrome.storage = { local: { get: async (keys) => Object.fromEntries(Object.entries(st).filter(([k]) => !keys || keys.includes(k))) } };
      if (a) globalThis.__AF_auto = true;
    }, storeFor(profile), auto);
    await page.evaluate(fieldsSrc);
    await page.evaluate(storageSrc);
    const res = await page.evaluate(fillerSrc);
    const info = await page.evaluate(() => {
      const host = document.getElementById('autoremplir-toast');
      return {
        toast: host ? host.shadowRoot.textContent.replace(/\s+/g, ' ') : null,
        flag: globalThis.__AF_auto,
        values: Array.from(document.querySelectorAll('input')).map(i => i.value)
      };
    });
    await page.close();
    return { res, ...info };
  };
  let r = await runFill('gforms-pages.html', true);
  check(r.res.auto === true && r.res.filled.length === 2, `page suivante remplie (${r.res.filled.length} champ(s))`);
  check(r.values[0] === 'Jean DUPONT' && r.values[1] === 'jean@exemple.com', `valeurs attendues (${JSON.stringify(r.values)})`);
  check(!!r.toast && r.toast.includes('page suivante'), `bandeau « page suivante » (${JSON.stringify(r.toast)})`);
  check(r.flag === false, 'drapeau automatique effacé après le remplissage');
  r = await runFill('gforms-pages.html', false);
  check(r.res.auto === false && !!r.toast && !r.toast.includes('page suivante'), 'remplissage demandé : bandeau habituel');
  r = await runFill('vide.html', true);
  check(r.toast === null, 'page sans champ en automatique : aucun bandeau');
  r = await runFill('vide.html', false);
  check(r.toast !== null, 'page sans champ, remplissage demandé : bandeau (0 champ) comme avant');
}
{
  // Armement de l'onglet : seulement après un remplissage demandé, pour ce formulaire.
  const page = await browser.newPage();
  await page.goto('about:blank');
  await page.evaluate(gformsSrc);
  const r = await page.evaluate(async (gf) => {
    const session = {};
    let permitted = true, tabUrl = gf;
    window.chrome = window.chrome || {};
    Object.assign(window.chrome, {
      storage: { session: {
        get: async (k) => (k in session ? { [k]: session[k] } : {}),
        set: async (o) => { Object.assign(session, o); },
        remove: async (k) => { delete session[k]; }
      } },
      permissions: { contains: async () => permitted },
      tabs: { get: async (id) => ({ id, url: tabUrl }) }
    });
    const on = { continuePages: true }, off = { continuePages: false };
    const out = {};
    out.offArm = await globalThis.AF_armGformTab(7, off);
    permitted = false;
    out.noPermArm = await globalThis.AF_armGformTab(7, on);
    permitted = true; tabUrl = 'https://exemple.com/inscription';
    out.otherSiteArm = await globalThis.AF_armGformTab(7, on);
    out.beforeArm = await globalThis.AF_shouldFillGformPage(7, '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', on);
    tabUrl = gf;
    out.arm = await globalThis.AF_armGformTab(7, on);
    out.same = await globalThis.AF_shouldFillGformPage(7, '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', on);
    out.otherTab = await globalThis.AF_shouldFillGformPage(8, '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', on);
    out.optionOff = await globalThis.AF_shouldFillGformPage(7, '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', off);
    out.otherForm = await globalThis.AF_shouldFillGformPage(7, 'UnAutreFormulaire123', on);
    out.afterOther = await globalThis.AF_shouldFillGformPage(7, '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', on);
    await globalThis.AF_armGformTab(7, on);
    await globalThis.AF_disarmGformTab(7);
    out.afterClose = await globalThis.AF_shouldFillGformPage(7, '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st', on);
    return out;
  }, GF);
  check(r.offArm === null && r.noPermArm === null && r.otherSiteArm === null, 'option désactivée, accès refusé ou autre site : onglet non armé');
  check(r.beforeArm === false, 'Google Forms jamais rempli à la main dans l\'onglet : pas de remplissage automatique');
  check(r.arm === '1FAIpQLSfAbCdEfGhIjKlMnOp_qr-st' && r.same === true, 'après un remplissage demandé : pages suivantes du même formulaire remplies');
  check(r.otherTab === false && r.optionOff === false, 'autre onglet ou option désactivée : rien');
  check(r.otherForm === false && r.afterOther === false, 'autre formulaire dans l\'onglet : rien, et l\'onglet est désarmé');
  check(r.afterClose === false, 'onglet fermé : désarmé');
  await page.close();
}
{
  const page = await browser.newPage();
  await page.goto('about:blank');
  await page.evaluate(storageSrc);
  const r = await page.evaluate(() => [undefined, 'true', 1, true].map(v => globalThis.AF_normalizeState({ settings: { continuePages: v } }).settings.continuePages));
  check(JSON.stringify(r) === '[false,false,false,true]', `réglage « pages suivantes » : désactivé sauf vrai booléen (${JSON.stringify(r)})`);
  await page.close();
}

await browser.close();
console.log(`\n${checks - fails}/${checks} vérifications réussies`);
process.exit(fails ? 1 : 0);
