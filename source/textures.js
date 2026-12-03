/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Matières et formes de la carte, dessinées à la volée : aucune image à charger.

import * as THREE from 'three';

// La planète est faite de bandes de « trames », comme des lignes de code ou des paquets qui la traversent.
export function texturePlanete({ fond = '#454c63', indentation = false } = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = fond;
  g.fillRect(0, 0, 512, 256);
  for (let y = 5; y < 256; y += 7) {
    let x = Math.random() * 40 + (indentation ? Math.floor(Math.random() * 4) * 12 : 0);
    while (x < 512) {
      const w = 4 + Math.random() * 40;
      const v = 140 + Math.random() * 115;
      g.fillStyle = `rgba(${v},${v},${v},${0.3 + Math.random() * 0.55})`;
      g.fillRect(x, y, w, 3);
      x += w + 5 + Math.random() * 12;
      if (Math.random() < 0.1) x += 40 + Math.random() * 120;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function textureHalo() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  d.addColorStop(0, 'rgba(255,255,255,1)');
  d.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  d.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Les formes possibles d'un nœud qui n'est pas une planète.
export const FORMES = {
  boite: (r) => new THREE.BoxGeometry(r * 1.5, r * 1.5, r * 1.5),
  octaedre: (r) => new THREE.OctahedronGeometry(r * 1.15),
  dodecaedre: (r) => new THREE.DodecahedronGeometry(r * 1.05),
  icosaedre: (r) => new THREE.IcosahedronGeometry(r * 1.1),
  tore: (r) => new THREE.TorusGeometry(r * 0.9, r * 0.3, 14, 48),
  anneau: (r) => new THREE.TorusGeometry(r * 0.9, r * 0.16, 12, 48),
  cylindre: (r) => new THREE.CylinderGeometry(r * 0.85, r * 0.85, r * 1.3, 32),
  noeud: (r) => new THREE.TorusKnotGeometry(r * 0.75, r * 0.22, 120, 14),
  cone: (r) => new THREE.ConeGeometry(r * 0.85, r * 1.6, 32),
};
