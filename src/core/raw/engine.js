// @ts-nocheck
/* Moteur de calcul des essais bruts (NF EN ISO 22476-4, 22476-1/-2/-3/-15, NF EN ISO 17892) — repris de l'application d'origine
   (calcul inchangé). Toute dépendance à l'interface a été retirée : le moteur ne lit que l'état fourni. */
export function createEngine(S) {
const GEOCORE = (() => {
  const ok = v => typeof v === 'number' && isFinite(v);
  const PARD = { gw:9.81, gam:19, k0:.5, a:.8, er:60, nkt:15, M:63.5, H:.75, A:20, Mp:8 };          // réglages de calcul par défaut
  const par = (proj, k) => { const q = proj && proj.par; return q && ok(q[k]) ? q[k] : PARD[k]; };
  /* σv0, u0, σ'v0 (kPa) à la profondeur d (m/TN) : poids volumique de la couche (γ de la couche, sinon le paramètre « γ défaut » du projet), eau sous la nappe */
  function stress(proj, sd, d){
    if (!proj || !sd || !ok(d) || d < 0) return null;
    const L = proj.layers || [], G = id => { const l = L.find(x => x.id === id); return l && ok(l.gam) ? l.gam : par(proj, 'gam'); };
    const st = sd.strata || [], bp = [0, d];
    st.forEach(a => { if (a.top > 0 && a.top < d) bp.push(a.top); if (a.base > 0 && a.base < d) bp.push(a.base); });
    bp.sort((a, b) => a - b);
    let sv = 0;
    for (let i = 0; i + 1 < bp.length; i++) { const m = (bp[i] + bp[i + 1]) / 2, a = st.find(t => m >= t.top && m <= t.base); sv += (a ? G(a.layerId) : par(proj, 'gam')) * (bp[i + 1] - bp[i]); }
    const u = ok(sd.nappe) && d > sd.nappe ? par(proj, 'gw') * (d - sd.nappe) : 0;
    return { sv, u, eff:sv - u };
  }
  const layerAt = (proj, sd, z) => { const a = ((sd && sd.strata) || []).find(t => z >= t.top && z <= t.base); return a ? ((proj && proj.layers) || []).find(l => l.id === a.layerId) || null : null; };
  const k0At = (proj, sd, z) => { const l = layerAt(proj, sd, z); return l && ok(l.k0) ? l.k0 : par(proj, 'k0'); };
  /* p0 = K0·σ'v0 + u0 (MPa) ; null si non calculable */
  function p0Auto(proj, sd, z){
    const s = stress(proj, sd, z); if (!s) return null;
    return (k0At(proj, sd, z) * s.eff + s.u) / 1000;
  }
  const n60 = (N, ER, fc) => ok(N) ? N * ER / 60 * fc : null;                               // N60 = N·(ER/60)·CB·CS·CR
  const qt = (qc, u2, a) => qc + u2 / 1000 * (1 - a);                                        // qt = qc + u2·(1 − a), MPa
  /* ---- Guide d'interprétation ISO 22476 : familles de terrain et grilles de classement (même source pour les deux espaces) ---- */
  const GD_FAM = { argile:'Argiles et limons', sable:'Sables et graves', craie:'Craies', marne:'Marnes et roches altérées' };
  const gdNorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function gdFam(name, dflt){                                       // famille de terrain d'après le nom de la couche : le premier mot reconnu l'emporte
    const n = gdNorm(name), RX = { marne:/marn|roche|calcaire|gres|schiste|substratum|rocher/, craie:/craie/, sable:/sabl|grav|galet|ballast|alluvion/, argile:/argil|limon|vase|tourbe|silt|loess/ };
    let best = null, bi = 1e9; Object.keys(RX).forEach(f => { const m = n.search(RX[f]); if (m >= 0 && m < bi) { bi = m; best = f; } });
    return best || dflt || null;
  }
  /* grilles : n = noms des classes, t = bornes (une de moins que de classes), u = unité */
  const GD_GRID = {
    pmt:{ argile:{ n:['mou', 'consistance moyenne', 'raide', 'très raide'], t:[0.4, 1.2, 2.0] }, sable:{ n:['lâche', 'moyennement compact', 'compact', 'très compact'], t:[0.5, 1.5, 2.5] },
          craie:{ n:['mou', 'moyen', 'raide'], t:[0.7, 3.0] }, marne:{ n:['moyen', 'raide', 'très compact'], t:[1.5, 4.0] }, u:'MPa', l:'p*LM' },
    cpt:{ sable:{ n:['très lâche', 'lâche', 'moyennement dense', 'dense', 'très dense'], t:[2.5, 5, 10, 20] }, argile:{ n:['très mou', 'mou', 'ferme', 'raide', 'très raide'], t:[0.5, 1, 2, 4] }, u:'MPa', l:'qc' },
    spt:{ sable:{ n:['très lâche', 'lâche', 'moyennement dense', 'dense', 'très dense'], t:[4, 10, 30, 50] }, argile:{ n:['très mou', 'mou', 'ferme', 'raide', 'très raide', 'dur'], t:[2, 4, 8, 15, 30] }, u:'coups/30 cm', l:'NSPT' },
    dp:{ all:{ n:['meuble', 'moyen', 'compact', 'très compact'], t:[2, 5, 10] }, u:'MPa', l:'qd' }
  };
  const gdCls = (g, v) => { if (!g || !ok(v)) return null; let i = 0; while (i < g.t.length && v >= g.t[i]) i++; return g.n[i]; };
  /* ---- Utilitaires communs ---- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const uid = p => p + Math.random().toString(36).slice(2, 9);
  const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  function splitCells(line){                                   // tabulation, point-virgule, virgule (CSV international) ou espaces ; guillemets retirés
    const c = line.includes('\t') ? line.split('\t') : line.includes(';') ? line.split(';') : (line.includes(',') && /\d\.\d/.test(line)) ? line.split(',') : line.trim().split(/\s+/);
    return c.map(x => x.trim().replace(/^"|"$/g, ''));
  }
  function download(text, name, mime){
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type:mime }));
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  }
  return { ok, esc, uid, mean, splitCells, download, PARD, par, stress, layerAt, k0At, p0Auto, n60, qt, GD_FAM, gdNorm, gdFam, GD_GRID, gdCls };
})();
const $ = () => null;
const sdOf = id => S.proj && S.proj.sondages.find(s => s.id === id);
let cEp = 0; const cC = new WeakMap(), eV = new WeakMap();
/* ---------- 1. Utilitaires ---------- */
const { ok, esc, uid, mean, splitCells, download } = GEOCORE;                 // utilitaires du socle commun
const num = s => { if (s == null) return null; s = String(s).trim().replace(/^"|"$/g, '').replace(/[\s ]/g, '').replace(',', '.'); if (s === '' || s === '-' || s === '–') return null; const v = Number(s); return isFinite(v) ? v : null; };
const fx = (v, d = 2) => ok(v) ? v.toFixed(d).replace('.', ',') : '–';
const rd = (v, d) => ok(v) ? Number(v.toFixed(d)) : null;
const PAL = {}; const ic = () => '';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clone = o => JSON.parse(JSON.stringify(o));
function interp(tab, x){                       // interpolation linéaire dans [[x,y],…] triés, valeurs extrêmes tenues
  if (!tab || !tab.length) return 0;
  const t = tab.filter(r => ok(r[0]) && ok(r[1])).sort((p, q) => p[0] - q[0]); if (!t.length) return 0;
  if (x <= t[0][0]) return t[0][1]; if (x >= t[t.length - 1][0]) return t[t.length - 1][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const f = (x - t[i - 1][0]) / ((t[i][0] - t[i - 1][0]) || 1); return t[i - 1][1] + f * (t[i][1] - t[i - 1][1]); }
  return 0;
}
const toast = () => {};

/* ---------- 2. Catalogue des essais (piloté par données) ----------
   Un essai = une entrée. Ajouter un essai = ajouter une entrée ici + une méthode
   dans METHODES (même clé). key : clé d'essai de GéoDépouillement (DATA_KEYS).
   champs : paramètres d'essai (t : 'num' | 'choice') ; verif : valeur normative à confirmer.
   calib  : paramètres et tables d'étalonnage de l'appareil.
   sorties: colonnes exportées vers GD (k = colonne GD, d = décimales à l'export).
   auto   : réglages de l'aide automatique (heuristiques, NON normatifs).        */
const STATUTS = { retenu:{ l:'Retenu' }, ecarte:{ l:'Écarté' }, revoir:{ l:'À revoir' } };
const CATALOGUE = {
  pressio: {
    key:'pressio', label:'Pressiomètre Ménard', norme:'NF EN ISO 22476-4:2012',
    unitesP:{ MPa:1, bar:0.1, kPa:0.001 },
    brut:{ cols:[
      { k:'pr1',  l:'pr 1 s',  u:'unité P', procs:['B'] }, { k:'pr15', l:'pr 15 s', u:'unité P', procs:['B'] }, { k:'pr30', l:'pr 30 s', u:'unité P', procs:['B'] },
      { k:'p',    l:'pr',      u:'unité P', procs:['A', 'B'] },
      { k:'v1',   l:'V 1 s',   u:'cm³', procs:['B'] }, { k:'v15', l:'V 15 s', u:'cm³', procs:['A', 'B'] }, { k:'v30', l:'V 30 s', u:'cm³', procs:['A', 'B'] }, { k:'v60', l:'V 60 s', u:'cm³', procs:['A', 'B'] } ] },
    champs:[
      { k:'proc',  t:'choice', l:'Procédure (5.7.1)', opts:{ A:'A : pression unique, V à 15/30/60 s', B:'B : pressions et volumes à 1/15/30/60 s' }, def:'A' },
      { k:'unitP', t:'choice', l:'Unité de pression lue', opts:{ MPa:'MPa', bar:'bar', kPa:'kPa' }, def:'MPa' },
      { k:'hc',    t:'num', l:'Capteur de pression au-dessus du terrain (zc − zN)', u:'m', def:0, help:'Négatif s\'il est sous le terrain. ph = γi·(zc − zs) = γi·(hc + z), D.1.2.' },
      { k:'gi',    t:'num', l:'γi : poids volumique du liquide injecté', u:'kN/m³', def:10, help:'Eau ≈ 10 kN/m³ (valeur lue sur le rapport Geo-log d\'exemple).' },
      { k:'tube',  t:'choice', l:'Gaine / tube', opts:{ souple:'Gaine souple (D.5.2.2)', fendu:'Tube fendu (D.5.2.3)' }, def:'souple' },
      { k:'nu',    t:'num', l:'ν : coefficient de Poisson', def:0.33, help:'Par convention 0,33 (D.5.2.2).' }
    ],
    calib:{ champs:[
      { k:'lc',    t:'num', l:'lc : longueur de la cellule centrale', u:'mm', def:null, help:'B.4.2.2' },
      { k:'di',    t:'num', l:'di : diamètre intérieur du tube d\'étalonnage', u:'mm', def:null, help:'B.4.2.2' },
      { k:'Vp',    t:'num', l:'Vp : ordonnée à l\'origine de Vr = Vp + a·pr', u:'cm³', def:null, help:'B.4.2.1' },
      { k:'a',     t:'num', l:'a : coefficient de dilatation propre', u:'cm³/MPa', def:0, help:'Pente de Vr = f(pr) après contact avec le tube d\'étalonnage (B.4.2.1). Doit être < 6 cm³/MPa.' },
      { k:'Vcdir', t:'num', l:'Vc saisi directement (facultatif)', u:'cm³', def:null, help:'Remplace le calcul Vc = 0,25·π·lc·di² − Vp.' },
      { k:'pm',    t:'num', l:'pm : résistance propre de la membrane (information)', u:'MPa', def:null },
      { k:'pel',   t:'num', l:'pel : pression limite propre de la sonde (information)', u:'MPa', def:null },
      { k:'dc',    t:'num', l:'dc : diamètre extérieur de la cellule centrale', u:'mm', def:null, si:{ tube:'fendu' }, help:'D.5.2.3 : Vc = π·dc²/4·lc' },
      { k:'dci',   t:'num', l:'dci : diamètre extérieur de la partie interne (tube fendu)', u:'mm', def:null, si:{ tube:'fendu' }, help:'D.5.2.3 : Vt = π·dci²/4·lc' }
    ], tables:[ { k:'pe', l:'pe(Vr) : résistance propre de la sonde (étalonnage à l\'air)', cols:['Vr (cm³)', 'pe (MPa)'], help:'Une ligne « Vr;pe » par point ; interpolation linéaire (première méthode de D.1.3). Vide = pas de correction.' } ] },
    p0:true,
    sorties:[ {k:'EM', l:'EM', u:'MPa', d:2}, {k:'Pl', l:'pLM', u:'MPa', d:2}, {k:'Pf', l:'pfM', u:'MPa', d:2}, {k:'p0', l:'σhs (p0)', u:'MPa', d:3} ],
    verifier:[
      'Appliqué tel que lu dans la norme (D.1 à D.6, B.4.2) : p = pr + ph − pe(Vr), V = Vr − a·pr, Vc = 0,25·π·lc·di² − Vp, VL = Vc + 2·V1, EM (D.5.2.2 et D.5.2.3), pLMR = −B/A + 1/(A·VL).',
      'pe(Vr), D.1.3 : les trois méthodes sont disponibles (linéaire, puissance, double hyperbole). Puissance : m est cherché dans ]0 ; 1[ par balayage puis affinage (la norme ne dit pas comment le choisir). Double hyperbole : ajustée sur V = f(pe), la courbe expérimentale de la figure B.4, puis inversée numériquement ; la norme renvoie à D.4.3.3 sans préciser le sens de l\'ajustement.',
      'D.5.1 : la norme demande d\'augmenter δV si moins de 3 intervalles sans donner le pas ; ici +1 cm³ jusqu\'à 30 cm³. Le choix de mE (pente la plus faible) est appliqué à la lettre, y compris sur un segment bruité.',
      'D.3 : pfMi est l\'intersection des droites de fluage (groupe pseudo-élastique p1…p2, groupe plastique au-delà de p2). La norme laisse pfM entre pfMi et p2 : par défaut pfM = pfMi, ajustable avec avertissement hors de cet intervalle.',
      'Double hyperbole (D.4.3.3) : A5 et A6 ajustés par Nelder-Mead (la norme cite Gauss-Newton) sur les points p1…pn, et pLMDH obtenue par balayage puis dichotomie (la norme donne l\'équation du 3e degré). Mêmes résultats attendus ; non comparé à un logiciel agréé.',
      'D.4.4 : l\'erreur moyenne de chaque méthode est calculée sur ses propres points (3 derniers pour 1/V, p1…pn pour la double hyperbole) ; la norme ne précise pas le jeu de points de comparaison.',
      'σhs (p0) : la norme n\'en donne que le symbole dans les passages lus ; calcul de GéoDépouillement conservé, (K0·σ\'v0 + u0)/1000.',
      'Pl non atteinte (pLM > p) : exportée vide, car GéoDépouillement n\'accepte que des nombres ; la réserve est dans la traçabilité et le compte rendu d\'export.'
    ]
  },
  /* ===== Essais génériques (en place et laboratoire), pilotés par données : voir GEN plus bas ===== */
  cpt: { key:'cpt', gen:true, profile:true, short:'CPT', label:'Pénétromètre statique CPT/CPTu', norme:'NF EN ISO 22476-1',
    champs:[
      { k:'classe', t:'choice', l:'Classe d\'application', opts:{ 1:'Classe 1', 2:'Classe 2', 3:'Classe 3', 4:'Classe 4' }, def:'2' },
      { k:'cone', t:'choice', l:'Cône', opts:{ '10':'Standard 10 cm² (Ø 35,7 mm)', '5':'Mini 5 cm² (Ø 25,2 mm)', '15':'Large 15 cm² (Ø 43,7 mm)' }, def:'10' },
      { k:'a', t:'num', l:'a : rapport d\'aire nette de la pointe', u:'', def:null, help:'0,70 à 0,85 selon le certificat d\'étalonnage ; qt = qc + u2 · (1 − a)' },
      { k:'vit',  t:'num', l:'Vitesse d\'enfoncement moyenne', u:'mm/s', def:20 },
      { k:'incl', t:'num', l:'Inclinaison de la pointe en profondeur', u:'°', def:null },
      { k:'inclT',t:'num', l:'Inclinaison en tête', u:'°', def:null },
      { k:'z0qd', t:'num', l:'Zéro qc avant sondage', u:'kPa', def:null }, { k:'z0qf', t:'num', l:'Zéro qc après sondage', u:'kPa', def:null },
      { k:'z0fd', t:'num', l:'Zéro fs avant sondage', u:'kPa', def:null }, { k:'z0ff', t:'num', l:'Zéro fs après sondage', u:'kPa', def:null }
    ],
    keepPar:['classe', 'cone', 'a', 'vit'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'qc', l:'qc', u:'MPa' }, { k:'fs', l:'fs', u:'MPa' }, { k:'u2', l:'u2', u:'kPa' } ] },
    sorties:[ { k:'qc', l:'qc', u:'MPa', d:3 }, { k:'fs', l:'fs', u:'MPa', d:4 }, { k:'u2', l:'u2', u:'kPa', d:1 } ],
    verifier:[ 'Seuils repris de la fiche QA/QC : pas ≤ 5 cm, vitesse 20 ± 5 mm/s, inclinaison < 5° en profondeur et < 2° en tête, dérive du zéro ≤ 35 kPa (qc) et ≤ 5 kPa (fs) pour les classes 1 et 2, Rf entre 0,2 et 8 %.',
      'Les seuils de dérive des classes 3 et 4 ne figurent pas dans la fiche : le contrôle n\'est appliqué qu\'aux classes 1 et 2.',
      '« Paliers plats prolongés » : 5 valeurs identiques consécutives de qc (seuil choisi ici, non normatif).' ] },
  spt: { key:'spt', gen:true, short:'SPT', label:'SPT', norme:'NF EN ISO 22476-3',
    champs:[
      { k:'n0', t:'num', l:'N0 : coups d\'amorçage (15 cm, non compté)', u:'coups', def:null },
      { k:'n1', t:'num', l:'N1 : coups 15 → 30 cm', u:'coups', def:null },
      { k:'n2', t:'num', l:'N2 : coups 30 → 45 cm', u:'coups', def:null },
      { k:'er', t:'num', l:'ER : rapport d\'énergie étalonné', u:'%', def:60, help:'N60 = N × ER / 60 (mouton automatique : ER = 75 à 95 %, treuil et corde : 45 à 60 %)' },
      { k:'cb', t:'choice', l:'CB : diamètre du forage', opts:{ '1':'1,00 (65 à 115 mm)', '1.05':'1,05 (150 mm)', '1.15':'1,15 (200 mm)' }, def:'1' },
      { k:'cs', t:'choice', l:'CS : gaine du carottier', opts:{ '1':'1,00 (avec gaine)', '1.2':'1,20 (sans gaine)' }, def:'1' },
      { k:'cr', t:'choice', l:'CR : longueur des tiges', opts:{ off:'Non appliqué', auto:'Selon la profondeur (0,75 < 4 m · 0,85 · 0,95 · 1,00 > 10 m)' }, def:'off' }
    ],
    keepPar:['er', 'cb', 'cs', 'cr'], brut:null,
    sorties:[ { k:'N', l:'N (N1 + N2)', u:'coups', d:0 } ],
    verifier:[ 'N = N1 + N2 sur 30 cm après 15 cm d\'amorçage ; refus si plus de 50 coups pour 15 cm (alors N n\'est pas exporté).',
      'Remaniement de fond de trou : seuil « N0 très faible et N2 ≫ N1 » choisi ici (N0 ≤ 3, N2 ≥ 2·N1, N2 ≥ 6), non normatif.' ] },
  pdg: { key:'pdg', gen:true, profile:true, short:'DP', label:'Pénétromètre dynamique', norme:'NF EN ISO 22476-2',
    champs:[
      { k:'app', t:'choice', l:'Appareil (remplit M, H, A et la masse linéique des tiges)', opts:{ PANDA:'PANDA · marteau instrumenté, énergie mesurée à chaque coup', 'DPSH-B':'DPSH-B · 63,5 kg, 0,75 m', 'DPSH-A':'DPSH-A · 63,5 kg, 0,50 m', DPH:'DPH · 50 kg, 0,50 m', DPM:'DPM · 30 kg, 0,50 m', DPL:'DPL · 10 kg, 0,50 m', perso:'Personnalisé' }, def:'DPSH-B' },
      { k:'M', t:'num', l:'M : masse du mouton', u:'kg', def:63.5 }, { k:'H', t:'num', l:'H : hauteur de chute', u:'m', def:0.75 },
      { k:'A', t:'num', l:'A : section de la pointe', u:'cm²', def:20 }, { k:'Mp', t:'num', l:'M\' : masse enclume + guide + tiges', u:'kg', def:null, help:'Formule des Hollandais : qd = [M·g·H / (A·e)]·[M / (M + M\')], e = 0,10 / Nd10. Laisser vide pour la calculer à chaque profondeur avec les trois champs suivants.' },
      { k:'mEn', t:'num', l:'Masse enclume + guide', u:'kg', def:null }, { k:'mT', t:'num', l:'Masse linéique des tiges', u:'kg/m', def:6.3, help:'DPL, DPM : 3,0 kg/m · DPH, DPSH : 6,3 kg/m' }, { k:'mPt', t:'num', l:'Masse de la pointe', u:'kg', def:null },
      { k:'cad', t:'num', l:'Cadence de battage', u:'coups/min', def:null },
      { k:'inj', t:'choice', l:'Injection de boue / cône débordant', opts:{ non:'Non', oui:'Oui' }, def:'non' }
    ],
    keepPar:['app', 'M', 'H', 'A', 'Mp', 'mEn', 'mT', 'mPt', 'inj'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'nd', l:'Nd10', u:'coups/10 cm' }, { k:'qd', l:'qd (si connu)', u:'MPa' }, { k:'cr', l:'couple', u:'N·m' }, { k:'v', l:'v impact (PANDA)', u:'m/s' }, { k:'e', l:'enfoncement par coup (PANDA)', u:'mm' } ] },
    sorties:[ { k:'qd', l:'qd', u:'MPa', d:2 }, { k:'nd', l:'Nd10', u:'coups', d:1 } ],
    verifier:[ 'qd calculée avec la formule des Hollandais si la ligne ne donne pas qd (M\' obligatoire).', 'Cadence 15–30 coups/min ; couple > 100 N·m sans injection signalé (fiche QA/QC).' ] },
  forage: { key:'forage', gen:true, profile:true, short:'MWD', label:'Paramètres de forage (MWD)', norme:'NF EN ISO 22476-15',
    champs:[ { k:'ztn', t:'choice', l:'Capteur de profondeur mis à zéro au terrain naturel', opts:{ oui:'Oui', non:'Non' }, def:'oui' },
      { k:'cVIAd', l:'Étalonnage VIA, début de forage', u:'m/h', def:null, help:'Mesure à vide (capteur hors sol) avant le forage' }, { k:'cVIAf', l:'Étalonnage VIA, fin de forage', u:'m/h', def:null, help:'Mesure à vide après le forage' },
      { k:'cPOd', l:'Étalonnage PO, début de forage', u:'bar', def:null }, { k:'cPOf', l:'Étalonnage PO, fin de forage', u:'bar', def:null },
      { k:'cCRd', l:'Étalonnage CR, début de forage', u:'bar', def:null }, { k:'cCRf', l:'Étalonnage CR, fin de forage', u:'bar', def:null },
      { k:'Sv', t:'num', l:'Sv : section du vérin de poussée', u:'cm²', def:null, help:'Convertit PO en force : F = (PO − PO0) · Sv' }, { k:'km', t:'num', l:'km : constante du moteur de rotation', u:'N·m/bar', def:null, help:'CR net en N·m = (CR − CR0) · km' },
      { k:'Dt', t:'num', l:'Dt : diamètre du taillant', u:'mm', def:null }, { k:'Nrot', t:'num', l:'Vitesse de rotation', u:'tr/min', def:null },
      { k:'cPId', l:'Étalonnage PI, début de forage', u:'bar', def:null }, { k:'cPIf', l:'Étalonnage PI, fin de forage', u:'bar', def:null } ],
    keepPar:['ztn', 'Sv', 'km', 'Dt', 'Nrot', 'cVIAd', 'cVIAf', 'cPOd', 'cPOf', 'cCRd', 'cCRf', 'cPId', 'cPIf'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'VIA', l:'VIA', u:'m/h' }, { k:'PO', l:'PO', u:'bar' }, { k:'CR', l:'CR', u:'bar' }, { k:'PI', l:'PI', u:'bar' } ] },
    sorties:[ { k:'VIA', l:'VIA', u:'m/h', d:1 }, { k:'PO', l:'PO', u:'bar', d:1 }, { k:'CR', l:'CR', u:'bar', d:1 }, { k:'PI', l:'PI', u:'bar', d:1 } ],
    verifier:[ 'Pas ≤ 5 cm ; Id = PO·CR/VIA doit être > 0 ; PO = 0 signale un arrêt de poussée (artefact opérateur) et non un banc dur.',
      'Saut de profondeur : pas > 5 fois le pas médian et > 20 cm (seuil choisi ici, non normatif).' ] },
  w: { key:'w', gen:true, short:'w', label:'Teneur en eau, masses volumiques', norme:'NF EN ISO 17892-1, -2 et -3',
    champs:[
      { k:'sol', t:'choice', l:'Nature du sol (étuve)', opts:{ normal:'Courant : 105 °C', organique:'Gypsifère / organique : 50–60 °C' }, def:'normal' },
      { k:'T', t:'num', l:'Température d\'étuve', u:'°C', def:105 },
      { k:'mhT', t:'num', l:'Masse humide + tare', u:'g', def:null }, { k:'msT', t:'num', l:'Masse sèche + tare', u:'g', def:null }, { k:'tare', t:'num', l:'Tare', u:'g', def:0 },
      { k:'mh', t:'num', l:'Masse humide de l\'éprouvette (pour ρ)', u:'g', def:null }, { k:'V', t:'num', l:'Volume de l\'éprouvette', u:'cm³', def:null },
      { k:'rhos', t:'num', l:'ρs : masse volumique des grains', u:'Mg/m³', def:null },
      { k:'wd', t:'num', l:'w saisie directement (PV de laboratoire, si les masses sont inconnues)', u:'%', def:null }
    ],
    brut:null,
    sorties:[ { k:'w', l:'w', u:'%', d:1 }, { k:'rho', l:'ρ', u:'Mg/m³', d:2 }, { k:'rhod', l:'ρd', u:'Mg/m³', d:2 }, { k:'rhos', l:'ρs', u:'Mg/m³', d:2 } ],
    verifier:[ 'w = (m humide − m sèche) / (m sèche − tare) ; ρ = m / V ; ρd = ρ / (1 + w) ; e = ρs/ρd − 1 ; Sr = w·ρs / (e·ρw), ρw = 1 Mg/m³.', 'Étuve : 105 ± 5 °C, ou 50–60 °C pour les sols gypsifères et organiques ; Sr > 105 % = incohérence.' ] },
  granulo: { key:'granulo', gen:true, short:'Granulo', label:'Granulométrie', norme:'NF EN ISO 17892-4',
    champs:[ { k:'perte', t:'num', l:'Perte de masse après lavage et tamisage', u:'% de la masse sèche', def:null }, { k:'vbs', t:'num', l:'VBS : valeur de bleu du sol (facultative, classification GTR)', u:'g / 100 g', def:null } ],
    brut:{ cols:[ { k:'d', l:'diamètre', u:'mm' }, { k:'pas', l:'passant', u:'%' } ] },
    sorties:[ { k:'p80', l:'< 80 µm', u:'%', d:1 }, { k:'p2', l:'< 2 µm', u:'%', d:1 }, { k:'d50', l:'D50', u:'mm', d:3 } ],
    verifier:[ 'Interpolation linéaire du % passant en fonction de log10(d).', 'Perte de masse < 1 % ; décrochage à 63 µm : saut de plus de 10 points entre deux lectures voisines dont la pente est plus de 2,5 fois celle des segments voisins (seuil choisi ici, non normatif).' ] },
  atterberg: { key:'atterberg', gen:true, short:'Atterberg', label:'Limites d\'Atterberg', norme:'NF EN ISO 17892-12',
    champs:[
      { k:'meth', t:'choice', l:'Détermination de wL', opts:{ cone:'Cône de pénétration (relevés)', direct:'wL saisie' }, def:'cone' },
      { k:'wLd', t:'num', l:'wL saisie', u:'%', def:null, si:{ meth:'direct' } },
      { k:'penL', t:'num', l:'Pénétration de lecture de wL', u:'mm', def:20, si:{ meth:'cone' }, help:'NF EN ISO 17892-12, cône 80 g / 30° : wL est la teneur en eau à 20 mm de pénétration (17 mm dans l\'ancienne NF P 94-052-1).' },
      { k:'wp1', t:'num', l:'wP : 1re détermination', u:'%', def:null }, { k:'wp2', t:'num', l:'wP : 2e détermination', u:'%', def:null }, { k:'wS', t:'num', l:'wS : limite de retrait (facultative)', u:'%', def:null }
    ],
    brut:{ cols:[ { k:'pen', l:'pénétration', u:'mm' }, { k:'w', l:'teneur en eau', u:'%' } ], si:{ meth:'cone' } },
    sorties:[ { k:'wL', l:'wL', u:'%', d:1 }, { k:'wP', l:'wP', u:'%', d:1 }, { k:'IP', l:'IP', u:'%', d:1 } ],
    verifier:[ 'wL = teneur en eau à 20 mm de pénétration (NF EN ISO 17892-12, cône 80 g / 30° ; l\'ancienne NF P 94-052-1 lisait à 17 mm), par régression linéaire w = f(pénétration) sur 4 points ou plus.', 'WP < WL, IP > 0 ; position par rapport à la ligne A : IP = 0,73·(wL − 20) ; au-dessus de la ligne U (IP = 0,9·(wL − 8)) = aberrant (critère choisi ici).' ] },
  oedo: { key:'oedo', gen:true, short:'Œdo', label:'Œdomètre', norme:'NF EN ISO 17892-5',
    champs:[
      { k:'e0', t:'num', l:'e0 : indice des vides initial', def:null, help:'Vide = indice du premier palier.' },
      { k:'sigpm', t:'num', l:'σ\'p imposée (vide = construction de Casagrande)', u:'kPa', def:null }
    ],
    brut:{ cols:[ { k:'sig', l:'σ\'v', u:'kPa' }, { k:'e', l:'indice des vides e', u:'' } ] },
    sorties:[ { k:'sigp', l:'σ\'p', u:'kPa', d:0 }, { k:'Cc', l:'Cc', u:'', d:3 }, { k:'Cs', l:'Cs', u:'', d:3 }, { k:'e0', l:'e0', u:'', d:2 } ],
    verifier:[ 'Chargement = lignes jusqu\'à la plus forte contrainte, déchargement = lignes suivantes. Cc = pente de la droite vierge sur les 3 derniers points de chargement ; Cs = pente du déchargement.',
      'σ\'p : construction de Casagrande automatique (courbure maximale d\'une spline sur la courbe e–log σ\', axes normalisés) ; elle dépend de l\'échelle comme la construction à la main : contrôler visuellement.',
      'Fiche QA/QC : au moins 8 paliers, σ\'p encadrée par 2 points avant et 3 après, 0,10 ≤ Cs/Cc ≤ 0,25, rapport Δσ/σ = 1 (doublement ; toléré entre 1,8 et 2,2).' ] },
  triax: { key:'triax', gen:true, short:'Triax', label:'Triaxial', norme:'NF EN ISO 17892-8, -9',
    champs:[
      { k:'mode', t:'choice', l:'Type d\'essai', opts:{ UU:'UU (cu)', CU:'CU+u (c\', φ\')', CD:'CD (c\', φ\')' }, def:'CU' },
      { k:'e50', t:'num', l:'E50 (facultatif)', u:'MPa', def:null }
    ],
    brut:{ cols:[ { k:'s3', l:'σ3 (cellule)', u:'kPa' }, { k:'dq', l:'Δσ1 à la rupture', u:'kPa' }, { k:'du', l:'Δu à la rupture', u:'kPa' }, { k:'B', l:'B de Skempton', u:'' } ] },
    sorties:[ { k:'cu', l:'cu', u:'kPa', d:1 }, { k:'c', l:'c\'', u:'kPa', d:1 }, { k:'phi', l:'φ\'', u:'°', d:1 }, { k:'E50', l:'E50', u:'MPa', d:1 } ],
    verifier:[ 'CD : σ3\' = σ3 ; CU+u : σ3\' = σ3 − Δu ; σ1\' = σ3\' + Δσ1 ; p\' = (σ1\' + σ3\')/2, q = Δσ1/2 ; régression q = a + p\'·tan α, φ\' = asin(tan α), c\' = a / cos φ\'.',
      'UU : cu = Δσ1 / 2, moyenne des éprouvettes. Fiche QA/QC : 3 éprouvettes minimum encadrant σ\'v0, R² ≥ 0,98, B ≥ 0,95 (0,90 pour les argiles très raides), c\' ≥ 0.',
      'La vitesse de cisaillement (t100) n\'est pas contrôlée ici.' ] },
  boite: { key:'boite', gen:true, short:'Boîte', label:'Cisaillement à la boîte', norme:'NF EN ISO 17892-10',
    champs:[],
    brut:{ cols:[ { k:'sn', l:'σn', u:'kPa' }, { k:'tau', l:'τ à la rupture', u:'kPa' } ] },
    sorties:[ { k:'c', l:'c\'', u:'kPa', d:1 }, { k:'phi', l:'φ\'', u:'°', d:1 } ],
    verifier:[ 'τ = pic de la contrainte de cisaillement (ISO 17892-10) ; droite de rupture τ = c\' + σn·tan φ\' sur trois éprouvettes ou plus, sous trois contraintes normales ou plus ; R² ≥ 0,98 ; c\' < 0 signalé.', 'Une éprouvette ne s\'écarte du calcul qu\'avec un motif écrit (case « exclure » + motif) : l\'exclusion et son motif figurent dans le fichier, dans les alertes et sur le tracé (point gris).' ] },

  scisso: { key:'scisso', gen:true, profile:true, short:'Scisso.', label:'Scissomètre de chantier', norme:'NF EN ISO 22476-9',
    champs:[
      { k:'D', t:'num', l:'D : diamètre de la pale', u:'mm', def:65 }, { k:'H', t:'num', l:'H : hauteur de la pale', u:'mm', def:130 },
      { k:'Tf', t:'num', l:'Tf : couple de frottement des tiges', u:'N·m', def:0, help:'Couple lu avec les tiges seules, avant que la pale ne soit dans le sol d\'essai : retranché de chaque lecture' },
      { k:'corr', t:'choice', l:'Correction de cu', opts:{ non:'Aucune (cu mesuré)', bjerrum:'Bjerrum : μ = 1,7 − 0,54·log IP (μ ≤ 1)' }, def:'non' },
      { k:'IP', t:'num', l:'IP : indice de plasticité', u:'%', def:null, si:{ corr:'bjerrum' } },
      { k:'vit', t:'num', l:'Vitesse de rotation', u:'°/min', def:null }
    ],
    keepPar:['D', 'H', 'Tf', 'corr', 'IP', 'vit'],
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'Tm', l:'couple maximal Tmax', u:'N·m' }, { k:'Tr', l:'couple résiduel Tr (remanié)', u:'N·m' } ] },
    sorties:[ { k:'cu', l:'cu', u:'kPa', d:1 }, { k:'cur', l:'cu rés.', u:'kPa', d:1 } ],
    verifier:[ 'cu = 2·(T − Tf) / [π·D²·(H + D/3)] : pale rectangulaire cisaillant le cylindre et les deux bases (pour H = 2·D : 6·T / (7·π·D³)). cu résiduelle : même formule avec le couple résiduel.',
      'Correction de Bjerrum μ = 1,7 − 0,54·log10(IP), plafonnée à 1 : appliquée à cu de pic seulement, exportée telle quelle. Sensibilité St = cu / cu résiduelle (non corrigées).',
      'Seuils indicatifs choisis ici, non normatifs : cu > 200 kPa hors du domaine usuel de l\'essai ; vitesse de 6 à 12 °/min ; Tr > Tmax incohérent ; St > 8 : sol sensible. À confirmer dans l\'ISO 22476-9.' ] },
  proctor: { key:'proctor', gen:true, short:'Proctor', label:'Essai Proctor', norme:'NF P94-093 / NF EN 13286-2',
    champs:[
      { k:'mode', t:'choice', l:'Énergie de compactage', opts:{ OPN:'Proctor normal (OPN)', OPM:'Proctor modifié (OPM)' }, def:'OPN' },
      { k:'rhos', t:'num', l:'ρs : masse volumique des grains', u:'Mg/m³', def:2.65, help:'Sert à la courbe de saturation (Sr = 100 %) et au degré de saturation à l\'optimum' }
    ],
    keepPar:['mode', 'rhos'],
    brut:{ cols:[ { k:'w', l:'teneur en eau w', u:'%' }, { k:'rho', l:'ρ humide', u:'Mg/m³' }, { k:'rhod', l:'ρd (si connue)', u:'Mg/m³' } ] },
    sorties:[ { k:'wopt', l:'wOPN/OPM', u:'%', d:1 }, { k:'rhodmax', l:'ρd max', u:'Mg/m³', d:3 } ],
    verifier:[ 'ρd = ρ / (1 + w) si ρd n\'est pas saisie. Maximum de la courbe ρd = f(w) : parabole ajustée par moindres carrés sur 5 points centrés sur le plus fort ρd mesuré (3 points si moins de 5), wopt = −b / 2a.',
      'Courbe de saturation : ρd = 1 / (1/ρs + w). Un point au-dessus est incohérent (w, masse ou volume du moule). Degré de saturation à l\'optimum : Sr = w·ρd·ρs / (ρs − ρd).',
      'Seuils usuels choisis ici, non normatifs : 5 points au moins, au moins 2 de chaque côté de l\'optimum. Aucune correction de refus (éléments > 20 mm) n\'est appliquée.' ] },
  cbr: { key:'cbr', gen:true, short:'CBR / IPI', label:'CBR et IPI', norme:'NF P94-078',
    champs:[
      { k:'type', t:'choice', l:'Indice déterminé', opts:{ IPI:'IPI : indice portant immédiat', CBRi:'CBR immédiat', CBRs:'CBR après immersion' }, def:'IPI' },
      { k:'meth', t:'choice', l:'Saisie', opts:{ courbe:'Courbe force – enfoncement (relevés)', forces:'Forces à 2,5 et 5 mm saisies' }, def:'courbe' },
      { k:'corr', t:'choice', l:'Correction de l\'origine', opts:{ auto:'Automatique (tangente au point d\'inflexion)', non:'Aucune' }, def:'auto', si:{ meth:'courbe' } },
      { k:'F25', t:'num', l:'F à 2,5 mm', u:'kN', def:null, si:{ meth:'forces' } }, { k:'F50', t:'num', l:'F à 5 mm', u:'kN', def:null, si:{ meth:'forces' } },
      { k:'Fr25', t:'num', l:'Force de référence à 2,5 mm', u:'kN', def:13.35, help:'Matériau de référence : 13,35 kN à 2,5 mm et 20 kN à 5 mm (à confirmer dans la norme appliquée)' }, { k:'Fr50', t:'num', l:'Force de référence à 5 mm', u:'kN', def:20 },
      { k:'gonf', t:'num', l:'Gonflement après immersion (facultatif)', u:'%', def:null, si:{ type:'CBRs' } }
    ],
    keepPar:['type', 'meth', 'corr', 'Fr25', 'Fr50'],
    brut:{ cols:[ { k:'pen', l:'enfoncement', u:'mm' }, { k:'F', l:'force', u:'kN' } ], si:{ meth:'courbe' } },
    sorties:[ { k:'CBR', l:'CBR', u:'%', d:1 }, { k:'IPI', l:'IPI', u:'%', d:1 } ],
    verifier:[ 'Indice = plus grande des deux valeurs F(2,5 mm) / Fr(2,5) × 100 et F(5 mm) / Fr(5) × 100. Si I(5) > I(2,5), l\'essai est à refaire ; si le résultat est confirmé, la valeur à 5 mm est retenue.',
      'Correction de l\'origine : si la partie initiale de la courbe est concave vers le haut, l\'origine est déplacée à l\'intersection de la tangente au point de plus forte pente avec l\'axe des enfoncements.',
      'IPI : poinçonnement immédiat sans surcharge ni immersion. L\'enfoncement doit atteindre 5 mm au moins (plus l\'éventuelle correction d\'origine).' ] },

};

