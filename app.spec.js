const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { PDFDocument } = require('pdf-lib');
const JSZip = require('jszip');
const { PNG } = require('pngjs');
const fx = require('./fixtures');

const GET = (b) => PDFDocument.load(b, { ignoreEncryption: true });
const F = (name, mimeType, buffer) => ({ name, mimeType, buffer });
const up = (page, files) => page.locator('input[type=file]').first().setInputFiles(files);
const open = (page, id) => page.goto(`/${id}/`);
const done = (page) => expect(page.locator('.st').last()).toContainText('Done');

/** Click something that triggers a download and return { name, buf }. */
async function download(page, click) {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), buf: fs.readFileSync(await d.path()) };
}
const zipNames = async (buf) => Object.keys((await JSZip.loadAsync(buf)).files).sort();

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Stub the visitor counter (your *.workers.dev URL) so tests never touch the real counter.
  await page.route('**/*.workers.dev/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"count":1234}' }));
  await page.goto('/');
});
test.afterEach(() => expect(errors, 'uncaught JS errors on the page').toEqual([]));

/* ───────────────────────── Shell: home, search, contact, ads ───────────────────────── */
test.describe('shell', () => {
  test('dark theme, header buttons, visitor counter', async ({ page }) => {
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(15, 17, 23)');
    await expect(page.locator('header a.coffee')).toHaveAttribute('href', 'https://buymeacoffee.com/puneet.saini');
    // The counter only shows once COUNTER_URL (a *.workers.dev URL) is set in index.html.
    if (await page.evaluate(() => !!COUNTER_URL)) await expect(page.locator('#cnt')).toContainText('1,234');
  });

  test('every tool card opens a working page', async ({ page }) => {
    const hrefs = await page.locator('a.card').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(19);
    for (const h of hrefs) {
      await page.goto('/' + h);
      await expect(page.locator('h1')).toHaveCount(1);              // exactly one h1 per page
      await expect(page.locator('.st.err')).toHaveCount(0);
      await expect(page.locator('.ad[data-slot="side"]')).toBeHidden(); // ads are hidden for now
    }
  });

  test('search filters cards, works from a tool page, shows empty state', async ({ page }) => {
    await page.fill('#sq', 'pdf');
    await expect(page.locator('a.card', { hasText: 'Merge PDF' })).toBeVisible();
    await expect(page.locator('a.card', { hasText: 'JWT Decoder' })).toHaveCount(0);
    await page.fill('#sq', 'zzzzqq');
    await expect(page.getByText('No tool matches your search.')).toBeVisible();
    await page.fill('#sq', '');
    await open(page, 'jwt');
    await page.fill('#sq', 'qr');
    await page.press('#sq', 'Enter');                      // on a tool page, Enter jumps to home results
    await expect(page).toHaveURL(/\?q=qr/);
    await expect(page.locator('a.card', { hasText: 'QR Code' })).toBeVisible();
  });

  test('contact page has email and coffee link', async ({ page }) => {
    await open(page, 'contact');
    await expect(page.locator('a[href^="mailto:puneets750@gmail.com"]')).toBeVisible();
    await expect(page.locator('.panel a.coffee')).toHaveAttribute('href', 'https://buymeacoffee.com/puneet.saini');
    await expect(page.getByRole('link', { name: 'Book a 1:1 session' })).toHaveAttribute('href', /^https:\/\/topmate\.io\/puneet_saini10/);
  });

  test('ad slots are in the page but hidden', async ({ page }) => {
    await expect(page.locator('.ad[data-slot="top"]')).toBeAttached();
    await expect(page.locator('.ad[data-slot="top"]')).toBeHidden();
    await expect(page.locator('.ad[data-slot="bottom"]')).toBeHidden();
  });

  test('tool page has one keyword h1 and a full-width tool panel', async ({ page }) => {
    await open(page, 'split');
    await expect(page.locator('h1')).toHaveText('Split PDF online free');
    const w = await page.locator('.panel').evaluate((e) => e.getBoundingClientRect().width);
    expect(w).toBeGreaterThan(900);                                   // no empty ad column beside it
  });

  test('new tools register automatically (extensibility)', async ({ page }) => {
    await page.evaluate(() => {
      tool({ id: 'hello', name: 'Hello Tool', cat: 'Demo', icon: '👋', desc: 'plugin test', run: (el) => { el.textContent = 'hello-from-plugin'; } });
      home();
    });
    await expect(page.locator('h2', { hasText: 'Demo' })).toBeVisible();
    await page.locator('a.card', { hasText: 'Hello Tool' }).click();
    await expect(page.getByText('hello-from-plugin')).toBeVisible();
  });
});

