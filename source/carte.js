/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// La carte 3D : des nœuds (planètes ou formes) et leurs lunes, des liens où circulent des particules, une caméra
// qui cadre ce qu'on choisit. Elle ne connaît que ses options ; ce que les nœuds veulent dire appartient à l'atlas.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { FORMES, textureHalo, texturePlanete } from './textures.js';
import { esc, serree } from './outils.js';

// Importance d'un nœud : opacité au repos, priorité et opacité de son nom, distance (en part de la distance de la vue
// initiale) au-delà de laquelle le nom s'efface, et jusqu'où. Rien ne disparaît, tout passe du vif au pâle.
const RANGS = {
  coeur: { poids: 1, priorite: 80, nom: 1, seuil: Infinity, plancher: 1 },
  normal: { poids: 1, priorite: 50, nom: 1, seuil: Infinity, plancher: 1 },
  courant: { poids: 0.8, priorite: 50, nom: 0.9, seuil: 0.934, plancher: 0.55 },
  contexte: { poids: 0.45, priorite: 30, nom: 0.6, seuil: 0.584, plancher: 0.32 },
};
const TYPE_LIEN = { trait: 'plein', opacite: 0.16, fantome: 0.035, particules: 2, taille: 0.95 };
const DECOR = {
  vue: { position: [-40, 40, 250], cible: [0, -4, 0] },
  distance: [10, 480],
  rotation: 0.25,
  brouillard: 0.0026,
  echelle: 1,
  etoiles: { nombre: 3000, rayon: 380 },
  nebuleuses: [[-200, 70, -360, 0x5b3cff, 460], [240, -90, -320, 0x00a0ff, 420], [40, 190, -440, 0xff3c8a, 330]],
  lumiere: 0.8,
  emission: 0.95,
  planete: {},
  voile: 1, // brume colorée derrière chaque nœud, qui fait apparaître les zones ; 0 = aucune
  nomsZones: true, // le nom de chaque zone au-dessus de son nœud le plus haut
  roles: false, // le rôle sous chaque nom, même au repos
  lunesParAnneau: 14,
};
const MUET = new Proxy({}, { get: () => () => {} });

/**
 * @param {object} o
 * @param {HTMLElement} o.conteneur élément positionné qui reçoit la toile
 * @param {Record<string, {nom: string, couleur: string}>} o.zones
 * @param {Record<string, object>} o.noeuds { nom, role, zone, position: [x, y, z], rayon, rang?, forme?, couleur?, ref?,
 *   lunes?: [{ nom, ref, rayon? }] } ; `forme` est une clé de FORMES, absente pour une planète
 * @param {object[]} o.liens { de, vers, type, label?, opacite?, particules?, taille? }
 * @param {Record<string, object>} o.typesLiens { nom, couleur?, trait: plein|tirets|points, opacite?, fantome?, allume? }
 * @param {object[]} o.anneaux { id, rayon, hauteur?, elements: [{ id, nom, role?, couleur, ref, noeuds: [id] }] }
 * @param {(cible: {type: string, id: string, i?: number}) => string} o.bulle contenu HTML de l'infobulle
 * @param {(ref: string) => void} o.ouvrir appelé au clic sur un nœud, une lune ou un élément d'anneau
 * @param {() => boolean} o.actif la carte est-elle à l'écran ? sinon le rendu dort
 * @param {() => boolean} o.occupe un parcours guidé tient-il la caméra ?
 */