/* ---------- 3. Contraintes in situ (même calcul que GéoDépouillement) ---------- */
const parp = (proj, k, d) => { const q = proj && proj.par; return q && ok(q[k]) ? q[k] : d; };
const sigmaAt = (proj, sd, d) => GEOCORE.stress(proj, sd, d);
const p0Calc = (proj, sd, z) => proj && sd && ok(z) ? GEOCORE.p0Auto(proj, sd, z) : null;

/* ---------- 4. Méthodes de calcul (NF EN ISO 22476-4:2012, annexes B et D) ---------- */
const vcOf = c => ok(c.Vcdir) && c.Vcdir > 0 ? c.Vcdir : (ok(c.lc) && ok(c.di) && ok(c.Vp) ? 0.25 * Math.PI * c.lc * c.di * c.di / 1000 - c.Vp : null);   // B.4.2.2 (mm³ → cm³)
/* ---------- Sondes (étalonnage réutilisable) : valeurs de la sonde, calculées depuis les relevés de calibrage / d'étalonnage ou saisies ---------- */
/* SPT : N60 = N · CE · CB · CS · CR (NF EN ISO 22476-3), CE = ER / 60 ; CB, CS et CR valent 1 s'ils ne sont pas renseignés */
const sptCoef = e => { const P = e.par || {}, f = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : 1; }, z = e.z, cr = P.cr === 'auto' && ok(z) ? (z < 4 ? 0.75 : z < 6 ? 0.85 : z < 10 ? 0.95 : 1) : 1; return { ce:ok(P.er) ? P.er / 60 : null, cb:f(P.cb), cs:f(P.cs), cr }; };
const n60Of = (e, N) => { const c = sptCoef(e); return ok(N) && ok(c.ce) ? N * c.ce * c.cb * c.cs * c.cr : null; };
const DP_APP = { PANDA:{ M:2, H:null, A:2, mT:1.2 }, 'DPSH-B':{ M:63.5, H:0.75, A:20, mT:6.3 }, 'DPSH-A':{ M:63.5, H:0.5, A:20, mT:6.3 }, DPH:{ M:50, H:0.5, A:15, mT:6.3 }, DPM:{ M:30, H:0.5, A:15, mT:3.0 }, DPL:{ M:10, H:0.5, A:10, mT:3.0 } };
/* sondes du catalogue (NF EN ISO 22476-4) : plages de référence pour contrôler l'étalonnage */
const SONDE_CAT = { AX:{ l:'Ø 32 mm (AX)', lc:210, lt:370, V0:[165, 200], pe:0.25, a:3 }, BX:{ l:'Ø 44 mm (BX)', lc:210, lt:400, V0:[320, 380], pe:0.20, a:4 }, NX:{ l:'Ø 60 mm (NX, standard)', lc:210, lt:420, V0:[500, 600], pe:0.15, a:6 }, STF:{ l:'Tube fendu Ø 63 mm', lc:210, lt:450, V0:[450, 550], pe:0.30, a:6 } };
const sondeOf = id => id && ((S.dep && S.dep.sondes) || []).find(s => s.id === id) || null;
function newSonde(nom){
  return { id:uid('SO'), nom:nom || 'Sonde', unitP:'MPa', lc:null, di:null, dc:null, dci:null, pm:null, pel:null, Vcdir:null,
    modele:'', peMethod:'lineaire', modeCal:'brut', calDate:null, a:null, Vp:null, cal:{ rows:[], i0:null }, modeEta:'brut', eta:{ rows:[] }, pe:[] };
}
function normSonde(s){
  const d = newSonde(s.nom); s = Object.assign(d, s); s.cal = Object.assign({ rows:[], i0:null }, s.cal); s.eta = Object.assign({ rows:[] }, s.eta);
  if (!Array.isArray(s.cal.rows)) s.cal.rows = []; if (!Array.isArray(s.eta.rows)) s.eta.rows = []; if (!Array.isArray(s.pe)) s.pe = [];
  if (!CATALOGUE.pressio.unitesP[s.unitP]) s.unitP = 'MPa'; return s;
}
/* B.4.2.1 : a et Vp = pente et ordonnée à l'origine de la droite Vr = Vp + a·pr ajustée sur la partie de la courbe après contact avec le tube d'étalonnage (début choisi, par défaut les 4 derniers points) ;
   B.4.3 : pe(Vr) = pression de l'étalonnage à l'air à chaque volume V60 ; B.4.2.2 : Vc = 0,25·π·lc·di² − Vp */
