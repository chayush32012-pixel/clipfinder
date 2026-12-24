import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { formatKm } from '../lib/format.js';
import { loadGeo } from '../lib/geo.js';

const INDIA = L.latLngBounds([6.7, 68.1], [37.1, 97.4]);
// Room around the pins for their labels, in pixels.
const REVEAL_FIT = { paddingTopLeft: [80, 76], paddingBottomRight: [80, 48], maxZoom: 8 };
const COUNTRY_FIT = { padding: [12, 12] };
const LIMIT = L.latLngBounds([-4, 55], [46, 110]);

function pinIcon({ color, letter, delay = 0 }) {
  const el = document.createElement('div');
  el.innerHTML = `<svg viewBox="0 0 36 46" aria-hidden="true">
    <ellipse class="pin-shadow" cx="18" cy="45" rx="8" ry="3" fill="#000" opacity=".35"/>
    <g class="pin-body">
      <path d="M18 45S34 28 34 17A16 16 0 0 0 2 17C2 28 18 45 18 45Z" stroke="#0b1230" stroke-width="2"/>
      <text x="18" y="23.5" text-anchor="middle" font-size="18" font-weight="700" fill="#0b1230"></text>
    </g></svg>`;
  el.style.setProperty('--delay', `${delay}s`);
  el.querySelector('path').setAttribute('fill', color);
  el.querySelector('text').textContent = letter; // nicknames are never parsed as HTML
  return L.divIcon({ html: el, className: 'pin', iconSize: [36, 46], iconAnchor: [18, 45] });
}

function targetIcon() {
  return L.divIcon({
    className: 'target',
    iconSize: [34, 34],
    html: `<svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="#ff9933" stroke="#fff" stroke-width="3"/>
      <path d="m17 7.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" fill="#0b1230"/></svg>`,
  });
}

function label(text) {
  const el = document.createElement('span');
  el.textContent = text;
  return el;
}

const letterOf = (player) => [...player.nickname][0].toUpperCase();

/**
 * Blank map of India.
 *  - During a round: tap to drop `pin`, drag it to adjust, `onPin` reports the position.
 *  - With `reveal`: the answer, every player's pin and a line for each distance.
 */
