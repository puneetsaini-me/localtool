// Generates one clean-URL page per tool plus sitemap.xml into ./_site, from index.html.
//   Local:   node build.js && npx http-server _site -p 8080      (then open http://localhost:8080/)
//   GitHub:  the Actions workflow runs this on every push and publishes _site (nothing generated is committed).
// Static files: put them in the repo root (robots.txt, google*.html, favicon, images, CNAME) or in ./public; they are copied into _site as-is.
const fs = require('fs'), path = require('path');
const BASE = (process.env.SITE_URL || 'https://puneetsaini-me.github.io/localtool/').replace(/\/?$/, '/');
const OUT = path.join(__dirname, '_site');
const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const tools = [...src.matchAll(/tool\(\{id:'(\w+)',name:'([^']*)',cat:'([^']*)',icon:'[^']*',desc:'([^']*)'/g)]
  .map(m => ({ id: m[1], name: m[2], desc: m[4] }));
// the commented-out example tool in index.html also matches, so keep only the first entry per id
for (let i = tools.length - 1; i >= 0; i--) if (tools.findIndex(u => u.id === tools[i].id) !== i) tools.splice(i, 1);
const byId = Object.fromEntries(tools.map(t => [t.id, t]));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/* ------------------------------------------------------------------------------------------------
   Search content per tool. Each tool page gets its own title, description, intro, how-to steps, FAQ
   and related links, so no two pages look alike. Edit the text here; add an entry for every new tool.
   t = <title>, d = meta description, h = heading, p = intro, s = steps, f = FAQ [question, answer], r = related tool ids
   ------------------------------------------------------------------------------------------------ */
const PRIV = ['Are my files uploaded anywhere?', 'No. Everything runs inside your browser on your own device, so your files never leave your computer or phone.'];
const SEO = {
  merge: { t: 'Merge PDF Online Free – Combine PDF Files | LocalTools',
    d: 'Merge PDF files online for free. Combine multiple PDFs into one document in any order. No upload, no sign-up, works in your browser.',
    h: 'Merge PDF files online for free',
    p: 'Need to merge PDF files into one document? This free PDF merger combines several PDFs in any order, directly in your browser. There is no upload, no sign-up and no watermark, so you can merge PDF online free even for private documents.',
    s: ['Click the box or drag in two or more PDF files.', 'Use the ↑ and ↓ buttons to set the order, or ✕ to remove a file.', 'Press Merge PDFs and your merged.pdf downloads.'],
    f: [['Can I change the order of the PDFs before merging?', 'Yes. Move any file up or down in the list before you merge.'], ['Is there a limit on how many PDFs I can combine?', 'The tool sets no limit. Very large files can run out of memory on phones, so split big jobs into smaller batches.']],
    r: ['split', 'extract', 'organize'] },
  split: { t: 'Split PDF Online Free – Split PDF Pages | LocalTools',
    d: 'Split PDF online free. Split a PDF by page range or into single pages. No upload, no sign-up. Works in your browser.',
    h: 'Split PDF online free',
    p: 'Split a PDF into separate files by page range, or save every page as its own PDF. This free PDF splitter works online in your browser: you can split PDF online free without uploading the file or creating an account.',
    s: ['Choose or drop the PDF you want to split.', 'Type the ranges, for example 1-3,4-6,7-, and each range becomes its own PDF. Or tick "Every page as a separate file".', 'Press Split and download the ZIP with all the parts.'],
    f: [['How do I split a PDF into single pages?', 'Tick "Every page as a separate file" and press Split. You get a ZIP with one PDF per page.'], ['Can I split a PDF by page range?', 'Yes. Enter ranges separated by commas, such as 1-3,5,8-. Each range is saved as a separate PDF.']],
    r: ['merge', 'extract', 'remove'] },
  remove: { t: 'Remove Pages from PDF Online Free | LocalTools',
    d: 'Delete pages from a PDF online for free. Enter the page numbers to remove and download the trimmed PDF. No upload, works in your browser.',
    h: 'Remove pages from a PDF online',
    p: 'Delete pages from a PDF in seconds. Enter the page numbers or ranges you do not want, and this free tool saves a new PDF without them. It runs in your browser, so you can remove pages from a PDF online for free without uploading anything.',
    s: ['Choose the PDF file.', 'Enter the pages to delete, such as 2,5-7.', 'Press Remove pages and download the trimmed PDF.'],
    f: [['Can I delete several pages at once?', 'Yes. Use commas and ranges, for example 1,3,10-12.'], ['Does it change the rest of my PDF?', 'The remaining pages are copied as they are. You cannot remove every page.']],
    r: ['extract', 'organize', 'split'] },
  extract: { t: 'Extract Pages from PDF Online Free | LocalTools',
    d: 'Extract pages from a PDF online for free. Pick the pages you need and save them as a new PDF. No upload, works in your browser.',
    h: 'Extract pages from a PDF online',
    p: 'Pull the pages you need out of a PDF and save them as a new file. Type the page numbers or ranges, in the order you want them, and download the result. This free PDF page extractor runs in your browser and never uploads your document.',
    s: ['Choose the PDF.', 'Enter the pages to keep, in order, for example 1,3,5-8.', 'Press Extract and download the new PDF.'],
    f: [['Can I put the extracted pages in a different order?', 'Yes. Pages come out in the order you type them, so 5,1 puts page 5 first.'], ['What is the difference between extract and split?', 'Extract creates one new PDF from the pages you choose. Split cuts a PDF into several files.']],
    r: ['split', 'remove', 'organize'] },
  organize: { t: 'Organize PDF Online – Reorder, Rotate & Delete Pages | LocalTools',
    d: 'Organize PDF pages online for free. Drag to reorder, rotate or delete pages with thumbnails. No upload, works in your browser.',
    h: 'Organize PDF pages: reorder, rotate and delete',
    p: 'See every page of your PDF as a thumbnail, then drag pages into a new order, rotate them or delete the ones you do not need. This free PDF organizer works online in your browser, so your document stays on your device.',
    s: ['Choose the PDF and wait for the thumbnails.', 'Drag pages to reorder them, use ⟲ ⟳ to rotate, and ✕ to delete.', 'Press Save PDF to download the reorganized file.'],
    f: [['Can I rotate just one page?', 'Yes. Each page has its own rotate buttons.'], ['Can I undo a deleted page?', 'Yes. Press ↩ on the faded page before you save.']],
    r: ['merge', 'remove', 'extract'] },
  scan: { t: 'Scan to PDF & JPG to PDF – Images to PDF Online | LocalTools',
    d: 'Convert JPG and other images to PDF online for free, or scan with your phone camera. Combine photos into one PDF. No upload.',
    h: 'Scan to PDF and convert images to PDF',
    p: 'Turn photos, screenshots and scans into one PDF. Add JPG, PNG or other images, arrange them, and download a single PDF. On a phone you can take pictures with the camera button, which makes this a quick free scan to PDF and JPG to PDF tool that never uploads your images.',
    s: ['Add images, or on a phone press Use camera to take photos.', 'Arrange the pages with ↑ and ↓.', 'Press Create PDF and download scan.pdf.'],
    f: [['Can I convert JPG to PDF?', 'Yes. Add one or more JPG images and each becomes a page in the PDF.'], ['Does it clean up or straighten scans?', 'No. Pages are saved as the photos are, so take pictures in good light and straight on.']],
    r: ['merge', 'pdf2jpg', 'imgcompress'] },
  pdf2jpg: { t: 'PDF to JPG Converter Online Free | LocalTools',
    d: 'Convert PDF to JPG online for free. Every page becomes a high-quality JPG image, downloaded as a ZIP. No upload, works in your browser.',
    h: 'Convert PDF to JPG online',
    p: 'Convert every page of a PDF into a JPG image. Pages are rendered at high quality in your browser and downloaded together as a ZIP, so you can convert PDF to JPG online free without uploading the file.',
    s: ['Choose the PDF.', 'Wait while each page is converted.', 'Download the ZIP containing page-1.jpg, page-2.jpg and so on.'],
    f: [['Is the JPG quality good?', 'Pages are rendered at twice the PDF size, which is sharp enough for most screens and printing.'], ['Can I convert only some pages?', 'Not directly. Use Extract Pages first to make a PDF with just those pages, then convert it.']],
    r: ['scan', 'extract', 'imgcompress'] },
  compress: { t: 'Compress PDF Online Free – Reduce PDF File Size | LocalTools',
    d: 'Compress PDF online for free with Extreme, Recommended or Less compression and a quality slider. See the new size before you download. No upload, works in your browser.',
    h: 'Compress PDF online for free',
    p: 'Make a PDF smaller so it is easy to email or upload. Choose Extreme, Recommended or Less compression, or set the image quality yourself with the slider. Smart mode shrinks the photos and scans inside your PDF, merges duplicate objects, removes unused data and keeps the text selectable. This free PDF compressor works online in your browser, so you can reduce PDF size without uploading your file.',
    s: ['Choose the PDF you want to shrink.', 'Pick Extreme, Recommended or Less compression, or move the quality slider.', 'Press Compress, check the new size and download the smaller PDF.'],
    f: [['How much smaller will my PDF get?', 'PDFs with photos or scanned pages often shrink by 40 to 90 percent, and merged PDFs with repeated fonts or images shrink a lot too. A PDF that is mostly text and fonts has little to remove, so savings there are small.'], ['Will I lose selectable text?', 'Not in Smart mode, which keeps text, links and layout. The "Pages as images" mode is meant for scanned PDFs and turns each page into a picture.']],
    r: ['merge', 'split', 'pdf2jpg'] },
  word2pdf: { t: 'Word to PDF Converter Online Free (DOCX to PDF) | LocalTools',
    d: 'Convert Word DOCX to PDF online for free. Preview your document and save it as PDF from your browser. No upload, no sign-up.',
    h: 'Convert Word to PDF online (DOCX to PDF)',
    p: 'Open a .docx file and save it as a PDF without installing Word. Text, headings, lists, tables and images are shown in a preview, and your browser saves it as PDF. It is a quick free Word to PDF converter that keeps your document on your device. Complex layouts may look different from Word.',
    s: ['Choose your .docx file.', 'Check the preview.', 'Press Save as PDF and choose "Save as PDF" as the printer.'],
    f: [['Will the PDF look exactly like my Word file?', 'Basic formatting is kept. Headers, footers, exact fonts and complex layouts can differ.'], ['Does it support .doc files?', 'No. Only .docx files are supported. Save older .doc files as .docx in Word first.']],
    r: ['merge', 'organize', 'scan'] },
  imgcompress: { t: 'Compress Image Online Free – Reduce JPG, PNG & WebP Size | LocalTools',
    d: 'Compress images online for free. Reduce JPG, PNG and WebP file size with a quality slider and see the savings. No upload, bulk supported.',
    h: 'Compress images online for free',
    p: 'Reduce image file size with a quality slider and see the saving right away. This free image compressor handles JPG, PNG and WebP images and saves them as smaller JPG or WebP files. Compress image online without uploading, and compress many images at once.',
    s: ['Add one or more images.', 'Drag the quality slider until the size and look are right.', 'Download each image, or all of them as a ZIP.'],
    f: [['What quality should I choose?', '70 to 85 usually looks the same as the original and gives large savings. Lower it until you see a difference.'], ['Why did my PNG get smaller or larger?', 'Output is JPG or WebP. Photos shrink a lot. Screenshots with flat colours can grow, so try WebP.']],
    r: ['resize', 'imgconvert', 'exif'] },
  imgconvert: { t: 'Image Converter Online – PNG to JPG, WebP to PNG, AVIF | LocalTools',
    d: 'Convert images online for free: PNG to JPG, JPG to PNG, WebP to JPG, AVIF to JPG. Bulk conversion, no upload, works in your browser.',
    h: 'Convert images online: PNG, JPG, WebP, AVIF',
    p: 'Convert PNG to JPG, JPG to PNG, WebP to JPG, AVIF to JPG and more, in bulk. Pick the output format and quality, and download the results. This free image converter works in your browser, so images are never uploaded.',
    s: ['Add one or more images.', 'Choose JPG, PNG or WebP as the output.', 'Download each file or all as a ZIP.'],
    f: [['Can I convert WebP to JPG or PNG?', 'Yes. Add the WebP files and choose JPG or PNG.'], ['Does it open AVIF files?', 'Yes, if your browser can display AVIF images. Current versions of Chrome, Edge and Firefox can.']],
    r: ['imgcompress', 'resize', 'exif'] },
  exif: { t: 'Remove EXIF Data from Photos Online Free | LocalTools',
    d: 'Remove EXIF metadata, GPS location and camera info from photos online for free. Bulk, no upload, works in your browser.',
    h: 'Remove EXIF data and metadata from photos',
    p: 'Photos can contain GPS location, camera model and the time they were taken. This free EXIF remover strips that metadata by re-encoding the image pixels in your browser. Delete photo metadata online without uploading the picture.',
    s: ['Add one or more photos.', 'Wait for the clean copies to appear.', 'Download them, one by one or as a ZIP.'],
    f: [['What does removing EXIF data do?', 'It removes hidden details such as GPS coordinates, device model and timestamps before you share a photo.'], ['Does it reduce image quality?', 'JPEG and WebP images are re-encoded at high quality, so there can be a very slight loss.']],
    r: ['imgcompress', 'resize', 'imgconvert'] },
  resize: { t: 'Resize & Crop Image Online Free | LocalTools',
    d: 'Resize and crop images online for free. Set exact pixels or percentage, lock aspect ratio, center crop. No upload, works in your browser.',
    h: 'Resize and crop images online',
    p: 'Resize an image to exact pixel sizes or by percentage, keep the aspect ratio locked, and crop it from the centre or to custom coordinates. This free image resizer and cropper runs in your browser, so your picture is not uploaded.',
    s: ['Choose an image.', 'Set the width and height, or switch to percentage. Turn on Crop if needed.', 'Pick JPG, PNG or WebP and press Download.'],
    f: [['How do I resize without stretching the picture?', 'Keep "Lock aspect ratio" ticked and change one side. The other follows automatically.'], ['How do I make a square crop?', 'Enable crop, choose 1:1 and press Center crop.']],
    r: ['imgcompress', 'imgconvert', 'exif'] },
  json: { t: 'JSON Formatter & Validator Online – Beautify JSON | LocalTools',
    d: 'Format, validate and minify JSON online for free. Syntax highlighting and a collapsible tree view. Runs in your browser, nothing is uploaded.',
    h: 'JSON formatter, validator and beautifier online',
    p: 'Paste JSON to format it, check that it is valid and minify it. See errors instantly, read the result with syntax highlighting, or explore a collapsible tree view. This free JSON beautifier runs entirely in your browser, so private data stays with you.',
    s: ['Paste your JSON into the box.', 'Press Beautify, Minify or Tree view.', 'Copy the result.'],
    f: [['How do I validate JSON?', 'Press any button. If the JSON is invalid, the error message tells you what went wrong.'], ['Can it handle large JSON?', 'Yes, within your browser memory. Very large files can be slow in tree view.']],
    r: ['codemin', 'base64', 'diff'] },
  codemin: { t: 'JS, CSS & HTML Minifier Online – Minify & Format Code | LocalTools',
    d: 'Minify or beautify JavaScript, CSS and HTML online for free. Shrink file size or make minified code readable. Runs in your browser.',
    h: 'JavaScript, CSS and HTML minifier and formatter',
    p: 'Minify JavaScript, CSS and HTML to shrink file size, or format (beautify) minified code so it is readable again. This free online minifier and code formatter runs in your browser, so your source code is not uploaded.',
    s: ['Choose JavaScript, CSS or HTML.', 'Paste your code.', 'Press Minify or Format and copy the result.'],
    f: [['How is JavaScript minified?', 'JavaScript is compressed and variable names are shortened with the Terser minifier.'], ['Is the HTML minifier safe for every page?', 'It is basic. It does not protect whitespace inside pre blocks or inline scripts, so test the output.']],
    r: ['json', 'diff', 'base64'] },
  jwt: { t: 'JWT Decoder Online – Decode JSON Web Tokens | LocalTools',
    d: 'Decode JWT online for free. Read the header, payload and expiry time of a JSON Web Token. Runs in your browser, the token is never sent anywhere.',
    h: 'JWT decoder online',
    p: 'Decode a JSON Web Token to read its header and payload and see the issued, not-before and expiry times as normal dates. This free JWT decoder works in your browser and your token is never sent anywhere. It does not verify the signature.',
    s: ['Paste your JWT, with or without the "Bearer " prefix.', 'Read the decoded header and payload.', 'Check the expiry status shown below.'],
    f: [['Does this verify the JWT signature?', 'No. It only decodes the token. Verify signatures on your server with your secret or public key.'], ['Is it safe to paste a real token?', 'Decoding happens in your browser only. Still, avoid pasting live production tokens into any website you do not control.']],
    r: ['base64', 'json', 'pwd'] },
  base64: { t: 'Base64 Encode & Decode Online – Image to Base64 | LocalTools',
    d: 'Base64 encoder and decoder online for free. UTF-8 text, plus image and file to Base64 data URI. Runs in your browser, nothing is uploaded.',
    h: 'Base64 encode and decode online',
    p: 'Encode text to Base64 or decode Base64 back to text, with full UTF-8 support. You can also turn an image or any file into a Base64 data URI. This free Base64 tool runs in your browser, so nothing is uploaded.',
    s: ['Paste text or Base64 into the box.', 'Press Encode or Decode.', 'To encode a file or image, drop it in the file box and copy the data URI.'],
    f: [['Can I convert an image to Base64?', 'Yes. Drop the image in the file box and copy the data URI that appears.'], ['Does it support Unicode and emoji?', 'Yes. Text is converted as UTF-8 before encoding.']],
    r: ['jwt', 'json', 'codemin'] },
  diff: { t: 'Diff Checker Online – Compare Two Texts or Code | LocalTools',
    d: 'Compare two texts or code files online for free. See added and removed lines with changed words highlighted. Runs in your browser.',
    h: 'Diff checker: compare two texts online',
    p: 'Paste two versions of a text or code and see what changed line by line, with the changed words highlighted inside each line. This free text compare tool runs in your browser, so your content stays private.',
    s: ['Paste the original text on the left and the changed text on the right.', 'Press Compare.', 'Read the added and removed lines.'],
    f: [['Does it highlight changes inside a line?', 'Yes. Changed words are highlighted within modified lines.'], ['Is there a size limit?', 'Very large inputs are refused to keep your browser responsive.']],
    r: ['json', 'codemin', 'base64'] },
  qr: { t: 'QR Code Generator Free – URL, Text & Wi-Fi | LocalTools',
    d: 'Free QR code generator for links, text and Wi-Fi. Download as PNG or SVG. No sign-up, no expiry, made in your browser.',
    h: 'Free QR code generator: URL, text and Wi-Fi',
    p: 'Create a QR code for a link, plain text or Wi-Fi network, and download it as PNG or SVG. This free QR code generator has no sign-up and no expiry, and the code is made in your browser.',
    s: ['Choose URL / Text or Wi-Fi.', 'Enter the content.', 'Download the QR code as PNG or SVG.'],
    f: [['Does the QR code expire?', 'No. The QR code contains your data directly, so it works as long as that data is valid.'], ['Which error correction level should I pick?', 'M works for most uses. Choose H if the code will be printed small or may get damaged.']],
    r: ['pwd', 'base64', 'json'] },
  pwd: { t: 'Password Generator & UUID Generator Online | LocalTools',
    d: 'Generate strong random passwords and UUID v4 online for free. Choose length and characters. Made in your browser, nothing is sent anywhere.',
    h: 'Strong password generator and UUID v4 generator',
    p: 'Generate random passwords with the length and characters you choose, and see the strength in bits. You can also create UUID v4 identifiers in bulk. Everything is generated in your browser with secure randomness and nothing is sent anywhere.',
    s: ['Set the password length and character types.', 'Press Regenerate and Copy password.', 'For UUIDs, enter a count and press Generate.'],
    f: [['How long should a password be?', 'At least 14 characters for normal accounts, and 20 or more for important ones. Use a password manager to store them.'], ['Are the passwords really random?', 'Yes. They use your browser secure random generator.']],
    r: ['qr', 'jwt', 'base64'] },
  contact: { t: 'Contact & Support | LocalTools', d: 'Contact the maker of LocalTools, send feedback or request a new free tool.' },
};

const missing = tools.filter(t => !SEO[t.id]).map(t => t.id);
if (missing.length) console.warn('WARNING: no SEO entry for', missing.join(', '), '(they get a generic title; add them to SEO in build.js)');

const seoSection = x => `<section id="seo">
  <h1>${esc(x.h)}</h1>
  <p>${esc(x.p)}</p>
  <h2>How to use it</h2>
  <ol>${x.s.map(i => `<li>${esc(i)}</li>`).join('')}</ol>
  <h2>Frequently asked questions</h2>
  ${[...x.f, PRIV].map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n  ')}
  <h2>Related tools</h2>
  <ul>${x.r.filter(id => byId[id]).map(id => `<li><a href="../${id}/">${esc(byId[id].name)}</a></li>`).join('')}</ul>
</section>`;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), src);                       // home page keeps the general About section
if (fs.existsSync(path.join(__dirname, 'public'))) fs.cpSync(path.join(__dirname, 'public'), OUT, { recursive: true });
const STATIC = /^(robots\.txt|google[\w-]*\.html|favicon[\w.-]*|CNAME|\.nojekyll|[\w-]+\.(png|jpg|jpeg|svg|ico|webp|webmanifest))$/i;
for (const f of fs.readdirSync(__dirname)) {
  if (STATIC.test(f) && fs.statSync(path.join(__dirname, f)).isFile()) { fs.copyFileSync(path.join(__dirname, f), path.join(OUT, f)); console.log('copied', f); }
}

// IndexNow: publish the key file (its content is just the key) at the site root so Bing/Yandex can verify ownership.
const IK = process.env.INDEXNOW_KEY;
if (IK) {
  if (!/^[A-Za-z0-9-]{8,128}$/.test(IK)) throw new Error('INDEXNOW_KEY must be 8-128 characters: letters, digits or dashes');
  fs.writeFileSync(path.join(OUT, IK + '.txt'), IK);
  console.log('wrote IndexNow key file', IK + '.txt');
}

const pages = [...tools, { id: 'contact', name: 'Contact & Support', desc: 'Get in touch or support LocalTools' }];
for (const t of pages) {
  const x = SEO[t.id] || { t: `${t.name} – Free & Private | LocalTools`, d: `${t.name}: ${t.desc}. Free, runs 100% in your browser.` };
  const url = BASE + t.id + '/';
  const html = src
    .replace('<meta name="page" content="">', `<meta name="page" content="${t.id}">`)
    .replace('<meta name="root" content="">', '<meta name="root" content="../">')
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(x.t)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(x.d)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(x.t)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(x.d)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`)
    .replace('"name": "LocalTools",', `"name": ${JSON.stringify(t.name + ' – LocalTools')},`)
    .replace(/"url": "[^"]*"/, `"url": "${url}"`)
    .replace(/("description": )"[^"]*"/, `$1${JSON.stringify(x.d)}`)
    // the generic About block is replaced by content specific to this tool (or removed on the contact page)
    .replace(/<section id="about">[\s\S]*?<\/section>/, SEO[t.id] && SEO[t.id].p ? seoSection(x) : '')
    .replace(/src="(logo[\w-]*\.png)"/g, 'src="../$1"')   // header logo path on tool pages
    .replace(/href="\.\/"/g, 'href="../"')          // static links: ./ → ../   and   json/ → ../json/
    .replace(/href="(\w+)\/"/g, 'href="../$1/"');
  fs.mkdirSync(path.join(OUT, t.id), { recursive: true });
  fs.writeFileSync(path.join(OUT, t.id, 'index.html'), html);
}
const urls = [BASE, ...pages.map(t => BASE + t.id + '/')];
fs.writeFileSync(path.join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Generated ${pages.length + 1} pages + sitemap.xml in _site/ for ${BASE}`);