/* D.1.3 : pe(Vr) de la sonde, courbe expérimentale V60 = f(pe) représentée par (1) interpolation linéaire, (2) loi de puissance pe = b·Vr^m + c (m dans ]0 ; 1[, b et c par moindres carrés),
   (3) double hyperbole V = A1 + A2·pe + A3/(A5 − pe) + A4/(A6 − pe) (D.4.3.3) ajustée sur V(pe) puis inversée numériquement. Valeurs tenues aux extrémités mesurées pour (1) et (3). */
const PE_METHODES = { lineaire:'Linéaire', puissance:'Puissance', hyperbole:'Double hyperbole' };
function makePe(tab, methode){
  const t = (tab || []).filter(r => ok(r[0]) && ok(r[1])).sort((a, b) => a[0] - b[0]), lin = v => interp(t, v), res = { fn:lin, info:{ methode:'lineaire', n:t.length } };
  if (!t.length) return res;
  const V = t.map(r => r[0]), P = t.map(r => r[1]);
  const stats = f => { const e = t.map(r => Math.abs(f(r[0]) - r[1])); return { erreurMoy:mean(e), erreurMax:Math.max(...e) }; };
  if (methode === 'puissance') {
    if (t.length < 3) { res.info.note = 'Puissance : au moins 3 points'; return res; }
    const fitM = m => { const L = linreg(V.map(v => Math.pow(Math.max(v, 0), m)), P); if (!L) return null; let s = 0; V.forEach((v, i) => { const d = L.b * Math.pow(Math.max(v, 0), m) + L.a - P[i]; s += d * d; }); return { m, b:L.b, c:L.a, s }; };
    let best = null; for (let m = 0.02; m < 1; m += 0.01) { const r = fitM(m); if (r && (!best || r.s < best.s)) best = r; }
    if (!best) { res.info.note = 'Puissance : ajustement impossible'; return res; }
    for (let k = 0; k < 40; k++) { const w = 0.01 / Math.pow(2, k / 2); [best.m - w, best.m + w].forEach(m => { if (m > 0 && m < 1) { const r = fitM(m); if (r && r.s < best.s) best = r; } }); }
    const fn = v => Math.max(0, best.b * Math.pow(Math.max(v, 0), best.m) + best.c);
    return { fn, info:Object.assign({ methode:'puissance', n:t.length, m:best.m, b:best.b, c:best.c }, stats(fn)) };
  }
  if (methode === 'hyperbole') {
    if (t.length < 5) { res.info.note = 'Double hyperbole : au moins 5 points'; return res; }
    const d = fitDH(P, V); if (!d) { res.info.note = 'Double hyperbole : ajustement impossible'; return res; }
    const p0 = Math.min(...P), p1 = Math.max(...P), v0 = d.at(p0), v1 = d.at(p1);
    const fn = v => { if (!(v > v0)) return p0; if (!(v < v1)) return p1; let a = p0, b = p1; for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (d.at(c) < v) a = c; else b = c; } return (a + b) / 2; };
    return { fn, info:Object.assign({ methode:'hyperbole', n:t.length, A:[d.c[0], d.c[1], d.c[2], d.c[3], d.A5, d.A6] }, stats(fn)) };
  }
  return { fn:lin, info:Object.assign({ methode:'lineaire', n:t.length }, stats(lin)) };
}
const peOf = (cl, v) => cl.peFn ? cl.peFn(v) : interp(cl.pe, v);
function sondeCalc(s){
  const U = CATALOGUE.pressio.unitesP[s.unitP] || 1;
  const o = { lc:s.lc, di:s.di, dc:s.dc, dci:s.dci, pm:s.pm, pel:s.pel, Vcdir:s.Vcdir, a:s.a, Vp:s.Vp, pe:(s.pe || []).map(r => [r[0], r[1]]), info:{ cal:null, eta:null } };
  const cr = (s.cal.rows || []).filter(r => ok(r.p) && ok(r.v60)).map(r => ({ p:r.p * U, v:r.v60 })).sort((x, y) => x.p - y.p);
  if (s.modeCal !== 'direct' && cr.length >= 3) {
    const n = cr.length, i0 = ok(s.cal.i0) ? clamp(Math.round(s.cal.i0), 0, n - 2) : Math.max(0, n - 4), L = linreg(cr.slice(i0).map(r => r.p), cr.slice(i0).map(r => r.v));
    if (L) { o.a = L.b; o.Vp = L.a; o.info.cal = { n, i0, r2:L.r2, pts:cr }; }
  }
  const er = (s.eta.rows || []).filter(r => ok(r.p) && ok(r.v60)).map(r => ({ p:r.p * U, v:r.v60 })).sort((x, y) => x.v - y.v);
  if (s.modeEta !== 'direct' && er.length >= 2) { o.pe = er.map(r => [r.v, r.p]); o.info.eta = { n:er.length, pts:er }; }
  const pm = makePe(o.pe, s.peMethod); o.peFn = pm.fn; o.peInfo = pm.info;
  o.Vc = vcOf(o); return o;
}
const calOf = e => { const s = sondeOf(e.sonde); return s ? sondeCalc(s) : (e.calib || {}); };
function migrerSondes(){                                   // anciens fichiers : l'étalonnage saisi dans chaque essai devient une sonde partagée
  S.dep.sondes = (S.dep.sondes || []).map(normSonde); const seen = new Map();
  S.dep.essais.forEach(e => {
    if (sondeOf(e.sonde)) return; const c = e.calib || {};
    const has = ['lc', 'di', 'Vp', 'Vcdir', 'dc', 'dci', 'pm', 'pel'].some(k => ok(c[k])) || (ok(c.a) && c.a > 0) || (c.pe && c.pe.length);
    if (!has) { e.sonde = null; return; }
    const key = JSON.stringify([c.lc, c.di, c.Vp, c.a, c.Vcdir, c.pm, c.pel, c.dc, c.dci, c.pe]); let s = seen.get(key);
    if (!s) { s = newSonde('Sonde ' + (S.dep.sondes.length + 1)); Object.assign(s, { lc:c.lc ?? null, di:c.di ?? null, dc:c.dc ?? null, dci:c.dci ?? null, pm:c.pm ?? null, pel:c.pel ?? null, Vcdir:c.Vcdir ?? null, a:c.a ?? null, Vp:c.Vp ?? null, modeCal:'direct', modeEta:'direct', pe:clone(c.pe || []) }); S.dep.sondes.push(s); seen.set(key, s); }
    e.sonde = s.id;
  });
}
function lsq(X, y){                                        // moindres carrés : (XᵗX)⁻¹Xᵗy par élimination de Gauss
  const k = X[0].length, A = Array.from({ length:k }, () => new Array(k + 1).fill(0));
  X.forEach((r, n) => { for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i][j] += r[i] * r[j]; A[i][k] += r[i] * y[n]; } });
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-14) return null; [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map((r, i) => r[k] / r[i]);
}
function nelder2(f, x0, s0, it){                           // Nelder-Mead en dimension 2
  let S = [x0, [x0[0] + s0, x0[1]], [x0[0], x0[1] + s0]].map(p => ({ p, v:f(p) }));
  for (let k = 0; k < it; k++) {
    S.sort((a, b) => a.v - b.v); const [b, m, w] = S, c = [(b.p[0] + m.p[0]) / 2, (b.p[1] + m.p[1]) / 2];
    const at = t => [c[0] + t * (w.p[0] - c[0]), c[1] + t * (w.p[1] - c[1])];
    const r = at(-1), fr = f(r);
    if (fr < b.v) { const x = at(-2), fx_ = f(x); S[2] = fx_ < fr ? { p:x, v:fx_ } : { p:r, v:fr }; }
    else if (fr < m.v) S[2] = { p:r, v:fr };
    else { const q = at(fr < w.v ? -0.5 : 0.5), fq = f(q); if (fq < Math.min(fr, w.v)) S[2] = { p:q, v:fq }; else S = [b, ...[m, w].map(s => { const p = [b.p[0] + (s.p[0] - b.p[0]) / 2, b.p[1] + (s.p[1] - b.p[1]) / 2]; return { p, v:f(p) }; })]; }
  }
  S.sort((a, b) => a.v - b.v); return S[0];
}
/* D.4.3.3 : V = A1 + A2·p + A3/(A5 − p) + A4/(A6 − p) ; A1..A4 par moindres carrés linéaires pour (A5, A6) donnés, A5/A6 par recherche */
function fitDH(P, V){
  const n = P.length; if (n < 5) return null;
  const pmin = Math.min(...P), pmax = Math.max(...P), span = Math.max(1e-6, pmax - pmin);
  /* A5 < pmin : hyperbole de contact (à gauche) ; A6 > pmax : hyperbole de la phase limite (à droite) ; droite A1 + A2·p entre les deux */
  const mk = (u, w) => { const A5 = pmin - Math.exp(u), A6 = pmax + Math.exp(w), X = P.map(p => [1, p, 1 / (A5 - p), 1 / (A6 - p)]), c = lsq(X, V); if (!c) return { s:1e18 }; let s = 0; X.forEach((r, i) => { const e = V[i] - (c[0] * r[0] + c[1] * r[1] + c[2] * r[2] + c[3] * r[3]); s += e * e; }); return { s, A5, A6, c }; };
  let best = null;
  for (const a of [0.05, 0.3, 1.5]) for (const b of [0.02, 0.1, 0.5, 2]) { const r = nelder2(q => mk(q[0], q[1]).s, [Math.log(a * span), Math.log(b * span)], 0.7, 120), m = mk(r.p[0], r.p[1]); if (m.c && (!best || m.s < best.s)) best = m; }
  if (!best) return null;
  best.at = p => best.c[0] + best.c[1] * p + best.c[2] / (best.A5 - p) + best.c[3] / (best.A6 - p);
  best.err = mean(P.map((p, i) => Math.abs(V[i] - best.at(p))));
  return best;
}
function rootDH(m, p0, VL){                                 // 1re traversée de VL entre p0 et l'asymptote A6 (balayage + dichotomie)
  const hi = m.A6 - 1e-7 * Math.max(1, Math.abs(m.A6)), f = p => m.at(p) - VL; let px = p0, pv = f(p0);
  for (let k = 1; k <= 600; k++) { const x = p0 + (hi - p0) * k / 600, v = f(x); if (pv < 0 && v >= 0) { let a = px, b = x; for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (f(c) < 0) a = c; else b = c; } return (a + b) / 2; } px = x; pv = v; }
  return null;
}
const METHODES = {};
METHODES.pressio = {
  /* D.1 : p = pr + ph − pe(Vr) ; V = Vr − a·pr ; ph = γi·(zc − zs). Points triés par pression lue. */
  points(e, ctx){
    const U = CATALOGUE.pressio.unitesP[e.par.unitP] || 1, gi = ok(e.par.gi) ? e.par.gi : 10, hc = ok(e.par.hc) ? e.par.hc : 0;
    const cl = calOf(e), ph = ok(e.z) ? gi * (hc + e.z) / 1000 : 0, a = ok(cl.a) ? cl.a : 0;
    return e.brut.filter(r => ok(r.p) && ok(r.v60)).map(r => {
      const pr = r.p * U, pe = peOf(cl, r.v60);
      return { pr, P:pr + ph - pe, V:r.v60 - a * pr, V30:ok(r.v30) ? r.v30 - a * pr : null, C:ok(r.v30) ? r.v60 - r.v30 : null };
    }).sort((p, q) => p.pr - q.pr);
  },
  /* D.5.1 : plage pseudo-élastique = segments consécutifs de pente ≤ β·mE autour du segment de pente positive la plus faible */
  autoBornes(pts){
    const n = pts.length; if (n < 3) return null;
    const m = []; for (let i = 0; i < n - 1; i++) { const dP = pts[i + 1].P - pts[i].P, dV = pts[i + 1].V - pts[i].V; m.push(dP > 1e-9 && dV > 0 ? dV / dP : null); }
    let e = -1; m.forEach((v, i) => { if (v !== null && (e < 0 || v < m[e])) e = i; }); if (e < 0) return null;
    let dv = 3, lo = e, hi = e;
    for (;;) {
      const dP = pts[e + 1].P - pts[e].P, dV = pts[e + 1].V - pts[e].V, beta = 1 + (1 / 100) * (pts[e + 1].P + pts[e].P) / dP + 2 * dv / dV, thr = beta * m[e];
      lo = e; hi = e; while (lo > 0 && m[lo - 1] !== null && m[lo - 1] <= thr) lo--; while (hi < n - 2 && m[hi + 1] !== null && m[hi + 1] <= thr) hi++;
      if (hi - lo + 1 >= 3 || dv >= 30) break; dv += 1;
    }
    return { i1:lo, i2:hi + 1, dv, nseg:hi - lo + 1, mE:m[e] };
  },
  clampB(b, n){ const i1 = clamp(Math.round(b.i1), 0, n - 2), i2 = clamp(Math.round(b.i2), i1 + 1, n - 1); return { i1, i2 }; },
  calc(e, ctx){
    const pts = this.points(e, ctx), n = pts.length, R = { pts, n, flags:[], out:{}, manuel:false, pl:null };
    const nu = ok(e.par.nu) ? e.par.nu : 0.33, bo = e.bornes || { auto:true };
    const cl = calOf(e); R.Vc = vcOf(cl); R.p0 = e.p0 && e.p0.mode === 'saisi' ? (ok(e.p0.val) ? e.p0.val : null) : p0Calc(ctx.proj, ctx.sd, e.z); R.out.p0 = R.p0;
    const cOk = ok(R.Vc) && R.Vc > 0;
    if (!cOk) R.flags.push({ l:'warn', t:'Vc inconnu : rattacher une sonde (onglet Sonde) dont le calibrage donne Vc ; EM et pLM sont impossibles sans Vc.' });
    if (ok(cl.a) && cl.a >= 6) R.flags.push({ l:'warn', t:`a = ${fx(cl.a, 2)} cm³/MPa : valeur ≥ 6, contrôle de l'appareillage exigé (B.4.2.1).` });
    if (n < 4) { R.flags.push({ l:'warn', t:'Il faut au moins 4 paliers (pression et V60) pour dépouiller l\'essai.' }); return R; }
    const au = this.autoBornes(pts); R.auto = au; let b;
    if (bo.auto === false && ok(bo.i1)) { b = { i1:bo.i1, i2:bo.i2 }; R.manuel = true; }
    else if (au) b = { i1:au.i1, i2:au.i2 };
    else { b = { i1:1, i2:Math.min(n - 1, 3) }; R.flags.push({ l:'warn', t:'Plage pseudo-élastique non détectée (aucune pente positive) : placez p1 et p2 à la main.' }); }
    b = this.clampB(b, n); R.i1 = b.i1; R.i2 = b.i2; if (!R.manuel && au) { R.dv = au.dv; if (au.dv > 3) R.flags.push({ l:'info', t:`δV porté à ${au.dv} cm³ pour obtenir au moins 3 intervalles (D.5.1).` }); if (au.nseg < 3) R.flags.push({ l:'info', t:`Plage de ${au.nseg} intervalle(s) seulement (D.5.1 : n < 3 est jugé trop faible).` }); }
    const P = pts.map(p => p.P), V = pts.map(p => p.V);
    R.p1 = P[b.i1]; R.V1 = V[b.i1]; R.p2 = P[b.i2]; R.V2 = V[b.i2]; R.p1Libre = false; R.p2Libre = false;
    /* p1 / p2 libres entre deux paliers (réglage manuel) : V interpolé linéairement sur la courbe corrigée ; les paliers voisins servent au regroupement du fluage */
    const vAt = x => { for (let j = 0; j < n - 1; j++) if (P[j + 1] > P[j] && x >= P[j] - 1e-12 && x <= P[j + 1] + 1e-12) return V[j] + (x - P[j]) * (V[j + 1] - V[j]) / (P[j + 1] - P[j]); return null; };
    if (R.manuel) {
      if (ok(bo.p1v) && ok(vAt(bo.p1v))) { R.p1 = bo.p1v; R.V1 = vAt(bo.p1v); R.p1Libre = true; }
      if (ok(bo.p2v) && ok(vAt(bo.p2v))) { R.p2 = bo.p2v; R.V2 = vAt(bo.p2v); R.p2Libre = true; }
    }
    R.Vm = (R.V1 + R.V2) / 2; R.nseg = b.i2 - b.i1;
    const dP = R.p2 - R.p1, dV = R.V2 - R.V1;
    if (!(dP > 0 && dV > 0)) { R.flags.push({ l:'warn', t:'p2 ≤ p1 ou V2 ≤ V1 : plage inutilisable.' }); return R; }
    /* D.5.2 : module pressiométrique */
    if (cOk) {
      if (e.par.tube === 'fendu') {
        const c = cl;
        if (ok(c.dc) && ok(c.dci) && ok(c.lc)) { const Vcf = Math.PI * c.dc * c.dc / 4 * c.lc / 1000, Vt = Math.PI * c.dci * c.dci / 4 * c.lc / 1000; R.EM = 2 * (1 + nu) * Math.sqrt((R.Vm + Vcf) * (R.Vm + Vt)) * dP / dV; R.emFormule = 'D.5.2.3 (tube fendu)'; }
        else R.flags.push({ l:'warn', t:'Tube fendu : saisir dc, dci et lc pour calculer EM (D.5.2.3).' });
      } else { R.EM = 2 * (1 + nu) * (R.Vc + R.Vm) * dP / dV; R.emFormule = 'D.5.2.2 (gaine souple)'; }
      R.out.EM = R.EM;
    }
    /* D.3 : pfMi = intersection des droites de fluage (groupe 2 : p1…p2 ; groupe 3 : au-delà de p2) */
    const g2 = [], g3 = []; pts.forEach((p, i) => { if (ok(p.C)) { if (i >= b.i1 && i <= b.i2) g2.push(p); else if (i > b.i2) g3.push(p); } });
    R.nG3 = n - 1 - b.i2;
    if (R.nG3 < 2) R.flags.push({ l:'warn', t:'Moins de 2 paliers au-delà de p2 (troisième groupe, D.2.2) : pfM et pLM ne peuvent pas être déterminées.' });
    else if (g2.length >= 2 && g3.length >= 2) {
      const L2 = linreg(g2.map(p => p.P), g2.map(p => p.C)), L3 = linreg(g3.map(p => p.P), g3.map(p => p.C)); R.L2 = L2; R.L3 = L3;
      if (L2 && L3 && L3.b > L2.b + 1e-9) { const x = (L2.a - L3.a) / (L3.b - L2.b); if (isFinite(x)) R.pfMi = x; }
      if (!ok(R.pfMi)) R.flags.push({ l:'warn', t:'Les droites de fluage ne se coupent pas : pfMi indéterminée, ajuster p2 ou imposer pfM.' });
    } else R.flags.push({ l:'warn', t:'V30 manquant : courbe de fluage incomplète, pfMi indéterminée.' });
    const pf = ok(bo.pf) ? bo.pf : R.pfMi; R.pfManuel = ok(bo.pf); if (R.pfManuel) R.manuel = true;
    if ((R.nG3 >= 2 || R.pfManuel) && ok(pf)) {
      R.Pf = pf; R.out.Pf = pf;
      if (ok(R.pfMi) && (pf < Math.min(R.pfMi, R.p2) - 1e-9 || pf > Math.max(R.pfMi, R.p2) + 1e-9)) R.flags.push({ l:'warn', t:`pfM hors de l'intervalle [pfMi = ${fx(R.pfMi, 2)} ; p2 = ${fx(R.p2, 2)}] exigé par D.3.` });
    }
    /* D.4 : pression limite */
    if (cOk && R.nG3 >= 2) {
      R.VL = R.Vc + 2 * R.V1; R.pLast = P[n - 1];
      let direct = null; for (let j = b.i1 + 1; j < n; j++) if (V[j] >= R.VL && V[j] > V[j - 1]) { direct = P[j - 1] + (R.VL - V[j - 1]) * (P[j] - P[j - 1]) / (V[j] - V[j - 1]); break; }
      if (direct !== null) { R.out.Pl = direct; R.pl = { mode:'directe' }; }
      else if (ok(R.Pf) && pts.filter(p => p.P > R.Pf + 1e-9).length < 2) R.flags.push({ l:'warn', t:'Moins de 2 paliers au-delà de pfM : extrapolation de pLM interdite (D.4.3.1).' });
      else {
        const me = {};
        { const xs = P.slice(n - 3), ys = V.slice(n - 3).map(v => 1 / v), g = linreg(xs, ys);          // D.4.3.2 : 3 derniers relevés
          if (g && g.b < 0) { const A = g.b, B = g.a, pl = -B / A + 1 / (A * R.VL); me.inv = { A, B, pl, err:mean(xs.map((x, i) => Math.abs(1 / (A * x + B) - V[n - 3 + i]))), valid:ok(pl) && pl >= R.pLast }; } }
        { const ks = P.map((_, i) => i).filter(i => V[i] > 0), dh = fitDH(ks.map(i => P[i]), ks.map(i => V[i]));   // D.4.3.3 : tous les relevés après la remise à zéro
          if (dh) { dh.pl = rootDH(dh, P[b.i1], R.VL); dh.valid = dh.pl !== null && dh.pl >= R.pLast; me.dh = dh; } }
        const cand = ['inv', 'dh'].filter(k => me[k] && me[k].valid).sort((x, y) => me[x].err - me[y].err);
        R.pl = { mode:'extrapolée', methods:me, retenue:cand[0] || null };
        if (cand.length) { R.out.Pl = me[cand[0]].pl; R.flags.push({ l:'info', t:`pLM extrapolée (${cand[0] === 'inv' ? 'courbe inverse 1/V' : 'double hyperbole'}, erreur moyenne ${fx(me[cand[0]].err, 1)} cm³).` }); }
        else { R.pl.mode = 'non atteinte'; R.plNote = `pLM > ${fx(R.pLast, 2)} MPa`; R.flags.push({ l:'warn', t:`pLM non atteinte ni extrapolable : ${R.plNote} (D.4.3.1). Exportée vide.` }); }
      }
    }
    if (ok(R.p0) && ok(R.out.Pf) && R.p0 >= R.out.Pf) R.flags.push({ l:'warn', t:'σhs (p0) ≥ pfM : valeurs incohérentes, vérifier p0 et les corrections.' });
    if (ok(R.out.Pl) && ok(R.out.Pf) && R.out.Pl <= R.out.Pf) R.flags.push({ l:'warn', t:'pLM ≤ pfM : valeurs incohérentes.' });
    if (R.nseg < 2) R.flags.push({ l:'info', t:'Plage pseudo-élastique d\'un seul intervalle : module peu représentatif.' });
    /* Contrôle qualité (fiche QA/QC NF EN ISO 22476-4) */
    if (n < 6) R.flags.push({ l:'warn', t:`QA/QC : essai incomplet, ${n} palier(s) (< 6).` });
    else if (n < 7) R.flags.push({ l:'info', t:'QA/QC : 6 paliers seulement (7 à 10 recommandés).' });
    if (ok(R.out.Pl) && ok(R.out.Pf) && ok(R.p0)) {
      const plS = R.out.Pl - R.p0, pfS = R.out.Pf - R.p0;
      if (plS > 0 && pfS > 0) {
        const q = plS / pfS;
        if (q < 1.3) R.flags.push({ l:'warn', t:`QA/QC : pLM*/pfM* = ${fx(q, 2)} < 1,3 : rupture brutale ou éclatement possible.` });
        else if (q < 1.4 || q > 2.2) R.flags.push({ l:'info', t:`QA/QC : pLM*/pfM* = ${fx(q, 2)} hors de 1,4 – 2,2 (réserve).` });
      }
    }
    if (ok(R.out.EM) && ok(R.out.Pl) && ok(R.p0) && R.out.Pl - R.p0 > 0) {
      const q = R.out.EM / (R.out.Pl - R.p0);
      if (q < 5) R.flags.push({ l:'warn', t:`QA/QC : EM/pLM* = ${fx(q, 1)} < 5 : sol fortement remanié par le forage.` });
      else if (q < 6 || q > 30) R.flags.push({ l:'info', t:`QA/QC : EM/pLM* = ${fx(q, 1)} hors de 6 – 30 (réserve selon la nature du sol).` });
    }

    return R;
  },
  vues(e, R){
    const pts = R.pts; if (!pts.length) return [];
    const P = pts.map(p => p.P), ok3 = ok(R.i1) && ok(R.p2), xmin = Math.min(0, ...P);
    const xmax = Math.max(P[P.length - 1], ok(R.out.Pl) ? R.out.Pl : 0, ok(R.Pf) ? R.Pf : 0) * 1.05;
    const v1 = { id:'vp', hideTitle:true, title:'Courbe corrigée V(p), 60 s', xl:'p corrigée (MPa)', yl:'V (cm³)', xmin, xmax, ymin:0,
      series:[ { pts:pts.map(p => [p.P, p.V]), line:true, dots:true, color:PAL.c1, r:3.5 }, { pts:pts.filter(p => ok(p.V30)).map(p => [p.P, p.V30]), dots:true, color:'#9aa7b5', r:2.5 } ], vlines:[], hlines:[], marks:[], handles:[] };
    const v2 = { id:'fl', title:'Fluage ΔV60/30 et droites (D.3)', xl:'p corrigée (MPa)', yl:'ΔV60/30 (cm³)', xmin, xmax, ymin:0,
      series:[ { pts:pts.map(p => [p.P, p.C]), line:true, dots:true, color:PAL.c3, r:3.5 } ], vlines:[], hlines:[], marks:[], handles:[] };
    const v3 = { id:'inv', title:'Courbe inverse 1/V (D.4.3.2)', xl:'p corrigée (MPa)', yl:'1000/V (10⁻³ cm⁻³)', xmin, xmax, ymin:0,
      series:[ { pts:pts.map(p => [p.P, 1000 / p.V]), dots:true, color:'#9aa7b5', r:3 } ], vlines:[], hlines:[], marks:[], handles:[] };
    if (ok3) {
      v1.series.splice(1, 0, { pts:[[R.p1, R.V1], [R.p2, R.V2]], line:true, color:PAL.c2, w:3 });
      v1.vlines.push({ x:R.p1, label:'p1' }, { x:R.p2, label:'p2' }); v2.vlines.push({ x:R.p1, label:'p1' }, { x:R.p2, label:'p2' });
      if (ok(R.Pf)) { v1.vlines.push({ x:R.Pf, label:'pfM' }); v2.vlines.push({ x:R.Pf, label:'pfM' }); }
      if (R.L2 && R.L3) { const lin = (L, a, b2) => ({ pts:[[a, L.a + L.b * a], [b2, L.a + L.b * b2]], line:true, color:PAL.c4, dash:'5 3' }); v2.series.push(lin(R.L2, R.p1, Math.max(R.p2, R.Pf || 0)), lin(R.L3, Math.min(P[R.i2 + 1], R.Pf || 1e9), P[P.length - 1])); }
      if (ok(R.VL)) { v1.hlines.push({ y:R.VL, label:'VL = Vc + 2·V1' }); v3.hlines.push({ y:1000 / R.VL, label:'1/VL' }); }
      const m = R.pl && R.pl.methods;
      if (m && m.inv) { const x0 = P[P.length - 3], x1 = Math.max(ok(m.inv.pl) ? m.inv.pl : 0, P[P.length - 1]), c1 = [], c3 = [];
        for (let k = 0; k <= 24; k++) { const x = x0 + (x1 - x0) * k / 24, d = m.inv.A * x + m.inv.B; if (d > 0) { c1.push([x, 1 / d]); c3.push([x, 1000 * d]); } }
        v1.series.push({ pts:c1.filter(q => q[1] < 1.6 * (R.VL || 1e9)), line:true, color:PAL.c4, dash:'4 3' }); v3.series.push({ pts:c3, line:true, color:PAL.c4, dash:'5 3' }); v3.series.push({ pts:pts.slice(-3).map(p => [p.P, 1000 / p.V]), dots:true, color:PAL.c4, r:4 }); }
      if (m && m.dh) { const x0 = Math.max(m.dh.A5 + 1e-3, P[0]), x1 = Math.min(m.dh.A6 - 1e-3, Math.max(ok(m.dh.pl) ? m.dh.pl * 1.02 : 0, P[P.length - 1])), c = []; for (let k = 0; k <= 40; k++) { const x = x0 + (x1 - x0) * k / 40, y = m.dh.at(x); if (isFinite(y) && y > 0 && y < 1.6 * R.VL) c.push([x, y]); } v1.series.push({ pts:c, line:true, color:PAL.c5, dash:'2 3' }); }
      if (ok(R.out.Pl) && ok(R.VL)) { const lab = 'pLM' + (R.pl && R.pl.mode === 'extrapolée' ? ' (extrap.)' : ''); v1.marks.push({ x:R.out.Pl, y:R.VL, label:lab }); v3.marks.push({ x:R.out.Pl, y:1000 / R.VL, label:'pLM' }); }
      v1.bands = [{ x0:R.p1, x1:R.p2, fill:PAL.c2 }];
      v1.handles.push({ id:'i1', cont:true, x:R.p1, y:R.V1, s:0, label:'p1', val:fx(R.p1, 3), color:PAL.c2 }, { id:'i2', cont:true, x:R.p2, y:R.V2, s:0, label:'p2', val:fx(R.p2, 3), color:PAL.c2 });
      v2.handles.push({ id:'i1', cont:true, x:R.p1, s:0, label:'p1' }, { id:'i2', cont:true, x:R.p2, s:0, label:'p2' });
      v2.handles.push({ id:'pf', cont:true, x:ok(R.Pf) ? R.Pf : R.p2, s:0, label:'pf' });
    }
    v2.series.forEach(s => v1.series.push(Object.assign({}, s, { y2:true })));
    v1.title = 'Courbes pressiométriques et de fluage'; v1.y2l = 'fluage ΔV60/30 (cm³)'; v1.yl = 'volume V (cm³)';
    if (ok3) v1.handles.push({ id:'pf', cont:true, x:ok(R.Pf) ? R.Pf : R.p2, s:0, label:'pf', val:ok(R.Pf) ? fx(R.Pf, 3) : 'à placer', color:PAL.c3 });
    v1.legend = [[PAL.c1, 'V corrigé (60 s)'], ['#9aa7b5', 'V à 30 s'], [PAL.c2, 'plage pseudo-élastique'], [PAL.c3, 'fluage ΔV60/30 (axe de droite)'], [PAL.c4, 'inverse 1/V · droites de fluage'], [PAL.c5, 'double hyperbole']];
    return [v1, v3];
  },
  bornesInfo:[ { id:'i1', l:'p1 : début de la plage pseudo-élastique' }, { id:'i2', l:'p2 : fin de la plage pseudo-élastique' } ]
};