export default function MapView({ roundKey, me, pin, locked, onPin, reveal, players }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const viewRef = useRef([INDIA, COUNTRY_FIT]);
  const touchedRef = useRef(false); // has the player moved the map in this view?
  const live = useRef({});
  live.current = { locked: locked || Boolean(reveal), onPin };
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Create the map once.
  useEffect(() => {
    const box = boxRef.current;
    const map = L.map(box, {
      zoomControl: false,
      zoomSnap: 0.25,
      zoomDelta: 0.75,
      wheelPxPerZoomLevel: 90,
      doubleClickZoom: false, // two quick taps should move the pin, not zoom
      maxZoom: 10,
      maxBounds: LIMIT,
      maxBoundsViscosity: 0.8,
      renderer: L.canvas({ padding: 0.6 }),
    });
    map.attributionControl.setPrefix(false).addAttribution(
      'Boundaries: <a href="https://github.com/datameet/maps" target="_blank" rel="noreferrer">DataMeet</a> (CC BY 4.0)',
    );
    L.control.zoom({ position: 'topright' }).addTo(map);
    mapRef.current = map;

    const drop = (latlng) => {
      if (!live.current.locked) live.current.onPin?.({ lat: latlng.lat, lng: latlng.lng });
    };
    map.on('click', (e) => drop(e.latlng));
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.target !== box) return;
      e.preventDefault();
      drop(map.getCenter());
    };
    box.addEventListener('keydown', onKey);

    const onTouch = () => {
      touchedRef.current = true;
    };
    const inputs = ['pointerdown', 'wheel', 'keydown'];
    inputs.forEach((type) => box.addEventListener(type, onTouch, { passive: true }));

    // Refit whenever the layout changes: rotation, or the results panel opening.
    const fit = () => {
      map.invalidateSize({ animate: false });
      map.setMinZoom(Math.min(map.getBoundsZoom(INDIA), 5) - 0.25);
      if (touchedRef.current) return; // keep the player's own zoom and position
      const [bounds, options] = viewRef.current;
      map.fitBounds(bounds, { ...options, animate: false });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);

    return () => {
      observer.disconnect();
      box.removeEventListener('keydown', onKey);
      inputs.forEach((type) => box.removeEventListener(type, onTouch));
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Land, faint state borders and the country outline.
  useEffect(() => {
    let layers = [];
    let stopped = false;
    setFailed(false);
    Promise.all([loadGeo('india-states'), loadGeo('india-outline')])
      .then(([states, outline]) => {
        const map = mapRef.current;
        if (stopped || !map) return;
        layers = [
          L.geoJSON(states, {
            interactive: false,
            style: { color: '#ffffff', opacity: 0.28, weight: 0.8, fillColor: '#17696a', fillOpacity: 1 },
          }),
          L.geoJSON(outline, {
            interactive: false,
            style: { color: '#2fd3bd', weight: 1.8, fill: false },
          }),
        ];
        layers.forEach((layer) => layer.addTo(map));
      })
      .catch(() => !stopped && setFailed(true));
    return () => {
      stopped = true;
      layers.forEach((layer) => layer.remove());
    };
  }, [attempt]);

  // Every round starts from the whole country.
  useEffect(() => {
    viewRef.current = [INDIA, COUNTRY_FIT];
    touchedRef.current = false;
    mapRef.current.fitBounds(INDIA, { ...COUNTRY_FIT, animate: false });
  }, [roundKey]);

  // The player's own pin during a round.
  const lat = pin?.lat;
  const lng = pin?.lng;
  const { color, nickname } = me;
  useEffect(() => {
    if (lat === undefined || reveal) return undefined;
    const marker = L.marker([lat, lng], {
      icon: pinIcon({ color, letter: letterOf({ nickname }) }),
      draggable: !live.current.locked,
      autoPan: true,
      keyboard: false,
    }).addTo(mapRef.current);
    marker.on('dragend', () => {
      const p = marker.getLatLng();
      live.current.onPin?.({ lat: p.lat, lng: p.lng });
    });
    markerRef.current = marker;
    return () => {
      marker.remove();
      markerRef.current = null;
    };
  }, [lat, lng, color, nickname, reveal]);

  useEffect(() => {
    if (locked) markerRef.current?.dragging?.disable();
  }, [locked]);

  // The answer and all pins.
  const shown = useRef(players);
  shown.current = players;
  useEffect(() => {
    if (!reveal) return undefined;
    const map = mapRef.current;
    const group = L.layerGroup().addTo(map);
    const svg = L.svg({ padding: 0.6 });
    const { place, guesses } = reveal;
    const target = [place.lat, place.lng];
    const bounds = L.latLngBounds([target]);

    guesses.forEach((guess, i) => {
      const player = shown.current.find((p) => p.id === guess.playerId);
      if (!guess.pin || !player) return;
      const at = [guess.pin.lat, guess.pin.lng];
      bounds.extend(at);
      L.polyline([at, target], {
        renderer: svg, color: player.color, weight: 2.5, dashArray: '6 7',
        interactive: false, className: 'guess-line',
      }).addTo(group);
      L.marker(at, {
        icon: pinIcon({ color: player.color, letter: letterOf(player), delay: i * 0.08 }),
        interactive: false,
        keyboard: false,
      })
        .bindTooltip(label(`${player.nickname}: ${formatKm(guess.distance)}`), {
          permanent: true,
          className: 'map-label',
          direction: 'top',
          offset: [0, -44],
        })
        .addTo(group);
    });
    L.marker(target, { icon: targetIcon(), interactive: false, keyboard: false, zIndexOffset: 1000 })
      .bindTooltip(label(place.name), {
        permanent: true, className: 'map-label is-target', direction: 'bottom', offset: [0, 16],
      })
      .addTo(group);

    viewRef.current = [bounds, REVEAL_FIT];
    touchedRef.current = false;
    map.flyToBounds(bounds, { ...REVEAL_FIT, duration: 0.8 });
    return () => {
      if (mapRef.current !== map) return; // the map itself was removed first
      map.stop();
      group.remove();
      svg.remove();
    };
  }, [reveal]);

  return (
    <div className={`relative isolate h-full w-full ${locked || reveal ? 'is-locked' : ''}`}>
      {/* Leaflet adds its own classes here, so this className must never change. */}
      <div
        ref={boxRef}
        role="application"
        aria-label="Blank map of India. Use the arrow keys to move, plus and minus to zoom, and Enter to drop your pin in the centre."
        className="h-full w-full"
      />
      <svg className="map-crosshair pointer-events-none absolute top-1/2 left-1/2 z-[1000] size-8 -translate-1/2"
        viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16 2v28M2 16h28" stroke="#fff" strokeWidth="2" />
      </svg>
      {failed && (
        <div className="absolute inset-0 z-[1000] grid place-content-center gap-3 bg-navy/90 p-6 text-center">
          <p>The map did not load.</p>
          <button type="button" className="cursor-pointer font-semibold text-teal underline"
            onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
