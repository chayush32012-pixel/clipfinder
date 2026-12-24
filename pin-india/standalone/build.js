import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const path = (p) => fileURLToPath(new URL(p, import.meta.url));

function swap(code, from, to) {
  if (!code.includes(from)) throw new Error(`Standalone build: source changed, cannot find ${from}`);
  return code.replace(from, () => to);
}

/** A single file cannot serve /r/CODE, so share links use #CODE instead. */
const hashLinks = {
  name: 'hash-links',
  enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('client/src/index.css')) {
      return swap(code, "@import 'tailwindcss';", `@import 'tailwindcss' source('${path('../client/src')}');`);
    }
    if (id.endsWith('lib/game.js')) {
      const out = swap(code, 'window.location.pathname.match(/^\\/r\\/([A-Za-z0-9]{6})\\/?$/)',
        'window.location.hash.match(/^#([A-Za-z0-9]{6})$/)');
      return swap(out, "window.history.replaceState(null, '', path)",
        "window.history.replaceState(null, '', path === '/' ? window.location.href.split('#')[0] : `#${path.slice(3)}`)");
    }
    if (id.endsWith('screens/Home.jsx')) {
      return swap(code, "window.history.replaceState(null, '', '/')",
        "window.history.replaceState(null, '', window.location.href.split('#')[0])");
    }
    if (id.endsWith('screens/Lobby.jsx')) {
      return swap(code, '`${window.location.origin}/r/${code}`', "`${window.location.href.split('#')[0]}#${code}`");
    }
    return undefined;
  },
};

const { output } = await build({
  root: path('.'),
  configFile: false,
  logLevel: 'warn',
  plugins: [hashLinks, react(), tailwindcss()],
  resolve: {
    alias: {
      'node:crypto': path('./shims/crypto.js'),
      'node:fs': path('./shims/fs.js'),
      'socket.io-client': path('./socket.js'),
    },
  },
  build: {
    write: false,
    assetsInlineLimit: 1e8,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});

const scripts = output.filter((o) => o.type === 'chunk');
if (scripts.length !== 1) throw new Error('Standalone build: expected one script');
const css = output.filter((o) => o.fileName.endsWith('.css')).map((o) => o.source).join('')
  // Every current browser reads woff2, so leave the older font copies out.
  .replace(/,?url\(data:font\/woff;base64,[^)]*\)\s*format\(["']?woff["']?\)/g, '');
const icon = encodeURIComponent(readFileSync(path('../client/public/pin.svg'), 'utf8'));

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b1230">
<meta name="description" content="Drop a pin on a blank map of India and beat your friends on accuracy.">
<link rel="icon" href="data:image/svg+xml,${icon}">
<title>Pin India</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${scripts[0].code.replaceAll('</script', '<\\/script')}</script>
</body>
</html>
`;
mkdirSync(path('./dist'), { recursive: true });
writeFileSync(path('./dist/index.html'), html);
console.log(`standalone/dist/index.html  ${(html.length / 1e6).toFixed(2)} MB`);