/* ---------- 5. Graphiques SVG ---------- */
function niceTicks(lo, hi, n){
  const span = hi - lo; if (!(span > 0)) return { t:[lo], dec:0 };
  const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag, step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, t = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) t.push(+v.toPrecision(12));
  return { t, dec: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}
const CHARTS = {};   // géométrie des graphiques dessinés, pour le glisser des bornes
function logTicks(x0, x1){
  const t = []; for (let d = Math.floor(x0) - 1; d <= Math.ceil(x1); d++) [1, 2, 5].forEach(m => { const v = d + Math.log10(m); if (v >= x0 - 1e-9 && v <= x1 + 1e-9) t.push(v); });
  const keep = t.length > 9 ? t.filter(v => Math.abs(v - Math.round(v)) < 1e-9) : t;
  return { t:keep.length ? keep : [x0, x1], dec:0, lab:v => { const p = Math.pow(10, v); return (p >= 1 ? String(Math.round(p)) : String(+p.toPrecision(2))).replace('.', ','); } };
}
function drawChart(el, spec){
  const has2 = spec.series.some(s => s.y2), W = Math.max(280, el.clientWidth || 600), H = (CH_FIT && el.id === 'ch_vp') ? CH_FIT : Math.round(clamp(W * (has2 ? 0.52 : 0.6), 215, has2 ? 470 : 300)), m = { l:48, r:has2 ? 46 : 12, t:26, b:38 };
  const xs = [], ys = [], ys2 = [];
  spec.series.forEach(s => s.pts.forEach(p => { if (ok(p[0]) && ok(p[1])) { xs.push(p[0]); (s.y2 ? ys2 : ys).push(p[1]); } }));
  (spec.vlines || []).forEach(v => xs.push(v.x)); (spec.hlines || []).forEach(h => ys.push(h.y)); (spec.marks || []).forEach(p => { xs.push(p.x); ys.push(p.y); });
  if (!xs.length) { el.innerHTML = `<svg viewBox="0 0 ${W} 80"><text x="10" y="40">${esc(spec.title)} : aucune donnée</text></svg>`; delete CHARTS[spec.id]; return; }
  let x0 = spec.xmin ?? Math.min(...xs), x1 = spec.xmax ?? Math.max(...xs), y0 = spec.ymin ?? Math.min(...ys), y1 = Math.max(...ys) * 1.07;
  if (!(x1 > x0)) x1 = x0 + 1; if (!(y1 > y0)) y1 = y0 + 1;
  /* poignées à pastille : une ou plusieurs rangées au-dessus du cadre, sans chevauchement */
  const hsP = (spec.handles || []).filter(h => h.val), xp = h => m.l + ((h.cont ? h.x : spec.series[h.s].pts[h.idx][0]) - x0) / (x1 - x0) * (W - m.l - m.r), pw = h => 22 + (h.label.length + 1 + h.val.length) * 6.6;
  let nRows = 0; { const ends = []; hsP.slice().sort((a, b) => xp(a) - xp(b)).forEach(h => { const l = xp(h) - pw(h) / 2; let r = ends.findIndex(e2 => e2 < l - 4); if (r < 0) { r = ends.length; ends.push(0); } ends[r] = xp(h) + pw(h) / 2; h._row = r; }); nRows = ends.length; }
  if (hsP.length) nRows = hsP.length;                       // hauteur réservée stable : une rangée par borne, même quand elles ne se chevauchent pas
  if (nRows) m.t = 14 + nRows * 26;
  const X = x => m.l + (x - x0) / (x1 - x0) * (W - m.l - m.r), Y = y => H - m.b - (y - y0) / (y1 - y0) * (H - m.t - m.b);
  const z1 = Math.max(1, ...ys2) * 1.1, Y2 = y => H - m.b - y / z1 * (H - m.t - m.b);
  const tx = spec.xlog ? logTicks(x0, x1) : niceTicks(x0, x1, Math.max(3, Math.floor(W / 90))), ty = niceTicks(y0, y1, 5), f = (v, d) => v.toFixed(d).replace('.', ',');
  let g = spec.hideTitle ? '' : `<text class="ttl" x="${m.l}" y="15">${esc(spec.title)}</text>`;
  tx.t.forEach(v => { g += `<line x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${H - m.b}" class="gl"/><text x="${X(v)}" y="${H - m.b + 14}" text-anchor="middle">${tx.lab ? tx.lab(v) : f(v, tx.dec)}</text>`; });
  ty.t.forEach(v => { g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${m.l - 5}" y="${Y(v) + 4}" text-anchor="end">${f(v, ty.dec)}</text>`; });
  (spec.bands || []).forEach(bd => { g += `<rect x="${X(bd.x0)}" y="${m.t}" width="${Math.max(0, X(bd.x1) - X(bd.x0))}" height="${H - m.t - m.b}" fill="${bd.fill}" opacity=".11"/>`; });
  g += `<rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="none" class="fr"/>`;
  if (has2) { niceTicks(0, z1, 5).t.forEach(v => { g += `<text x="${W - m.r + 5}" y="${Y2(v) + 4}" fill="${PAL.c3}">${f(v, 0)}</text>`; }); g += `<text x="${W - 8}" y="${(m.t + H - m.b) / 2}" text-anchor="middle" fill="${PAL.c3}" transform="rotate(90 ${W - 8} ${(m.t + H - m.b) / 2})">${esc(spec.y2l || '')}</text>`; }
  g += `<text x="${(m.l + W - m.r) / 2}" y="${H - 5}" text-anchor="middle">${esc(spec.xl)}</text><text x="12" y="${(m.t + H - m.b) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(m.t + H - m.b) / 2})">${esc(spec.yl)}</text>`;
  (spec.hlines || []).forEach(h => { g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(h.y)}" y2="${Y(h.y)}" stroke="${PAL.c4}" stroke-dasharray="6 4" opacity=".7"/><text x="${m.l + 5}" y="${Y(h.y) - 3}" fill="${PAL.c4}">${esc(h.label)}</text>`; });
  (spec.vlines || []).forEach(v => { g += `<line x1="${X(v.x)}" x2="${X(v.x)}" y1="${m.t}" y2="${H - m.b}" stroke="${PAL.c1}" stroke-dasharray="3 3" opacity=".55"/>`; });
  spec.series.forEach(s => {
    const pp = s.pts.filter(p => ok(p[0]) && ok(p[1])), YY = s.y2 ? Y2 : Y;
    if (s.line && pp.length > 1) g += `<polyline fill="none" stroke="${s.color}" stroke-width="${s.w || 2}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''} points="${pp.map(p => X(p[0]).toFixed(1) + ',' + YY(p[1]).toFixed(1)).join(' ')}"/>`;
    if (s.dots) pp.forEach(p => { g += `<circle cx="${X(p[0]).toFixed(1)}" cy="${YY(p[1]).toFixed(1)}" r="${s.r || 3}" fill="${s.color}"/>`; });
  });
  (spec.marks || []).forEach(p => { g += `<path d="M${X(p.x)} ${Y(p.y) - 7}l7 7l-7 7l-7 -7z" fill="${PAL.c2}" stroke="${PAL.bg}"/><text x="${X(p.x) > W - 90 ? X(p.x) - 10 : X(p.x) + 9}" y="${Y(p.y) + 4}"${X(p.x) > W - 90 ? ' text-anchor="end"' : ''} font-weight="700" fill="${PAL.c3}">${esc(p.label)}</text>`; });
  (spec.handles || []).forEach((h, k) => {
    if (!h.val) return;
    const px = X(h.cont ? h.x : spec.series[h.s].pts[h.idx][0]), col = h.color || PAL.c2, w = pw(h), fy = 8 + (h._row || 0) * 26 + 11, by = H - m.b;
    g += `<line x1="${px}" x2="${px}" y1="${fy + 11}" y2="${by}" stroke="${col}" stroke-width="1.6"/>${ok(h.y) ? `<circle cx="${px}" cy="${Y(h.y)}" r="6" fill="#fff" stroke="${col}" stroke-width="2.4"/>` : ''}`;
    g += `<g class="h" data-h="${h.id}" data-c="${spec.id}" style="cursor:ew-resize;touch-action:none"><rect x="${px - w / 2}" y="${fy - 11}" width="${w}" height="22" rx="11" fill="${col}"/><text x="${px}" y="${fy + 4}" text-anchor="middle" font-weight="650" font-size="11.5" style="fill:#fff" font-family="var(--mono)">${h.label} ${h.val}</text><circle cx="${px}" cy="${by}" r="11" fill="#fff" stroke="${col}" stroke-width="2.2"/><path d="M${px - 5} ${by}h10M${px - 5} ${by}l2.5 -2.5M${px - 5} ${by}l2.5 2.5M${px + 5} ${by}l-2.5 -2.5M${px + 5} ${by}l-2.5 2.5" stroke="${col}" stroke-width="1.5" fill="none" stroke-linecap="round"/></g>`;
  });
  (spec.handles || []).forEach((h, k) => {                  // poignée = drapeau en haut, une rangée par borne (jamais superposées), trait vers le point
    if (h.val) return; const p = h.cont ? [h.x, h.y] : spec.series[h.s].pts[h.idx]; if (!p) return;
    const px = X(p[0]), py = ok(p[1]) ? Y(p[1]) : H - m.b, fy = m.t + 12 + k * 22;
    g += `<line x1="${px}" x2="${px}" y1="${fy}" y2="${py}" stroke="${PAL.c2}" stroke-width="1.5"/>${h.cont && !ok(h.y) ? '' : `<circle cx="${px}" cy="${py}" r="6" fill="#fff" stroke="${PAL.c2}" stroke-width="2.5"/>`}`;
    g += `<g class="h" data-h="${h.id}" data-c="${spec.id}" style="cursor:ew-resize;touch-action:none"><circle cx="${px}" cy="${fy}" r="11" fill="${PAL.hf}" stroke="${PAL.c2}" stroke-width="2"/><text x="${px}" y="${fy + 4}" text-anchor="middle" font-weight="700" fill="${PAL.c3}">${h.label}</text></g>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.title)}">${g}</svg>` + (spec.legend ? '<div class="leg">' + spec.legend.map(l => `<span><i style="background:${l[0]}"></i>${esc(l[1])}</span>`).join('') + '</div>' : '');
  CHARTS[spec.id] = { spec, W, x0, x1, ml: m.l, mr: m.r, rows: nRows };
  el._w = W;                                              // largeur du dessin : si le conteneur change ensuite (mise en page tardive), on redessine, sinon le graphique saute au premier glissement
  if (!el._ro && typeof ResizeObserver !== 'undefined') { el._ro = new ResizeObserver(() => { if (dragLive || !el.isConnected) return; if (Math.abs(Math.max(280, el.clientWidth || 600) - el._w) > 2) { cancelAnimationFrame(el._raf); el._raf = requestAnimationFrame(() => { if (!dragLive) drawCharts(); }); } }); el._ro.observe(el); }
}

/* ---------- 4 bis. Méthodes des essais génériques (fiche QA/QC + séries ISO 22476 / 17892) ----------
   calc(e, ctx) → { out, flags, kpis?, chips, rows? (profils), det? (détails) } ; vues(e, R) → spécifications de graphiques.
   Les seuils sont ceux de la fiche de contrôle qualité fournie ; les autres choix sont signalés comme non normatifs.   */
Object.values(CATALOGUE).forEach(C => { if (C.gen) C.calib = { champs:[], tables:[] }; });
const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function linreg(X, Y){
  const n = X.length; if (n < 2) return null;
  const mx = mean(X), my = mean(Y); let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxx += (X[i] - mx) ** 2; sxy += (X[i] - mx) * (Y[i] - my); syy += (Y[i] - my) ** 2; }
  if (sxx === 0) return null;
  return { a:my - sxy / sxx * mx, b:sxy / sxx, r2:syy > 0 ? sxy * sxy / (sxx * syy) : 1, n };
}
function interpX(X, Y, x){                                      // X croissant ; null hors de l'intervalle
  for (let i = 0; i + 1 < X.length; i++) if (x >= X[i] && x <= X[i + 1]) return X[i + 1] === X[i] ? Y[i] : Y[i] + (Y[i + 1] - Y[i]) * (x - X[i]) / (X[i + 1] - X[i]);
  return null;
}
function natSpline(X, Y){                                       // spline cubique naturelle : renvoie f, f', f''
  const n = X.length, h = [], al = [], l = [1], mu = [0], z = [0], c = new Array(n).fill(0), b = [], d = [];
  for (let i = 0; i < n - 1; i++) h[i] = X[i + 1] - X[i];
  for (let i = 1; i < n - 1; i++) al[i] = 3 / h[i] * (Y[i + 1] - Y[i]) - 3 / h[i - 1] * (Y[i] - Y[i - 1]);
  for (let i = 1; i < n - 1; i++) { l[i] = 2 * (X[i + 1] - X[i - 1]) - h[i - 1] * mu[i - 1]; mu[i] = h[i] / l[i]; z[i] = (al[i] - h[i - 1] * z[i - 1]) / l[i]; }
  for (let j = n - 2; j >= 0; j--) { c[j] = z[j] - mu[j] * c[j + 1]; b[j] = (Y[j + 1] - Y[j]) / h[j] - h[j] * (c[j + 1] + 2 * c[j]) / 3; d[j] = (c[j + 1] - c[j]) / (3 * h[j]); }
  const seg = x => { let i = 0; while (i < n - 2 && x > X[i + 1]) i++; return i; };
  return { f:x => { const i = seg(x), t = x - X[i]; return Y[i] + b[i] * t + c[i] * t * t + d[i] * t ** 3; }, d1:x => { const i = seg(x), t = x - X[i]; return b[i] + 2 * c[i] * t + 3 * d[i] * t * t; }, d2:x => { const i = seg(x), t = x - X[i]; return 2 * c[i] + 6 * d[i] * t; } };
}
const GCOL = () => [PAL.c1, PAL.c2, PAL.c3, PAL.c4, PAL.c5];
const newR = () => ({ out:{}, flags:[], chips:[], kpis:[], rows:[], det:{} });
const sortZ = rows => rows.slice().sort((a, b) => a.z - b.z);
function pasGen(R, rows, F){                                    // pas de mesure ≤ 5 cm, sauts de profondeur
  if (rows.length < 2) return;
  const dz = []; for (let i = 1; i < rows.length; i++) dz.push(rows[i].z - rows[i - 1].z);
  const dm = Math.max(...dz), dmed = med(dz);
  if (dm > 0.05 + 1e-9) F('warn', `QA/QC : pas de mesure maximal ${fx(dm * 100, 1)} cm > 5 cm.`);
  if (dmed > 0 && dm > 5 * dmed && dm > 0.2) F('warn', `QA/QC : saut de profondeur de ${fx(dm * 100, 0)} cm (ajout de tiges mal géré ?).`);
  if (dz.some(d => d <= 0)) F('warn', 'Profondeurs répétées ou non croissantes.');
}
const kp = (l, v, u, d) => ({ l, v:ok(v) ? fx(v, d) : '—', u:u || '', na:!ok(v) });
const lineSpec = (id, title, rows, k, yl, color) => ({ id, title, xl:'z (m)', yl, series:[{ pts:rows.filter(r => ok(r[k])).map(r => [r.z, r[k]]), color, line:true, dots:rows.length < 60, r:2.5 }] });

METHODES.cpt = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const rows = sortZ(e.brut.filter(r => ok(r.z) && ok(r.qc)).map(r => ({ z:r.z, qc:r.qc, fs:ok(r.fs) ? r.fs : null, u2:ok(r.u2) ? r.u2 : null, qt:ok(r.u2) && ok(P.a) ? GEOCORE.qt(r.qc, r.u2, P.a) : null })));
    R.rows = rows; R.n = rows.length;
    if (ok(P.a) && (P.a < 0.7 || P.a > 0.85)) F('warn', `QA/QC : rapport d'aire nette a = ${fx(P.a, 2)} hors de 0,70 à 0,85.`);
    if (rows.length < 2) { F('warn', 'Au moins 2 mesures (z, qc) sont nécessaires.'); return R; }
    pasGen(R, rows, F);
    if (rows.some(r => r.qc < 0) || rows.some(r => ok(r.fs) && r.fs < 0)) F('warn', 'QA/QC : valeurs négatives de qc ou fs.');
    const rf = rows.filter(r => ok(r.fs) && r.qc > 0).map(r => r.fs / r.qc * 100);
    const horsRf = rf.filter(v => v < 0.2 || v > 8).length;
    if (horsRf) F('info', `QA/QC : Rf hors de 0,2 – 8 % sur ${horsRf} mesure(s) sur ${rf.length}.`);
    let run = 1, rmax = 1; for (let i = 1; i < rows.length; i++) { run = rows[i].qc === rows[i - 1].qc ? run + 1 : 1; rmax = Math.max(rmax, run); }
    if (rmax >= 5) F('warn', `QA/QC : paliers plats prolongés (${rmax} valeurs de qc identiques consécutives) : capteur bloqué par un gravier ?`);
    const u = rows.filter(r => ok(r.u2));
    if (u.length >= 5 && Math.max(...u.map(r => r.u2)) - Math.min(...u.map(r => r.u2)) < 1e-6) F('warn', 'QA/QC : courbe u2 plate : filtre désaturé (qt faux dans les argiles saturées).');
    if (P.classe === '1' || P.classe === '2') {
      if (ok(P.z0qd) && ok(P.z0qf) && Math.abs(P.z0qf - P.z0qd) > 35) F('warn', `QA/QC : dérive du zéro de qc ${fx(Math.abs(P.z0qf - P.z0qd), 1)} kPa > 35 kPa.`);
      if (ok(P.z0fd) && ok(P.z0ff) && Math.abs(P.z0ff - P.z0fd) > 5) F('warn', `QA/QC : dérive du zéro de fs ${fx(Math.abs(P.z0ff - P.z0fd), 1)} kPa > 5 kPa.`);
    } else F('info', 'Classes 3 et 4 : seuils de dérive du zéro non repris dans la fiche, contrôle non appliqué.');
    if (ok(P.vit) && (P.vit < 15 || P.vit > 25)) F('warn', `QA/QC : vitesse ${fx(P.vit, 1)} mm/s hors de 20 ± 5 mm/s.`);
    if (ok(P.incl) && P.incl > 5) F('warn', `QA/QC : inclinaison ${fx(P.incl, 1)}° > 5° : risque de flambage et fausse profondeur.`);
    if (ok(P.inclT) && P.inclT > 2) F('warn', `QA/QC : inclinaison en tête ${fx(P.inclT, 1)}° > 2°.`);
    const qs = rows.map(r => r.qc);
    R.kpis = [kp('mesures', rows.length, '', 0), kp('z max', rows[rows.length - 1].z, 'm', 2), kp('qc moyen', mean(qs), 'MPa', 2), kp('qc max', Math.max(...qs), 'MPa', 2), kp('Rf moyen', rf.length ? mean(rf) : null, '%', 2)].concat(rows.some(r => ok(r.qt)) ? [kp('qt moyen', mean(rows.filter(r => ok(r.qt)).map(r => r.qt)), 'MPa', 2)] : []);
    R.det = { zmin:rows[0].z, zmax:rows[rows.length - 1].z, n:rows.length };
    return R;
  },
  vues(e, R){ const c = GCOL(); return R.rows.length < 2 ? [] : [lineSpec('qc', 'Résistance de pointe qc', R.rows, 'qc', 'qc (MPa)', c[0]),
    { id:'rf', title:'Frottement relatif Rf = fs/qc', xl:'z (m)', yl:'Rf (%)', series:[{ pts:R.rows.filter(r => ok(r.fs) && r.qc > 0).map(r => [r.z, r.fs / r.qc * 100]), color:c[1], line:true, dots:R.rows.length < 60, r:2.5 }], hlines:[{ y:0.2, label:'0,2 %' }, { y:8, label:'8 %' }] }]; }
};
METHODES.spt = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    if (!ok(P.n1) || !ok(P.n2)) { F('warn', 'Saisir N1 et N2 (coups par 15 cm après l\'amorçage).'); return R; }
    const refus = [P.n0, P.n1, P.n2].some(v => ok(v) && v > 50), N = P.n1 + P.n2;
    if (refus) F('warn', 'Refus : plus de 50 coups pour 15 cm. N n\'est pas exporté (noter « refus » dans le commentaire).'); else R.out.N = N;
    if (ok(P.n0) && P.n0 <= 3 && P.n2 >= 2 * P.n1 && P.n2 >= 6) F('warn', 'QA/QC : N0 très faible et N2 ≫ N1 : remaniement du fond de trou (curage insuffisant ou renard hydraulique).');
    if (!ok(P.n0)) F('info', 'N0 non saisi : le contrôle du fond de trou n\'est pas possible.');
    const n60 = n60Of(e, N);
    R.kpis = [kp('N', refus ? null : N, 'coups', 0), kp('N60', refus ? null : n60, 'coups', 1), kp('N0 (amorçage)', P.n0, 'coups', 0)];
    return R;
  },
  vues(e, R){
    const c = GCOL(), pts = essaisOf(e.sd).filter(x => x.key === 'spt').map(x => { const o = compute(x).out; return ok(o.N) ? [x.z, o.N] : null; }).filter(Boolean);
    if (pts.length < 2) return [];
    const cur = ok(R.out.N) ? [[e.z, R.out.N]] : [];
    return [{ id:'sptn', title:'N selon la profondeur (SPT du sondage)', xl:'profondeur (m)', yl:'N (coups)', ymin:0, series:[{ pts, color:c[0], line:true, dots:true, r:4 }].concat(cur.length ? [{ pts:cur, color:c[1], dots:true, r:8 }] : []) }];
  }
};
METHODES.pdg = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const hol0 = ok(P.M) && ok(P.H) && ok(P.A) && P.A > 0, mpOf = z => ok(P.Mp) ? P.Mp : (ok(P.mEn) ? P.mEn + (ok(P.mT) ? P.mT : 0) * z + (ok(P.mPt) ? P.mPt : 0) : null);   // M' recalculée à chaque profondeur (tiges)
    const rows = sortZ(e.brut.filter(r => ok(r.z) && (ok(r.qd) || (ok(r.nd) && r.nd > 0) || (ok(r.v) && ok(r.e) && r.e > 0))).map(r => {
      const pan = ok(P.M) && ok(P.A) && P.A > 0 && ok(r.v) && ok(r.e) && r.e > 0 && ok(mpOf(r.z)) ? 0.5 * P.M * r.v * r.v / (P.A * 1e-4 * r.e / 1000) / (1 + mpOf(r.z) / P.M) / 1e6 : null;   // PANDA : qd = (½·m·v²)/(A·e) · 1/(1 + M'/m)
      const qd = ok(r.qd) ? r.qd : ok(pan) ? pan : (hol0 && ok(mpOf(r.z)) ? P.M * 9.81 * P.H / (P.A * 1e-4 * (0.1 / r.nd)) * (P.M / (P.M + mpOf(r.z))) / 1e6 : null);
      return { z:r.z, nd:ok(r.nd) ? r.nd : null, qd, cr:ok(r.cr) ? r.cr : null };
    }));
    R.rows = rows; R.n = rows.length;
    if (rows.length < 2) { F('warn', 'Au moins 2 mesures (z et Nd10 ou qd) sont nécessaires.'); return R; }
    if (rows.some(r => !ok(r.qd))) F('warn', 'qd non calculable pour certaines lignes : renseigner M, H, A et M\' (formule des Hollandais), ou v et e pour un PANDA, ou saisir qd.');
    pasGen(R, rows, () => {});
    if (ok(P.cad) && (P.cad < 15 || P.cad > 30)) F('warn', `QA/QC : cadence ${fx(P.cad, 0)} coups/min hors de 15 – 30.`);
    const hc = rows.filter(r => ok(r.cr) && r.cr > 100).length;
    if (hc && P.inj !== 'oui') F('warn', `QA/QC : couple > 100 N·m sur ${hc} mesure(s) sans injection : qd artificiellement gonflé en profondeur (frottement latéral).`);
    const q = rows.filter(r => ok(r.qd)).map(r => r.qd);
    R.kpis = [kp('mesures', rows.length, '', 0), kp('z max', rows[rows.length - 1].z, 'm', 2), kp('qd moyen', q.length ? mean(q) : null, 'MPa', 2), kp('qd max', q.length ? Math.max(...q) : null, 'MPa', 2)];
    return R;
  },
  vues(e, R){ return R.rows.length < 2 ? [] : [lineSpec('qd', 'Résistance dynamique qd', R.rows, 'qd', 'qd (MPa)', GCOL()[0])]; }
};
METHODES.forage = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const raw = e.brut.filter(r => ok(r.z));
    const rows = sortZ(raw.map(r => ({ z:r.z, VIA:ok(r.VIA) ? r.VIA : null, PO:ok(r.PO) ? r.PO : null, CR:ok(r.CR) ? r.CR : null, PI:ok(r.PI) ? r.PI : null })));
    R.rows = rows; R.n = rows.length;
    if (rows.length < 2) { F('warn', 'Au moins 2 mesures sont nécessaires.'); return R; }
    pasGen(R, rows, F);
    if (P.ztn === 'non') F('warn', 'QA/QC : le capteur de profondeur n\'est pas mis à zéro au terrain naturel (ZTN) : profondeurs décalées.');
    else if (rows[0].z > 0.1) F('info', `La première mesure est à ${fx(rows[0].z, 2)} m : vérifier la mise à zéro au ZTN.`);
    const miss = rows.filter(r => !ok(r.VIA) || !ok(r.PO) || !ok(r.CR)).length;
    if (miss) F('warn', `QA/QC : enregistrement simultané VIA / PO / CR incomplet sur ${miss} mesure(s).`);
    const stop = rows.filter(r => ok(r.PO) && r.PO <= 0.01).length;
    if (stop) F('warn', `QA/QC : PO = 0 sur ${stop} mesure(s) : arrêt de poussée, la chute de VIA n'est pas un banc dur.`);
    rows.forEach(r => { r.Id = ok(r.PO) && ok(r.CR) && ok(r.VIA) && r.VIA > 0 ? r.PO * r.CR / r.VIA : null; });
    const neg = rows.filter(r => ok(r.Id) && r.Id <= 0).length, noId = rows.filter(r => ok(r.VIA) && r.VIA > 0 && ok(r.PO) && ok(r.CR) && r.PO * r.CR <= 0 && r.PO > 0.01).length;
    if (neg && !stop) F('warn', `QA/QC : Id ≤ 0 sur ${neg} mesure(s).`); else if (noId) F('warn', `QA/QC : Id ≤ 0 sur ${noId} mesure(s).`);
    const v = rows.filter(r => ok(r.VIA)).map(r => r.VIA), id = rows.filter(r => ok(r.Id)).map(r => r.Id);
    R.kpis = [kp('mesures', rows.length, '', 0), kp('z max', rows[rows.length - 1].z, 'm', 2), kp('VIA moyenne', v.length ? mean(v) : null, 'm/h', 1), kp('Id moyen', id.length ? mean(id) : null, '', 1)];
    return R;
  },
  vues(e, R){ const c = GCOL(); return R.rows.length < 2 ? [] : [lineSpec('via', 'Vitesse d\'avancement VIA', R.rows, 'VIA', 'VIA (m/h)', c[0]), lineSpec('id', 'Énergie spécifique Id = PO·CR/VIA', R.rows, 'Id', 'Id', c[1])]; }
};
METHODES.w = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const tare = ok(P.tare) ? P.tare : 0;
    let w = null, rho = null, rhod = null;
    if (ok(P.mhT) && ok(P.msT) && P.msT - tare > 0) { w = (P.mhT - P.msT) / (P.msT - tare) * 100; if (w < 0) { F('warn', 'm humide < m sèche : teneur en eau négative.'); w = null; } }
    if (!ok(w) && ok(P.wd)) w = P.wd;
    if (ok(P.mh) && ok(P.V) && P.V > 0) rho = P.mh / P.V;
    if (ok(rho) && ok(w)) rhod = rho / (1 + w / 100);
    R.out = { w, rho, rhod, rhos:ok(P.rhos) ? P.rhos : null };
    if (ok(P.T)) {
      if (P.sol === 'organique' ? (P.T < 50 || P.T > 60) : Math.abs(P.T - 105) > 5) F('warn', `QA/QC : étuve à ${fx(P.T, 0)} °C hors de ${P.sol === 'organique' ? '50 – 60' : '105 ± 5'} °C.`);
    }
    let e0 = null, Sr = null;
    if (ok(rhod) && ok(P.rhos) && rhod > 0) { e0 = P.rhos / rhod - 1; if (e0 > 0 && ok(w)) Sr = w / 100 * P.rhos / e0 * 100; }
    if (ok(Sr) && Sr > 105) F('warn', `QA/QC : Sr = ${fx(Sr, 0)} % > 105 % : erreur de pesée ou de volume.`);
    if (!ok(w)) F('info', 'Teneur en eau non calculée : saisir les masses humide et sèche.');
    R.kpis = [kp('w', w, '%', 1), kp('ρ', rho, 'Mg/m³', 2), kp('ρd', rhod, 'Mg/m³', 2), kp('Sr', Sr, '%', 0)];
    if (ok(e0)) R.chips.push(['e', fx(e0, 2)]);
    return R;
  },
  vues(){ return []; }
};
METHODES.granulo = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const rows = e.brut.filter(r => ok(r.d) && r.d > 0 && ok(r.pas)).map(r => ({ d:r.d, pas:r.pas })).sort((a, b) => a.d - b.d);
    R.rows = rows; R.n = rows.length;
    if (rows.length < 3) { F('warn', 'Au moins 3 points (diamètre, % passant) sont nécessaires.'); return R; }
    const X = rows.map(r => Math.log10(r.d)), Y = rows.map(r => r.pas);
    const at = d => interpX(X, Y, Math.log10(d));
    const p80 = at(0.08), p2 = at(0.002);
    let d50 = null; for (let i = 0; i + 1 < rows.length; i++) if ((Y[i] - 50) * (Y[i + 1] - 50) <= 0 && Y[i] !== Y[i + 1]) { d50 = Math.pow(10, X[i] + (50 - Y[i]) / (Y[i + 1] - Y[i]) * (X[i + 1] - X[i])); break; }
    R.out = { p80, p2, d50 };
    if (!ok(p80)) F('info', '80 µm hors de la plage des mesures : % passant non calculé.');
    if (!ok(p2)) F('info', '2 µm hors de la plage des mesures : % passant non calculé.');
    if (!ok(d50)) F('info', 'D50 hors de la plage des mesures.');
    if (rows.some((r, i) => i && r.pas < rows[i - 1].pas - 1e-9)) F('warn', 'QA/QC : le % passant n\'est pas croissant avec le diamètre.');
    const sl = i => (rows[i + 1].pas - rows[i].pas) / (Math.log10(rows[i + 1].d) - Math.log10(rows[i].d));
    for (let i = 0; i + 1 < rows.length; i++) if (rows[i].d < 0.063 && rows[i + 1].d >= 0.063 && rows[i + 1].pas - rows[i].pas > 10) {
      const nb = [i - 1, i + 1].filter(j => j >= 0 && j + 1 < rows.length).map(sl), sc = sl(i);
      if (sc > 2.5 * Math.max(1, ...nb)) F('warn', `QA/QC : décrochage à 63 µm (${fx(rows[i + 1].pas - rows[i].pas, 1)} points entre ${rows[i].d} et ${rows[i + 1].d} mm, pente 2,5 fois plus forte que de part et d'autre) : défloculation insuffisante ?`);
    }
    if (ok(P.perte) && P.perte >= 1) F('warn', `QA/QC : perte de masse ${fx(P.perte, 2)} % ≥ 1 %.`);
    R.kpis = [kp('< 80 µm', p80, '%', 1), kp('< 2 µm', p2, '%', 1), kp('D50', d50, 'mm', 3)];
    return R;
  },
  vues(e, R){ return R.rows.length < 3 ? [] : [{ id:'gr', title:'Courbe granulométrique', xl:'diamètre (mm, échelle log)', yl:'% passant', xlog:true, ymin:0, series:[{ pts:R.rows.map(r => [Math.log10(r.d), r.pas]), color:GCOL()[0], line:true, dots:true, r:3 }], hlines:[{ y:50, label:'50 %' }] }]; }
};
METHODES.atterberg = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    let wL = null;
    if (P.meth === 'direct') wL = ok(P.wLd) ? P.wLd : null;
    else {
      const rows = e.brut.filter(r => ok(r.pen) && ok(r.w)); R.rows = rows;
      const reg = rows.length >= 2 ? linreg(rows.map(r => r.pen), rows.map(r => r.w)) : null;
      if (!reg || rows.length < 3) F('warn', 'Au moins 3 points (pénétration, teneur en eau) sont nécessaires pour wL.');
      else {
        const pL = ok(P.penL) && P.penL > 0 ? P.penL : 20; wL = reg.a + reg.b * pL; R.det = { reg, pL };
        if (pL !== 20) F('warn', `NF EN ISO 17892-12 (cône 80 g / 30°) : wL se lit à 20 mm de pénétration ; ici ${fx(pL, pL % 1 ? 1 : 0)} mm (${pL === 17 ? 'lecture de l\'ancienne NF P 94-052-1' : 'valeur saisie'}).`);
        if (rows.length < 4) F('info', 'QA/QC : 4 points recommandés pour wL.');
        if (Math.min(...rows.map(r => r.pen)) > pL || Math.max(...rows.map(r => r.pen)) < pL) F('warn', `wL extrapolée : ${fx(pL, pL % 1 ? 1 : 0)} mm hors de la plage des pénétrations.`);
        if (reg.r2 < 0.98) F('info', `Régression w = f(pénétration) : R² = ${fx(reg.r2, 3)} < 0,98.`);
        if (reg.b <= 0) F('warn', 'La teneur en eau ne croît pas avec la pénétration.');
      }
    }
    const wps = [P.wp1, P.wp2].filter(ok), wP = wps.length ? mean(wps) : null, IP = ok(wL) && ok(wP) ? wL - wP : null;
    R.out = { wL, wP, IP };
    if (ok(wL) && ok(wP)) {
      if (wP >= wL) F('warn', 'QA/QC : wP ≥ wL, valeurs aberrantes.');
      else if (ok(IP)) {
        const A = 0.73 * (wL - 20), U = 0.9 * (wL - 8);
        R.chips.push(['ligne A', fx(A, 1) + ' %'], [IP >= A ? 'au-dessus de A' : 'sous la ligne A', 'IP − A = ' + fx(IP - A, 1)]);
        if (IP > U) F('warn', 'QA/QC : position aberrante : IP au-dessus de la ligne U.');
      }
    }
    R.kpis = [kp('wL', wL, '%', 1), kp('wP', wP, '%', 1), kp('IP', IP, '%', 1)];
    return R;
  },
  vues(e, R){
    const reg = R.det && R.det.reg; if (!R.rows || R.rows.length < 2) return [];
    const x = R.rows.map(r => r.pen), pL = ok(e.par.penL) && e.par.penL > 0 ? e.par.penL : 20, x0 = Math.min(...x, pL), x1 = Math.max(...x, pL), c = GCOL();
    const s = [{ pts:R.rows.map(r => [r.pen, r.w]), color:c[0], dots:true, r:4 }];
    if (reg) s.push({ pts:[[x0, reg.a + reg.b * x0], [x1, reg.a + reg.b * x1]], color:c[1], line:true });
    return [{ id:'wl', title:'Teneur en eau en fonction de la pénétration du cône', xl:'pénétration (mm)', yl:'w (%)', series:s, vlines:[{ x:17 }] }];
  }
};
METHODES.oedo = {
  calc(e, ctx){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const rows = e.brut.filter(r => ok(r.sig) && r.sig > 0 && ok(r.e)).map(r => ({ s:r.sig, x:Math.log10(r.sig), e:r.e }));
    R.n = rows.length; if (rows.length < 5) { F('warn', 'Au moins 5 lignes (σ\'v, e) sont nécessaires.'); return R; }
    let im = 0; rows.forEach((r, i) => { if (r.s > rows[im].s) im = i; });
    const L = rows.slice(0, im + 1), U = rows.slice(im); R.det = { L, U };
    if (L.length < 4) { F('warn', 'Moins de 4 points de chargement.'); return R; }
    const nv = Math.min(3, L.length - 1), V = L.slice(-nv), rv = linreg(V.map(r => r.x), V.map(r => r.e)), Cc = rv ? -rv.b : null;
    let Cs = null; if (U.length >= 2) { const ru = linreg(U.map(r => r.x), U.map(r => r.e)); if (ru) Cs = -ru.b; } else F('info', 'Pas de déchargement : Cs non calculé.');
    /* Casagrande dans des axes normalisés */
    const xs = L.map(r => r.x), es = L.map(r => r.e), xmin = Math.min(...xs), xr = (Math.max(...xs) - xmin) || 1, emin = Math.min(...es), er = (Math.max(...es) - emin) || 1;
    const NX = xs.map(v => (v - xmin) / xr), NE = es.map(v => (v - emin) / er);
    let sigp = null, kmax = 0;
    const strict = NX.every((v, i) => !i || v > NX[i - 1]);
    if (strict && rv) {
      const sp = natSpline(NX, NE); let xm = NX[0];
      for (let k = 0; k <= 400; k++) { const x = NX[0] + (NX[NX.length - 1] - NX[0]) * k / 400, d1 = sp.d1(x), kap = Math.abs(sp.d2(x)) / Math.pow(1 + d1 * d1, 1.5); if (kap > kmax) { kmax = kap; xm = x; } }
      const ym = sp.f(xm), st = sp.d1(xm), sb = Math.tan(Math.atan(st) / 2), sv = rv.b * xr / er, mvx = (mean(V.map(r => r.x)) - xmin) / xr, mvy = (mean(V.map(r => r.e)) - emin) / er;
      if (Math.abs(sb - sv) > 1e-9) { const nxp = (mvy - ym + sb * xm - sv * mvx) / (sb - sv), xp = xmin + nxp * xr; if (xp >= xmin && xp <= xmin + xr) sigp = Math.pow(10, xp); }
      if (kmax < 2) F('info', 'Coude peu marqué (courbure faible) : σ\'p incertaine, courbe peut-être remaniée ou σ\'p sous-estimée.');
    } else F('warn', 'Contraintes de chargement non strictement croissantes : construction de Casagrande impossible.');
    const man = ok(P.sigpm) && P.sigpm > 0; if (man) { sigp = P.sigpm; F('info', 'σ\'p imposée par l\'opérateur.'); } else if (!ok(sigp)) F('warn', 'σ\'p non déterminée : saisir σ\'p imposée.');
    const e0 = ok(P.e0) ? P.e0 : rows[0].e; if (!ok(P.e0)) F('info', 'e0 pris égal à l\'indice du premier palier.');
    R.out = { sigp:ok(sigp) ? sigp : null, Cc, Cs, e0 };
    R.det.vir = rv; R.det.sigp = sigp;
    if (L.length < 8) F('warn', `QA/QC : ${L.length} paliers de chargement (< 8).`);
    if (ok(sigp)) { const av = L.filter(r => r.s < sigp).length, ap = L.filter(r => r.s > sigp).length; if (av < 2 || ap < 3) F('warn', `QA/QC : σ\'p encadrée par ${av} point(s) avant et ${ap} après (2 et 3 requis).`); }
    if (ok(Cc) && ok(Cs) && Cc > 0) { const q = Cs / Cc; if (q < 0.10 || q > 0.25) F('warn', `QA/QC : Cs/Cc = ${fx(q, 2)} hors de 0,10 – 0,25.`); R.chips.push(['Cs/Cc', fx(q, 2)]); }
    for (let i = 1; i < L.length; i++) { const q = L[i].s / L[i - 1].s; if (q < 1.8 || q > 2.2) { F('info', `QA/QC : rapport σ'(i+1)/σ'(i) = ${fx(q, 2)} (doublement de charge attendu).`); break; } }
    const sg = ctx && ctx.sd && ctx.proj ? sigmaAt(ctx.proj, ctx.sd, e.z) : null;
    if (sg && ok(sigp) && sg.eff > 0) { R.chips.push(['σ\'v0', fx(sg.eff, 0) + ' kPa']); R.chips.push(['OCR', fx(sigp / sg.eff, 2)]); }
    R.kpis = [kp('σ\'p', R.out.sigp, 'kPa', 0), kp('Cc', Cc, '', 3), kp('Cs', Cs, '', 3), kp('e0', e0, '', 2)];
    return R;
  },
  vues(e, R){
    if (!R.det || !R.det.L) return []; const c = GCOL(), L = R.det.L, U = R.det.U, s = [{ pts:L.map(r => [r.x, r.e]), color:c[0], line:true, dots:true, r:3.5 }];
    if (U.length > 1) s.push({ pts:U.map(r => [r.x, r.e]), color:c[1], line:true, dots:true, dash:'5 3', r:3 });
    const vl = [], sp = R.det.sigp, vi = R.det.vir;
    if (ok(sp) && vi) { const xp = Math.log10(sp), xl = L[L.length - 1].x; s.push({ pts:[[xp, vi.a + vi.b * xp], [xl, vi.a + vi.b * xl]], color:c[2], line:true, dash:'2 3' }); vl.push({ x:xp }); }
    return [{ id:'oe', title:'Courbe œdométrique e – log σ\'v' + (ok(sp) ? ' · σ\'p = ' + fx(sp, 0) + ' kPa' : ''), xl:'σ\'v (kPa, échelle log)', yl:'indice des vides e', xlog:true, series:s, vlines:vl, legend:[[c[0], 'chargement'], [c[1], 'déchargement'], [c[2], 'droite vierge']] }];
  }
};
function mcFit(R, F, pts, nom, tg){                             // régression de Mohr-Coulomb : pts = [[x, y]], retourne { c, phi, r2, reg }
  if (pts.length < 3) { F('warn', `${nom} : au moins 3 éprouvettes sont nécessaires.`); return null; }
  const reg = linreg(pts.map(p => p[0]), pts.map(p => p[1])); if (!reg) { F('warn', `${nom} : régression impossible.`); return null; }
  const ta = reg.b; let phi, c;
  if (tg) { if (Math.abs(ta) >= 1) { F('warn', `${nom} : pente q/p\' ≥ 1, φ\' impossible.`); return null; } phi = Math.asin(ta) * 180 / Math.PI; c = reg.a / Math.cos(phi * Math.PI / 180); }
  else { phi = Math.atan(ta) * 180 / Math.PI; c = reg.a; }
  if (reg.r2 < 0.98) F('warn', `QA/QC : R² = ${fx(reg.r2, 3)} < 0,98 (alignement des points de rupture).`);
  if (c < 0) F('warn', `QA/QC : cohésion effective négative (${fx(c, 1)} kPa) : artefact de régression.`);
  else if (c > 50) F('info', `c\' = ${fx(c, 1)} kPa : très élevée, à justifier (c\' ≈ 0 dans un sable propre).`);
  return { c, phi, r2:reg.r2, reg };
}
METHODES.triax = {
  calc(e, ctx){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const rows = e.brut.filter(r => ok(r.s3) && ok(r.dq)); R.n = rows.length;
    if (!rows.length) { F('warn', 'Saisir au moins une éprouvette (σ3, Δσ1).'); return R; }
    R.out = { E50:ok(P.e50) ? P.e50 : null };
    if (P.mode === 'UU') { R.out.cu = mean(rows.map(r => r.dq / 2)); R.kpis = [kp('cu', R.out.cu, 'kPa', 1), kp('éprouvettes', rows.length, '', 0), kp('E50', R.out.E50, 'MPa', 1)]; return R; }
    if (P.mode === 'CU' && rows.some(r => !ok(r.du))) { F('warn', 'CU+u : Δu à la rupture manquant sur certaines éprouvettes.'); return R; }
    const pts = rows.map(r => { const s3p = P.mode === 'CU' ? r.s3 - r.du : r.s3, s1p = s3p + r.dq; return { s3p, p:(s1p + s3p) / 2, q:r.dq / 2 }; });
    R.det = { pts };
    rows.forEach((r, i) => { if (ok(r.B)) { if (r.B < 0.9) F('warn', `QA/QC : éprouvette ${i + 1} : B = ${fx(r.B, 2)} < 0,90 : saturation insuffisante.`); else if (r.B < 0.95) F('info', `QA/QC : éprouvette ${i + 1} : B = ${fx(r.B, 2)} < 0,95 (admis ≥ 0,90 seulement pour argiles très raides).`); } });
    if (rows.some(r => !ok(r.B))) F('info', 'B non saisi sur toutes les éprouvettes : contrôle de saturation incomplet.');
    const f = mcFit(R, F, pts.map(p => [p.p, p.q]), 'Triaxial', true);
    const sg = ctx && ctx.sd && ctx.proj ? sigmaAt(ctx.proj, ctx.sd, e.z) : null;
    if (sg && sg.eff > 0) { const lo = Math.min(...pts.map(p => p.s3p)), hi = Math.max(...pts.map(p => p.s3p)); R.chips.push(['σ\'v0', fx(sg.eff, 0) + ' kPa']); if (!(lo <= sg.eff && sg.eff <= hi)) F('warn', `QA/QC : les contraintes de consolidation (${fx(lo, 0)} – ${fx(hi, 0)} kPa) n'encadrent pas σ'v0 = ${fx(sg.eff, 0)} kPa.`); }
    if (f) { R.out.c = f.c; R.out.phi = f.phi; R.det.fit = f; R.chips.push(['R²', fx(f.r2, 3)]); }
    R.kpis = [kp('c\'', R.out.c, 'kPa', 1), kp('φ\'', R.out.phi, '°', 1), kp('éprouvettes', rows.length, '', 0), kp('E50', R.out.E50, 'MPa', 1)];
    return R;
  },
  vues(e, R){
    if (!R.det || !R.det.pts) return []; const c = GCOL(), pts = R.det.pts, s = [{ pts:pts.map(p => [p.p, p.q]), color:c[0], dots:true, r:4.5 }];
    if (R.det.fit) { const x1 = Math.max(...pts.map(p => p.p)) * 1.05, rg = R.det.fit.reg; s.push({ pts:[[0, rg.a], [x1, rg.a + rg.b * x1]], color:c[1], line:true }); }
    return [{ id:'mc', title:'Points de rupture p\' – q', xl:'p\' = (σ1\' + σ3\')/2 (kPa)', yl:'q = (σ1 − σ3)/2 (kPa)', xmin:0, ymin:0, series:s }];
  }
};
METHODES.boite = {
  calc(e){
    const R = newR(), F = (l, t) => R.flags.push({ l, t });
    const all = e.brut.filter(r => ok(r.sn) && ok(r.tau)), isEx = r => !!r.excl && String(r.motif || '').trim() !== '', rows = all.filter(r => !isEx(r)), exc = all.filter(isEx);
    all.filter(r => r.excl && !isEx(r)).forEach(r => F('warn', `Éprouvette σn = ${fx(r.sn, 0)} kPa : exclusion non appliquée, le motif est obligatoire (traçabilité).`));
    R.n = rows.length; R.det = { pts:rows, exc };
    let f = null;
    if (rows.length >= 3) f = mcFit(R, F, rows.map(r => [r.sn, r.tau]), 'Boîte', false);
    else if (rows.length === 2) { const g = linreg(rows.map(r => r.sn), rows.map(r => r.tau)); if (g) { f = { c:g.a, phi:Math.atan(g.b) * 180 / Math.PI, r2:null, reg:g }; F('warn', 'Droite de rupture définie par 2 éprouvettes seulement : aucun contrôle d\'alignement (R²) ; l\'ISO 17892-10 prévoit généralement trois éprouvettes ou plus, sous trois contraintes normales ou plus.'); } }
    else F('warn', 'Boîte : au moins 2 éprouvettes retenues sont nécessaires.');
    if (exc.length) {
      exc.forEach(r => F('info', `Éprouvette σn = ${fx(r.sn, 0)} kPa exclue du calcul. Motif : ${String(r.motif).trim()}`));
      if (all.length >= 3) { const sv = R.flags.length, h = mcFit(R, () => {}, all.map(r => [r.sn, r.tau]), 'Boîte', false); R.flags.length = sv; if (h) F('info', `Avec toutes les éprouvettes : c\' = ${fx(h.c, 1)} kPa, φ\' = ${fx(h.phi, 1)}°.`); }
    }
    if (f) { R.out = { c:f.c, phi:f.phi }; R.det.fit = f; if (ok(f.r2)) R.chips.push(['R²', fx(f.r2, 3)]); }
    R.kpis = [kp('c\'', R.out.c, 'kPa', 1), kp('φ\'', R.out.phi, '°', 1), kp('éprouvettes', rows.length, '', 0)];
    return R;
  },
  vues(e, R){
    if (!R.det || !R.det.pts.length) return []; const c = GCOL(), pts = R.det.pts, s = [{ pts:pts.map(p => [p.sn, p.tau]), color:c[0], dots:true, r:4.5 }];
    if (R.det.exc && R.det.exc.length) s.push({ pts:R.det.exc.map(p => [p.sn, p.tau]), color:'#9aa3ad', dots:true, r:4.5 });
    if (R.det.fit) { const x1 = Math.max(...pts.map(p => p.sn)) * 1.05, rg = R.det.fit.reg; s.push({ pts:[[0, rg.a], [x1, rg.a + rg.b * x1]], color:c[1], line:true }); }
    return [{ id:'bo', title:'Droite de rupture τ – σn', xl:'σn (kPa)', yl:'τ (kPa)', xmin:0, ymin:0, series:s }];
  }
};

