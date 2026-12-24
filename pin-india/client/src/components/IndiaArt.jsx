import { useEffect, useState } from 'react';
import { loadGeo } from '../lib/geo.js';

const WIDTH = 300;
const HEIGHT = 338;
const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * (180 / Math.PI);
const TOP = mercator(37.3);
const SCALE = HEIGHT / (TOP - mercator(6.5));
const project = ([lng, lat]) => [(lng - 67.9) * SCALE, (TOP - mercator(lat)) * SCALE];

const PINS = [
  { at: [77.2, 28.6], color: '#ff9933' },
  { at: [72.9, 19.1], color: '#ffffff' },
  { at: [91.7, 26.1], color: '#ffd23f' },
  { at: [78.1, 9.9], color: '#ff5d73' },
];

/** The country outline with a few falling pins, for the home screen. */
export default function IndiaArt({ className }) {
  const [path, setPath] = useState('');
  useEffect(() => {
    let live = true;
    loadGeo('india-outline')
      .then((geo) => {
        const rings = geo.geometries.flatMap((g) =>
          g.type === 'MultiPolygon' ? g.coordinates.flat() : g.coordinates);
        const d = rings
          .map((r) => `M${r.map((c) => project(c).map((n) => n.toFixed(1)).join(' ')).join('L')}Z`)
          .join('');
        if (live) setPath(d);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return (
    <svg viewBox={`-6 -14 ${WIDTH + 24} ${HEIGHT + 24}`} className={className} aria-hidden="true">
      <path d={path} fill="#17696a" stroke="var(--color-teal)" strokeWidth="1.2" strokeLinejoin="round" />
      {path && PINS.map(({ at, color }, i) => {
        const [x, y] = project(at);
        return (
          <g key={color} transform={`translate(${x - 14.4} ${y - 36}) scale(0.8)`}>
            <g className="pin-body" style={{ '--delay': `${0.3 + i * 0.2}s` }}>
              <path d="M18 45S34 28 34 17A16 16 0 0 0 2 17C2 28 18 45 18 45Z" fill={color}
                stroke="var(--color-navy)" strokeWidth="2" />
              <circle cx="18" cy="17" r="6" fill="var(--color-navy)" />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