export function creerCarte({
  conteneur, zones, noeuds: fiches, liens: listeLiens = [], typesLiens = {}, rangs = {}, anneaux = [], decor = {},
  son = MUET, bulle = () => '', ouvrir = () => {}, actif = () => true, occupe = () => false,
}) {
  const D = { ...DECOR, ...decor };
  const R = { ...RANGS, ...rangs };
  const types = Object.fromEntries(Object.entries(typesLiens).map(([id, t]) => [id, { ...TYPE_LIEN, ...t }]));
  const rangDe = (id) => R[fiches[id].rang || 'normal'];
  const zoneDe = (id) => zones[fiches[id].zone];
  const refDe = (id) => fiches[id].ref || id;

  const toile = document.createElement('canvas');
  toile.className = 'toile';
  const infobulle = document.createElement('div');
  infobulle.className = 'infobulle';
  const rendu = new THREE.WebGLRenderer({ canvas: toile, antialias: true, alpha: true });
  rendu.setPixelRatio(Math.min(devicePixelRatio, 2));
  rendu.outputColorSpace = THREE.SRGBColorSpace;
  const etiquettes = new CSS2DRenderer();
  etiquettes.domElement.className = `calque-etiquettes${D.roles ? ' avec-roles' : ''}`;
  conteneur.prepend(toile, etiquettes.domElement);
  conteneur.append(infobulle);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05070f, D.brouillard);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 3000);
  const VUE_INITIALE = { pos: new THREE.Vector3(...D.vue.position), cible: new THREE.Vector3(...D.vue.cible) };
  const RECUL = VUE_INITIALE.pos.distanceTo(VUE_INITIALE.cible);
  camera.position.copy(VUE_INITIALE.pos);
  const controles = new OrbitControls(camera, rendu.domElement);
  controles.target.copy(VUE_INITIALE.cible);
  controles.enableDamping = true;
  controles.dampingFactor = 0.06;
  controles.autoRotate = true;
  controles.autoRotateSpeed = D.rotation;
  controles.minDistance = D.distance[0];

  // ── Ciel
  scene.add(new THREE.AmbientLight(0xc4ceff, D.lumiere));
  const soleil = new THREE.DirectionalLight(0xffffff, 1.5);
  soleil.position.set(40, 60, 50);
  scene.add(soleil);
  const contre = new THREE.PointLight(0x6d5cff, 500, 260);
  contre.position.set(-50, -40, -50);
  scene.add(contre);
  const pos = new Float32Array(D.etoiles.nombre * 3);
  for (let i = 0; i < D.etoiles.nombre; i++) {
    const r = D.etoiles.rayon + Math.random() * 520;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
  }
  const geoEtoiles = new THREE.BufferGeometry();
  geoEtoiles.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const etoiles = new THREE.Points(geoEtoiles, new THREE.PointsMaterial({ color: 0xaab6ff, size: 1.6, transparent: true, opacity: 0.85, fog: false }));
  scene.add(etoiles);
  const HALO = textureHalo();
  const lueur = (couleur, opacite, extra = {}) => new THREE.Sprite(new THREE.SpriteMaterial({ map: HALO, color: couleur, transparent: true, opacity: opacite, blending: THREE.AdditiveBlending, depthWrite: false, ...extra }));
  for (const [x, y, z, c, s] of D.nebuleuses) {
    const sp = lueur(c, 0.15, { fog: false });
    sp.position.set(x, y, z);
    sp.scale.setScalar(s);
    scene.add(sp);
  }

  const TEX = texturePlanete(D.planete);
  const BLANC = new THREE.Color('#ffffff');
  const noeuds = new Map();
  const cliquables = [];
  const place = (id) => fiches[id]?.position;
  // Écran debout à l'ouverture : la scène, pensée en largeur, se resserre et s'étire en hauteur.
  const ETIRE = conteneur.clientWidth / Math.max(1, conteneur.clientHeight) < 0.8 ? new THREE.Vector3(0.62, 1.4, 0.7) : new THREE.Vector3(1, 1, 1);
  const vec = (id) => new THREE.Vector3(...place(id)).multiplyScalar(D.echelle).multiply(ETIRE);

  // ── Étiquettes : chacune a sa priorité, la passe anti-chevauchement atténue la moins prioritaire.
  const toutesEtiquettes = [];
  function enregistrer(obj, el, prio, extra = {}) {
    const e = { obj, el, prio, base: 1, cible: 1, final: -1, toujours: false, ...extra };
    toutesEtiquettes.push(e);
    return e;
  }
  // `noeud` : l'étiquette est celle d'un nœud, son clic le choisit et son survol éclaire ses voisins.
  function etiquette({ nom, role, cls, couleur, ref, prio, voix, noeud }) {
    const div = document.createElement('div');
    div.className = `etiquette ${cls}`;
    div.style.setProperty('--c', couleur);
    div.innerHTML = `<b>${esc(nom)}</b>${role ? `<span>${esc(role)}</span>` : ''}`;
    div.addEventListener('pointerdown', (e) => e.stopPropagation());
    div.addEventListener('click', (e) => {
      e.stopPropagation();
      son.objet(voix, noeud ?? ref, e.clientX);
      ouvrir(ref);
      if (noeud) focaliser(noeud, true);
    });
    if (noeud) {
      div.addEventListener('mouseenter', () => survoler(noeud));
      div.addEventListener('mouseleave', () => survoler(null));
    }
    return enregistrer(new CSS2DObject(div), div, prio);
  }

  // ── Nœuds : planètes (avec leurs lunes) ou formes.
  for (const [id, f] of Object.entries(fiches)) {
    if (!f.position) continue;
    const z = zoneDe(id);
    const couleur = new THREE.Color(f.couleur || z.couleur);
    const rayon = f.rayon || 2;
    const groupe = new THREE.Group();
    groupe.position.copy(vec(id));
    let corps;
    let coque;
    let mat;
    if (!f.forme) {
      mat = new THREE.MeshStandardMaterial({ map: TEX, color: couleur, emissive: couleur, emissiveMap: TEX, emissiveIntensity: D.emission, roughness: 0.45, metalness: 0.2, transparent: true });
      corps = new THREE.Mesh(new THREE.SphereGeometry(rayon, 56, 36), mat);
      corps.rotation.z = 0.25;
      coque = new THREE.Mesh(new THREE.IcosahedronGeometry(rayon * 1.22, 1), new THREE.MeshBasicMaterial({ color: couleur, wireframe: true, transparent: true, opacity: 0.1 }));
    } else {
      mat = new THREE.MeshStandardMaterial({ color: couleur.clone().lerp(BLANC, 0.35), emissive: couleur, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.6, transparent: true });
      corps = new THREE.Mesh(FORMES[f.forme](rayon), mat);
      coque = new THREE.Mesh(FORMES[f.forme](rayon), new THREE.MeshBasicMaterial({ color: couleur, wireframe: true, transparent: true, opacity: 0.25 }));
      coque.scale.setScalar(1.25);
    }
    corps.userData = { type: 'noeud', id };
    groupe.add(corps, coque);
    cliquables.push(corps);
    const halo = lueur(couleur, 0.4);
    halo.scale.setScalar(rayon * 5);
    groupe.add(halo);
    const voile = lueur(couleur, 0.05 * D.voile, { fog: false });
    voile.scale.setScalar(26 + rayon * 3);
    groupe.add(voile);
    const eti = etiquette({
      nom: f.nom, role: f.role, cls: `${f.forme ? 'forme' : 'planete'} rang-${f.rang || 'normal'}`, couleur: z.couleur,
      ref: refDe(id), prio: rangDe(id).priorite, voix: f.forme ? 'forme' : 'planete', noeud: id,
    });
    eti.obj.position.set(0, rayon + 1.8, 0);
    groupe.add(eti.obj);

    // Les lunes ; leur orbite se tourne vers la caméra quand le nœud est choisi.
    const lunes = [];
    const orbite = new THREE.Group();
    orbite.rotation.x = 0.35 + (id.length % 5) * 0.12;
    orbite.rotation.z = ((id.charCodeAt(0) % 7) - 3) * 0.12;
    const q0 = orbite.quaternion.clone();
    groupe.add(orbite);
    const satellites = f.forme ? [] : (f.lunes || []);
    const nbAnneaux = satellites.length > D.lunesParAnneau ? 2 : 1;
    const rOrbites = [rayon + 2.6, rayon + 4.4].slice(0, nbAnneaux);
    if (satellites.length) {
      for (const r of rOrbites) {
        const cercle = new THREE.Mesh(new THREE.RingGeometry(r - 0.03, r + 0.03, 96), new THREE.MeshBasicMaterial({ color: couleur, transparent: true, opacity: 0.18, side: THREE.DoubleSide }));
        cercle.rotation.x = Math.PI / 2;
        orbite.add(cercle);
      }
      satellites.forEach((s, i) => {
        const anneau = i % nbAnneaux;
        const r = rOrbites[anneau];
        // Départ décalé : aucune lune exactement en haut, sous le nom de la planète.
        const a = ((Math.floor(i / nbAnneaux) + 0.5) / Math.ceil(satellites.length / nbAnneaux)) * Math.PI * 2 + anneau * 0.4;
        const lune = new THREE.Mesh(new THREE.SphereGeometry(s.rayon || 0.42, 20, 14), new THREE.MeshStandardMaterial({ color: couleur.clone().lerp(BLANC, 0.45), emissive: couleur, emissiveIntensity: 0.5, roughness: 0.5, transparent: true }));
        lune.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        lune.userData = { type: 'lune', id, i, ref: s.ref };
        orbite.add(lune);
        cliquables.push(lune);
        const el = etiquette({ nom: s.nom.length > 34 ? s.nom.slice(0, 32) + '…' : s.nom, cls: 'lune', couleur: z.couleur, ref: s.ref, prio: 62, voix: 'lune' });
        el.obj.visible = false;
        lune.add(el.obj);
        lunes.push({ mesh: lune, eti: el, ref: s.ref });
      });
    }
    scene.add(groupe);
    noeuds.set(id, {
      id, rang: rangDe(id), y0: groupe.position.y, groupe, corps, mat, halo, voile, coque, eti, lunes, orbite, q0, spin: 0,
      echelle: 1, rayon, rOrbite: rOrbites.at(-1), vitesse: 0.05 + Math.random() * 0.06, couleur, forme: !!f.forme,
      opa: rangDe(id).poids, cible: rangDe(id).poids, vopa: 0.05 * D.voile, vcible: 0.05 * D.voile,
    });
  }

  // ── Noms des zones : au-dessus du nœud le plus haut de chaque grappe, pâles au repos.
  const etiquettesZones = [];
  for (const [zid, z] of D.nomsZones ? Object.entries(zones) : []) {
    const membres = [...noeuds.keys()].filter((id) => fiches[id].zone === zid);
    if (!membres.length) continue;
    const haut = membres.reduce((a, b) => (place(a)[1] >= place(b)[1] ? a : b));
    const div = document.createElement('div');
    div.className = 'etiquette zone';
    div.style.setProperty('--c', z.couleur);
    div.innerHTML = `<b>${esc(z.nom)}</b>`;
    div.style.pointerEvents = 'none';
    const o = new CSS2DObject(div);
    o.position.copy(vec(haut)).add(new THREE.Vector3(0, 13, 0));
    scene.add(o);
    etiquettesZones.push(enregistrer(o, div, 40, { zone: zid }));
  }

  // ── Liens : particules dans le sens du lien, et un libellé au milieu, montré pour le nœud choisi.
  const liens = [];
  const deja = new Set();
  function courbe(a, b) {
    const pa = vec(a);
    const pb = vec(b);
    const milieu = pa.clone().add(pb).multiplyScalar(0.5);
    const d = pa.distanceTo(pb);
    const signe = deja.has(`${b}>${a}`) ? -1 : 1;
    deja.add(`${a}>${b}`);
    milieu.y += d * 0.14 * signe;
    milieu.z += d * 0.08 * signe;
    return new THREE.QuadraticBezierCurve3(pa, milieu, pb);
  }
  function peupler(l, nombre) {
    while (l.particules.length > nombre) scene.remove(l.particules.pop().sp);
    while (l.particules.length < nombre) {
      const sp = lueur(l.couleur, 0.9);
      sp.scale.setScalar(l.taille);
      scene.add(sp);
      l.particules.push({ sp, t: l.particules.length / nombre, v: 0.08 + Math.random() * 0.05 });
    }
  }
  function poserLien(l) {
    if (!place(l.de) || !place(l.vers) || l.de === l.vers) return null;
    const t = types[l.type];
    const o = { ...t, ...l };
    const c = courbe(l.de, l.vers);
    const couleur = new THREE.Color(t.couleur || zoneDe(l.de).couleur);
    const geo = new THREE.BufferGeometry().setFromPoints(c.getPoints(64));
    const mat = t.trait === 'plein'
      ? new THREE.LineBasicMaterial({ color: couleur, transparent: true, opacity: 0.15 })
      : new THREE.LineDashedMaterial({ color: couleur, transparent: true, opacity: 0.15, dashSize: t.trait === 'points' ? 0.3 : 1.2, gapSize: t.trait === 'points' ? 0.9 : 0.8 });
    const ligne = new THREE.Line(geo, mat);
    if (t.trait !== 'plein') ligne.computeLineDistances();
    scene.add(ligne);
    let eti = null;
    if (l.label) {
      const div = document.createElement('div');
      div.className = 'etiquette-lien';
      div.style.setProperty('--c', `#${couleur.getHexString()}`);
      div.textContent = l.label;
      const obj = new CSS2DObject(div);
      obj.position.copy(c.getPoint(0.5));
      obj.visible = false;
      scene.add(obj);
      eti = enregistrer(obj, div, 58);
    }
    const lien = { de: l.de, vers: l.vers, type: l.type, repos: o.opacite, fantome: o.fantome, taille: o.taille, couleur, c, mat, particules: [], eti, opa: 0.15, cible: 0.15, partVisibles: true };
    peupler(lien, o.particules);
    liens.push(lien);
    return lien;
  }
  listeLiens.forEach(poserLien);

  // ── Anneaux : des éléments périphériques, loin autour de la scène, masqués tant qu'on ne les demande pas.
  const cercles = new Map();
  for (const a of anneaux) {
    const groupe = new THREE.Group();
    groupe.visible = false;
    scene.add(groupe);
    const y = a.hauteur || 0;
    a.elements.forEach((e, i) => {
      const angle = (i / a.elements.length) * Math.PI * 2;
      const p = new THREE.Vector3(Math.cos(angle) * a.rayon, y + Math.sin(angle * 3) * 6, Math.sin(angle) * a.rayon);
      const couleur = new THREE.Color(e.couleur);
      const mesh = new THREE.Mesh(new THREE.TetrahedronGeometry(1.4), new THREE.MeshStandardMaterial({ color: couleur, emissive: couleur, emissiveIntensity: 0.6, transparent: true }));
      mesh.position.copy(p);
      mesh.userData = { type: 'anneau', id: e.id, ref: e.ref, anneau: a.id };
      groupe.add(mesh);
      cliquables.push(mesh);
      const eti = etiquette({ nom: e.nom, role: e.role, cls: 'peripherie', couleur: e.couleur, ref: e.ref, prio: 35, voix: 'autre' });
      eti.obj.position.set(0, 2.4, 0);
      mesh.add(eti.obj);
      for (const id of e.noeuds || []) {
        if (!place(id)) continue;
        const geo = new THREE.BufferGeometry().setFromPoints([vec(id), p]);
        groupe.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: couleur, transparent: true, opacity: 0.16 })));
      }
    });
    const trace = new THREE.Mesh(new THREE.RingGeometry(a.rayon - 0.2, a.rayon + 0.2, 180), new THREE.MeshBasicMaterial({ color: 0x5866a8, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
    trace.rotation.x = Math.PI / 2;
    trace.position.y = y;
    groupe.add(trace);
    cercles.set(a.id, { groupe, centre: new THREE.Vector3(0, y, 0), rayon: a.rayon });
  }

  // ── Comète des parcours et impulsions
  const tete = lueur(0xffffff, 1);
  tete.scale.setScalar(5);
  tete.visible = false;
  scene.add(tete);
  const traine = [];
  for (let i = 0; i < 28; i++) {
    const s = lueur(0x9fd0ff, 0.6 * (1 - i / 28));
    s.scale.setScalar(3.6 * (1 - i / 32));
    s.visible = false;
    scene.add(s);
    traine.push(s);
  }
  let vol = null;
  const historique = [];
  const impulsions = [];
  function impulsion(id, couleur) {
    const n = noeuds.get(id);
    if (!n) return;
    const anneau = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), new THREE.MeshBasicMaterial({ color: couleur || 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    anneau.position.copy(n.groupe.position);
    scene.add(anneau);
    impulsions.push({ m: anneau, t: 0, r: n.rayon });
  }
  function lancerComete(de, vers, couleur) {
    son.comete(1.25);
    const pa = vec(de);
    const pb = vec(vers);
    const milieu = pa.clone().add(pb).multiplyScalar(0.5);
    milieu.y += pa.distanceTo(pb) * 0.2;
    vol = { c: new THREE.QuadraticBezierCurve3(pa, milieu, pb), t: 0, vers, couleur };
    tete.material.color.set(couleur || '#ffffff');
    tete.visible = true;
    historique.length = 0;
  }

  // ── Caméra : vols doux, cadrage d'un ensemble de nœuds
  let anim = null;
  let auRepos = true; // personne n'a encore déplacé la vue : elle suit la taille de l'écran
  let recul = RECUL;
  let couvert = { bas: 0, gauche: 0 }; // pixels de la carte cachés par un panneau
  let surRotation = () => {};
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function tourner(valeur) {
    if (controles.autoRotate === valeur) return;
    controles.autoRotate = valeur;
    surRotation(valeur);
  }
  function volerVers(p1, c1) {
    anim = { t: 0, p0: camera.position.clone(), c0: controles.target.clone(), c1: c1.clone(), p1: p1.clone() };
    auRepos = false;
    tourner(false);
  }
  function volerAuDepart() {
    volerVers(VUE_INITIALE.pos.clone().sub(VUE_INITIALE.cible).setLength(recul).add(VUE_INITIALE.cible), VUE_INITIALE.cible);
    auRepos = true;
  }
  // Recule dans l'axe actuel, sans jamais finir à la verticale de la cible.
  function reculer(cible, distance) {
    const dir = camera.position.clone().sub(controles.target).normalize();
    if (Math.abs(dir.y) > 0.6) { dir.y = Math.sign(dir.y) * 0.35; dir.normalize(); }
    volerVers(cible.clone().add(dir.multiplyScalar(distance)), cible);
  }
  function cadrer(ids, { versId = null, marge = 1.12, min = 46 } = {}) {
    const pts = ids.filter((i) => noeuds.has(i)).map((i) => noeuds.get(i).groupe.position.clone());
    if (!pts.length) return;
    const sphere = new THREE.Sphere().setFromPoints(pts);
    const r = Math.max(sphere.radius, 10) + 9;
    // Demi-angles de ce qui reste visible à côté du panneau.
    const demi = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const vfov = Math.atan(demi * (1 - couvert.bas / conteneur.clientHeight));
    const hfov = Math.atan(demi * camera.aspect * (1 - couvert.gauche / conteneur.clientWidth));
    const dist = Math.max(min, (r / Math.sin(Math.min(vfov, hfov))) * marge);
    reculer(versId ? sphere.center.clone().lerp(noeuds.get(versId).groupe.position, 0.3) : sphere.center.clone(), dist);
  }

  // ── État d'affichage
  let focus = null; // nœud choisi (clic, recherche, parcours)
  let survol = null; // nœud survolé : aperçu, sans bouger la caméra
  let ensemble = null; // nœuds mis en avant par une vue ou une zone ; null = tous
  let zoneSeule = null;
  let complet = false; // tout à pleine intensité, sans égard aux rangs
  let garder = null; // filtre : les nœuds qu'il refuse s'éteignent
  let couleurDe = null; // coloration de rechange des nœuds ; null = la couleur de leur zone
  let tousLesNoms = false;
  let vueAvantFocus = null;
  const calquesDefaut = Object.fromEntries(Object.entries(types).map(([id, t]) => [id, t.allume !== false]));
  let calques = { ...calquesDefaut };
  const present = (id) => !garder || !!garder(id);
  const voisinsDe = (id) => {
    const v = new Set([id]);
    for (const l of liens) { if (l.de === id) v.add(l.vers); if (l.vers === id) v.add(l.de); }
    return v;
  };

  function appliquer() {
    const vf = focus ? voisinsDe(focus) : null;
    const vs = !focus && survol ? voisinsDe(survol) : null;
    const zonesVoisines = new Set(vf ? [...vf].map((id) => fiches[id].zone) : []);
    for (const [id, n] of noeuds) {
      let o = complet ? 1 : n.rang.poids;
      let eti = complet ? 1 : n.rang.nom;
      let toujours = false;
      let role = false;
      if (!present(id)) { o = 0.06; eti = 0.1; }
      else if (vf) {
        if (id === focus) { o = 1; eti = 1; role = true; toujours = true; }
        else if (vf.has(id)) { o = 0.9; eti = 0.95; toujours = true; }
        else { o = 0.08; eti = 0; }
      } else if (vs) {
        if (id === survol) { o = 1; eti = 1; role = true; toujours = true; }
        else if (vs.has(id)) { o = Math.max(o, 0.9); eti = 1; toujours = true; }
        else { o *= 0.3; eti *= 0.25; }
      } else if (ensemble) {
        if (ensemble.has(id)) { o = Math.max(o, 0.92); eti = 1; toujours = true; }
        else { o = 0.12; eti = 0.12; }
      }
      n.cible = o;
      n.eti.base = eti;
      n.eti.toujours = toujours;
      n.eti.el.classList.toggle('focus', role);
      n.eti.el.classList.toggle('choisi', id === focus);
      n.eti.prioDyn = id === focus ? 100 : n.rang.priorite + (toujours ? 15 : 0);
      n.eti.obj.position.y = id === focus && n.lunes.length ? n.rOrbite + 2.6 : n.rayon + 1.8;
      const col = couleurDe ? new THREE.Color(couleurDe(id)) : n.couleur;
      n.mat.color.copy(n.forme ? col.clone().lerp(BLANC, 0.35) : col);
      n.mat.emissive.copy(col);
      n.halo.material.color.copy(col);
      for (const lune of n.lunes) { lune.eti.base = id === focus ? 1 : 0; lune.eti.toujours = id === focus; }
      const vz = zoneSeule ? (fiches[id].zone === zoneSeule ? 0.14 : 0.012) : vf ? (vf.has(id) ? 0.06 : 0.01) : ensemble ? (ensemble.has(id) ? 0.07 : 0.012) : 0.05;
      n.vcible = (present(id) ? vz : 0.008) * D.voile;
    }
    for (const l of liens) {
      const allume = calques[l.type];
      let o = allume ? (complet ? Math.max(l.repos, 0.24) : l.repos) : l.fantome;
      let part = allume;
      let lab = 0;
      if (!present(l.de) || !present(l.vers)) { o = 0.01; part = false; }
      else if (focus) {
        if (l.de === focus || l.vers === focus) { o = 0.9; part = true; lab = 0.92; }
        else { o = 0.02; part = false; }
      } else if (survol) {
        if (l.de === survol || l.vers === survol) { o = 0.75; part = true; }
        else o *= 0.4;
      } else if (ensemble) {
        if (!(ensemble.has(l.de) && ensemble.has(l.vers))) { o = 0.015; part = false; }
        else if (allume) o = Math.max(o, 0.4);
      }
      l.cible = o;
      l.partVisibles = part;
      if (l.eti) { l.eti.base = lab; l.eti.toujours = lab > 0; }
    }
    for (const zl of etiquettesZones) {
      zl.base = zoneSeule ? (zl.zone === zoneSeule ? 1 : 0.12) : focus ? (zonesVoisines.has(zl.zone) ? 0.45 : 0.08) : ensemble ? 0.25 : 0.5;
    }
    etiquettesPerimees = true;
  }

  // Opacité finale des étiquettes : priorité, distance à la caméra, puis chevauchement à l'écran.
  let etiquettesPerimees = true;
  function majEtiquettes() {
    etiquettesPerimees = false;
    for (const [, n] of noeuds) {
      const d = camera.position.distanceTo(n.groupe.position);
      const seuil = n.rang.seuil * recul;
      const proche = n.eti.toujours || tousLesNoms || d < seuil ? 1 : Math.max(n.rang.plancher, 1 - (d - seuil) / (recul * 0.272));
      n.eti.cible = n.eti.base * proche;
      for (const lune of n.lunes) { lune.eti.cible = lune.eti.base; lune.eti.obj.visible = lune.eti.base > 0; }
    }
    for (const l of liens) if (l.eti) { l.eti.cible = l.eti.base; l.eti.obj.visible = l.eti.base > 0; }
    for (const zl of etiquettesZones) zl.cible = zl.base;
    const avecRect = [];
    for (const e of toutesEtiquettes) {
      if (e.cible <= 0.05 || !e.obj.visible) continue;
      // Rôles toujours affichés : seuls les noms se disputent la place, sinon un sous-titre effacerait son voisin.
      const r = ((D.roles && e.el.firstElementChild) || e.el).getBoundingClientRect();
      if (r.width && r.height) avecRect.push([e, r]);
    }
    avecRect.sort((a, b) => (b[0].prioDyn ?? b[0].prio) - (a[0].prioDyn ?? a[0].prio));
    const poses = [];
    const chevauche = (r) => poses.some((p) => r.left < p.right - 2 && r.right > p.left + 2 && r.top < p.bottom - 1 && r.bottom > p.top + 1);
    const finale = new Map();
    const couvertes = serree(conteneur) ? 0 : 0.1; // sur une petite carte, même pâles, elles brouillent tout
    for (const [e, r] of avecRect) {
      if (chevauche(r)) finale.set(e, Math.min(e.cible, couvertes));
      else { finale.set(e, e.cible); poses.push(r); }
    }
    for (const e of toutesEtiquettes) {
      const f = finale.has(e) ? finale.get(e) : e.cible;
      if (Math.abs(f - e.final) > 0.02) {
        e.final = f;
        e.el.style.opacity = f.toFixed(2);
        e.el.style.pointerEvents = f > 0.3 && !e.el.classList.contains('zone') ? 'auto' : 'none';
      }
    }
  }

  // Lunes du nœud choisi : nom de chaque lune du côté opposé à la planète.
  const vTmp = new THREE.Vector3();
  const vTmp2 = new THREE.Vector3();
  function placerLunes() {
    const n = focus && noeuds.get(focus);
    if (!n || !n.lunes.length) return;
    const centre = n.groupe.getWorldPosition(vTmp2).project(camera);
    for (const lune of n.lunes) {
      const p = lune.mesh.getWorldPosition(vTmp).project(camera);
      const droite = p.x >= centre.x;
      lune.eti.obj.center.set(droite ? 0 : 1, 0.5);
      lune.eti.el.classList.toggle('droite', droite);
      lune.eti.el.classList.toggle('gauche', !droite);
    }
  }

  function survoler(id) {
    if (survol === id) return;
    survol = id;
    if (!focus) appliquer();
  }
  function focaliser(id, deplacer, { retour = false } = {}) {
    const avant = focus;
    focus = id && noeuds.has(id) ? id : null;
    if (focus && !avant && !occupe()) vueAvantFocus = { pos: camera.position.clone(), cible: controles.target.clone() };
    survol = null;
    appliquer();
    if (focus && deplacer) {
      son.envol();
      cadrer([...voisinsDe(focus)], { versId: focus });
    } else if (!focus && retour && vueAvantFocus) {
      son.envol();
      volerVers(vueAvantFocus.pos, vueAvantFocus.cible);
      vueAvantFocus = null;
    }
  }

  // ── Survol et clic sur la toile
  const rayonLaser = new THREE.Raycaster();
  const souris = new THREE.Vector2();
  let survole = null;
  let depart = null;
  function pointeur(e) {
    const r = toile.getBoundingClientRect();
    souris.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    souris.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    rayonLaser.setFromCamera(souris, camera);
    const visible = (o) => o.material.opacity > 0.15 && (o.userData.type !== 'anneau' || cercles.get(o.userData.anneau).groupe.visible);
    const vise = rayonLaser.intersectObjects(cliquables, false).map((t) => t.object).find(visible);
    if (vise || e.pointerType !== 'touch') return vise || null;
    // Au doigt, l'objet le plus proche à moins de 28 px ; une lune seulement si sa planète est choisie.
    let proche = null;
    let ecart = 28;
    for (const o of cliquables) {
      if (!visible(o) || (o.userData.type === 'lune' && o.userData.id !== focus)) continue;
      const p = o.getWorldPosition(vTmp).project(camera);
      const d = Math.hypot(((p.x - souris.x) / 2) * r.width, ((p.y - souris.y) / 2) * r.height);
      if (p.z < 1 && d < ecart) { proche = o; ecart = d; }
    }
    return proche;
  }
  // Au doigt, les noms laissent passer les gestes jusqu'à la carte ; un appui bref sur l'un d'eux vaut un clic.
  const nomSous = (e) => toutesEtiquettes.find(({ el, final }) => {
    if (final < 0.3 || el.classList.contains('zone') || el.classList.contains('etiquette-lien')) return false;
    const r = el.getBoundingClientRect();
    return e.clientX > r.left - 4 && e.clientX < r.right + 4 && e.clientY > r.top - 4 && e.clientY < r.bottom + 4;
  });
  toile.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const o = pointeur(e);
    if (o !== survole) {
      if (survole) survole.scale.setScalar(1);
      survole = o;
      if (o) { o.scale.setScalar(o.userData.type === 'noeud' ? 1.08 : 1.4); son.survol(o.userData.id, e.clientX); }
      survoler(o && o.userData.type === 'noeud' ? o.userData.id : null);
    }
    toile.style.cursor = o ? 'pointer' : 'grab';
    if (!o) { infobulle.classList.remove('vu'); return; }
    infobulle.innerHTML = bulle(o.userData);
    infobulle.classList.add('vu');
    const r = conteneur.getBoundingClientRect();
    infobulle.style.left = `${Math.min(e.clientX - r.left + 16, r.width - infobulle.offsetWidth - 8)}px`;
    infobulle.style.top = `${e.clientY - r.top + 14}px`;
  });
  toile.addEventListener('pointerleave', () => { infobulle.classList.remove('vu'); survoler(null); });
  toile.addEventListener('pointerdown', (e) => { depart = [e.clientX, e.clientY]; });
  toile.addEventListener('pointerup', (e) => {
    const doigt = e.pointerType === 'touch';
    if (!depart || Math.hypot(e.clientX - depart[0], e.clientY - depart[1]) > (doigt ? 10 : 5)) return;
    const nom = doigt && nomSous(e);
    if (nom) { nom.el.click(); return; }
    const o = pointeur(e);
    if (!o) { if (!occupe() && focus) focaliser(null, false, { retour: true }); return; }
    const { type, id, ref } = o.userData;
    if (type === 'noeud') {
      son.objet(fiches[id].forme ? 'forme' : 'planete', id, e.clientX);
      focaliser(id, true);
      ouvrir(refDe(id));
    } else {
      son.objet(type === 'lune' ? 'lune' : 'autre', ref, e.clientX);
      ouvrir(ref);
    }
  });
  controles.addEventListener('start', () => { anim = null; auRepos = false; tourner(false); });

  // ── Boucle d'animation : les opacités glissent vers leur cible au lieu de sauter.
  const horloge = new THREE.Timer();
  const Y = new THREE.Vector3(0, 1, 0);
  const qTmp = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  let image = 0;
  let prochaine = 0;
  function boucle() {
    prochaine = requestAnimationFrame(boucle);
    horloge.update();
    if (!actif() || document.hidden) return;
    const dt = Math.min(0.05, horloge.getDelta());
    const t = horloge.getElapsed();
    const k = Math.min(1, dt * 6);
    for (const [id, n] of noeuds) {
      n.corps.rotation.y += dt * n.vitesse;
      n.coque.rotation.y -= dt * 0.03;
      n.groupe.position.y = n.y0 + Math.sin(t * 0.5 + n.rayon) * 0.3;
      if (n.lunes.length) {
        if (id === focus) {
          qTmp.setFromUnitVectors(Y, vTmp.copy(camera.position).sub(n.groupe.position).normalize());
        } else {
          n.spin += dt * 0.07;
          qTmp.copy(n.q0).multiply(qSpin.setFromAxisAngle(Y, n.spin));
        }
        n.orbite.quaternion.slerp(qTmp, Math.min(1, dt * 4));
        // Choisi : l'orbite grandit jusqu'à ~80 px de rayon à l'écran, pour que les noms des lunes aient de la place.
        let voulu = 1;
        if (id === focus) {
          const d = camera.position.distanceTo(n.groupe.position);
          const mondeParPixel = (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, toile.clientHeight);
          voulu = Math.min(4, Math.max(1, (80 * mondeParPixel) / n.rOrbite));
        }
        n.echelle += (voulu - n.echelle) * k;
        n.orbite.scale.setScalar(n.echelle);
        if (id === focus) n.eti.obj.position.y = n.rOrbite * n.echelle + 2.6;
      }
      n.opa += (n.cible - n.opa) * k;
      n.vopa += (n.vcible - n.vopa) * k;
      n.mat.opacity = n.opa;
      n.halo.material.opacity = (id === focus ? 0.8 : n.forme ? 0.3 : 0.45) * n.opa;
      n.coque.material.opacity = (n.forme ? 0.25 : 0.1) * n.opa;
      n.voile.material.opacity = n.vopa;
      for (const lune of n.lunes) lune.mesh.material.opacity = Math.min(1, n.opa * 1.1);
    }
    for (const l of liens) {
      l.opa += (l.cible - l.opa) * k;
      l.mat.opacity = l.opa;
      for (const p of l.particules) {
        p.sp.visible = l.partVisibles;
        if (!l.partVisibles) continue;
        p.t = (p.t + dt * p.v) % 1;
        p.sp.position.copy(l.c.getPoint(p.t));
        p.sp.material.opacity = Math.min(0.9, 0.25 + l.opa * 1.5);
      }
    }
    if (vol) {
      vol.t = Math.min(1, vol.t + dt / 1.25);
      const pt = vol.c.getPoint(ease(vol.t));
      tete.position.copy(pt);
      historique.unshift(pt.clone());
      if (historique.length > traine.length) historique.pop();
      traine.forEach((s, i) => { s.visible = !!historique[i]; if (historique[i]) s.position.copy(historique[i]); });
      if (vol.t >= 1) {
        impulsion(vol.vers, vol.couleur);
        son.arrivee(vol.vers);
        vol = null;
        setTimeout(() => { if (!vol) { tete.visible = false; traine.forEach((s) => { s.visible = false; }); } }, 400);
      }
    }
    for (let i = impulsions.length - 1; i >= 0; i--) {
      const im = impulsions[i];
      im.t += dt;
      im.m.lookAt(camera.position);
      im.m.scale.setScalar(im.r * (1.2 + im.t * 5));
      im.m.material.opacity = Math.max(0, 0.9 - im.t * 0.9);
      if (im.t > 1) { scene.remove(im.m); impulsions.splice(i, 1); }
    }
    if (anim) {
      anim.t = Math.min(1, anim.t + dt / 1.4);
      const e = ease(anim.t);
      camera.position.lerpVectors(anim.p0, anim.p1, e);
      controles.target.lerpVectors(anim.c0, anim.c1, e);
      if (anim.t >= 1) anim = null;
    }
    etoiles.rotation.y += dt * 0.004;
    for (const c of cercles.values()) c.groupe.rotation.y += dt * 0.01;
    controles.update();
    // En reculant au-delà de la vue initiale, la brume s'allège : ce qu'on cadre de loin reste lisible.
    scene.fog.density = D.brouillard * Math.min(1, RECUL / camera.position.distanceTo(controles.target));
    placerLunes();
    rendu.render(scene, camera);
    etiquettes.render(scene, camera);
    if (++image % 6 === 0 || etiquettesPerimees) majEtiquettes();
  }

  function redimensionner() {
    const r = conteneur.getBoundingClientRect();
    if (!r.width || !r.height) return;
    rendu.setSize(r.width, r.height, false);
    etiquettes.setSize(r.width, r.height);
    camera.aspect = r.width / r.height;
    if (couvert.bas || couvert.gauche) camera.setViewOffset(r.width, r.height, -couvert.gauche / 2, couvert.bas / 2, r.width, r.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // Un écran plus haut que large voit moins loin sur les côtés : on recule d'autant, deux fois au plus.
    recul = RECUL * Math.min(2, Math.max(1, (1.25 * ETIRE.x) / camera.aspect, 0.9 * ETIRE.y));
    controles.maxDistance = D.distance[1] * (recul / RECUL);
    if (auRepos && !anim) camera.position.sub(controles.target).setLength(recul).add(controles.target);
  }
  let minuteurCadre = null;
  const taille = new ResizeObserver(() => {
    redimensionner();
    // Un panneau s'ouvre, la toile rétrécit : on recadre le voisinage du nœud choisi.
    clearTimeout(minuteurCadre);
    minuteurCadre = setTimeout(() => { if (focus && !occupe()) cadrer([...voisinsDe(focus)], { versId: focus }); }, 120);
  });
  taille.observe(conteneur);
  redimensionner();
  appliquer();
  boucle();

  return {
    scene,
    camera,
    redimensionner,
    focaliser,
    get focus() { return focus; },
    /** Des noms s'effacent-ils avec la distance ? */
    get nomsEffacables() { return [...noeuds.values()].some((n) => n.rang.seuil < Infinity); },
    get calques() { return calques; },
    /** Combien de liens touchent ce nœud. */
    degre: (id) => liens.filter((l) => l.de === id || l.vers === id).length,
    /** Met en avant des nœuds et des calques de liens ; sans argument, revient à l'ensemble. */
    montrer({ noeuds: ids = null, zone = null, calques: c = null, complet: tout = false } = {}, { cadrage = true, marge = 1 } = {}) {
      ensemble = ids ? new Set(ids) : null;
      zoneSeule = zone;
      complet = tout;
      if (c) calques = { ...calquesDefaut, ...c };
      focus = null;
      survol = null;
      vueAvantFocus = null;
      appliquer();
      if (!cadrage) return;
      if (ensemble) cadrer([...ensemble], { marge });
      else volerAuDepart();
    },
    recentrer() {
      focaliser(null);
      vueAvantFocus = null;
      if (ensemble) cadrer([...ensemble]);
      else volerAuDepart();
    },
    /** Allume un calque de liens, ou le laisse en fil pâle. */
    basculerCalque(type) {
      calques[type] = !calques[type];
      appliquer();
      return calques[type];
    },
    /**
     * Met à jour les liens en direct : mêmes champs que l'option `liens`, plus `couleur`. Un lien absent est créé ;
     * un lien qui n'est pas cité garde son état.
     */
    animer(maj) {
      for (const m of maj) {
        const l = liens.find((x) => x.de === m.de && x.vers === m.vers && x.type === m.type) || poserLien(m);
        if (!l) continue;
        if (m.opacite !== undefined) l.repos = m.opacite;
        if (m.couleur) {
          l.couleur.set(m.couleur);
          l.mat.color.copy(l.couleur);
          for (const p of l.particules) p.sp.material.color.copy(l.couleur);
        }
        if (m.particules !== undefined) peupler(l, m.particules);
        if (l.eti && m.label) l.eti.el.textContent = m.label;
      }
      appliquer();
    },
    /** Arrête la carte et rend la place et le contexte WebGL. */
    detruire() {
      cancelAnimationFrame(prochaine);
      clearTimeout(minuteurCadre);
      taille.disconnect();
      controles.dispose();
      rendu.dispose();
      rendu.forceContextLoss();
      toile.remove();
      etiquettes.domElement.remove();
      infobulle.remove();
    },
    /** Éteint les nœuds que `fn(id)` refuse ; null pour tout rallumer. */
    filtrer(fn) { garder = fn; appliquer(); },
    /** Colore les nœuds par `fn(id)` ; null pour revenir aux couleurs des zones. */
    colorer(fn) { couleurDe = fn; appliquer(); },
    /** Garde tous les noms lisibles, quelle que soit la distance. */
    nommer(valeur) { tousLesNoms = valeur; etiquettesPerimees = true; },
    /** Estompe le nom des nœuds que `fn(id)` refuse, le temps d'un survol de la légende ; null pour finir. */
    reperer(fn, { voile = false } = {}) {
      for (const [id, n] of noeuds) {
        const garde = !fn || fn(id);
        n.eti.el.classList.toggle('eteinte', !garde);
        if (fn && voile && garde) n.vcible = 0.16 * D.voile;
      }
      if (!fn) appliquer();
    },
    tourner,
    get tourne() { return controles.autoRotate; },
    set surRotation(fn) { surRotation = fn; },
    afficherAnneau(id, valeur) {
      const c = cercles.get(id);
      c.groupe.visible = valeur;
      if (valeur) { son.envol(); reculer(c.centre, c.rayon * 2.2 * (recul / RECUL)); }
    },
    /** Une impulsion sur le nœud (et sur sa lune `ref`), sans bouger la caméra. */
    signaler(id, ref) {
      const n = noeuds.get(id);
      if (!n || occupe()) return;
      const lune = ref && n.lunes.find((x) => x.ref === ref);
      if (lune) {
        lune.mesh.scale.setScalar(1.8);
        setTimeout(() => lune.mesh.scale.setScalar(1), 900);
      }
      impulsion(id, zoneDe(id).couleur);
    },
    /** Un panneau cache le bas ou la gauche de la carte : la scène se recentre dans ce qui reste visible. */
    degager({ bas = 0, gauche = 0 } = {}) {
      couvert = { bas, gauche };
      redimensionner();
    },
    sauverVue: () => ({ pos: camera.position.clone(), cible: controles.target.clone() }),
    restaurerVue(v) { if (v) volerVers(v.pos, v.cible); },
    /** Une étape de parcours : la comète va de `de` à `vers`, la caméra les cadre. */
    etape(de, vers) {
      focus = vers;
      survol = null;
      appliquer();
      if (!noeuds.has(vers)) return;
      const trajet = de && de !== vers && noeuds.has(de);
      cadrer(trajet ? [de, vers] : [vers], { versId: vers, min: 52 });
      const couleur = zoneDe(vers).couleur;
      if (trajet) lancerComete(de, vers, couleur);
      else { impulsion(vers, couleur); son.arrivee(vers); }
    },
  };
}