const polyfit2 = (X, Y) => {                                    // y = a·x² + b·x + c, abscisses centrées pour le conditionnement
  const n = X.length, x0 = mean(X), x = X.map(v => v - x0); let s1 = n, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (let i = 0; i < n; i++) { const v = x[i], y = Y[i]; s2 += v * v; s3 += v ** 3; s4 += v ** 4; t0 += y; t1 += v * y; t2 += v * v * y; }
  const M = [[s4, s3, s2, t2], [s3, s2, 0, t1], [s2, 0, s1, t0]];
  for (let i = 0; i < 3; i++) { let p = i; for (let j = i + 1; j < 3; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; if (Math.abs(M[p][i]) < 1e-14) return null; [M[i], M[p]] = [M[p], M[i]];
    for (let j = i + 1; j < 3; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k < 4; k++) M[j][k] -= f * M[i][k]; } }
  const c2 = M[2][3] / M[2][2], c1 = (M[1][3] - M[1][2] * c2) / M[1][1], c0 = (M[0][3] - M[0][2] * c2 - M[0][1] * c1) / M[0][0];   // y = c0·x² + c1·x + c2 en x centré
  const a = c0, b = c1 - 2 * c0 * x0, c = c2 - c1 * x0 + c0 * x0 * x0;
  const my = mean(Y); let sr = 0, st = 0; for (let i = 0; i < n; i++) { const f = a * X[i] * X[i] + b * X[i] + c; sr += (Y[i] - f) ** 2; st += (Y[i] - my) ** 2; }
  return { a, b, c, r2:st > 0 ? 1 - sr / st : 1, n };
};
METHODES.scisso = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const geom = ok(P.D) && ok(P.H) && P.D > 0 && P.H > 0, Tf = ok(P.Tf) ? P.Tf : 0;
    if (!geom) { F('warn', 'Saisir le diamètre D et la hauteur H de la pale.'); return R; }
    const k = 2e6 / (Math.PI * P.D * P.D * (P.H + P.D / 3));                // kPa par N·m (D et H en mm)
    let mu = 1;
    if (P.corr === 'bjerrum') {
      if (ok(P.IP) && P.IP > 0) { mu = Math.min(1, 1.7 - 0.54 * Math.log10(P.IP)); R.chips.push(['μ (Bjerrum)', fx(mu, 2)]); }
      else F('warn', 'Correction de Bjerrum demandée mais IP non saisi : cu non corrigé.');
    }
    const rows = sortZ(e.brut.filter(r => ok(r.z) && ok(r.Tm)).map(r => {
      const cm = k * (r.Tm - Tf), cr = ok(r.Tr) ? k * (r.Tr - Tf) : null;
      return { z:r.z, Tm:r.Tm, Tr:ok(r.Tr) ? r.Tr : null, cu:mu * cm, cur:cr, St:ok(cr) && cr > 0 ? cm / cr : null };
    }));
    R.rows = rows; R.n = rows.length;
    if (!rows.length) { F('warn', 'Au moins une mesure (z, couple maximal) est nécessaire.'); return R; }
    if (rows.some(r => r.Tm - Tf <= 0)) F('warn', 'QA/QC : couple lu inférieur ou égal au couple de frottement des tiges (cu ≤ 0).');
    const dup = rows.filter((r, i) => i && Math.abs(r.z - rows[i - 1].z) < 1e-9).length; if (dup) F('warn', `QA/QC : ${dup} profondeur(s) répétée(s).`);
    const inc = rows.filter(r => ok(r.Tr) && r.Tr > r.Tm).length; if (inc) F('warn', `QA/QC : couple résiduel supérieur au couple maximal sur ${inc} mesure(s).`);
    const hi = rows.filter(r => r.cu > 200).length; if (hi) F('info', `cu > 200 kPa sur ${hi} mesure(s) : au-delà du domaine usuel du scissomètre (seuil indicatif).`);
    const se = rows.filter(r => ok(r.St) && r.St > 8).length; if (se) F('info', `St > 8 sur ${se} mesure(s) : argile sensible (seuil indicatif).`);
    if (ok(P.vit) && (P.vit < 6 || P.vit > 12)) F('warn', `QA/QC : vitesse de rotation ${fx(P.vit, 1)} °/min hors de 6 – 12 (seuil indicatif).`);
    if (!ok(P.Tf) || P.Tf === 0) F('info', 'Couple de frottement des tiges nul ou non saisi : lectures non corrigées du frottement.');
    const hd = P.H / P.D; if (Math.abs(hd - 2) > 0.3) F('info', `H/D = ${fx(hd, 2)} : la pale usuelle a H/D = 2.`);
    const cu = rows.map(r => r.cu), st = rows.filter(r => ok(r.St)).map(r => r.St);
    R.kpis = [kp('mesures', rows.length, '', 0), kp('z max', rows[rows.length - 1].z, 'm', 2), kp('cu moyen', mean(cu), 'kPa', 1), kp('cu min · max', null, '', 0), kp('St moyen', st.length ? mean(st) : null, '', 1)];
    R.kpis[3] = { l:'cu min · max', v:fx(Math.min(...cu), 1) + ' · ' + fx(Math.max(...cu), 1), u:'kPa', na:false };
    return R;
  },
  vues(e, R){
    const c = GCOL(); if (!R.rows.length) return [];
    const v = [{ id:'cu', title:'Cohésion non drainée cu (pic et résiduelle)', xl:'z (m)', yl:'cu (kPa)', series:[{ pts:R.rows.map(r => [r.z, r.cu]), color:c[0], line:true, dots:true, r:3 }].concat(R.rows.some(r => ok(r.cur)) ? [{ pts:R.rows.filter(r => ok(r.cur)).map(r => [r.z, r.cur]), color:c[1], line:true, dots:true, r:3 }] : []) }];
    if (R.rows.some(r => ok(r.St))) v.push({ id:'st', title:'Sensibilité St = cu / cu résiduelle', xl:'z (m)', yl:'St', series:[{ pts:R.rows.filter(r => ok(r.St)).map(r => [r.z, r.St]), color:c[2], line:true, dots:true, r:3 }], hlines:[{ y:8, label:'8' }] });
    return v;
  }
};
METHODES.proctor = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const rs = ok(P.rhos) && P.rhos > 0 ? P.rhos : 2.65, sat = w => 1 / (1 / rs + w / 100);
    const pts = e.brut.filter(r => ok(r.w) && (ok(r.rhod) || (ok(r.rho) && r.rho > 0))).map(r => ({ w:r.w, rd:ok(r.rhod) ? r.rhod : r.rho / (1 + r.w / 100) })).sort((a, b) => a.w - b.w);
    R.n = pts.length; R.det = { pts, rs, sat }; R.rows = [];
    if (pts.length < 3) { F('warn', 'Au moins 3 points (w, ρ ou ρd) sont nécessaires, 5 recommandés.'); R.kpis = [kp('points', pts.length, '', 0)]; return R; }
    if (pts.length < 5) F('info', `QA/QC : ${pts.length} points, moins de 5 : courbe peu définie (seuil usuel).`);
    if (pts.some((p, i) => i && p.w === pts[i - 1].w)) F('warn', 'Deux points de même teneur en eau.');
    const above = pts.filter(p => p.rd > sat(p.w) + 1e-9).length; if (above) F('warn', `QA/QC : ${above} point(s) au-dessus de la courbe de saturation (ρs = ${fx(rs, 2)}) : mesure ou ρs incohérents.`);
    let im = 0; pts.forEach((p, i) => { if (p.rd > pts[im].rd) im = i; });
    const half = pts.length >= 5 ? 2 : 1, lo = Math.max(0, Math.min(im - half, pts.length - (2 * half + 1))), hi = Math.min(pts.length, lo + 2 * half + 1), W = pts.slice(lo, hi);
    const fit = polyfit2(W.map(p => p.w), W.map(p => p.rd)); let wopt = pts[im].w, rdm = pts[im].rd, ok2 = false;
    if (!fit || fit.a >= 0) F('warn', 'QA/QC : pas de maximum sur la parabole ajustée : optimum non déterminé (valeur à ajuster à la main si besoin).');
    else {
      const wv = -fit.b / (2 * fit.a), rv = fit.c - fit.b * fit.b / (4 * fit.a), wl = W[0].w, wh = W[W.length - 1].w;
      if (wv < wl || wv > wh) F('warn', 'QA/QC : optimum calculé hors de la plage des points ajustés : optimum non déterminé (valeur à ajuster à la main si besoin).');
      else { wopt = wv; rdm = rv; ok2 = true; R.det.fit = fit; R.det.win = [wl, wh]; }
    }
    if (im === 0 || im === pts.length - 1) F('warn', 'QA/QC : le plus fort ρd est au bord de la plage : optimum non encadré.');
    else if (ok2) { const L = pts.filter(p => p.w < wopt).length, G = pts.filter(p => p.w > wopt).length; if (L < 2 || G < 2) F('info', `QA/QC : ${L} point(s) côté sec et ${G} côté humide : au moins 2 de chaque côté sont attendus (seuil usuel).`); }
    let sr = ok2 && rdm < rs ? wopt / 100 * rdm * rs / (rs - rdm) * 100 : null;
    if (ok(sr) && sr > 100) F('warn', `QA/QC : Sr à l'optimum = ${fx(sr, 0)} % > 100 %.`);
    if (!ok2) { wopt = null; rdm = null; sr = null; }
    R.out = { wopt, rhodmax:rdm };
    R.det.opt = ok2 ? { w:wopt, rd:rdm } : null;
    R.chips.push([P.mode === 'OPM' ? 'OPM' : 'OPN', 'ρs = ' + fx(rs, 2)]); if (ok(sr)) R.chips.push(['Sr à l\'optimum', fx(sr, 0) + ' %']); if (fit && ok2) R.chips.push(['R² parabole', fx(fit.r2, 3)]);
    R.kpis = [kp(P.mode === 'OPM' ? 'wOPM' : 'wOPN', wopt, '%', 1), kp('ρd max', rdm, 'Mg/m³', 3), kp('Sr optimum', sr, '%', 0), kp('points', pts.length, '', 0)];
    return R;
  },
  vues(e, R){
    const D = R.det; if (!D || !D.pts || D.pts.length < 2) return [];
    const c = GCOL(), w0 = D.pts[0].w, w1 = D.pts[D.pts.length - 1].w, ext = (w1 - w0) * 0.15 + 0.5, a = Math.max(0, w0 - ext), b = w1 + ext;
    const s = [{ pts:D.pts.map(p => [p.w, p.rd]), color:c[0], dots:true, r:4.5 }];
    if (D.fit && D.win) { const o = []; for (let i = 0; i <= 40; i++) { const w = D.win[0] + (D.win[1] - D.win[0]) * i / 40; o.push([w, D.fit.a * w * w + D.fit.b * w + D.fit.c]); } s.push({ pts:o, color:c[1], line:true }); }
    const cap = Math.max(...D.pts.map(p => p.rd)) * 1.1, sp = []; for (let i = 0; i <= 80; i++) { const w = a + (b - a) * i / 80, v = D.sat(w); if (v <= cap) sp.push([w, v]); } if (sp.length > 1) s.push({ pts:sp, color:c[2], line:true });
    return [{ id:'pr', title:'Courbe de compactage ρd = f(w) et saturation Sr = 100 %', xl:'teneur en eau w (%)', yl:'ρd (Mg/m³)', series:s, vlines:D.opt ? [{ x:D.opt.w }] : [] }];
  }
};
METHODES.cbr = {
  calc(e){
    const P = e.par, R = newR(), F = (l, t) => R.flags.push({ l, t });
    const r25 = ok(P.Fr25) && P.Fr25 > 0 ? P.Fr25 : 13.35, r50 = ok(P.Fr50) && P.Fr50 > 0 ? P.Fr50 : 20;
    let f25 = null, f50 = null, x0 = 0;
    if (P.meth === 'forces') { f25 = ok(P.F25) ? P.F25 : null; f50 = ok(P.F50) ? P.F50 : null; if (!ok(f25) && !ok(f50)) F('warn', 'Saisir au moins une des forces à 2,5 mm ou à 5 mm.'); }
    else {
      const rows = e.brut.filter(r => ok(r.pen) && ok(r.F)).map(r => ({ pen:r.pen, F:r.F })).sort((a, b) => a.pen - b.pen); R.det = { pts:rows }; R.n = rows.length;
      if (rows.length < 3) { F('warn', 'Au moins 3 points (enfoncement, force) sont nécessaires.'); return R; }
      if (rows.length < 6) F('info', `QA/QC : ${rows.length} points seulement : lecture de F à 2,5 et 5 mm par interpolation grossière.`);
      if (P.corr !== 'non') {
        let bi = -1, bs = 0; for (let i = 0; i + 1 < rows.length; i++) { const dx = rows[i + 1].pen - rows[i].pen; if (dx > 0) { const s = (rows[i + 1].F - rows[i].F) / dx; if (s > bs) { bs = s; bi = i; } } }
        if (bi >= 0) { const t0 = rows[bi].pen - rows[bi].F / bs; if (t0 > 0.05 && t0 < 2.5) { x0 = t0; R.det.x0 = t0; R.det.slope = bs; R.det.bi = bi; R.chips.push(['origine corrigée', '+' + fx(t0, 2) + ' mm']); } }
      }
      const X = rows.map(r => r.pen), Y = rows.map(r => r.F), g = p => interpX(X, Y, p + x0);
      if (X[X.length - 1] < 5 + x0) F('warn', `QA/QC : enfoncement maximal ${fx(X[X.length - 1], 2)} mm : la lecture à 5 mm (${fx(5 + x0, 2)} mm après correction) n'est pas atteinte.`);
      f25 = g(2.5); f50 = g(5);
      if (!ok(f25)) F('warn', 'Force à 2,5 mm non lisible : plage d\'enfoncement insuffisante.');
      if (rows.some((r, i) => i && r.F < rows[i - 1].F - 1e-9) && rows.findIndex((r, i) => i && r.F < rows[i - 1].F - 1e-9) < rows.length - 2) F('info', 'La force décroît avant la fin de la courbe : pic atteint ou lecture à contrôler.');
    }
    const i25 = ok(f25) ? f25 / r25 * 100 : null, i50 = ok(f50) ? f50 / r50 * 100 : null, v = [i25, i50].filter(ok).length ? Math.max(...[i25, i50].filter(ok)) : null;
    R.det = Object.assign(R.det || {}, { f25, f50, i25, i50, r25, r50 });
    if (ok(i25) && ok(i50) && i50 > i25) F('warn', `QA/QC : I(5) = ${fx(i50, 1)} > I(2,5) = ${fx(i25, 1)} : essai à refaire ; si le résultat est confirmé, la valeur à 5 mm est retenue.`);
    if (ok(v) && v <= 0) F('warn', 'Indice nul ou négatif.');
    const ipi = P.type === 'IPI';
    R.out = { CBR:ipi ? null : v, IPI:ipi ? v : null };
    if (P.type === 'CBRs' && ok(P.gonf)) R.chips.push(['gonflement', fx(P.gonf, 2) + ' %']);
    R.kpis = [kp(ipi ? 'IPI' : 'CBR', v, '%', 1), kp('I(2,5)', i25, '%', 1), kp('I(5)', i50, '%', 1), kp('F 2,5 · 5 mm', null, '', 0)];
    R.kpis[3] = { l:'F 2,5 · 5 mm', v:fx(f25, 2) + ' · ' + fx(f50, 2), u:'kN', na:!ok(f25) && !ok(f50) };
    return R;
  },
  vues(e, R){
    const D = R.det; if (!D || !D.pts || D.pts.length < 2) return [];
    const c = GCOL(), x0 = D.x0 || 0, s = [{ pts:D.pts.map(p => [p.pen, p.F]), color:c[0], line:true, dots:true, r:3 }];
    if (x0 > 0 && ok(D.slope)) { const xm = Math.min(D.pts[D.pts.length - 1].pen, x0 + 2.5 / 1), y = D.slope * (xm - x0); s.push({ pts:[[x0, 0], [xm, y]], color:c[1], line:true }); }
    const pts2 = []; if (ok(D.f25)) pts2.push([2.5 + x0, D.f25]); if (ok(D.f50)) pts2.push([5 + x0, D.f50]); if (pts2.length) s.push({ pts:pts2, color:c[2], dots:true, r:5 });
    return [{ id:'cb', title:'Courbe force – enfoncement du poinçon', xl:'enfoncement (mm)', yl:'force (kN)', xmin:0, ymin:0, series:s, vlines:[{ x:2.5 + x0 }, { x:5 + x0 }] }];
  }
};

