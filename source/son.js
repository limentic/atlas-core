/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Son de l'atlas : une ambiance cosmique générative et des effets « pling / plong », tout en Web Audio.
// Aucun fichier audio : nappes filtrées, cloches de verre, vent d'étoiles et réverbération sont synthétisés.
// Les navigateurs n'ouvrent le son qu'après un geste : le moteur naît au premier clic ou à la première touche.
// Musique et effets partagent la même gamme (ré majeur pentatonique), donc un pling tombe toujours juste.

// ─────────────────────────────────────────────────────────── harmonie
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const hasard = (a, b) => a + Math.random() * (b - a);
const PENTA = new Set([2, 4, 6, 9, 11]); // ré mi fa♯ la si : consonant sur tous les accords de la suite
function gamme(bas, haut) {
  const r = [];
  for (let m = bas; m <= haut; m++) if (PENTA.has(m % 12)) r.push(m);
  return r;
}
function hacher(cle) {
  let h = 2166136261;
  for (const c of String(cle)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
// Une clé (module, fichier, libellé) donne toujours la même note : chaque planète a sa voix.
function noteDe(cle, bas, haut) {
  const g = gamme(bas, haut);
  return g[cle == null || cle === '' ? Math.floor(Math.random() * g.length) : hacher(cle) % g.length];
}

const ACCORDS = [
  { notes: [50, 57, 61, 64, 66], basse: 38 }, // ré maj9
  { notes: [43, 50, 54, 59, 61], basse: 43 }, // sol maj7♯11, la couleur lydienne
  { notes: [47, 54, 57, 61, 64], basse: 35 }, // si m11
  { notes: [45, 52, 59, 61, 66], basse: 33 }, // la 6/9
  { notes: [52, 55, 59, 62, 66], basse: 40 }, // mi m9
];
const SUITE = [0, 1, 2, 3, 0, 4, 1, 3];
const DUREE_ACCORD = 14; // secondes tenues, plus 7 s d'extinction qui chevauchent l'accord suivant

// Partiels [rapport, gain, durée] : cloche de verre pour les étoiles, pling plus court pour les clics.
const CLOCHE = [[1, 1, 3.4], [2, 0.22, 1.6], [2.76, 0.1, 1.1], [5.4, 0.035, 0.5]];
const PLING = [[1, 1, 0.95], [2, 0.32, 0.5], [3, 0.1, 0.22]];
const SURVOL = [[1, 1, 0.35], [2, 0.2, 0.18]];

// ─────────────────────────────────────────────────────────── moteur (graphe audio)
function salle(ctx, duree) {
  // Réponse impulsionnelle générée : bruit qui décroît et s'assombrit, une grande salle très douce.
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * duree);
  const b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      lp += (Math.random() * 2 - 1 - lp) * (0.65 - 0.6 * t);
      d[i] = lp * (1 - t) ** 2.4 * Math.min(1, i / (sr * 0.015));
    }
  }
  return b;
}

function creerMoteur(ctx, { volume = 0.55, effets = true } = {}) {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 14;
  comp.ratio.value = 3;
  comp.attack.value = 0.008;
  comp.release.value = 0.35;
  const maitre = ctx.createGain();
  maitre.gain.value = volume;
  comp.connect(maitre).connect(ctx.destination);
  const reverb = ctx.createConvolver();
  reverb.buffer = salle(ctx, 6.5);
  reverb.connect(comp);
  const bus = (sec, mouille) => {
    const g = ctx.createGain();
    const s = ctx.createGain();
    s.gain.value = sec;
    g.connect(s).connect(comp);
    const w = ctx.createGain();
    w.gain.value = mouille;
    g.connect(w).connect(reverb);
    return g;
  };
  const echo = (dest, temps, reinjection) => {
    const entree = ctx.createGain();
    const d = ctx.createDelay(2);
    d.delayTime.value = temps;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2400;
    const r = ctx.createGain();
    r.gain.value = reinjection;
    entree.connect(d).connect(f).connect(r).connect(d);
    f.connect(dest);
    return entree;
  };
  const musique = bus(0.5, 0.9);
  const fx = bus(0.85, 0.32);
  fx.gain.value = effets ? 1 : 0;
  const bruit = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = bruit.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return { ctx, maitre, musique, fx, echoFx: echo(fx, 0.33, 0.3), echo, bruit };
}