/* ───────────────────────── PDF tools ───────────────────────── */
test.describe('pdf tools', () => {
  test('merge: combines files and respects reordering', async ({ page }) => {
    await open(page, 'merge');
    const merge = page.getByRole('button', { name: 'Merge PDFs' });
    await up(page, [F('a.pdf', 'application/pdf', await fx.makePdf(3, 200))]);
    await expect(merge).toBeDisabled(); // needs at least 2 files
    await up(page, [F('b.pdf', 'application/pdf', await fx.makePdf(2, 300))]);
    await expect(page.locator('.row')).toHaveCount(2);
    let r = await download(page, () => merge.click());
    let doc = await GET(r.buf);
    expect(r.name).toBe('merged.pdf');
    expect(doc.getPageCount()).toBe(5);
    expect(doc.getPage(0).getWidth()).toBe(200);
    await page.getByRole('button', { name: '↓' }).first().click(); // move a.pdf down
    r = await download(page, () => merge.click());
    doc = await GET(r.buf);
    expect(doc.getPage(0).getWidth()).toBe(300);
  });

  test('merge: remove button drops a file', async ({ page }) => {
    await open(page, 'merge');
    await up(page, [F('a.pdf', 'application/pdf', await fx.makePdf(1)), F('b.pdf', 'application/pdf', await fx.makePdf(1))]);
    await page.getByRole('button', { name: '✕' }).first().click();
    await expect(page.locator('.row')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Merge PDFs' })).toBeDisabled();
  });

  test('split: ranges, every page, and bad input', async ({ page }) => {
    await open(page, 'split');
    await up(page, [F('doc.pdf', 'application/pdf', await fx.makePdf(5))]);
    await expect(page.getByText('5 pages')).toBeVisible();
    await page.fill('#r', '1-2,3');
    let r = await download(page, () => page.getByRole('button', { name: 'Split' }).click());
    expect(await zipNames(r.buf)).toEqual(['doc_part1.pdf', 'doc_part2.pdf']);
    const z = await JSZip.loadAsync(r.buf);
    expect((await GET(await z.file('doc_part1.pdf').async('nodebuffer'))).getPageCount()).toBe(2);
    expect((await GET(await z.file('doc_part2.pdf').async('nodebuffer'))).getPageCount()).toBe(1);
    await page.check('#ev');
    r = await download(page, () => page.getByRole('button', { name: 'Split' }).click());
    expect((await zipNames(r.buf)).length).toBe(5);
    await page.uncheck('#ev');
    await page.fill('#r', '9');
    await page.getByRole('button', { name: 'Split' }).click();
    await expect(page.locator('.st.err')).toContainText('Bad range');
  });

  test('remove pages: removes, and refuses to remove everything', async ({ page }) => {
    await open(page, 'remove');
    await up(page, [F('doc.pdf', 'application/pdf', await fx.makePdf(5))]);
    await page.fill('#r', '2,4-5');
    const r = await download(page, () => page.getByRole('button', { name: 'Remove pages' }).click());
    expect((await GET(r.buf)).getPageCount()).toBe(2);
    await page.fill('#r', '1-5');
    await page.getByRole('button', { name: 'Remove pages' }).click();
    await expect(page.locator('.st.err')).toContainText('cannot remove every page');
  });

  test('extract pages: keeps requested pages in the requested order', async ({ page }) => {
    await open(page, 'extract');
    await up(page, [F('doc.pdf', 'application/pdf', await fx.makePdf(5, 200))]);
    await page.fill('#r', '5,1');
    const r = await download(page, () => page.getByRole('button', { name: 'Extract' }).click());
    const d = await GET(r.buf);
    expect(d.getPageCount()).toBe(2);
    expect(d.getPage(0).getWidth()).toBe(240); // original page 5
    expect(d.getPage(1).getWidth()).toBe(200); // original page 1
  });

  test('organize: delete + rotate', async ({ page }) => {
    await open(page, 'organize');
    await up(page, [F('doc.pdf', 'application/pdf', await fx.makePdf(3, 200))]);
    await expect(page.locator('.th')).toHaveCount(3);
    await page.locator('.th').nth(0).getByRole('button', { name: '✕' }).click();
    await page.locator('.th').nth(1).getByRole('button', { name: '⟳' }).click();
    const r = await download(page, () => page.getByRole('button', { name: 'Save PDF' }).click());
    const d = await GET(r.buf);
    expect(d.getPageCount()).toBe(2);
    expect(d.getPage(0).getWidth()).toBe(210);          // original page 2 (page 1 deleted)
    expect(d.getPage(0).getRotation().angle).toBe(90);  // ...which was rotated
    expect(d.getPage(1).getRotation().angle).toBe(0);   // original page 3 untouched
  });

  test('organize: drag to reorder', async ({ page }) => {
    await open(page, 'organize');
    await up(page, [F('doc.pdf', 'application/pdf', await fx.makePdf(3, 200))]);
    await expect(page.locator('.th')).toHaveCount(3);
    await page.locator('.th').nth(2).dragTo(page.locator('.th').nth(0));
    const r = await download(page, () => page.getByRole('button', { name: 'Save PDF' }).click());
    expect((await GET(r.buf)).getPage(0).getWidth()).toBe(220); // original page 3 now first
  });

  test('scan / images to PDF', async ({ page }) => {
    await open(page, 'scan');
    await up(page, [F('1.png', 'image/png', fx.makePng(200, 100)), F('2.png', 'image/png', fx.makePng(100, 200))]);
    await expect(page.locator('.row')).toHaveCount(2);
    const r = await download(page, () => page.getByRole('button', { name: 'Create PDF' }).click());
    const d = await GET(r.buf);
    expect(r.name).toBe('scan.pdf');
    expect(d.getPageCount()).toBe(2);
    expect(d.getPage(1).getHeight()).toBeGreaterThan(d.getPage(1).getWidth()); // portrait kept
  });

  test('compress PDF: highlighted file, presets, quality slider, never returns a bigger file', async ({ page }) => {
    await open(page, 'compress');
    const jpg = await fx.makeJpegPdf();
    await up(page, [F('Answer-Key.pdf', 'application/pdf', jpg)]);
    await expect(page.locator('.drop.has b')).toContainText('Answer-Key.pdf');          // chosen file is clearly shown
    await page.selectOption('#pre', 'ext');                                             // presets move the slider...
    await expect(page.locator('#q')).toHaveValue('30');
    await page.selectOption('#pre', 'less');
    await expect(page.locator('#q + output')).toHaveText('80');
    await page.locator('#q').fill('90');                                                // ...and moving the slider switches to Custom
    await expect(page.locator('#pre')).toHaveValue('custom');
    const hi = await download(page, () => page.getByRole('button', { name: 'Compress' }).click());
    await page.selectOption('#pre', 'ext');
    const lo = await download(page, () => page.getByRole('button', { name: 'Compress' }).click());
    expect(lo.name).toBe('Answer-Key_compressed.pdf');
    expect(lo.buf.length).toBeLessThan(hi.buf.length);                                  // Extreme is smaller than quality 90
    expect(hi.buf.length).toBeLessThan(jpg.length);
    expect(lo.buf.length).toBeLessThan(jpg.length * 0.5);                               // image-heavy PDF: at least half gone
    expect((await GET(lo.buf)).getPageCount()).toBe(1);
    await expect(page.locator('#res')).toContainText('1 of 1 images shrunk');
    await expect(page.locator('#res')).toContainText('Inside this PDF');                // shows what the bytes are made of
    // a text-only PDF has nothing to shrink: no download, clear message instead of a bigger file
    await up(page, [F('text.pdf', 'application/pdf', await fx.makePdf(1))]);
    await page.getByRole('button', { name: 'Compress' }).click();
    await expect(page.locator('.st.err')).toContainText('not smaller');
  });

  test('compress PDF: merges duplicate copies of the same image', async ({ page }) => {
    await open(page, 'compress');
    const merged = await fx.makeMergedPdf();
    await up(page, [F('merged.pdf', 'application/pdf', merged)]);
    await page.selectOption('#pre', 'less');
    const r = await download(page, () => page.getByRole('button', { name: 'Compress' }).click());
    expect((await GET(r.buf)).getPageCount()).toBe(4);
    expect(r.buf.length).toBeLessThan(merged.length * 0.2);                              // 4 copies become 1, then shrunk
    await expect(page.locator('#res')).toContainText('duplicate objects merged');
  });

  test('compress PDF: Pages-as-images mode shows resolution and a scan warning', async ({ page }) => {
    await open(page, 'compress');
    await up(page, [F('big.pdf', 'application/pdf', await fx.makeImagePdf())]);
    await expect(page.locator('#dpiw')).toBeHidden();
    await page.selectOption('#lv', 'img');
    await expect(page.locator('#dpiw')).toBeVisible();
    await expect(page.locator('#hint')).toContainText('scanned');
    await page.selectOption('#dpi', '72');
    const r = await download(page, () => page.getByRole('button', { name: 'Compress' }).click());
    expect(r.name).toBe('big_compressed.pdf');
    expect((await GET(r.buf)).getPageCount()).toBe(1);
  });

  test('PDF to JPG', async ({ page }) => {
    await open(page, 'pdf2jpg');
    const pdf = await fx.makePdf(3);
    const r = await download(page, () => up(page, [F('doc.pdf', 'application/pdf', pdf)])); // download starts right after upload
    expect(await zipNames(r.buf)).toEqual(['page-1.jpg', 'page-2.jpg', 'page-3.jpg']);
    const jpg = await (await JSZip.loadAsync(r.buf)).file('page-1.jpg').async('nodebuffer');
    expect(jpg.subarray(0, 2).toString('hex')).toBe('ffd8');
  });

  test('Word to PDF: renders preview and offers Save as PDF', async ({ page }) => {
    await open(page, 'word2pdf');
    await up(page, [F('t.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await fx.makeDocx(['Hello Playwright', 'Second paragraph']))]);
    await expect(page.frameLocator('iframe').locator('body')).toContainText('Hello Playwright');
    await expect(page.getByRole('button', { name: 'Save as PDF' })).toBeVisible();
  });
});

/* ───────────────────────── Developer tools ───────────────────────── */
test.describe('developer tools', () => {
  test('JSON: beautify, minify, tree, invalid, copy', async ({ page }) => {
    await open(page, 'json');
    const src = '{"a":[1,2,{"b":null}],"c":"x"}';
    await page.locator('textarea').fill(src);
    await page.getByRole('button', { name: 'Beautify' }).click();
    await expect(page.locator('pre.code')).toContainText('"a": [');
    await expect(page.locator('pre.code .k').first()).toBeVisible(); // syntax highlighting present
    await page.getByRole('button', { name: 'Minify' }).click();
    await expect(page.locator('pre.code')).toHaveText(src);
    await page.getByRole('button', { name: 'Copy' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(src);
    await page.getByRole('button', { name: 'Tree view' }).click();
    expect(await page.locator('details').count()).toBeGreaterThanOrEqual(3);
    await page.locator('summary').first().click();
    expect(await page.locator('details').first().evaluate((d) => d.open)).toBe(false); // collapsible
    await page.locator('textarea').fill('{bad');
    await page.getByRole('button', { name: 'Beautify' }).click();
    await expect(page.locator('.st.err')).toBeVisible();
  });

  test('JS/CSS/HTML minifier & formatter', async ({ page }) => {
    await open(page, 'codemin');
    const [inp, out] = [page.locator('textarea').nth(0), page.locator('textarea').nth(1)];
    const min = () => page.getByRole('button', { name: 'Minify' }).click();

    await page.selectOption('select', 'CSS');
    await inp.fill('a { color: red; }\n/* c */\nb { margin: 0; }');
    await min();
    await expect(out).toHaveValue('a{color:red}b{margin:0}');

    await page.selectOption('select', 'HTML');
    await inp.fill('<div>\n  <p>Hi</p>\n  <!-- x -->\n</div>');
    await min();
    await expect(out).toHaveValue('<div><p>Hi</p></div>');

    await page.selectOption('select', 'JavaScript');
    const js = 'function add(alpha, beta) {\n  return alpha + beta;\n}\nconsole.log(add(1, 2));';
    await inp.fill(js);
    await min();
    await expect(out).not.toHaveValue('');
    expect((await out.inputValue()).length).toBeLessThan(js.length);
    expect(await out.inputValue()).toContain('console.log');

    await inp.fill('function a(){return 1}');
    await page.getByRole('button', { name: 'Format' }).click();
    await expect.poll(async () => (await out.inputValue()).includes('\n')).toBe(true);
  });

  test('JWT decoder: payload, dates, expired / valid, invalid', async ({ page }) => {
    await open(page, 'jwt');
    const box = page.locator('textarea');
    await box.fill(fx.makeJwt({ sub: '123', name: 'Test', iat: 1_000_000_000, exp: 1_000_003_600 }));
    await expect(page.getByText('"sub": "123"')).toBeVisible();
    await expect(page.getByText('"alg": "HS256"')).toBeVisible();
    await expect(page.getByText('Token is expired')).toBeVisible();
    await expect(page.getByText('Issued at')).toBeVisible();
    await box.fill('Bearer ' + fx.makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 }));
    await expect(page.getByText('Token is not expired')).toBeVisible();
    await box.fill('abc.def.ghi');
    await expect(page.getByText('Invalid JWT')).toBeVisible();
  });

  test('Base64: UTF-8 round-trip and file → data URI', async ({ page }) => {
    await open(page, 'base64');
    const text = 'héllo ✓ 你好';
    const [inp, out] = [page.locator('textarea').nth(0), page.locator('textarea').nth(1)];
    await inp.fill(text);
    await page.getByRole('button', { name: 'Encode' }).click();
    await expect(out).toHaveValue(Buffer.from(text).toString('base64'));
    await inp.fill(Buffer.from(text).toString('base64'));
    await page.getByRole('button', { name: 'Decode' }).click();
    await expect(out).toHaveValue(text);
    await inp.fill('!!!not base64!!!');
    await page.getByRole('button', { name: 'Decode' }).click();
    await expect(page.locator('.st.err')).toBeVisible();
    await up(page, [F('p.png', 'image/png', fx.makePng(20, 20))]);
    await expect(out).toHaveValue(/^data:image\/png;base64,/);
    await expect(page.locator('img')).toBeVisible(); // preview
  });

  test('Diff checker: line + word level', async ({ page }) => {
    await open(page, 'diff');
    const [a, b] = [page.locator('textarea').nth(0), page.locator('textarea').nth(1)];
    await a.fill('one two three\nsame\nold');
    await b.fill('one 2 three\nsame\nnew line');
    await page.getByRole('button', { name: 'Compare' }).click();
    await expect(page.getByText('2 added · 2 removed')).toBeVisible();
    await expect(page.locator('.dl.del mark').first()).toHaveText('two');
    await expect(page.locator('.dl.add mark').first()).toHaveText('2');
    await expect(page.locator('.dl.eq')).toHaveCount(1);
    await b.fill('one two three\nsame\nold');
    await page.getByRole('button', { name: 'Compare' }).click();
    await expect(page.getByText('Identical')).toBeVisible();
  });
});

/* ───────────────────────── Image tools ───────────────────────── */
test.describe('image tools', () => {
  test('compressor: lower quality gives a smaller file; shows savings', async ({ page }) => {
    await open(page, 'imgcompress');
    await up(page, [F('photo.png', 'image/png', fx.makePng(300, 300))]);
    await page.locator('#q').fill('95');
    await page.waitForTimeout(800);
    const hi = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).click());
    await page.locator('#q').fill('10');
    await page.waitForTimeout(800);
    const lo = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).click());
    expect(lo.name).toBe('photo-compressed.jpg');
    expect(lo.buf.length).toBeLessThan(hi.buf.length);
    await expect(page.locator('.row')).toContainText('→');
  });

  test('converter: PNG → WebP / JPG, bulk gives ZIP', async ({ page }) => {
    await open(page, 'imgconvert');
    await up(page, [F('a.png', 'image/png', fx.makePng(80, 60))]);
    await page.selectOption('#f', 'webp');
    await page.waitForTimeout(800);
    let r = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).click());
    expect(r.name).toBe('a.webp');
    expect(r.buf.subarray(0, 4).toString()).toBe('RIFF');
    expect(r.buf.subarray(8, 12).toString()).toBe('WEBP');
    await up(page, [F('b.png', 'image/png', fx.makePng(80, 60))]);
    await page.selectOption('#f', 'jpg');
    await page.waitForTimeout(800);
    r = await download(page, () => page.getByRole('button', { name: 'Download all (ZIP)' }).click());
    const z = await JSZip.loadAsync(r.buf);
    expect(Object.keys(z.files).length).toBe(2);
    expect((await z.file(Object.keys(z.files)[0]).async('nodebuffer')).subarray(0, 2).toString('hex')).toBe('ffd8');
  });

  test('EXIF remover strips embedded metadata', async ({ page }) => {
    await open(page, 'exif');
    const input = fx.makeJpegWithExif();
    expect(input.includes('SECRET_GPS_MARKER')).toBe(true);
    await up(page, [F('shot.jpg', 'image/jpeg', input)]);
    const r = await download(page, () => page.getByRole('button', { name: 'Download', exact: true }).click());
    expect(r.name).toBe('shot-clean.jpg');
    expect(r.buf.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(r.buf.includes('SECRET_GPS_MARKER')).toBe(false);
    expect(r.buf.includes('Exif')).toBe(false);
  });

  test('resizer: px with aspect lock, percentage, center crop', async ({ page }) => {
    await open(page, 'resize');
    await up(page, [F('pic.png', 'image/png', fx.makePng(200, 100))]);
    await expect(page.locator('#info')).toContainText('200×100');
    await page.selectOption('#fmt', 'png');
    const dims = async () => { const r = await download(page, () => page.getByRole('button', { name: 'Download' }).click()); const p = PNG.sync.read(r.buf); return [p.width, p.height, r.name]; };

    await page.locator('#w').fill('100');                 // lock on → height follows
    await expect(page.locator('#h')).toHaveValue('50');
    expect(await dims()).toEqual([100, 50, 'pic-100x50.png']);

    await page.uncheck('#lk');
    await page.locator('#h').fill('80');
    expect((await dims()).slice(0, 2)).toEqual([100, 80]);

    await page.selectOption('#m', 'pc');
    await page.locator('#p').fill('50');
    expect((await dims()).slice(0, 2)).toEqual([100, 50]);

    await page.selectOption('#m', 'px');
    await page.check('#cr');
    await page.selectOption('#as', '1');                  // 1:1
    await page.locator('#cc').click();                    // centre crop of 200×100 → 100×100 at x=50
    await expect(page.locator('#cx')).toHaveValue('50');
    await expect(page.locator('#cw')).toHaveValue('100');
    await expect(page.locator('#ch')).toHaveValue('100');
    expect((await dims()).slice(0, 2)).toEqual([100, 100]);
  });

  test('visual crop: box appears, drag to move, drag a handle to resize', async ({ page }) => {
    await open(page, 'resize');
    await up(page, [F('pic.png', 'image/png', fx.makePng(200, 100))]);
    await page.check('#cr');
    await expect(page.locator('.cs .sel')).toBeVisible();              // a selection box is shown straight away
    await expect(page.locator('#cw')).toHaveValue('160');              // default: 80 % centred
    const sel = await page.locator('.cs .sel').boundingBox();
    await page.mouse.move(sel.x + sel.width / 2, sel.y + sel.height / 2);
    await page.mouse.down();
    await page.mouse.move(sel.x + sel.width / 2 + 15, sel.y + sel.height / 2 + 5, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('#cx')).toHaveValue('35');               // 20 + 15
    await expect(page.locator('#cy')).toHaveValue('15');               // 10 + 5
    const h = await page.locator('.cs .sel i[data-h="se"]').boundingBox();   // resize from the bottom-right dot
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.x + h.width / 2 - 40, h.y + h.height / 2 - 20, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('#cw')).toHaveValue('120');
    await expect(page.locator('#ch')).toHaveValue('60');
  });
});

