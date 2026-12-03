/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Materials and shapes of the map, drawn on the fly: no image to load.

import * as THREE from 'three';

function context(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return g;
}

export interface PlanetLook { background?: string; indent?: boolean }

// A planet is made of bands of "frames", like lines of code or packets running across it.
export function planetTexture({ background = '#454c63', indent = false }: PlanetLook = {}): THREE.Texture {
  const g = context(512, 256);
  g.fillStyle = background;
  g.fillRect(0, 0, 512, 256);
  for (let y = 5; y < 256; y += 7) {
    let x = Math.random() * 40 + (indent ? Math.floor(Math.random() * 4) * 12 : 0);
    while (x < 512) {
      const w = 4 + Math.random() * 40;
      const v = 140 + Math.random() * 115;
      g.fillStyle = `rgba(${v},${v},${v},${0.3 + Math.random() * 0.55})`;
      g.fillRect(x, y, w, 3);
      x += w + 5 + Math.random() * 12;
      if (Math.random() < 0.1) x += 40 + Math.random() * 120;
    }
  }
  const t = new THREE.CanvasTexture(g.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function haloTexture(): THREE.Texture {
  const g = context(128, 128);
  const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  d.addColorStop(0, 'rgba(255,255,255,1)');
  d.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  d.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(g.canvas);
}

// What a node can look like when it is not a planet.
export const SHAPES = {
  box: (r: number) => new THREE.BoxGeometry(r * 1.5, r * 1.5, r * 1.5),
  octahedron: (r: number) => new THREE.OctahedronGeometry(r * 1.15),
  dodecahedron: (r: number) => new THREE.DodecahedronGeometry(r * 1.05),
  icosahedron: (r: number) => new THREE.IcosahedronGeometry(r * 1.1),
  torus: (r: number) => new THREE.TorusGeometry(r * 0.9, r * 0.3, 14, 48),
  ring: (r: number) => new THREE.TorusGeometry(r * 0.9, r * 0.16, 12, 48),
  cylinder: (r: number) => new THREE.CylinderGeometry(r * 0.85, r * 0.85, r * 1.3, 32),
  knot: (r: number) => new THREE.TorusKnotGeometry(r * 0.75, r * 0.22, 120, 14),
  cone: (r: number) => new THREE.ConeGeometry(r * 0.85, r * 1.6, 32),
};
export type Shape = keyof typeof SHAPES;