function panneau(m, dest, pan) {
  const p = m.ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(dest);
  return p;
}

function tinter(m, dest, { f, quand, force, partiels, pan = 0, envoi = null, envoiGain = 0.3, sources = null }) {
  const { ctx } = m;
  const p = panneau(m, dest, pan);
  if (envoi) {
    const e = ctx.createGain();
    e.gain.value = envoiGain;
    p.connect(e).connect(envoi);
  }
  for (const [rapport, gain, duree] of partiels) {
    const o = ctx.createOscillator();
    o.frequency.value = f * rapport;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, quand);
    g.gain.exponentialRampToValueAtTime(force * gain, quand + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, quand + duree);
    o.connect(g).connect(p);
    o.start(quand);
    o.stop(quand + duree + 0.05);
    sources?.add(o);
  }
}

function plonger(m, dest, { f, quand, force, pan = 0 }) {
  // « Plong » : un corps rond qui tombe d'une sixte sur sa note, une sous-octave, un petit éclat d'attaque.
  const { ctx } = m;
  const p = panneau(m, dest, pan);
  const filtre = ctx.createBiquadFilter();
  filtre.type = 'lowpass';
  filtre.frequency.value = 1800;
  filtre.connect(p);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, quand);
  g.gain.exponentialRampToValueAtTime(force, quand + 0.005);
  g.gain.exponentialRampToValueAtTime(force * 0.4, quand + 0.14);
  g.gain.exponentialRampToValueAtTime(0.0001, quand + 1.15);
  g.connect(filtre);
  for (const [rapport, niveau] of [[1, 1], [0.5, 0.55]]) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f * rapport * 1.6, quand);
    o.frequency.exponentialRampToValueAtTime(f * rapport, quand + 0.11);
    const n = ctx.createGain();
    n.gain.value = niveau;
    o.connect(n).connect(g);
    o.start(quand);
    o.stop(quand + 1.2);
  }
  tinter(m, p, { f: f * 3, quand, force: force * 0.12, partiels: [[1, 1, 0.07]] });
}

function souffler(m, dest, { quand, duree, force = 0.38, de = -0.7, vers = 0.7, scintille = true }) {
  // Passage de comète : bruit filtré qui monte et traverse l'espace stéréo, une traîne de verre au-dessus.
  const { ctx } = m;
  const src = ctx.createBufferSource();
  src.buffer = m.bruit;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 2.5;
  bp.frequency.setValueAtTime(260, quand);
  bp.frequency.exponentialRampToValueAtTime(2600, quand + duree * 0.8);
  bp.frequency.exponentialRampToValueAtTime(900, quand + duree + 0.6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, quand);
  g.gain.exponentialRampToValueAtTime(force, quand + duree * 0.65);
  g.gain.exponentialRampToValueAtTime(0.0001, quand + duree + 0.7);
  const p = ctx.createStereoPanner();
  p.pan.setValueAtTime(de, quand);
  p.pan.linearRampToValueAtTime(vers, quand + duree);
  src.connect(bp).connect(g).connect(p).connect(dest);
  src.start(quand, Math.random() * 2);
  src.stop(quand + duree + 0.8);
  if (!scintille) return;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(mtof(74), quand);
  o.frequency.exponentialRampToValueAtTime(mtof(86), quand + duree);
  const go = ctx.createGain();
  go.gain.setValueAtTime(0.0001, quand);
  go.gain.exponentialRampToValueAtTime(force * 0.12, quand + duree * 0.7);
  go.gain.exponentialRampToValueAtTime(0.0001, quand + duree + 0.4);
  o.connect(go).connect(p);
  o.start(quand);
  o.stop(quand + duree + 0.5);
}

