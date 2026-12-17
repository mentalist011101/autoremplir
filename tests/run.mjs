// Tests de remplissage : ouvre chaque page de tests/pages dans Chrome headless,
// simule chrome.storage, exécute le script de l'extension et compare chaque champ
// à son attribut data-expect.
//   data-expect=""            -> le champ doit rester vide
//   data-expect="email"       -> valeur du profil pour cette clé
//   data-expect="clé:valeur"  -> valeur exacte attendue
// Usage : npm install && CHROME_PATH=/chemin/vers/chrome npm test
import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.join(here, '..', 'extension');
const fieldsSrc = fs.readFileSync(path.join(ext, 'shared/fields.js'), 'utf8');
const fillerSrc = fs.readFileSync(path.join(ext, 'content/filler.js'), 'utf8');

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
  organization: 'ENSPY', educationLevel: 'Master', fieldOfStudy: 'Data Science',
  linkedin: 'https://linkedin.com/in/jd'
};
const store = { profile, custom: [{ label: 'Matricule', keywords: 'matricule', value: '21P001' }], settings: {} };
const fullName = `${profile.firstName} ${profile.lastName}`;

const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
let fails = 0, checks = 0;
for (const file of fs.readdirSync(path.join(here, 'pages')).filter(f => f.endsWith('.html'))) {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(here, 'pages', file));
  await page.evaluate((s) => {
    window.chrome = window.chrome || {};
    window.chrome.storage = { local: { get: async () => s } };
  }, store);
  await page.evaluate(fieldsSrc);
  const res = await page.evaluate(fillerSrc);
  const rows = await page.$$eval('[data-expect]', els => els.map(el => ({
    id: el.id || el.getAttribute('aria-labelledby') || el.name,
    expect: el.dataset.expect,
    value: el.tagName === 'SELECT' ? (el.selectedOptions[0]?.textContent || '') : el.value
  })));
  console.log(`\n${file} : ${res.filled.length}/${res.total} rempli(s)`);
  for (const r of rows) {
    const want = r.expect === '' ? ''
      : r.expect.includes(':') ? r.expect.slice(r.expect.indexOf(':') + 1)
      : r.expect === 'fullName' ? fullName
      : profile[r.expect];
    const ok = r.value === want;
    checks++; if (!ok) fails++;
    console.log(`  ${ok ? 'ok  ' : 'ÉCHEC'} ${String(r.id).padEnd(10)} attendu=${JSON.stringify(want)} obtenu=${JSON.stringify(r.value)}`);
  }
  await page.close();
}
await browser.close();
console.log(`\n${checks - fails}/${checks} vérifications réussies`);
process.exit(fails ? 1 : 0);
