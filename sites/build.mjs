import { build } from 'esbuild';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'public');
const output = resolve(process.env.ACCESSHUB_SITES_DIST || join(root, 'dist'));
const manifestPath = resolve(process.env.ACCESSHUB_SITES_MANIFEST || join(root, '.openai', 'hosting.json'));
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
if (!manifest.project_id || manifest.d1 !== 'DB' || manifest.r2 !== 'BUCKET' || manifest.static) {
  throw new Error('Sites needs a project ID and the DB and BUCKET storage bindings.');
}

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2'
};
const files = await readdir(source, { recursive: true, withFileTypes: true });
const entries = await Promise.all(files.filter(file => file.isFile() && types[extname(file.name)]).map(async file => {
  const path = join(file.parentPath, file.name);
  const extension = extname(path);
  const url = '/' + relative(source, path).split(sep).join('/');
  const type = types[extension];
  const binary = ['.png', '.webp', '.woff2'].includes(extension);
  const bytes = await readFile(path);
  let body = bytes.toString(binary ? 'base64' : 'utf8');
  if (url === '/index.html') body = body.replace('</head>', '  <meta name="accesshub-identity" content="sites">\n</head>');
  return [url === '/index.html' ? '/' : url, { type, binary, body }];
}));

const bundle = join(output, 'server', 'index.js');
await mkdir(dirname(bundle), { recursive: true });
await build({
  entryPoints: [join(root, 'sites', 'worker.mjs')],
  outfile: bundle,
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  external: ['node:crypto'],
  legalComments: 'none',
  plugins: [{
    name: 'accesshub-frontend',
    setup(builder) {
      builder.onResolve({ filter: /^accesshub-assets$/ }, () => ({ path: 'public', namespace: 'accesshub-frontend' }));
      builder.onLoad({ filter: /.*/, namespace: 'accesshub-frontend' }, () => ({
        contents: 'export default ' + JSON.stringify(Object.fromEntries(entries)),
        loader: 'js'
      }));
    }
  }]
});
const metadata = join(output, '.openai', 'hosting.json');
await mkdir(dirname(metadata), { recursive: true });
await writeFile(metadata, JSON.stringify(manifest, null, 2) + '\n');
console.log('Built Sites Worker and embedded ' + entries.length + ' public assets');