// ─────────────────────────────────────────────────────────── musique
function nouvelleSession(m, quand, fondu) {
  const entree = m.ctx.createGain();
  entree.gain.setValueAtTime(0.0001, quand);
  entree.gain.exponentialRampToValueAtTime(1, quand + fondu);
  entree.connect(m.musique);
  return { entree, echo: m.echo(entree, 0.62, 0.42), sources: new Set(), minuteurs: new Set(), rang: 0 };
}

function suivre(s, o) {
  s.sources.add(o);
  o.onended = () => s.sources.delete(o);
}

function nappe(m, s, accord, quand, duree) {
  const { ctx } = m;
  const attaque = 5;
  const fin = quand + duree + 7;
  const filtre = ctx.createBiquadFilter();
  filtre.type = 'lowpass';
  filtre.Q.value = 0.7;
  filtre.frequency.setValueAtTime(320, quand);
  filtre.frequency.linearRampToValueAtTime(hasard(800, 1250), quand + attaque + duree * 0.3);
  filtre.frequency.linearRampToValueAtTime(380, fin);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, quand);
  env.gain.linearRampToValueAtTime(1, quand + attaque);
  env.gain.setValueAtTime(1, quand + duree);
  env.gain.linearRampToValueAtTime(0, fin);
  filtre.connect(env).connect(s.entree);
  // Un chorus lent : toutes les voix ondulent de quelques cents.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = hasard(0.12, 0.22);
  const profondeur = ctx.createGain();
  profondeur.gain.value = 5;
  lfo.connect(profondeur);
  const oscs = [lfo];
  accord.notes.forEach((note, i) => {
    const pan = ctx.createStereoPanner();
    pan.pan.value = -0.6 + (1.2 * i) / (accord.notes.length - 1);
    const g = ctx.createGain();
    g.gain.value = 0.05;
    g.connect(pan).connect(filtre);
    for (const [type, desaccord] of [['sawtooth', -7], ['triangle', 7]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = mtof(note);
      o.detune.value = desaccord + hasard(-3, 3);
      profondeur.connect(o.detune);
      o.connect(g);
      oscs.push(o);
    }
  });
  const basse = ctx.createOscillator();
  basse.frequency.value = mtof(accord.basse);
  const gb = ctx.createGain();
  gb.gain.value = 0.09;
  basse.connect(gb).connect(env);
  oscs.push(basse);
  for (const o of oscs) {
    o.start(quand);
    o.stop(fin + 0.05);
    suivre(s, o);
  }
}

function etoile(m, s, quand) {
  // Une cloche, parfois une courte phrase de deux à quatre notes qui marche dans la gamme.
  const g = gamme(66, 90);
  let i = Math.floor(Math.random() * g.length);
  const n = Math.random() < 0.35 ? 2 + Math.floor(Math.random() * 3) : 1;
  let t = quand;
  for (let k = 0; k < n; k++) {
    tinter(m, s.entree, { f: mtof(g[i]), quand: t, force: hasard(0.035, 0.08), partiels: CLOCHE, pan: hasard(-0.7, 0.7), envoi: s.echo, envoiGain: 0.5, sources: s.sources });
    i = Math.max(0, Math.min(g.length - 1, i + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 2))));
    t += hasard(0.22, 0.5);
  }
}

function vent(m, s, quand) {
  // Le souffle de fond : bruit en bande étroite qui erre lentement en fréquence et dans l'espace.
  const { ctx } = m;
  const src = ctx.createBufferSource();
  src.buffer = m.bruit;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  bp.frequency.value = 450;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.03;
  const lg = ctx.createGain();
  lg.gain.value = 250;
  lfo.connect(lg).connect(bp.frequency);
  const g = ctx.createGain();
  g.gain.value = 0.035;
  const p = ctx.createStereoPanner();
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = 0.017;
  const lg2 = ctx.createGain();
  lg2.gain.value = 0.5;
  lfo2.connect(lg2).connect(p.pan);
  src.connect(bp).connect(g).connect(p).connect(s.entree);
  for (const o of [src, lfo, lfo2]) {
    o.start(quand);
    suivre(s, o);
  }
}

