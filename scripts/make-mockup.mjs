#!/usr/bin/env node
/**
 * Genera docs/mockup.png: tre schermate a 390px (Buoni, Scadenze, Ritirati)
 * con soli dati dimostrativi inventati. Non legge né copia dati reali.
 *
 * Richiede un preview locale (npm run preview) e Playwright
 * (da node_modules del repo, oppure /workspace/bfpo-work).
 *
 *   node scripts/make-mockup.mjs [http://127.0.0.1:4173/]
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'mockup.png');
const APP_URL = process.argv[2] || 'http://127.0.0.1:4173/';

function loadPlaywright() {
  const candidates = [
    path.join(ROOT, 'node_modules', 'playwright'),
    '/workspace/bfpo-work/node_modules/playwright',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      const req = createRequire(path.join(dir, 'package.json'));
      return req('playwright');
    }
  }
  throw new Error('Playwright non trovato. Installa playwright oppure usa /workspace/bfpo-work.');
}

const { chromium } = loadPlaywright();

const CAPTIONS = [
  '1. Aggiungi i tuoi buoni',
  '2. Segui le scadenze',
  '3. Vedi quanto hai ritirato',
];

const seedDemo = async (page) => {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  const acc = page.getByRole('button', { name: 'Ho capito, continua' });
  if (await acc.count()) await acc.click();
  await page.getByTestId('totale').waitFor({ timeout: 8000 });
  await page.evaluate(async () => {
    const open = () => new Promise((res, rej) => {
      const r = indexedDB.open('cassetto-db', 2);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const db = await open();
    const clear = (store) => new Promise((res, rej) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    await clear('bonds');
    await clear('portfolios');

    const addYears = (date, years) => {
      const d = new Date(date);
      const months = Math.round(Number(years) * 12);
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + months;
      const day = d.getUTCDate();
      const targetY = y + Math.floor(m / 12);
      const targetM = ((m % 12) + 12) % 12;
      const lastDay = new Date(Date.UTC(targetY, targetM + 1, 0)).getUTCDate();
      return new Date(Date.UTC(targetY, targetM, Math.min(day, lastDay)));
    };
    const start = new Date();
    const oggi = new Date(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()));
    const tra = (giorni) => new Date(oggi.getTime() + giorni * 86400000);
    const iso = (d) => d.toISOString();
    const now = new Date().toISOString();

    await new Promise((res, rej) => {
      const tx = db.transaction('meta', 'readwrite');
      const meta = tx.objectStore('meta');
      meta.put({ key: 'demoSeeded', value: true });
      meta.put({ key: 'seedChecked', value: true });
      meta.put({ key: 'disclaimerAccepted', value: true });
      meta.put({ key: 'lastOpened', value: now });
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });

    await new Promise((res, rej) => {
      const tx = db.transaction(['portfolios', 'bonds'], 'readwrite');
      tx.objectStore('portfolios').put({
        id: 'pf-fam',
        nome: 'Famiglia',
        colore: 'mint',
        isDemo: true,
        updatedAt: now,
      });
      const st = tx.objectStore('bonds');
      const note = 'Esempio dimostrativo — non è un titolo reale.';
      const prescr = (scad) => iso(addYears(scad, 10));

      st.put({
        id: 'demo-ordinario',
        tipo: 'bfp',
        serieKey: 'ordinario',
        serie: 'Buono Ordinario',
        numero: 'AB0000001',
        valuta: 'EUR',
        nominale: 1000,
        valoreScadenza: 1620,
        dataEmissione: iso(addYears(oggi, -15)),
        dataScadenza: iso(addYears(oggi, 5)),
        dataPrescrizione: prescr(addYears(oggi, 5)),
        portafoglioId: 'pf-fam',
        intestatari: ['Intestatario Demo'],
        note,
        isDemo: true,
        createdAt: now,
        updatedAt: now,
      });
      st.put({
        id: 'demo-3x4',
        tipo: 'bfp',
        serieKey: '3x4',
        serie: 'BFP 3x4',
        numero: 'CD0000002',
        valuta: 'EUR',
        nominale: 500,
        valoreScadenza: 560,
        dataEmissione: iso(addYears(oggi, -3.5)),
        dataScadenza: iso(addYears(oggi, 0.5)),
        dataPrescrizione: prescr(addYears(oggi, 0.5)),
        portafoglioId: 'pf-fam',
        intestatari: ['Intestatario Demo', 'Cointestatario Demo'],
        note,
        isDemo: true,
        createdAt: now,
        updatedAt: now,
      });
      const prescDate = tra(20);
      st.put({
        id: 'demo-minori',
        tipo: 'bfp',
        serieKey: 'minori',
        serie: 'Buono Dedicato ai Minori',
        numero: 'EF0000003',
        valuta: 'EUR',
        nominale: 2000,
        valoreScadenza: 2450,
        dataEmissione: iso(addYears(prescDate, -28)),
        dataScadenza: iso(addYears(prescDate, -10)),
        dataPrescrizione: iso(prescDate),
        portafoglioId: 'pf-fam',
        intestatari: ['Minore Demo'],
        note: 'Esempio dimostrativo — quasi in prescrizione: da rimborsare.',
        isDemo: true,
        createdAt: now,
        updatedAt: now,
      });

      // Sei buoni ritirati inventati (800 € → 960 €), anni 2023–2025, per anello e timeline.
      const ritiri = [
        ['2023-03-14', '2021-03-14'],
        ['2023-09-20', '2021-09-20'],
        ['2024-04-08', '2022-04-08'],
        ['2024-10-22', '2022-10-22'],
        ['2025-05-16', '2023-05-16'],
        ['2025-11-10', '2023-11-10'],
      ];
      ritiri.forEach(([rimborso, emissione], i) => {
        const n = i + 1;
        const [ry, rm] = rimborso.split('-');
        st.put({
          id: `demo-ritiro-${n}`,
          tipo: 'bfp',
          serieKey: 'ordinario',
          serie: 'Buono Ordinario',
          numero: `DS${String(n).padStart(7, '0')}`,
          valuta: 'EUR',
          nominale: 800,
          valoreScadenza: 960,
          importoIncassato: 960,
          rimborsato: true,
          dataEmissione: `${emissione}T00:00:00.000Z`,
          dataScadenza: `${ry}-${rm}-28T00:00:00.000Z`,
          dataRimborso: `${rimborso}T00:00:00.000Z`,
          dataPrescrizione: `${Number(ry) + 10}-${rm}-28T00:00:00.000Z`,
          portafoglioId: 'pf-fam',
          intestatari: ['Demo Storico'],
          note,
          isDemo: true,
          createdAt: now,
          updatedAt: now,
        });
      });
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (await acc.count()) await acc.click();
  await page.getByTestId('totale').waitFor({ timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
};

const alignSight = async (page, sel) => {
  await page.evaluate((sel) => {
    const sc = document.querySelector('[data-testid="list-scroll"]');
    const el = document.querySelector(sel);
    if (!sc || !el) return;
    const s = sc.getBoundingClientRect();
    const col = document.querySelector('.has-mirino') || document.documentElement;
    const ratio = parseFloat(getComputedStyle(col).getPropertyValue('--tl-lente-sight')) || 0.47;
    const mid = s.top + sc.clientHeight * ratio;
    const target = el.classList.contains('tl-year')
      ? (el.querySelector('span:last-child') || el)
      : (el.querySelector('.tli-dot') || el);
    const r = target.getBoundingClientRect();
    sc.scrollTop += (r.top + r.height / 2) - mid;
  }, sel);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(200);
};

const visibleText = async (page) => page.evaluate(() => {
  const walk = (el, acc) => {
    if (!el) return acc;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return acc;
    for (const n of el.childNodes) {
      if (n.nodeType === 3) {
        const t = n.textContent.replace(/\s+/g, ' ').trim();
        if (t) acc.push(t);
      } else if (n.nodeType === 1) walk(n, acc);
    }
    return acc;
  };
  return walk(document.body, []).join('\n');
});

const shot = async (page, file) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(80);
  await page.screenshot({ path: file, type: 'png', animations: 'disabled' });
};

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bfpo-mockup-'));
  const phone = {
    buoni: path.join(tmp, 'buoni.png'),
    scadenze: path.join(tmp, 'scadenze.png'),
    ritirati: path.join(tmp, 'ritirati.png'),
  };
  const textOut = path.join(tmp, 'visible-text.txt');

  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    locale: 'it-IT',
  });
  const page = await context.newPage();
  await seedDemo(page);

  // 1. Buoni: elenco con pulsante +
  await page.getByRole('button', { name: 'Buoni', exact: true }).click();
  await page.getByTestId('totale').waitFor();
  await page.locator('.dock-add').waitFor();
  const textBuoni = await visibleText(page);
  await shot(page, phone.buoni);

  // 2. Scadenze: lente v31e sopra le righe del 2025
  await page.getByRole('button', { name: 'Scadenze', exact: true }).click();
  await page.locator('[data-testid="tl-mirino"]').waitFor({ timeout: 8000 });
  const yearSel = await page.evaluate(() => {
    const years = [...document.querySelectorAll('.tl-year')];
    const y2025 = years.find((el) => (el.textContent || '').includes('2025'));
    if (y2025) {
      if (!y2025.id) y2025.id = 'tl-year-2025';
      return `#${y2025.id}`;
    }
    const item = document.querySelector('.tli-item') || document.querySelector('[class*="tli"]');
    return item ? `.tli-item` : null;
  });
  if (yearSel) await alignSight(page, yearSel);
  await page.locator('[data-testid="tl-mirino-anno"]').waitFor();
  const textScadenze = await visibleText(page);
  await shot(page, phone.scadenze);

  // 3. Ritirati: anello
  await page.getByRole('button', { name: 'Buoni', exact: true }).click();
  await page.getByTestId('filtro-ritirati').click();
  await page.getByTestId('totale-incassato').waitFor();
  await page.getByTestId('ritirati-recap').waitFor();
  const textRitirati = await visibleText(page);
  await shot(page, phone.ritirati);

  fs.writeFileSync(textOut, [
    '=== BUONI ===', textBuoni,
    '=== SCADENZE ===', textScadenze,
    '=== RITIRATI ===', textRitirati,
  ].join('\n'), 'utf8');
  fs.copyFileSync(textOut, '/tmp/bfpo-mockup-visible-text.txt');
  for (const [k, f] of Object.entries(phone)) {
    fs.copyFileSync(f, `/tmp/bfpo-mockup-${k}.png`);
  }

  await context.close();

  // Composizione: tre telefoni affiancati su sfondo alabastro
  const compose = await browser.newContext({
    viewport: { width: 1800, height: 1100 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
  });
  const canvas = await compose.newPage();
  const toData = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
  const fontCss = new URL('fonts/fonts.css', APP_URL).href;
  const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="${fontCss}">
<style>
  html, body { margin: 0; background: #f6f6f4; }
  body {
    width: 1800px;
    height: 1100px;
    box-sizing: border-box;
    padding: 72px 80px 80px;
    font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
    color: #0e5e6f;
    -webkit-font-smoothing: antialiased;
  }
  .row {
    display: flex;
    justify-content: center;
    align-items: flex-start;
    gap: 80px;
  }
  figure { margin: 0; width: 390px; text-align: center; }
  .phone {
    width: 390px;
    height: 844px;
    border-radius: 36px;
    overflow: hidden;
    background: #fff;
    box-shadow: 0 18px 48px rgba(14, 94, 111, 0.14), 0 0 0 1px rgba(14, 94, 111, 0.08);
  }
  .phone img { width: 390px; height: 844px; display: block; }
  figcaption {
    margin-top: 28px;
    font-size: 20px;
    font-weight: 650;
    letter-spacing: -0.02em;
    line-height: 1.3;
  }
</style>
</head>
<body>
  <div class="row">
    <figure>
      <div class="phone"><img alt="" src="${toData(phone.buoni)}"></div>
      <figcaption>${CAPTIONS[0]}</figcaption>
    </figure>
    <figure>
      <div class="phone"><img alt="" src="${toData(phone.scadenze)}"></div>
      <figcaption>${CAPTIONS[1]}</figcaption>
    </figure>
    <figure>
      <div class="phone"><img alt="" src="${toData(phone.ritirati)}"></div>
      <figcaption>${CAPTIONS[2]}</figcaption>
    </figure>
  </div>
</body>
</html>`;
  await canvas.setContent(html, { waitUntil: 'load' });
  await canvas.evaluate(() => document.fonts.ready);
  await canvas.waitForTimeout(200);
  const raw = path.join(tmp, 'compose-raw.png');
  await canvas.screenshot({ path: raw, type: 'png', animations: 'disabled' });
  await compose.close();
  await browser.close();

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const py = `
from PIL import Image
import sys
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
# 1800 CSS px at 2x → 3600; riduci a 1800 di larghezza per un file leggero e nitido a 1x.
if im.width > 1800:
    h = round(im.height * 1800 / im.width)
    im = im.resize((1800, h), Image.Resampling.LANCZOS)
# Quantizza senza metadati
try:
    q = im.quantize(colors=128, method=Image.Quantize.LIBIMAGEQUANT, dither=Image.Dither.NONE)
except Exception:
    q = im.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
# Rimuovi info / ICC / EXIF
out = q.convert('P')
out.info = {}
out.save(dst, format='PNG', optimize=True, pnginfo=None)
print(out.size, __import__('os').path.getsize(dst))
`;
  const pyFile = path.join(tmp, 'optimize.py');
  fs.writeFileSync(pyFile, py);
  const r = spawnSync('python3', [pyFile, raw, OUT], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(r.stdout, r.stderr);
    process.exit(r.status || 1);
  }
  const size = fs.statSync(OUT).size;
  console.log('wrote', OUT, 'bytes', size, 'tmp', tmp);
  console.log(r.stdout.trim());
  if (size > 300 * 1024) {
    console.warn('WARN: file over 300 KB, consider a tighter palette or WebP');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
