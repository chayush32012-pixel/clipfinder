import states from '../client/public/geo/india-states.json';
import outline from '../client/public/geo/india-outline.json';

// The map is inside the file, so there is nothing to download.
const files = { '/geo/india-states.json': states, '/geo/india-outline.json': outline };
const download = window.fetch.bind(window);
window.fetch = (url, options) =>
  files[url] ? Promise.resolve({ ok: true, json: async () => files[url] }) : download(url, options);

// Opening another invite link in this tab only changes the part after #.
window.addEventListener('hashchange', () => window.location.reload());

import('../client/src/main.jsx');