/* ───────────────────────── Everyday & security ───────────────────────── */
test.describe('everyday tools', () => {
  test('QR: URL and Wi-Fi, PNG + SVG export', async ({ page }) => {
    await open(page, 'qr');
    await page.locator('#txt').fill('https://example.com');
    await expect(page.locator('.qr svg')).toBeVisible();
    const svg = await download(page, () => page.getByRole('button', { name: 'Download SVG' }).click());
    expect(svg.name).toBe('qrcode.svg');
    expect(svg.buf.toString()).toMatch(/^<svg/);
    const png = await download(page, () => page.getByRole('button', { name: 'Download PNG' }).click());
    expect(png.buf.subarray(1, 4).toString()).toBe('PNG');

    const before = await page.locator('.qr').innerHTML();
    await page.selectOption('#t', 'w');
    await expect(page.locator('.qr')).toHaveCount(0);      // no SSID yet → nothing rendered
    await page.locator('#ss').fill('Home;WiFi');
    await page.locator('#pw').fill('s3cret:pass');
    await expect(page.locator('.qr svg')).toBeVisible();
    expect(await page.locator('.qr').innerHTML()).not.toBe(before);
  });

  test('password generator: length, charsets, entropy, empty selection', async ({ page }) => {
    await open(page, 'pwd');
    const out = page.locator('#out');
    expect((await out.textContent()).length).toBe(20);
    await page.locator('#len').fill('32');
    expect((await out.textContent()).length).toBe(32);
    for (const id of ['u', 'l', 's']) await page.uncheck('#' + id);
    expect(await out.textContent()).toMatch(/^\d{32}$/);
    await expect(page.locator('#en')).toContainText('bits');
    await page.uncheck('#d');
    await expect(out).toContainText('Select at least one');
    await page.check('#u'); await page.check('#l'); await page.check('#d'); await page.check('#am');
    expect(await out.textContent()).not.toMatch(/[Il1O0o]/);
    const a = await out.textContent();
    await page.getByRole('button', { name: 'Regenerate' }).click();
    expect(await out.textContent()).not.toBe(a);
  });

  test('UUID v4 generator', async ({ page }) => {
    await open(page, 'pwd');
    await page.locator('input[type=number]').fill('5');
    await page.getByRole('button', { name: 'Generate', exact: true }).click();
    const lines = (await page.locator('textarea').inputValue()).split('\n');
    expect(lines).toHaveLength(5);
    for (const l of lines) expect(l).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(lines).size).toBe(5);
  });
});

/* ───────────────────────── Privacy guarantee ───────────────────────── */
test('no network request carries user files (only libs + counter)', async ({ page }) => {
  const posts = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && !r.url().startsWith('file:')) posts.push(r.url()); });
  await open(page, 'merge');
  await up(page, [F('a.pdf', 'application/pdf', await fx.makePdf(2)), F('b.pdf', 'application/pdf', await fx.makePdf(2))]);
  await download(page, () => page.getByRole('button', { name: 'Merge PDFs' }).click());
  expect(posts).toEqual([]);
});
