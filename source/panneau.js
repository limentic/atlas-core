/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Les réglages de la carte et sa légende : vues prêtes à l'emploi, interrupteurs, zones à isoler, calques de liens.

import { $, $$, ecrire, esc, lire, serree } from './outils.js';

const marquer = (bouton, actif) => { if (!bouton) return; bouton.classList.toggle('actif', actif); bouton.setAttribute('aria-checked', String(actif)); };

/**
 * `vues` : [{ id, icone, nom, texte, noeuds?, calques?, complet? }], la première est celle du départ.
 * `interrupteurs` : [{ id, nom, aide }] avec l'un de ces effets :
 *   `garder(id)` + `bandeau` : éteint les nœuds refusés et affiche le bandeau ;
 *   `couleurs: { cle: { nom, couleur } }` + `cleDe(id)` : colore les nœuds et remplace les zones dans la légende ;
 *   `anneau` : montre l'anneau de ce nom.
 */
export function creerPanneau({ conteneur, carte, son, cle, zones, zoneDe, noeuds, typesLiens, vues, interrupteurs = [], occupe }) {
  const bascule = (id, nom, aide, actif) => `<button class="interrupteur${actif ? ' actif' : ''}" data-int="${id}" role="switch" aria-checked="${!!actif}"><span class="int-texte"><b>${esc(nom)}</b><small>${esc(aide)}</small></span><span class="int-curseur" aria-hidden="true"></span></button>`;
  conteneur.insertAdjacentHTML('beforeend', `
    <div class="calque" id="colonne-droite">
      <div id="reglages">
        <div class="reg-tete"><button class="reg-bascule" id="reg-tete" aria-expanded="true" title="Replier ou déplier les réglages"><span class="reg-fleche" aria-hidden="true">▾</span><span class="reg-titre">Réglages<span class="reg-titre-long"> de la carte</span></span><span class="reg-resume" id="reg-resume"></span></button><button class="reg-recentrer" id="recentrer" title="Revenir au cadrage de départ de la vue choisie"><span aria-hidden="true">⌖</span> Recentrer</button></div>
        <div class="reg-corps">
          <div class="reg-section" id="section-vues"><div class="reg-intitule">Que montrer</div><div id="vues">${vues.map((v) => `<button data-vue="${v.id}" aria-pressed="false"><span class="vue-ico" aria-hidden="true">${v.icone || '•'}</span><span class="vue-nom">${esc(v.nom)}</span></button>`).join('')}<div id="texte-vue"></div></div></div>
          <div class="reg-section"><div class="reg-intitule">Affichage</div>
            ${carte.nomsEffacables ? bascule('noms', 'Tous les noms', 'Sinon, ils s’effacent avec la distance', false) : ''}
            ${interrupteurs.map((i) => bascule(i.id, i.nom, i.aide, false)).join('')}
            ${bascule('rotation', 'Rotation lente', 'S’arrête dès qu’on touche la carte', carte.tourne)}
          </div>
        </div>
      </div>
      <div id="legende"><button class="leg-tete" id="leg-tete" aria-expanded="true" title="Replier ou déplier la légende"><span class="reg-fleche" aria-hidden="true">▾</span>Légende</button><div class="leg-corps" id="legende-corps"></div></div>
    </div>
    <div class="calque" id="bandeau-carte"></div>`);
  if (vues.length < 2) $('#section-vues').hidden = true;

  const bouton = (id) => $(`#reglages [data-int="${id}"]`);
  const actifs = new Set();
  const coloration = () => interrupteurs.find((i) => i.couleurs && actifs.has(i.id));
  let vueActive = vues[0].id;
  let zoneSeule = null;
  let noms = false;
  let nomsAvantTout = null; // « Tout voir » allume tous les noms, puis rend l'interrupteur comme il était

  // ── Interrupteurs
  carte.surRotation = (v) => marquer(bouton('rotation'), v);
  function nommer(v) { noms = v; marquer(bouton('noms'), v); carte.nommer(v); }
  function basculer(id, valeur = !actifs.has(id)) {
    const i = interrupteurs.find((x) => x.id === id);
    if (!i || actifs.has(id) === valeur) return;
    if (valeur) actifs.add(id); else actifs.delete(id);
    marquer(bouton(id), valeur);
    if (i.garder) {
      const filtres = interrupteurs.filter((x) => x.garder && actifs.has(x.id));
      const bandeaux = filtres.map((x) => x.bandeau).filter(Boolean);
      $('#bandeau-carte').innerHTML = bandeaux.join('<br>');
      $('#bandeau-carte').classList.toggle('vu', bandeaux.length > 0);
      carte.filtrer(filtres.length ? (n) => filtres.every((x) => x.garder(n)) : null);
    }
    if (i.couleurs) {
      // Une seule coloration à la fois.
      if (valeur) interrupteurs.filter((x) => x.couleurs && x.id !== id && actifs.has(x.id)).forEach((x) => { actifs.delete(x.id); marquer(bouton(x.id), false); });
      const c = coloration();
      carte.colorer(c ? (n) => c.couleurs[c.cleDe(n)].couleur : null);
      majLegende();
    }
    if (i.anneau) carte.afficherAnneau(i.anneau, valeur);
  }
  $('#reglages').addEventListener('click', (e) => {
    const id = e.target.closest('[data-int]')?.dataset.int;
    if (!id) return;
    if (id === 'rotation') carte.tourner(!carte.tourne);
    else if (id === 'noms') { nomsAvantTout = null; nommer(!noms); }
    else { basculer(id); son.arpege(actifs.has(id), 4); }
  });
  $('#recentrer').addEventListener('click', () => {
    refermer();
    son.envol();
    son.plong('recentrer', { force: 0.6, grave: true });
    carte.recentrer();
  });

  // ── Vues
  function nomsPour(vue) {
    const avant = vues.find((v) => v.id === vueActive);
    if (vue.complet && !avant.complet) { nomsAvantTout = noms; nommer(true); }
    else if (!vue.complet && avant.complet && nomsAvantTout !== null) { nommer(nomsAvantTout); nomsAvantTout = null; }
  }
  // La vue choisie : bouton marqué, phrase d'explication, résumé dans l'en-tête quand les réglages sont repliés.
  function marquerVue(v, texte = v.texte, resume = vues.length > 1 ? `${v.icone || ''} ${v.nom}`.trim() : '') {
    $$('#vues [data-vue]').forEach((b) => {
      b.classList.toggle('actif', b.dataset.vue === v.id);
      b.setAttribute('aria-pressed', String(b.dataset.vue === v.id));
    });
    $('#texte-vue').textContent = texte;
    $('#reg-resume').textContent = resume;
  }
  function choisirVue(id, options) {
    const v = vues.find((x) => x.id === id) || vues[0];
    nomsPour(v);
    if (v.complet) interrupteurs.filter((i) => i.garder).forEach((i) => basculer(i.id, false));
    vueActive = v.id;
    zoneSeule = null;
    carte.montrer({ noeuds: v.noeuds, calques: v.calques || {}, complet: v.complet }, options);
    marquerVue(v);
    majLegende();
  }
  $('#vues').addEventListener('click', (e) => {
    const b = e.target.closest('[data-vue]');
    if (!b) return;
    son.arpege(true, 3);
    choisirVue(b.dataset.vue);
    refermer();
  });

  // ── Replis, gardés d'une visite à l'autre
  const CLE_REPLIS = `${cle}.replis.v1`;
  const replis = lire(CLE_REPLIS);
  const replier = (bloc, tete, valeur) => {
    $(bloc).classList.toggle('replie', valeur);
    $(tete).setAttribute('aria-expanded', String(!valeur));
  };
  let etroit = false;
  for (const [bloc, tete] of [['#reglages', '#reg-tete'], ['#legende', '#leg-tete']]) {
    replier(bloc, tete, !!replis[bloc]);
    $(tete).addEventListener('click', () => {
      const valeur = !$(bloc).classList.contains('replie');
      replier(bloc, tete, valeur);
      if (bloc === '#reglages' && etroit) return; // repli de circonstance : le choix enregistré ne bouge pas
      replis[bloc] = valeur;
      ecrire(CLE_REPLIS, replis);
    });
  }
  // Carte étroite (fiche ouverte) ou parcours en cours : les réglages se replient d'eux-mêmes,
  // puis reprennent l'état choisi quand la place revient.
  function replierSelonPlace() {
    const e = conteneur.clientWidth < 1100 || serree(conteneur) || occupe();
    if (e === etroit) return;
    etroit = e;
    replier('#reglages', '#reg-tete', e || !!replis['#reglages']);
  }
  new ResizeObserver(replierSelonPlace).observe(conteneur);
  // Carte très serrée (téléphone) : les réglages la recouvrent, ils se referment dès que leur effet est à voir.
  const refermer = () => { if (serree(conteneur)) replier('#reglages', '#reg-tete', true); };
  $('.toile', conteneur).addEventListener('pointerdown', refermer);

  // ── Légende : zones (survol = repérer, clic = isoler), calques de liens (clic = allumer ou fil pâle).
  function majLegende() {
    const c = coloration();
    const haut = c
      ? `<div class="leg-intitule">${esc(c.legende || c.nom)}</div>` + Object.entries(c.couleurs).map(([k, s]) => `<a data-couleur="${k}"><span class="pastille" style="--c:${s.couleur}"></span>${esc(s.nom)}</a>`).join('')
      : '<div class="leg-intitule">Zones <i>clic : isoler</i></div>' + Object.entries(zones).map(([k, z]) => `<a data-zone="${k}" class="${zoneSeule === k ? 'solo' : ''}" title="${zoneSeule === k ? 'Cliquer pour tout revoir' : 'Cliquer pour isoler cette zone'}"><span class="pastille" style="--c:${z.couleur}"></span>${esc(z.nom)}</a>`).join('');
    const traits = '<div class="leg-intitule">Liens <i>éteints : fil pâle</i></div>' + Object.entries(typesLiens).map(([k, t]) => `<a data-calque="${k}" class="calque-lien${carte.calques[k] ? '' : ' eteint'}" role="switch" aria-checked="${!!carte.calques[k]}" title="${carte.calques[k] ? 'Éteindre : le lien reste en fil pâle' : 'Allumer ces liens'}"><span class="trait ${t.trait || 'plein'}" style="--c:${t.couleur || '#9fb0ff'}"></span>${esc(t.nom)}<span class="mini-int" aria-hidden="true"></span></a>`).join('');
    $('#legende-corps').innerHTML = haut + traits;
  }
  $('#legende').addEventListener('mouseover', (e) => {
    const a = e.target.closest('[data-zone],[data-couleur]');
    if (!a) return;
    if (a.dataset.zone) carte.reperer((id) => zoneDe(id) === a.dataset.zone, { voile: true });
    else carte.reperer((id) => coloration().cleDe(id) === a.dataset.couleur);
  });
  $('#legende').addEventListener('mouseleave', () => carte.reperer(null));
  $('#legende').addEventListener('click', (e) => {
    const z = e.target.closest('[data-zone]');
    if (z) {
      const k = z.dataset.zone;
      zoneSeule = zoneSeule === k ? null : k;
      nomsPour(vues[0]);
      vueActive = vues[0].id;
      carte.montrer({ noeuds: zoneSeule && noeuds.filter((id) => zoneDe(id) === k), zone: zoneSeule }, { cadrage: !!zoneSeule, marge: 1.05 });
      if (zoneSeule) marquerVue(vues[0], `Zone isolée : ${zones[k].nom}. Cliquez à nouveau sur la zone dans la légende pour tout revoir.`, `◎ ${zones[k].nom}`);
      else marquerVue(vues[0]);
      majLegende();
      refermer();
      son.arpege(!!zoneSeule, 3);
      return;
    }
    const c = e.target.closest('[data-calque]');
    if (c) {
      const allume = carte.basculerCalque(c.dataset.calque);
      majLegende();
      son.arpege(allume, 2);
    }
  });

  marquerVue(vues[0]);
  majLegende();
  replierSelonPlace();

  return {
    basculer,
    choisirVue,
    replierSelonPlace,
    /** Les filtres allumés : un parcours peut imposer les siens, puis les rendre. */
    get filtres() { return interrupteurs.filter((i) => i.garder && actifs.has(i.id)).map((i) => i.id); },
    set filtres(ids) { interrupteurs.filter((i) => i.garder).forEach((i) => basculer(i.id, ids.includes(i.id))); },
  };
}
