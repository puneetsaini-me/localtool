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
tools.push({ id: 'contact', name: 'Contact & Support', desc: 'Get in touch or support LocalTools' });
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), src);                       // home page
if (fs.existsSync(path.join(__dirname, 'public'))) fs.cpSync(path.join(__dirname, 'public'), OUT, { recursive: true });
// Root-level static files that must be served as-is: robots.txt, Google verification file, favicon, CNAME, images...
const STATIC = /^(robots\.txt|google[\w-]*\.html|favicon[\w.-]*|CNAME|\.nojekyll|[\w-]+\.(png|jpg|jpeg|svg|ico|webp|webmanifest))$/i;
for (const f of fs.readdirSync(__dirname)) {
  if (STATIC.test(f) && fs.statSync(path.join(__dirname, f)).isFile()) { fs.copyFileSync(path.join(__dirname, f), path.join(OUT, f)); console.log('copied', f); }
}

for (const t of tools) {
  const url = BASE + t.id + '/';
  const title = `${t.name} – Free & Private | LocalTools`;
  const desc = `${t.name}: ${t.desc}. Free, runs 100% in your browser. Your files never leave your device.`;
  const html = src
    .replace('<meta name="page" content="">', `<meta name="page" content="${t.id}">`)
    .replace('<meta name="root" content="">', '<meta name="root" content="../">')
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(desc)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`)
    .replace(/href="\.\/"/g, 'href="../"')          // static links: ./ → ../   and   json/ → ../json/
    .replace(/href="(\w+)\/"/g, 'href="../$1/"');
  fs.mkdirSync(path.join(OUT, t.id), { recursive: true });
  fs.writeFileSync(path.join(OUT, t.id, 'index.html'), html);
}
const urls = [BASE, ...tools.map(t => BASE + t.id + '/')];
fs.writeFileSync(path.join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Generated ${tools.length + 1} pages + sitemap.xml in _site/ for ${BASE}`);