// Rendu complet d'avance, pour un OfflineAudioContext (vérification des niveaux hors navigateur interactif).
function programmer(m, duree) {
  const s = nouvelleSession(m, 0, 4);
  vent(m, s, 0);
  for (let t = 0, i = 0; t < duree; t += DUREE_ACCORD, i++) nappe(m, s, ACCORDS[SUITE[i % SUITE.length]], t, DUREE_ACCORD);
  for (let t = 3; t < duree; t += hasard(2, 6)) etoile(m, s, t);
  return s;
}

// ─────────────────────────────────────────────────────────── recettes des effets
const panDe = (x) => (typeof x === 'number' && innerWidth ? (x / innerWidth) * 1.3 - 0.65 : 0);

function effetPling(m, t, cle, { force = 1, aigu = false, echo = false, x } = {}) {
  const f = mtof(noteDe(cle, aigu ? 81 : 74, aigu ? 95 : 90));
  tinter(m, m.fx, { f, quand: t, force: 0.2 * force, partiels: PLING, pan: panDe(x), envoi: echo ? m.echoFx : null, envoiGain: 0.5 });
}
function effetPlong(m, t, cle, { force = 1, grave = false, x } = {}) {
  plonger(m, m.fx, { f: mtof(noteDe(cle, grave ? 38 : 45, grave ? 52 : 64)), quand: t, force: 0.3 * force, pan: panDe(x) });
}
function effetArpege(m, t, { montant = true, n = 4, depart = 74, pas = 0.085, force = 0.8 } = {}) {
  const g = gamme(depart, depart + 26);
  const notes = montant ? g.slice(0, n) : g.slice(0, n).reverse();
  notes.forEach((note, k) => tinter(m, m.fx, { f: mtof(note), quand: t + k * pas, force: 0.13 * force, partiels: PLING, pan: -0.4 + (0.8 * k) / Math.max(1, n - 1), envoi: m.echoFx, envoiGain: 0.35 }));
}

