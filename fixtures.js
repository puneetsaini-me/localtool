// Generates test files in memory: no binary fixtures to commit.
const { PDFDocument } = require('pdf-lib');
const JSZip = require('jszip');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');

/** PDF with n pages; page i is (base + 10*i) pts wide so order is checkable. */
async function makePdf(n, base = 200) {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) {
    const p = d.addPage([base + 10 * i, 400]);
    p.drawText(`Page ${i + 1}`, { x: 20, y: 200, size: 24 });
  }
  return Buffer.from(await d.save());
}

/** Single-page PDF holding a large noisy image: shrinks a lot when pages are re-encoded as JPEG. */
async function makeImagePdf() {
  const d = await PDFDocument.create();
  const img = await d.embedPng(makePng(900, 700));
  d.addPage([595, 842]).drawImage(img, { x: 20, y: 100, width: 555, height: 600 });
  return Buffer.from(await d.save());
}

/** Single-page PDF holding a large photo-like JPEG. */
async function makeJpegPdf() {
  const d = await PDFDocument.create();
  const img = await d.embedJpg(Buffer.from(jpeg.encode({ data: noise(1600, 1200), width: 1600, height: 1200 }, 95).data));
  d.addPage([595, 842]).drawImage(img, { x: 20, y: 150, width: 555, height: 416 });
  return Buffer.from(await d.save());
}

/** The same image-heavy PDF merged 4 times, so every page carries its own copy of the image. */
async function makeMergedPdf() {
  const src = await PDFDocument.load(await makeImagePdf()), out = await PDFDocument.create();
  for (let i = 0; i < 4; i++) (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
  return Buffer.from(await out.save());
}

function noise(w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.random() * 255; data[i + 1] = Math.random() * 255; data[i + 2] = Math.random() * 255; data[i + 3] = 255;
  }
  return data;
}
const makePng = (w = 200, h = 100) => { const p = new PNG({ width: w, height: h }); p.data = noise(w, h); return PNG.sync.write(p); };

/** JPEG that carries a recognisable fake EXIF/GPS payload. */
function makeJpegWithExif(w = 120, h = 80) {
  const base = Buffer.from(jpeg.encode({ data: noise(w, h), width: w, height: h }, 90).data);
  const payload = Buffer.concat([
    Buffer.from('Exif\0\0'), Buffer.from('MM\x00\x2a\x00\x00\x00\x08\x00\x00\x00\x00\x00\x00', 'binary'), Buffer.from('SECRET_GPS_MARKER'),
  ]);
  const len = Buffer.alloc(2); len.writeUInt16BE(payload.length + 2);
  return Buffer.concat([base.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, payload, base.subarray(2)]);
}

/** Minimal valid .docx containing the given paragraphs. */
async function makeDocx(paras) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras.map(t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
}

const b64url = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const makeJwt = payload => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.signature`;

module.exports = { makePdf, makeImagePdf, makeMergedPdf, makeJpegPdf, makePng, makeJpegWithExif, makeDocx, makeJwt };