/* Icônes par type d'essai (SVG 16×16, trait = couleur du texte) */
const ICONS = {
  pressio:'<rect x="6" y="2" width="4" height="12" rx="2"/><path d="M3 5L1.5 5M3 11L1.5 11M13 5l1.5 0M13 11l1.5 0M4 8H2.5M12 8h1.5"/>',
  cpt:'<path d="M8 1v7M5.5 8h5L8 14.5z"/>',
  spt:'<path d="M5 1.5h6M8 1.5V8"/><rect x="6" y="8" width="4" height="6" rx="1"/>',
  pdg:'<rect x="4" y="1.5" width="8" height="3.5" rx="1"/><path d="M8 5v5.5M6.5 10.5h3L8 14z"/>',
  forage:'<path d="M8 1v5M5.5 6.5l5 1.5M5.5 9l5 1.5M6 11.5l4 1.2M8 13l0 2"/>',
  w:'<path d="M8 1.5C5.5 5 3.5 7 3.5 9.5a4.5 4.5 0 0 0 9 0C12.5 7 10.5 5 8 1.5z"/>',
  granulo:'<circle cx="4.5" cy="4.5" r="2.5"/><circle cx="11.5" cy="5" r="1.5"/><circle cx="7" cy="11" r="2"/><circle cx="12" cy="11.5" r=".9"/>',
  atterberg:'<path d="M1.5 12c2-6 4-1 6-5s4-3 7-5.5"/><path d="M1.5 14.5h13"/>',
  oedo:'<path d="M2.5 2.5h11M2.5 13.5h11"/><rect x="4.5" y="5" width="7" height="6" rx="1"/><path d="M8 .8v1.7"/>',
  triax:'<rect x="5" y="3.5" width="6" height="9" rx="1"/><path d="M8 .8v2M8 15.2v-2M2 8h2M14 8h-2"/>',
  boite:'<rect x="2" y="3" width="8" height="5"/><rect x="6" y="8" width="8" height="5"/><path d="M1.5 10.5h3"/>',
  scisso:'<path d="M8 1v7"/><path d="M3.5 9.5h9M3.5 14h9M3.5 9.5v4.5M12.5 9.5v4.5M8 9.5v4.5"/>',
  proctor:'<path d="M2 13.5h12"/><path d="M2.5 12c1.5-3 3-8 5.5-8s4 5 5.5 8"/><path d="M8 4v9.5" stroke-dasharray="2 1.6"/>',
  cbr:'<path d="M8 1.5v6"/><rect x="6" y="7.5" width="4" height="2.5"/><path d="M2 14.5h12M3 12.5c2 0 3.5-1 5-1s3 1 5 1"/>'
};
const ico = k => ICONS[k] ? `<svg class="ti" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>` : '';

