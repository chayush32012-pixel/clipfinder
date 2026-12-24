const cache = new Map();

/** Loads a boundary file once. A failed download can be tried again. */
export function loadGeo(name) {
  if (!cache.has(name)) {
    const request = fetch(`/geo/${name}.json`).then((res) => {
      if (!res.ok) throw new Error(`Map file ${name}: ${res.status}`);
      return res.json();
    });
    request.catch(() => cache.delete(name));
    cache.set(name, request);
  }
  return cache.get(name);
}