// ─────────────────────────────────────────────────────────── vie dans la page
// `cle` : préfixe sous lequel les réglages (musique, effets, volume) sont gardés dans le navigateur.
export function creerSon({ cle = 'atlas' } = {}) {
  const CLE = `${cle}.son.v1`;
  const pref = { musique: true, effets: true, volume: 0.55 };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(CLE) || '{}')); } catch { /* préférences illisibles */ }
  const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(pref)); } catch { /* stockage indisponible */ } };

  let moteur = null;
  let session = null;
  let commandes = null;
  let dernierSon = -1e9;

  function armer(s, fn, ms) {
    const id = setTimeout(() => { s.minuteurs.delete(id); fn(); }, ms);
    s.minuteurs.add(id);
  }
  function bouclerAccords(s, quand) {
    if (session !== s) return;
    const { ctx } = moteur;
    if (ctx.state !== 'running') { armer(s, () => bouclerAccords(s, quand), 1000); return; }
    const debut = Math.max(quand, ctx.currentTime + 0.05);
    nappe(moteur, s, ACCORDS[SUITE[s.rang++ % SUITE.length]], debut, DUREE_ACCORD);
    const suivant = debut + DUREE_ACCORD;
    armer(s, () => bouclerAccords(s, suivant), Math.max(0, (suivant - ctx.currentTime - 2) * 1000));
  }
  function bouclerEtoiles(s) {
    if (session !== s) return;
    if (moteur.ctx.state === 'running') etoile(moteur, s, moteur.ctx.currentTime + 0.05);
    armer(s, () => bouclerEtoiles(s), hasard(2000, 6000));
  }

  function demarrerMusique() {
    if (!moteur || session) return;
    const t = moteur.ctx.currentTime + 0.05;
    const s = nouvelleSession(moteur, t, 6);
    session = s;
    vent(moteur, s, t);
    bouclerAccords(s, t);
    armer(s, () => bouclerEtoiles(s), 3500);
    majCommandes();
  }
  function arreterMusique() {
    const s = session;
    if (!s) return;
    session = null;
    for (const id of s.minuteurs) clearTimeout(id);
    const t = moteur.ctx.currentTime;
    s.entree.gain.cancelScheduledValues(t);
    s.entree.gain.setValueAtTime(Math.max(0.0001, s.entree.gain.value), t);
    s.entree.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
    for (const o of s.sources) { try { o.stop(t + 2.6); } catch { /* déjà arrêtée */ } }
    setTimeout(() => s.entree.disconnect(), 3500);
    majCommandes();
  }

  function deverrouiller(e) {
    if (!moteur) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      moteur = creerMoteur(new AC({ latencyHint: 'interactive' }), pref);
      moteur.ctx.onstatechange = majCommandes;
    }
    if (moteur.ctx.state === 'suspended' && !document.hidden) moteur.ctx.resume();
    // Le bouton ♫ et la touche M décident eux-mêmes : ne pas lancer la musique pour qu'ils la coupent aussitôt.
    const bascule = commandes?.musique.contains(e.target) || (e.type === 'keydown' && String(e.key).toLowerCase() === 'm');
    if (pref.musique && !session && !bascule) demarrerMusique();
  }
  window.addEventListener('pointerdown', deverrouiller, { capture: true });
  window.addEventListener('keydown', deverrouiller, { capture: true });

  // Onglet caché : fondu puis contexte suspendu (l'horloge audio s'arrête, rien ne s'empile) ; reprise en fondu.
  document.addEventListener('visibilitychange', () => {
    if (!moteur) return;
    const { ctx, maitre } = moteur;
    const t = ctx.currentTime;
    maitre.gain.cancelScheduledValues(t);
    if (document.hidden) {
      maitre.gain.setValueAtTime(maitre.gain.value, t);
      maitre.gain.linearRampToValueAtTime(0, t + 0.4);
      setTimeout(() => { if (document.hidden) ctx.suspend(); }, 450);
    } else {
      ctx.resume().then(() => {
        const t2 = ctx.currentTime;
        maitre.gain.cancelScheduledValues(t2);
        maitre.gain.setValueAtTime(0, t2);
        maitre.gain.linearRampToValueAtTime(pref.volume, t2 + 1.5);
      });
    }
  });

  function majCommandes() {
    if (!commandes) return;
    const { musique, effets, volume } = commandes;
    const joue = !!session && moteur?.ctx.state === 'running';
    musique.classList.toggle('actif', pref.musique);
    musique.classList.toggle('joue', joue);
    musique.title = pref.musique
      ? (joue ? 'Musique d’ambiance : en cours (M pour couper)' : 'Musique d’ambiance : démarre au premier clic (M)')
      : 'Musique d’ambiance : coupée (M pour la lancer)';
    effets.classList.toggle('actif', pref.effets);
    effets.textContent = pref.effets ? '✦' : '✧';
    effets.title = pref.effets ? 'Effets sonores : actifs (pling, plong)' : 'Effets sonores : coupés';
    volume.value = String(pref.volume);
  }

  // ─────────────────────────────────────────────────────────── effets
  function jouer(fn) {
    dernierSon = performance.now();
    if (!pref.effets || !moteur) return;
    fn(moteur, moteur.ctx.currentTime + 0.01);
  }

  const son = {
    pling: (cle, o) => jouer((m, t) => effetPling(m, t, cle, o)),
    plong: (cle, o) => jouer((m, t) => effetPlong(m, t, cle, o)),
    // Un « tic » de verre presque imperceptible, pour les petits gestes (chevron, survol).
    tic: (cle) => jouer((m, t) => tinter(m, m.fx, { f: mtof(noteDe(cle, 86, 98)), quand: t, force: 0.035, partiels: SURVOL })),
    survol: (cle, x) => {
      if (!pref.effets || !moteur) return; // un survol ne compte pas comme un son de clic
      tinter(moteur, moteur.fx, { f: mtof(noteDe(cle, 79, 93)), quand: moteur.ctx.currentTime + 0.01, force: 0.028, partiels: SURVOL, pan: panDe(x) });
    },
    // Planète = plong suivi de son harmonique, lune = pling, forme (hors du système) = plong grave, le reste = pling doux.
    objet: (type, id, x) => jouer((m, t) => {
      if (type === 'planete') { effetPlong(m, t, id, { x }); effetPling(m, t + 0.07, id, { force: 0.45, x, echo: true }); }
      else if (type === 'forme') effetPlong(m, t, id, { grave: true, force: 1.1, x });
      else if (type === 'lune') effetPling(m, t, id, { x, echo: true });
      else effetPling(m, t, id, { force: 0.7, x });
    }),
    // La comète d'un parcours : souffle pendant le vol, pling d'arrivée en fin de course (appelé par la carte).
    comete: (duree = 1.25) => jouer((m, t) => souffler(m, m.fx, { quand: t, duree })),
    arrivee: (id) => jouer((m, t) => { effetPling(m, t, id, { force: 1.1, echo: true }); effetPlong(m, t, id, { force: 0.5 }); }),
    // Vol de caméra : souffle court et discret.
    envol: () => jouer((m, t) => souffler(m, m.fx, { quand: t, duree: 0.9, force: 0.1, de: 0.4, vers: -0.2, scintille: false })),
    arpege: (montant = true, n = 4) => jouer((m, t) => effetArpege(m, t, { montant, n })),
    fanfare: () => jouer((m, t) => {
      effetPlong(m, t, 'ré', { force: 0.9 });
      plonger(m, m.fx, { f: mtof(50), quand: t, force: 0.25 });
      effetArpege(m, t + 0.05, { n: 7, pas: 0.11, force: 0.9 });
    }),

    basculerMusique() {
      if (pref.musique && !session && moteur) demarrerMusique(); // activée mais pas encore lancée : la lancer
      else {
        pref.musique = !pref.musique;
        if (pref.musique) demarrerMusique(); else arreterMusique();
      }
      sauver();
      majCommandes();
      return pref.musique;
    },
    basculerEffets() {
      pref.effets = !pref.effets;
      if (moteur) moteur.fx.gain.setTargetAtTime(pref.effets ? 1 : 0, moteur.ctx.currentTime, 0.03);
      sauver();
      majCommandes();
      return pref.effets;
    },

    // Branche les commandes de la barre et le « pling » générique des boutons et liens.
    // `sauf` : sélecteur des zones qui jouent elles-mêmes leurs sons.
    brancher({ musique, effets, volume, sauf = null }) {
      commandes = { musique, effets, volume };
      musique.addEventListener('click', () => son.basculerMusique());
      effets.addEventListener('click', () => son.basculerEffets());
      volume.addEventListener('input', () => {
        pref.volume = Number(volume.value);
        if (moteur && !document.hidden) moteur.maitre.gain.setTargetAtTime(pref.volume, moteur.ctx.currentTime, 0.05);
      });
      volume.addEventListener('change', sauver);
      majCommandes();
      // Tout bouton ou lien sans son propre effet reçoit un pling doux, une note fixe par libellé.
      // On attend la fin du clic : si un gestionnaire a joué son effet entre-temps, on se tait.
      const CLIQUABLES = 'button, a, summary, .res, .puce, [data-ref], .clickable, .filtre, label, input[type=checkbox]';
      document.addEventListener('click', (e) => {
        const el = e.target.closest?.(CLIQUABLES);
        if (!el || (sauf && el.closest(sauf))) return;
        const t = performance.now();
        setTimeout(() => {
          if (dernierSon >= t - 150) return;
          const r = el.getBoundingClientRect();
          son.pling((el.textContent || '').trim().slice(0, 40) || el.id, { force: 0.6, x: r.left + r.width / 2 });
        }, 0);
      });
    },
  };

  return son;
}

// Pour un rendu hors ligne (OfflineAudioContext), par exemple pour mesurer les niveaux.
export const interne = { creerMoteur, programmer, effetPling, effetPlong, effetArpege, souffler, plonger };