/* ---------- 6. État ---------- */
function compute(e){
  const v = eV.get(e) || 0, c = cC.get(e); if (c && c.ep === cEp && c.v === v) return c.r;
  let r;
  try { r = METHODES[e.key].calc(e, { proj:S.proj, sd:sdOf(e.sd) }); }
  catch (err) { console.error(err); r = { pts:[], n:0, flags:[{ l:'warn', t:'Erreur de calcul : ' + err.message }], out:{}, rows:[], kpis:[], chips:[], det:{} }; }
  if (e.ovr && r && r.out) { r = Object.assign({}, r, { raw:r.out, out:Object.assign({}, r.out, e.ovr), adj:true }); }
  cC.set(e, { ep:cEp, v, r }); return r;
}

const essaisOf = sdId => S.dep.essais.filter(e => e.sd === sdId);
const MWD_VIDE = { via:0.95, f:0.05 };    // vide franc : VIA ≥ 95 % de VIAmax et PO net, CR net ≤ 5 % de leur maximum (provisoire, à caler sur le forage d'étalonnage)
function mwdCal(e){
  const P = e.par || {}, g = (k, ph) => ok(P['c' + k + ph]) ? P['c' + k + ph] : null, both = k => ok(g(k, 'd')) && ok(g(k, 'f'));
  const via = [g('VIA', 'd'), g('VIA', 'f')].filter(ok);
  return { PO:{ d:g('PO', 'd'), f:g('PO', 'f') }, CR:{ d:g('CR', 'd'), f:g('CR', 'f') }, PI:{ d:g('PI', 'd'), f:g('PI', 'f') }, VIAmax:via.length ? Math.max(...via) : null,
    drift:{ PO:both('PO') ? g('PO', 'f') - g('PO', 'd') : null, CR:both('CR') ? g('CR', 'f') - g('CR', 'd') : null }, ok:ok(g('PO', 'd')) || ok(g('PO', 'f')) || ok(g('CR', 'd')) || ok(g('CR', 'f')) || via.length > 0 };
}
function mwdAnnot(e, rows){
  const P = e.par || {}, C = mwdCal(e), zmax = rows.length ? Math.max(...rows.map(r => r.z)) : 1;
  const z0 = (o, z) => { const d = o.d, f = o.f; return ok(d) && ok(f) ? d + (f - d) * clamp(z / (zmax || 1), 0, 1) : ok(d) ? d : ok(f) ? f : 0; };   // dérive répartie linéairement avec la profondeur
  rows.forEach(r => { r.POn = ok(r.PO) ? r.PO - z0(C.PO, r.z) : null; r.CRn = ok(r.CR) ? r.CR - z0(C.CR, r.z) : null;
    r.Ir = ok(C.VIAmax) && C.VIAmax > 0 && ok(r.VIA) ? 1 - r.VIA / C.VIAmax : null;
    r.Rdn = ok(r.POn) && ok(r.CRn) && ok(r.VIA) && r.VIA > 0 ? r.POn * r.CRn / r.VIA : null; r.vide = false; r.Es = null;
    if (ok(P.Sv) && ok(P.km) && ok(P.Dt) && ok(P.Nrot) && P.Dt > 0 && ok(r.POn) && ok(r.CRn) && ok(r.VIA) && r.VIA > 0) {    // énergie spécifique de Teale, MJ/m³ : Es = F/At + 2π·N·CR net / (At·VIA), unités SI
      const At = Math.PI * Math.pow(P.Dt / 1000, 2) / 4, F = r.POn * P.Sv * 10;
      r.Fo = F / 1000; r.Es = (F / At + 2 * Math.PI * (P.Nrot / 60) * (r.CRn * P.km) / (At * (r.VIA / 3600))) / 1e6; } });
  const pmax = Math.max(0, ...rows.map(r => r.POn).filter(ok)), cmax = Math.max(0, ...rows.map(r => r.CRn).filter(ok)), vides = [];
  rows.forEach(r => { r.vide = ok(r.Ir) && ok(C.VIAmax) && r.VIA >= MWD_VIDE.via * C.VIAmax && (!ok(r.POn) || r.POn <= MWD_VIDE.f * pmax) && (!ok(r.CRn) || r.CRn <= MWD_VIDE.f * cmax); });
  let a = null; rows.forEach((r, i) => { if (r.vide && a === null) a = r.z; if ((!r.vide || i === rows.length - 1) && a !== null) { const b = r.vide ? r.z : rows[i - 1].z; if (b - a >= 0.05) vides.push([a, b]); a = null; } });
  const nv = rows.filter(r => ok(r.VIA)).length, over = nv && ok(C.VIAmax) ? rows.filter(r => ok(r.VIA) && r.VIA > 1.05 * C.VIAmax).length / nv : 0; if (over > 0.5) rows.forEach(r => { r.Ir = null; });   // VIA mesurée au-dessus de la VIA à vide : étalonnage incohérent, Ir inutilisable
  const es = rows.filter(r => ok(r.Es)).map(r => r.Es); return Object.assign(C, { over, vides, pmax, cmax, esN:es.length, esMoy:es.length ? mean(es) : null });
}
function newEssai(key, sdId, z){
  const C = CATALOGUE[key];
  const e = { id:uid('E'), sd:sdId, key, z, statut:'revoir', com:'', par:{}, calib:{}, brut:[], bornes:{ auto:true, pf:null }, p0:{ mode:'calc', val:null }, maj:new Date().toISOString() };
  C.champs.forEach(c => e.par[c.k] = c.def);
  C.calib.champs.forEach(c => e.calib[c.k] = c.def); C.calib.tables.forEach(t => e.calib[t.k] = []);
  const prev = essaisOf(sdId).filter(x => x.key === key).pop();       // reprise de l'étalonnage et des réglages du dernier essai du sondage
  e.sonde = prev ? prev.sonde || null : ((S.dep.sondes || [])[0] || {}).id || null;
  if (C.gen) { e.sonde = null; if (prev && C.keepPar) C.keepPar.forEach(k => { e.par[k] = prev.par[k]; }); }
  else if (prev) { e.par = clone(prev.par); e.calib = clone(prev.calib); }
  return e;
}
function normEssai(e){                                               // tolère un fichier ancien ou incomplet
  const C = CATALOGUE[e.key]; if (!C) return null;
  e.par = e.par || {}; if (e.par.hGPV !== undefined && e.par.hc === undefined) e.par.hc = e.par.hGPV; delete e.par.hGPV; delete e.par.Vs; delete e.par.coef;
  if (e.key === 'atterberg' && e.par.penL === undefined && e.par.meth !== 'direct') e.par.penL = 17;   // essai antérieur : lu à 17 mm, conservé tel quel mais signalé
  C.champs.forEach(c => { if (e.par[c.k] === undefined) e.par[c.k] = c.def; });
  e.calib = e.calib || {}; C.calib.champs.forEach(c => { if (e.calib[c.k] === undefined) e.calib[c.k] = c.def; }); C.calib.tables.forEach(t => { if (!Array.isArray(e.calib[t.k])) e.calib[t.k] = []; });
  e.brut = Array.isArray(e.brut) ? e.brut : []; e.bornes = e.bornes || { auto:true }; delete e.bornes.i3; if (e.bornes.pf === undefined) e.bornes.pf = null; e.p0 = e.p0 || { mode:'calc', val:null };
  if (e.sonde === undefined) e.sonde = null; if (!STATUTS[e.statut]) e.statut = 'revoir'; e.com = e.com || ''; e.id = e.id || uid('E'); return e;
}
let saveT = 0;
/* ---- mode intégré (application unique) : le projet vient de la synthèse et lui est renvoyé à chaque modification ---- */
function rowOf(e){ const C = CATALOGUE[e.key], R = compute(e), o = { z:e.z }; C.sorties.forEach(s => { o[s.k] = ok(R.out[s.k]) ? rd(R.out[s.k], s.d) : null; }); return o; }
function rowsOf(e){
  const C = CATALOGUE[e.key]; if (!C.profile) return [rowOf(e)];
  return (compute(e).rows || []).map(r => { const o = { z:r.z }; C.sorties.forEach(s => { o[s.k] = ok(r[s.k]) ? rd(r[s.k], s.d) : null; }); return o; });
}
function resultOf(e){
  const R = compute(e), o = { norme:CATALOGUE[e.key].norme, calcul:R.manuel ? 'manuel' : 'auto' };
  CATALOGUE[e.key].sorties.forEach(s => { o[s.k] = ok(R.out[s.k]) ? R.out[s.k] : null; });
  if (ok(R.i1)) {
    Object.assign(o, { bornes:{ i1:R.i1, i2:R.i2 }, p1:R.p1, V1:R.V1, p2:R.p2, V2:R.V2, Vc:ok(R.Vc) ? R.Vc : null, VL:ok(R.VL) ? R.VL : null, pfMi:ok(R.pfMi) ? R.pfMi : null, pfManuel:!!R.pfManuel, EMformule:R.emFormule || null, dV:R.dv || null });
    if (R.pl) { o.pl = { mode:R.pl.mode, retenue:R.pl.retenue || null }; const m = R.pl.methods; if (m) { if (m.inv) o.pl.inverse = { A:m.inv.A, B:m.inv.B, pl:m.inv.pl, erreurMoyenne:m.inv.err }; if (m.dh) o.pl.doubleHyperbole = { A1:m.dh.c[0], A2:m.dh.c[1], A3:m.dh.c[2], A4:m.dh.c[3], A5:m.dh.A5, A6:m.dh.A6, pl:m.dh.pl, erreurMoyenne:m.dh.err }; } }
    if (R.plNote) o.plNote = R.plNote;
  }
  if (CATALOGUE[e.key].gen) { o.mesures = R.n || 0; o.chips = (R.chips || []).map(c => c.join(' = ')); }
  o.alertes = R.flags.map(f => f.t); return o;
}
/* Lignes transmises à GéoDépouillement : colonnes du catalogue de la synthèse + informations qui évitent un recalcul différent là-bas
   (SPT : ER et CB·CS·CR ; CPT : a du cône ; forage : PO/CR nets de l'étalonnage à vide, Ir, Es, vide franc ; PANDA : qd seul) */
function rowsGD(e, dest){
  const rows = rowsOf(e);
  if (dest === 'panda') return rows.map(r => ({ z:r.z, qd:r.qd }));
  if (e.key === 'spt') { const c = sptCoef(e), fc = c.cb * c.cs * c.cr; return rows.map(r => Object.assign({}, r, ok(c.ce) ? { ER:rd(c.ce * 60, 1) } : {}, Math.abs(fc - 1) > 1e-9 ? { fc:rd(fc, 3) } : {})); }
  if (e.key === 'cpt' && ok(parseFloat((e.par || {}).a))) return rows.map(r => Object.assign({}, r, { a:parseFloat(e.par.a) }));
  if (e.key === 'forage') {
    const all = (compute(e).rows || []).map(r => Object.assign({}, r)); mwdAnnot(e, all);
    return all.map(r => { const o = { z:r.z, VIA:r.VIA, PO:ok(r.POn) ? rd(r.POn, 2) : r.PO, CR:ok(r.CRn) ? rd(r.CRn, 2) : r.CR, PI:r.PI };
      if (ok(r.Ir)) { o.Ir = rd(r.Ir, 3); o.vide = r.vide ? 1 : 0; } if (ok(r.Es)) o.Es = rd(r.Es, 1); return o; });
  }
  return rows;
}
const touchAll = () => { cEp++; };
return { SONDE_CAT, newSonde, normSonde, PE_METHODES, interpX, linreg, GEO: GEOCORE, n60Of, newEssai, normEssai, rowsGD, rowsOf, rowOf, resultOf, essaisOf, mwdAnnot, CATALOGUE, METHODES, compute, calOf, sondeCalc, sondeOf, touchAll, STATUTS };
}
