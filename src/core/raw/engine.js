// @ts-nocheck
import { typeSondage } from '../typeSondage'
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
  const GD_FAM = { argile:'Argiles et limons', sable:'Sables et graves', craie:'Craies', marne:'Marnes et marno-calcaires', roche:'Roches' };
  const gdNorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function gdFam(name, dflt){                                       // famille de terrain d'après le nom de la couche : le premier mot reconnu l'emporte
    const n = gdNorm(name), RX = { roche:/roche|gres|schiste|substratum|rocher|granit|basalte|calcaire/, marne:/marn/, craie:/craie/, sable:/sabl|grav|galet|ballast|alluvion/, argile:/argil|limon|vase|tourbe|silt|loess/ };
    let best = null, bi = 1e9; Object.keys(RX).forEach(f => { const m = n.search(RX[f]); if (m >= 0 && m < bi) { bi = m; best = f; } });
    return best || dflt || null;
  }
  /* grilles : n = noms des classes, t = bornes (une de moins que de classes), u = unité */
  const GD_GRID = {
    pmt:{ argile:{ n:['mou', 'moyennement ferme', 'ferme', 'ferme à très ferme', 'très ferme à dur'], t:[0.7, 1.2, 2.0, 2.5] }, sable:{ n:['lâche', 'moyennement lâche', 'moyennement compact', 'moyennement compact à compact', 'compact'], t:[0.5, 1.0, 2.0, 2.5] },
          craie:{ n:['molle', 'molle à altérée', 'altérée', 'altérée à compacte', 'compacte'], t:[0.7, 1.0, 2.5, 3.0] }, marne:{ n:['tendre', 'tendre à compacte', 'compacte'], t:[4.0, 4.5] },
          roche:{ n:['altérée', 'altérée à fragmentée', 'fragmentée ou saine'], t:[4.0, 4.5] }, u:'MPa', l:'pLM' },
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
const PAL = { c1:'#2563eb', c2:'#D96B27', c3:'#1E6091', c4:'#7c3aed', c5:'#16a34a', hf:'#fde8d9', bg:'#ffffff' }; const ic = () => '';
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
    brut:{ cols:[ { k:'z', l:'z', u:'m' }, { k:'VIA', l:'VIA', u:'m/h' }, { k:'PO', l:'PO', u:'bar' }, { k:'CR', l:'CR', u:'bar' }, { k:'PI', l:'PI', u:'bar' }, { k:'PR', l:'PR (retenue)', u:'bar' } ] },
    sorties:[ { k:'VIA', l:'VIA', u:'m/h', d:1 }, { k:'PO', l:'PO', u:'bar', d:1 }, { k:'CR', l:'CR', u:'bar', d:1 }, { k:'PI', l:'PI', u:'bar', d:1 }, { k:'PR', l:'PR (retenue)', u:'bar', d:1 } ],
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
/* écart relatif toléré entre p2 et pfMi avant alerte (la norme ne chiffre pas « proche » : seuil indicatif) */
const P2_PFMI_TOL = 0.2;
const p0Calc =(proj, sd, z) => proj && sd && ok(z) ? GEOCORE.p0Auto(proj, sd, z) : null;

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
    return e.brut.filter(r => ok(r.p) && ok(r.v60)).map((r, k) => {
      const pr = r.p * U, pe = peOf(cl, r.v60);
      return { pr, P:pr + ph - pe, V:r.v60 - a * pr, V30:ok(r.v30) ? r.v30 - a * pr : null, C:ok(r.v30) ? r.v60 - r.v30 : null, k };   // k : rang d'acquisition (tracé des lignes dans l'ordre de l'essai)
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
    /* D.5.1 et D.3 : p2 doit être proche de pfMi (« plus elles sont proches, meilleure est la qualité de l'essai »). Simple alerte : le choix de p2 reste celui de l'ingénieur. */
    if (ok(R.pfMi) && ok(R.p2) && R.p2 > 0 && Math.abs(R.p2 - R.pfMi) / R.p2 > P2_PFMI_TOL)
      R.flags.push({ l:'warn', t:`p2 = ${fx(R.p2, 3)} MPa s'écarte de pfMi = ${fx(R.pfMi, 3)} MPa de ${fx(100 * Math.abs(R.p2 - R.pfMi) / R.p2, 0)} % : la norme (D.5.1, D.3) recommande p2 proche de pfMi ; vérifier la plage pseudo-élastique.` });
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
      else {
        /* D.4.3.1 : l'extrapolation n'est permise que si au moins 2 paliers suivent pfM ; elle reste un choix de l'utilisateur (bornes.extrap) */
        R.extrapDispo = ok(R.Pf) && pts.filter(p => p.P > R.Pf + 1e-9).length >= 2;
        if (R.extrapDispo) {
          const me = {};
          { const xs = P.slice(n - 3), ys = V.slice(n - 3).map(v => 1 / v), g = linreg(xs, ys);          // D.4.3.2 : 3 derniers relevés
            if (g && g.b < 0) { const A = g.b, B = g.a, pl = -B / A + 1 / (A * R.VL); me.inv = { A, B, pl, err:mean(xs.map((x, i) => Math.abs(1 / (A * x + B) - V[n - 3 + i]))), valid:ok(pl) && pl >= R.pLast }; } }
          { const ks = P.map((_, i) => i).filter(i => V[i] > 0), dh = fitDH(ks.map(i => P[i]), ks.map(i => V[i]));   // D.4.3.3 : tous les relevés après la remise à zéro
            if (dh) { dh.pl = rootDH(dh, P[b.i1], R.VL); dh.valid = dh.pl !== null && dh.pl >= R.pLast; me.dh = dh; } }
          const cand = ['inv', 'dh'].filter(k => me[k] && me[k].valid).sort((x, y) => me[x].err - me[y].err);   // D.4.4 : plus basse erreur moyenne ; pLM ≥ dernière pression (D.6)
          R.plExtrap = { methods:me, retenue:cand[0] || null, pl:cand.length ? me[cand[0]].pl : null, err:cand.length ? me[cand[0]].err : null };
          if (bo.extrap === true && cand.length) {
            R.pl = { mode:'extrapolée', methods:me, retenue:cand[0] }; R.out.Pl = me[cand[0]].pl;
            R.flags.push({ l:'info', t:`pLM extrapolée (${cand[0] === 'inv' ? 'courbe inverse 1/V' : 'double hyperbole'}, erreur moyenne ${fx(me[cand[0]].err, 1)} cm³).` });
          }
        }
      }
    }
    /* pLM ni mesurée ni extrapolée (extrapolation non permise ou non choisie) : « pLM > p », p = dernière pression corrigée (D.4.3.1) ; on retient ce dernier palier comme valeur minorante, comme EXPRS */
    if (!ok(R.out.Pl) && n >= 4 && ok(P[n - 1])) {
      R.pLast = P[n - 1]; R.out.Pl = R.pLast; R.pl = { mode:'dernier palier' }; R.plNote = `pLM > ${fx(R.pLast, 3)} MPa`;
      R.flags.push({ l:'info', t:`pLM non atteinte (${R.plNote}) : pression du dernier palier retenue comme valeur minorante` + (R.plExtrap && ok(R.plExtrap.pl) ? `. Extrapolation permise par la norme (≥ 2 paliers après pfM) : ${fx(R.plExtrap.pl, 3)} MPa, à choisir dans la fiche.` : ' ; extrapolation non permise (D.4.3.1 : au moins 2 paliers après pfM).') });
    }    if (ok(R.p0) && ok(R.out.Pf) && R.p0 >= R.out.Pf) R.flags.push({ l:'warn', t:'σhs (p0) ≥ pfM : valeurs incohérentes, vérifier p0 et les corrections.' });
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
    const ord = pts.slice().sort((p, q) => p.k - q.k);   // ordre d'acquisition : la courbe boucle quand la pression retombe en fin d'essai
    const C_FL = '#16a34a', C_INV = '#dc2626', C_DH = '#7c3aed'; // fluage en vert, inverse 1/V et droites en rouge, double hyperbole en violet
    const P = pts.map(p => p.P), ok3 = ok(R.i1) && ok(R.p2), xmin = Math.min(0, ...P);
    const xmax = Math.max(P[P.length - 1], ok(R.out.Pl) ? R.out.Pl : 0, ok(R.Pf) ? R.Pf : 0) * 1.05;
    const v1 = { id:'vp', hideTitle:true, title:'Courbe corrigée V(p), 60 s', xl:'p corrigée (MPa)', yl:'V (cm³)', xmin, xmax, ymin:0,
      series:[ { pts:ord.map(p => [p.P, p.V]), line:true, dots:true, color:PAL.c1, r:3.5 }, { pts:pts.filter(p => ok(p.V30)).map(p => [p.P, p.V30]), dots:true, color:'#9aa7b5', r:2.5 } ], vlines:[], hlines:[], marks:[], handles:[] };
    const v2 = { id:'fl', title:'Fluage ΔV60/30 et droites (D.3)', xl:'p corrigée (MPa)', yl:'ΔV60/30 (cm³)', xmin, xmax, ymin:0,
      series:[ { pts:ord.map(p => [p.P, p.C]), line:true, dots:true, color:C_FL, r:3.5 } ], vlines:[], hlines:[], marks:[], handles:[] };
    const v3 = { id:'inv', title:'Courbe inverse 1/V (D.4.3.2)', xl:'p corrigée (MPa)', yl:'1000/V (10⁻³ cm⁻³)', xmin, xmax, ymin:0,
      series:[ { pts:pts.map(p => [p.P, 1000 / p.V]), dots:true, color:'#9aa7b5', r:3 } ], vlines:[], hlines:[], marks:[], handles:[] };
    if (ok3) {
      v1.series.splice(1, 0, { pts:[[R.p1, R.V1], [R.p2, R.V2]], line:true, color:PAL.c2, w:3 });
      v1.vlines.push({ x:R.p1, label:'p1' }, { x:R.p2, label:'p2' }); v2.vlines.push({ x:R.p1, label:'p1' }, { x:R.p2, label:'p2' });
      if (ok(R.Pf)) { v1.vlines.push({ x:R.Pf, label:'pfM' }); v2.vlines.push({ x:R.Pf, label:'pfM' }); }
      if (R.L2 && R.L3) { const lin = (L, a, b2) => ({ pts:[[a, L.a + L.b * a], [b2, L.a + L.b * b2]], line:true, color:C_INV, dash:'5 3' }); v2.series.push(lin(R.L2, R.p1, Math.max(R.p2, R.Pf || 0)), lin(R.L3, Math.min(P[R.i2 + 1], R.Pf || 1e9), P[P.length - 1])); }
      if (ok(R.VL)) { v1.hlines.push({ y:R.VL, label:'VL = Vc + 2·V1' }); v3.hlines.push({ y:1000 / R.VL, label:'1/VL' }); }
      const m = (R.pl && R.pl.methods) || (R.plExtrap && R.plExtrap.methods);   // courbes d'extrapolation tracées dès qu'elles sont permises, même non retenues
      if (m && m.inv) { const x0 = P[P.length - 3], x1 = Math.max(ok(m.inv.pl) ? m.inv.pl : 0, P[P.length - 1]), c1 = [], c3 = [];
        for (let k = 0; k <= 24; k++) { const x = x0 + (x1 - x0) * k / 24, d = m.inv.A * x + m.inv.B; if (d > 0) { c1.push([x, 1 / d]); c3.push([x, 1000 * d]); } }
        v1.series.push({ pts:c1.filter(q => q[1] < 1.6 * (R.VL || 1e9)), line:true, color:C_INV, dash:'4 3' }); v3.series.push({ pts:c3, line:true, color:C_INV, dash:'5 3' }); v3.series.push({ pts:pts.slice(-3).map(p => [p.P, 1000 / p.V]), dots:true, color:C_INV, r:4 }); }
      if (m && m.dh) { const x0 = Math.max(m.dh.A5 + 1e-3, P[0]), x1 = Math.min(m.dh.A6 - 1e-3, Math.max(ok(m.dh.pl) ? m.dh.pl * 1.02 : 0, P[P.length - 1])), c = []; for (let k = 0; k <= 40; k++) { const x = x0 + (x1 - x0) * k / 40, y = m.dh.at(x); if (isFinite(y) && y > 0 && y < 1.6 * R.VL) c.push([x, y]); } v1.series.push({ pts:c, line:true, color:C_DH, dash:'2 3' }); }
      if (ok(R.out.Pl) && ok(R.VL)) { const lab = 'pLM' + (R.pl && R.pl.mode === 'extrapolée' ? ' (extrap.)' : R.pl && R.pl.mode === 'dernier palier' ? ' (dernier palier)' : ''); v1.marks.push({ x:R.out.Pl, y:R.VL, label:lab }); v3.marks.push({ x:R.out.Pl, y:1000 / R.VL, label:'pLM' }); }
      v1.bands = [{ x0:R.p1, x1:R.p2, fill:PAL.c2 }];
      v1.handles.push({ id:'i1', cont:true, x:R.p1, y:R.V1, s:0, label:'p1', val:fx(R.p1, 3), color:PAL.c2 }, { id:'i2', cont:true, x:R.p2, y:R.V2, s:0, label:'p2', val:fx(R.p2, 3), color:PAL.c2 });
      v2.handles.push({ id:'i1', cont:true, x:R.p1, s:0, label:'p1' }, { id:'i2', cont:true, x:R.p2, s:0, label:'p2' });
      v2.handles.push({ id:'pf', cont:true, x:ok(R.Pf) ? R.Pf : R.p2, s:0, label:'pf' });
    }
    v2.series.forEach(s => v1.series.push(Object.assign({}, s, { y2:true })));
    v1.title = 'Courbes pressiométriques et de fluage'; v1.y2l = 'fluage ΔV60/30 (cm³)'; v1.yl = 'volume V (cm³)';
    if (ok3) v1.handles.push({ id:'pf', cont:true, x:ok(R.Pf) ? R.Pf : R.p2, s:0, label:'pf', val:ok(R.Pf) ? fx(R.Pf, 3) : 'à placer', color:C_FL });
    v1.legend = [[PAL.c1, 'V corrigé (60 s)'], ['#9aa7b5', 'V à 30 s'], [PAL.c2, 'plage pseudo-élastique'], [C_FL, 'fluage ΔV60/30 (axe de droite)'], [C_INV, 'inverse 1/V · droites de fluage'], [C_DH, 'double hyperbole']];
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
    const rows = sortZ(raw.map(r => ({ z:r.z, VIA:ok(r.VIA) ? r.VIA : null, PO:ok(r.PO) ? r.PO : null, CR:ok(r.CR) ? r.CR : null, PI:ok(r.PI) ? r.PI : null, PR:ok(r.PR) ? r.PR : null })));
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
  if (e.ovr && r && r.out) {
    // valeurs retenues à la place du calcul (PV de laboratoire, ajustement manuel) : reportées dans les tuiles de résultats
    const so = (CATALOGUE[e.key] && CATALOGUE[e.key].sorties) || [];
    const kpis = (r.kpis || []).map(k => { const s = so.find(q => q.l === k.l && ok(e.ovr[q.k])); return s ? Object.assign({}, k, { v:fx(e.ovr[s.k], s.d), na:false, adj:true }) : k; });
    r = Object.assign({}, r, { raw:r.out, out:Object.assign({}, r.out, e.ovr), kpis, adj:true });
  }
  // IPI / CBR du PV retenu (il remplace le calcul, ou le calcul le retrouve) : I(2,5) et I(5) du PV aussi
  if (e.key === 'cbr' && r && r.out && e.pvLu && ok(e.pvLu.i25) && ok(e.pvLu.i50)) {
    const k = (e.par && e.par.type) === 'IPI' ? 'IPI' : 'CBR', o = r.raw || r.out;
    if ((e.ovr && ok(e.ovr[k])) || (ok(e.pvLu.ipi) && ok(o[k]) && Math.abs(o[k] - e.pvLu.ipi) < 1e-6)) {
      const pv = { 'I(2,5)':e.pvLu.i25, 'I(5)':e.pvLu.i50 };
      r = Object.assign({}, r, { pvI:true, kpis:(r.kpis || []).map(q => ok(pv[q.l]) ? Object.assign({}, q, { v:fx(pv[q.l], 1), na:false, adj:true }) : q) });
    }
  }
  cC.set(e, { ep:cEp, v, r }); return r;
}

const essaisOf = sdId => S.dep.essais.filter(e => e.sd === sdId);
const MWD_VIDE = { via:0.95, f:0.05, proche:0.8, pi:0.5 };    // vide franc : VIA ≥ 95 % de VIAmax et PO net, CR net ≤ 5 % de leur maximum (provisoire, à caler sur le forage d'étalonnage)
function mwdCal(e){
  const P = e.par || {}, et = (k, ph) => { const v = ((e.etal && e.etal[ph] && e.etal[ph].rows) || []).filter(r => ok(r.z) && r.z >= 0.1 && ok(r[k])).map(r => r[k]).sort((x, y) => x - y); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; },   // repli : médiane de l'enregistrement d'étalonnage importé
    g = (k, ph) => ok(P['c' + k + ph]) ? P['c' + k + ph] : et(k, ph), both = k => ok(g(k, 'd')) && ok(g(k, 'f'));
  const df = P.calMode !== 'd', use = (k, ph) => ph === 'f' && !df && ok(g(k, 'd')) ? null : g(k, ph);   // par défaut : début + fin (dérive répartie) ; « début » n'utilise que l'étalonnage de début
  const via = (df ? [g('VIA', 'd'), g('VIA', 'f')] : [ok(g('VIA', 'd')) ? g('VIA', 'd') : g('VIA', 'f')]).filter(ok);
  return { df, PO:{ d:g('PO', 'd'), f:use('PO', 'f') }, CR:{ d:g('CR', 'd'), f:use('CR', 'f') }, PI:{ d:g('PI', 'd'), f:use('PI', 'f') }, VIAmax:via.length ? Math.max(...via) : null,
    drift:{ PO:df && both('PO') ? g('PO', 'f') - g('PO', 'd') : null, CR:df && both('CR') ? g('CR', 'f') - g('CR', 'd') : null }, ok:ok(g('PO', 'd')) || ok(g('PO', 'f')) || ok(g('CR', 'd')) || ok(g('CR', 'f')) || via.length > 0 };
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
  /* ajouts de tiges (export Jean Lutz) : arrêt puis reprise de l'avance, pics parasites à ±5 cm, ni vide ni décompression n'y sont signalés */
  const tiges = (Array.isArray(e.tiges) ? e.tiges : []).filter(ok), nearTige = z => tiges.some(t => Math.abs(z - t) <= 0.05 + 1e-9);
  const med = a => { const v = a.filter(ok).slice().sort((x, y) => x - y); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
  const mV = med(rows.map(r => r.VIA)), mO = med(rows.map(r => r.POn)), mC = med(rows.map(r => r.CRn)), mP = med(rows.map(r => r.PI)), mR = med(rows.map(r => r.PR));
  const rmax = Math.max(-Infinity, ...rows.map(r => r.PR).filter(ok)), hasPR = ok(mR) && rmax - mR > 0, hasPI = ok(mP) && mP > 0;
  /* proximité à l'étalonnage à vide : 1 = mesure égale à l'étalonnage (VIA = VIAmax, PO et CR nets nuls). Plus elle approche 1, plus on approche le vide */
  rows.forEach(r => { const t = []; if (ok(r.Ir) && ok(C.VIAmax) && C.VIAmax > 0) t.push(clamp(r.VIA / C.VIAmax, 0, 1)); if (ok(r.POn) && pmax > 0) t.push(clamp(1 - r.POn / pmax, 0, 1)); if (ok(r.CRn) && cmax > 0) t.push(clamp(1 - r.CRn / cmax, 0, 1));
    r.Ip = t.length > 1 && ok(r.Ir) ? mean(t) : null;
    /* concomitance des signaux (fiche DDTM : diagraphies de forage destructif) : chute libre de la VIA ET effondrement de PO et CR ; PI en chute (perte du fluide) et PR en hausse (retenue) confirment */
    const poC = !ok(r.POn) || r.POn <= MWD_VIDE.f * pmax, crC = !ok(r.CRn) || r.CRn <= MWD_VIDE.f * cmax;
    r.piC = hasPI && ok(r.PI) ? r.PI <= MWD_VIDE.pi * mP : null;
    r.prH = hasPR && ok(r.PR) ? r.PR >= mR + 0.5 * (rmax - mR) : null;
    const libre = ok(r.Ir) && ok(C.VIAmax) && r.VIA >= MWD_VIDE.via * C.VIAmax;
    const bride = !libre && r.prH === true && ok(r.POn) && ok(r.CRn) && ok(mV) && mV > 0 && ok(r.VIA) && r.VIA >= 1.5 * mV;   // retenue active : VIA bridée, mais PO et CR s'effondrent et PR monte
    r.tige = nearTige(r.z); r.vide = (libre || bride) && poC && crC && !r.tige; r.bride = r.vide && bride;
    r.proche = !r.vide && !r.tige && ok(r.Ip) && r.Ip >= MWD_VIDE.proche; });
  const seg = (pred, min, info) => { const out = []; let a = null, last = null; rows.forEach((r, i) => { const p = pred(r); if (p && a === null) a = r.z; if (p) last = r.z; if ((!p || i === rows.length - 1) && a !== null) { if (last - a >= min) out.push([a, last, info(a, last)]); a = null; } }); return out; };
  const inZ = (a, b) => rows.filter(r => r.z >= a && r.z <= b), pc = (L, k) => { const v = L.filter(r => r[k] !== null && r[k] !== undefined); return v.length ? v.filter(r => r[k]).length / v.length >= 0.5 : null; };
  seg(r => r.vide, 0.05, (a, b) => { const L = inZ(a, b); return { pi:pc(L, 'piC'), pr:pc(L, 'prH'), bride:L.some(r => r.bride) }; }).forEach(q => vides.push(q));
  const proches = seg(r => r.vide || r.proche, 0.05, () => null);
  /* terrain décomprimé ou bourrage : VIA nettement supérieure à la médiane, avec baisse de PO ou de CR, sans effondrement complet ; une PI en baisse indique des pertes partielles, une PI en hausse un bourrage argileux */
  const decomp = [];
  if (ok(mV) && mV > 0) {
    const baisse = r => { const a = ok(r.POn) && ok(mO) && mO > 0 ? r.POn <= 0.85 * mO : null, b = ok(r.CRn) && ok(mC) && mC > 0 ? r.CRn <= 0.85 * mC : null; return a === null && b === null ? true : !!(a || b); };
    const f = r => !r.vide && !r.tige && ok(r.VIA) && r.VIA >= 1.5 * mV && (!ok(r.POn) || !ok(mO) || mO <= 0 || r.POn >= 0.4 * mO) && baisse(r);
    seg(f, 0.15, (a, b) => { const zr = inZ(a, b).filter(r => ok(r.PI)), pm = zr.length ? mean(zr.map(r => r.PI)) : null; return { bourrage:ok(pm) && hasPI && pm > 1.1 * mP, pertes:ok(pm) && hasPI && pm <= MWD_VIDE.pi * mP }; }).forEach(q => decomp.push([q[0], q[1], q[2].bourrage, q[2].pertes]));
  }
  const nv = rows.filter(r => ok(r.VIA)).length, over = nv && ok(C.VIAmax) ? rows.filter(r => ok(r.VIA) && r.VIA > 1.05 * C.VIAmax).length / nv : 0; if (over > 0.5) rows.forEach(r => { r.Ir = null; });   // VIA mesurée au-dessus de la VIA à vide : étalonnage incohérent, Ir inutilisable
  const es = rows.filter(r => ok(r.Es)).map(r => r.Es); return Object.assign(C, { over, vides, proches, decomp, tiges, hasPR, pmax, cmax, esN:es.length, esMoy:es.length ? mean(es) : null });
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
const plNet = (o, p0) => ok(o.Pls) && o.Pls > 0 ? o.Pls : ok(o.Pl) && ok(p0) ? o.Pl - p0 : null, pfNet = (o, p0) => ok(o.Pfs) && o.Pfs > 0 ? o.Pfs : ok(o.Pf) && ok(p0) ? o.Pf - p0 : null;   // Pl*, Pf* imposées (bilan déjà dépouillé) sinon Pl − p0, Pf − p0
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
  if (e.key === 'pressio') { const o = compute(e).out || {}; return rows.map(r => Object.assign({}, r, ok(o.Pls) ? { Pls:rd(o.Pls, 2) } : {}, ok(o.Pfs) ? { Pfs:rd(o.Pfs, 2) } : {})); }   // Pl*, Pf* importées transmises aux mesures
  if (e.key === 'spt') { const c = sptCoef(e), fc = c.cb * c.cs * c.cr; return rows.map(r => Object.assign({}, r, ok(c.ce) ? { ER:rd(c.ce * 60, 1) } : {}, Math.abs(fc - 1) > 1e-9 ? { fc:rd(fc, 3) } : {})); }
  if (e.key === 'cpt' && ok(parseFloat((e.par || {}).a))) return rows.map(r => Object.assign({}, r, { a:parseFloat(e.par.a) }));
  if (e.key === 'forage') {
    const all = (compute(e).rows || []).map(r => Object.assign({}, r)); mwdAnnot(e, all);
    return all.map(r => { const o = { z:r.z, VIA:r.VIA, PO:ok(r.POn) ? rd(r.POn, 2) : r.PO, CR:ok(r.CRn) ? rd(r.CRn, 2) : r.CR, PI:r.PI };
      if (ok(r.Ir)) { o.Ir = rd(r.Ir, 3); if (ok(r.Ip)) o.Ip = rd(r.Ip, 3); o.vide = r.vide ? 1 : 0; } if (ok(r.Es)) o.Es = rd(r.Es, 1); if (r.tige) o.tige = 1; return o; });   // tige : à ±5 cm d'un ajout de tige (pic parasite)
  }
  return rows;
}


const flatE = () => S.dep.essais.slice();
const profCard = () => '';
const lithoAt = (sd, z) => { const st = (sd.strata || []).find(s => z >= s.top && z < s.base) || (sd.strata || []).slice().reverse().find(s => z >= s.top); const l = st && (S.proj.layers || []).find(x => x.id === st.layerId); return l ? l.name : ''; };
const TYPECOL = { pressio:'#D8683F', forage:'#C98A1B', oedo:'#8C6D4F', granulo:'#6A9A2E', boite:'#2E9E5E', w:'#1BA3A3', cpt:'#2F80C0', atterberg:'#5B6FD0', spt:'#8A63C7', triax:'#B65AC0', pdg:'#CF4F86', scisso:'#7C8B3A', proctor:'#A0522D', cbr:'#4A7C8C' };
let GD_SD = null;
const LABK = ['w', 'granulo', 'atterberg', 'oedo', 'triax', 'boite', 'proctor', 'cbr'];
const LABREP = ['granulo', 'oedo', 'boite', 'spt'];
const LABV = LABK.concat('spt');                         // le tracé générique est remplacé par un tracé annoté
const LV = { water:'#3F8FD2', soil:'#B08A62', soilD:'#7C5B3A', sand:'#E6D3A1', silt:'#C9A97E', clay:'#98694B', gravel:'#BDB7AB', warn:'#D98A1F' };
const lt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" text-anchor="${o.a || 'start'}" style="font-size:${o.s || 12}px;font-weight:${o.w || 400};fill:${o.c || 'var(--mut)'}${o.m ? ';font-family:var(--mono)' : ''}${o.h ? ';paint-order:stroke;stroke:var(--pan);stroke-width:3px;stroke-linejoin:round' : ''}"${o.t ? ` transform="${o.t}"` : ''}>${s}</text>`;
const ll = (x1, y1, x2, y2, o = {}) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" style="stroke:${o.c || 'var(--line2)'};stroke-width:${o.w || 1}${o.d ? `;stroke-dasharray:${o.d}` : ''}"/>`;
const lr = (x, y, w, h, o = {}) => `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" rx="${o.r || 0}" style="fill:${o.f || 'none'};stroke:${o.c || 'none'};stroke-width:${o.w || 1}${o.d ? `;stroke-dasharray:${o.d}` : ''}${o.o != null ? `;opacity:${o.o}` : ''}"/>`;
const lp = (d, o = {}) => `<path d="${d}" style="fill:${o.f || 'none'};stroke:${o.c || 'none'};stroke-width:${o.w || 1.4};stroke-linejoin:round;stroke-linecap:round${o.d ? `;stroke-dasharray:${o.d}` : ''}${o.o != null ? `;opacity:${o.o}` : ''}"/>`;
const lc = (x, y, r, o = {}) => `<circle cx="${x}" cy="${y}" r="${r}" style="fill:${o.f || 'none'};stroke:${o.c || 'none'};stroke-width:${o.w || 1.4}${o.o != null ? `;opacity:${o.o}` : ''}"/>`;
const tint = (c, p) => `color-mix(in srgb, ${c} ${p}%, transparent)`;
function arrow(x1, y1, x2, y2, c = 'var(--ink)', w = 1.6){
  const a = Math.atan2(y2 - y1, x2 - x1), s = 6.5, f = v => v.toFixed(1);
  return ll(x1, y1, x2, y2, { c, w }) + lp(`M${x2} ${y2}l${f(-s * Math.cos(a - .45))} ${f(-s * Math.sin(a - .45))}M${x2} ${y2}l${f(-s * Math.cos(a + .45))} ${f(-s * Math.sin(a + .45))}`, { c, w });
}
function lvAx(o){                                                    // repère : axes, quadrillage, graduations (x éventuellement logarithmique)
  const pw = o.W - o.ml - o.mr, ph = o.H - o.mt - o.mb, lg = v => o.xlog ? Math.log10(v) : v, a0 = lg(o.x0), a1 = lg(o.x1);
  const X = v => o.ml + (lg(v) - a0) / (a1 - a0) * pw, Y = v => o.mt + (1 - (v - o.y0) / (o.y1 - o.y0)) * ph;
  let g = lr(o.ml, o.mt, pw, ph, { f:'var(--pan)', c:'var(--line2)' });
  const ty = niceTicks(o.y0, o.y1, o.ny || 5);
  ty.t.forEach(v => { if (v < o.y0 - 1e-9 || v > o.y1 + 1e-9) return; g += ll(o.ml, Y(v), o.ml + pw, Y(v), { c:'var(--line)', w:.7 }) + lt(o.ml - 6, Y(v) + 4, v.toFixed(ty.dec).replace('.', ','), { a:'end', s:11 }); });
  if (o.xlog) {
    for (let p = Math.floor(Math.log10(o.x0) + 1e-9); p <= Math.ceil(Math.log10(o.x1) - 1e-9); p++) {
      const v = Math.pow(10, p);
      if (v >= o.x0 * .9999 && v <= o.x1 * 1.0001) g += ll(X(v), o.mt, X(v), o.mt + ph, { c:'var(--line)', w:.8 }) + lt(X(v), o.mt + ph + 15, String(+v.toPrecision(2)).replace('.', ','), { a:'middle', s:11 });
      for (let m = 2; m < 10; m++) { const vm = v * m; if (vm > o.x0 && vm < o.x1) g += ll(X(vm), o.mt, X(vm), o.mt + ph, { c:'var(--line)', w:.35 }); }
    }
  } else { const tx = niceTicks(o.x0, o.x1, o.nx || 6); tx.t.forEach(v => { if (v < o.x0 - 1e-9 || v > o.x1 + 1e-9) return; g += ll(X(v), o.mt, X(v), o.mt + ph, { c:'var(--line)', w:.7 }) + lt(X(v), o.mt + ph + 15, v.toFixed(tx.dec).replace('.', ','), { a:'middle', s:11 }); }); }
  if (o.xl) g += lt(o.ml + pw / 2, o.H - 5, o.xl, { a:'middle', s:11.5, c:'var(--ink)' });
  if (o.yl) g += lt(13, o.mt + ph / 2, o.yl, { a:'middle', s:11.5, c:'var(--ink)', t:`rotate(-90 13 ${o.mt + ph / 2})` });
  return { X, Y, g, pw, ph };
}
function lvMohr(xmax, ymax, ox, oy, maxW, maxH, xl, yl){            // repère orthonormé (indispensable pour des cercles de Mohr et un angle de frottement lisibles)
  const sc = Math.min(maxW / xmax, maxH / ymax), pw = xmax * sc, ph = ymax * sc, X = v => ox + v * sc, Y = v => oy - v * sc;
  let g = lr(ox, oy - ph, pw, ph, { f:'var(--pan)', c:'var(--line2)' });
  const tx = niceTicks(0, xmax, 5), ty = niceTicks(0, ymax, 3);
  tx.t.forEach(v => { if (v > xmax + 1e-9) return; g += ll(X(v), oy - ph, X(v), oy, { c:'var(--line)', w:.7 }) + lt(X(v), oy + 14, v.toFixed(tx.dec).replace('.', ','), { a:'middle', s:11 }); });
  ty.t.forEach(v => { if (v > ymax + 1e-9) return; g += ll(ox, Y(v), ox + pw, Y(v), { c:'var(--line)', w:.7 }) + lt(ox - 6, Y(v) + 4, v.toFixed(ty.dec).replace('.', ','), { a:'end', s:11 }); });
  g += lt(ox + pw / 2, oy + 31, xl, { a:'middle', s:11.5, c:'var(--ink)' }) + lt(ox - 42, oy - ph / 2, yl, { a:'middle', s:11.5, c:'var(--ink)', t:`rotate(-90 ${ox - 42} ${oy - ph / 2})` });
  return { sc, pw, ph, X, Y, g, ox, oy };
}
function lvEnv(M, c, phi, xmax, ymax, col){                          // droite de Mohr-Coulomb, c' et φ' en légende dans le coin libre
  const t = Math.tan(phi * Math.PI / 180), xe = t > 1e-6 ? Math.min(xmax, (ymax - c) / t) : xmax, ye = c + xe * t, X0 = M.X(0), Y0 = M.Y(c), rad = Math.min(34, M.pw * .12), pr = phi * Math.PI / 180;
  let g = ll(X0, Y0, M.X(xe), M.Y(ye), { c:col, w:2.2 }) + ll(X0, Y0, X0 + rad + 20, Y0, { c:'var(--mut)', w:1, d:'3 3' });
  if (phi > 1) g += lp(`M${(X0 + rad).toFixed(1)} ${Y0.toFixed(1)}A${rad} ${rad} 0 0 0 ${(X0 + rad * Math.cos(pr)).toFixed(1)} ${(Y0 - rad * Math.sin(pr)).toFixed(1)}`, { c:col, w:1.6 });
  g += lc(X0, Y0, 4.5, { f:col, c:'var(--pan)', w:1.5 });
  const lx = M.ox + 10, ly = M.oy - M.ph + 18;
  g += lr(lx - 6, ly - 14, 112, 40, { r:6, f:'var(--pan)', c:col, w:1, o:.95 }) + lt(lx, ly, `c' = ${fx(c, 1)} kPa`, { s:12.5, w:700, c:col }) + lt(lx, ly + 18, `φ' = ${fx(phi, 1)}°`, { s:12.5, w:700, c:col });
  return g;
}

/* --- carte « Prélèvement » : où se situe l'échantillon dans la coupe du sondage --- */
function lvSample(e, sd, C){
  const st = (sd.strata || []).slice().sort((a, b) => a.top - b.top), lays = S.proj.layers || [], Ly = id => lays.find(x => x.id === id) || {};
  const others = essaisOf(sd.id).filter(x => LABK.includes(x.key) && x.id !== e.id);
  const zmax = Math.max(e.z + 1.2, st.length ? st[st.length - 1].base : 0, ...others.map(x => x.z + .6), 3);
  const H = 190, T = 12, Y = z => T + z / zmax * H, cx = 46, cw = 34, col = TYPECOL[e.key] || '#888';
  let g = '';
  const tk = niceTicks(0, zmax, 5);
  tk.t.forEach(v => { g += ll(cx - 5, Y(v), cx, Y(v), { c:'var(--mut)' }) + lt(cx - 8, Y(v) + 4, v.toFixed(tk.dec).replace('.', ','), { a:'end', s:10.5 }); });
  if (st.length) st.forEach(s => { const y1 = Y(Math.max(0, s.top)), y2 = Y(Math.min(zmax, s.base)); g += `<g><title>${esc(Ly(s.layerId).name || 'Couche')} · ${fx(s.top, 2)} → ${fx(s.base, 2)} m</title>${lr(cx, y1, cw, y2 - y1, { f:Ly(s.layerId).color || '#ddd', c:'var(--ink)', w:.7 })}</g>`; });
  else g += lr(cx, Y(0), cw, H, { c:'var(--line2)', d:'3 3' });
  g += ll(cx - 8, Y(0), cx + cw + 8, Y(0), { c:'var(--ink)', w:1.8 });
  if (ok(sd.nappe) && sd.nappe < zmax) g += ll(cx - 10, Y(sd.nappe), cx + cw + 10, Y(sd.nappe), { c:LV.water, w:1.4, d:'4 3' }) + (Math.abs(Y(sd.nappe) - Y(e.z)) > 22 ? lt(cx + cw + 12, Y(sd.nappe) + 4, 'nappe', { s:10.5, c:LV.water }) : '');
  others.forEach(x => { g += lr(cx + cw + 5, Y(x.z) - 2.5, 5, 5, { f:TYPECOL[x.key] || '#999', o:.55, r:1 }); });
  const hh = Math.max(10, .5 / zmax * H), yz = Y(e.z);
  g += lr(cx - 4, yz - hh / 2, cw + 8, hh, { f:col, c:'var(--ink)', w:1.5, r:2 }) + ll(cx + cw + 4, yz, cx + cw + 24, yz, { c:'var(--ink)', w:1.2 });
  g += lt(cx + cw + 28, yz + 1, fx(e.z, 2) + ' m', { s:13, w:700, c:'var(--ink)', m:1 }) + lt(cx + cw + 28, yz + 15, esc(C.short), { s:11, w:600, c:col });
  const nap = ok(sd.nappe) ? fx(sd.nappe, 2) + ' m' : null, lit = lithoAt(sd, e.z), ngf = ok(sd.zt) ? fx(sd.zt - e.z, 2) + ' m NGF' : '';
  const dl = [['Sondage', esc(sd.name)], ['Couche', esc(lit || '—')], ngf ? ['Cote', ngf] : null, nap ? ['Nappe', nap] : null, ['Norme', esc(C.norme || '—')]].filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  return `<div class="lv-card lv-ctx"><div class="lv-h"><b>${LABK.includes(e.key) ? 'Prélèvement' : 'Position de l’essai'}</b></div><svg viewBox="0 0 172 ${H + T + 8}" role="img" aria-label="Échantillon à ${fx(e.z, 2)} m dans le sondage ${esc(sd.name)}">${g}</svg><dl class="lv-dl">${dl}</dl></div>`;
}

/* --- Teneur en eau, masses volumiques : pesées, étuve, diagramme de phases --- */
function lvW(e, R){
  const P = e.par, w = R.out.w, rho = R.out.rho, rhod = R.out.rhod, rs = ok(P.rhos) ? P.rhos : null, tare = ok(P.tare) ? P.tare : 0;
  let e0 = null, Sr = null;
  if (ok(rhod) && ok(rs) && rhod > 0) { e0 = rs / rhod - 1; if (e0 > 0 && ok(w)) Sr = w / 100 * rs / e0; }
  const mw = ok(P.mhT) && ok(P.msT) ? P.mhT - P.msT : null, ms = ok(P.msT) ? P.msT - tare : null;
  let g = '', b = 128;
  const drop = (x, y) => lp(`M${x} ${y}c3 4 5 7 5 10a5 5 0 0 1 -10 0c0 -3 2 -6 5 -10z`, { f:LV.water, o:.9 });
  const dish = (cx, wet) => lp(`M${cx - 30} ${b - 32}h60l-8 28h-44z`, { f:'var(--pan)', c:'var(--ink)', w:1.5 }) + lp(`M${cx - 25} ${b - 32}q25 ${wet ? -22 : -16} 50 0z`, { f:wet ? LV.soilD : LV.soil }) + (wet ? drop(cx - 14, b - 66) + drop(cx + 3, b - 76) + drop(cx + 15, b - 64) : '');
  const ox = 168;
  g += dish(52, true) + dish(284, false);
  g += lr(ox - 36, b - 66, 72, 62, { r:7, f:'var(--pan)', c:'var(--ink)', w:1.5 }) + lr(ox - 26, b - 56, 52, 34, { r:3, c:'var(--line2)' });
  g += lp(`M${ox - 14} ${b - 38}q4 -5 0 -10M${ox} ${b - 38}q4 -5 0 -10M${ox + 14} ${b - 38}q4 -5 0 -10`, { c:'#D8683F', w:1.6 }) + lr(ox - 9, b - 17, 18, 5, { r:2, f:'var(--line2)' });
  g += arrow(92, b - 24, 128, b - 24) + arrow(208, b - 24, 244, b - 24);
  g += lt(226, b - 32, ok(mw) ? '− ' + fx(mw, 1) + ' g' : 'eau', { a:'middle', s:11, w:700, c:LV.water });
  const T = ok(P.T) ? fx(P.T, 0) : '105';
  g += lt(52, b + 20, 'Humide', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(52, b + 36, ok(P.mhT) ? fx(P.mhT, 1) + ' g' : '—', { a:'middle', s:12, m:1, c:'var(--ink)' }) + lt(52, b + 50, 'masse + tare', { a:'middle', s:10.5 });
  g += lt(168, b + 20, 'Étuve ' + T + ' °C', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(168, b + 36, "jusqu'à masse constante", { a:'middle', s:10.5 });
  g += lt(284, b + 20, 'Sec', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(284, b + 36, ok(P.msT) ? fx(P.msT, 1) + ' g' : '—', { a:'middle', s:12, m:1, c:'var(--ink)' }) + lt(284, b + 50, 'masse + tare', { a:'middle', s:10.5 });
  g += lr(10, 196, 322, 40, { r:8, f:tint(TYPECOL.w, 10) }) + lt(20, 213, "w = masse d'eau / masse de grains secs", { s:12, w:700, c:'var(--ink)' });
  g += lt(20, 229, ok(w) ? `= ${fx(mw, 1)} g / ${fx(ms, 1)} g = ${fx(w, 1)} %` : '= (m humide − m sèche) / (m sèche − tare)', { s:12, m:1, c:'var(--ink)' });
  /* diagramme de phases */
  const hasV = ok(e0) && e0 > 0 && ok(Sr), hasM = ok(w), T0 = 44, HH = 150, vx = 392, mx = 512, cw = 60, dsh = hasV && hasM ? '' : '4 3';
  const sat = hasV ? Math.min(1, Sr) : .6, vs = hasV ? 1 / (1 + e0) : .56, vw = hasV ? sat * e0 / (1 + e0) : .26, va = Math.max(0, 1 - vs - vw), msh = hasM ? 1 / (1 + w / 100) : .78, mwh = 1 - msh;
  const yA = T0, hA = va * HH, yW = yA + hA, hW = vw * HH, yS = yW + hW, hS = vs * HH, mWh = mwh * HH, mSh = msh * HH;
  const seg = (x, y, h, f, lab, tc) => lr(x, y, cw, h, { f:tint(f, 85), c:'var(--ink)', w:1.2, d:dsh }) + (h > 17 ? lt(x + cw / 2, y + h / 2 + 4, lab, { a:'middle', s:11, w:600, c:tc }) : '');
  g += lt(vx + cw / 2, T0 - 12, 'Volumes', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(mx + cw / 2, T0 - 12, 'Masses', { a:'middle', s:12, w:700, c:'var(--ink)' });
  g += seg(vx, yA, hA, '#DDE6EE', 'Air', 'var(--ink)') + seg(vx, yW, hW, LV.water, 'Eau', '#fff') + seg(vx, yS, hS, LV.soil, 'Grains', '#fff');
  g += seg(mx, T0, mWh, LV.water, 'Eau', '#fff') + seg(mx, T0 + mWh, mSh, LV.soil, 'Grains', '#fff');
  g += ll(vx + cw, yW, mx, T0, { c:'var(--mut)', w:.8, d:'3 3' }) + ll(vx + cw, yS, mx, T0 + mWh, { c:'var(--mut)', w:.8, d:'3 3' });
  [['Va', yA, hA], ['Vw', yW, hW], ['Vs', yS, hS]].forEach(([k, y, h]) => { if (h > 9) g += lt(vx - 7, y + h / 2 + 4, k, { a:'end', s:11.5, w:600, c:'var(--ink)' }); });
  [['mw', T0, mWh], ['ms', T0 + mWh, mSh]].forEach(([k, y, h]) => { if (h > 9) g += lt(mx + cw + 7, y + h / 2 + 4, k, { s:11.5, w:600, c:'var(--ink)' }); });
  if (!(hasV && hasM)) g += lt(vx + (mx + cw - vx) / 2, T0 + HH + 20, 'Schéma indicatif : renseigner V, ρs et les masses', { a:'middle', s:10.5 });
  const rows = [['w', hasM ? fx(w, 1) + ' %' : null], ['ρ', ok(rho) ? fx(rho, 2) + ' Mg/m³' : null], ['ρd', ok(rhod) ? fx(rhod, 2) + ' Mg/m³' : null], ['ρs', rs != null ? fx(rs, 2) + ' Mg/m³' : null], ['e', ok(e0) ? fx(e0, 2) : null], ['n', ok(e0) ? fx(e0 / (1 + e0) * 100, 0) + ' %' : null], ['Sr', ok(Sr) ? fx(Sr * 100, 0) + ' %' : null]].filter(r => r[1] != null);
  rows.forEach((r, i) => { const y = T0 + 12 + i * 24; g += ll(620, y + 7, 752, y + 7, { c:'var(--line)', w:.7 }) + lt(620, y + 1, r[0], { s:12, w:700, c:'var(--ink)' }) + lt(752, y + 1, r[1], { a:'end', s:12, m:1, c:'var(--ink)' }); });
  if (!rows.length) g += lt(620, T0 + 20, 'Aucune valeur à afficher', { s:11 });
  return { title:'Pesées, étuve et diagramme de phases', sub:'la teneur en eau relie la masse d’eau à celle des grains', H:250, g, aria:`Teneur en eau ${fx(w, 1)} %, masse volumique ${fx(rho, 2)} Mg/m³` };
}

/* --- Granulométrie : tamisage, sédimentométrie, composition --- */
function lvGranuloData(R){
  const rows = R.rows || [], has = rows.length >= 3, X = rows.map(r => Math.log10(r.d)), Y = rows.map(r => r.pas);
  const pAt = d => { if (!has) return null; const lx = Math.log10(d), v = interpX(X, Y, lx); if (ok(v)) return v; return lx > X[X.length - 1] ? Y[Y.length - 1] : null; };
  const dAt = p => { for (let i = 0; i + 1 < rows.length; i++) if (Y[i + 1] > Y[i] && p >= Y[i] && p <= Y[i + 1]) return Math.pow(10, X[i] + (p - Y[i]) / (Y[i + 1] - Y[i]) * (X[i + 1] - X[i])); return null; };
  return { rows, has, X, Y, pAt, dAt };
}

/* --- Classification GTR 2024 (guide des terrassements, fascicule 2, annexe 1) : classe de nature + état hydrique par Ic --- */
const GTR_NOM = { F1:'Limons peu plastiques, loess, silts alluvionnaires, sables fins peu pollués', F2:'Sables fins argileux, limons, argiles et marnes peu plastiques', F3:'Argiles et argiles marneuses, limons très plastiques', F4:'Argiles et argiles marneuses très plastiques', 'F4+':'Argiles très plastiques (IP > 55)',
  I1:'Sables et graves très silteux', I2:'Sables et graves argileux à très argileux',
  S1:'Sables propres, silteux, granulométrie étalée', S2:'Sables propres, mal gradués', S3:'Sables limoneux ou argileux, granulométrie étalée', S4:'Sables limoneux ou argileux, mal gradués',
  G1:'Graves contenant peu de fines, granulométrie étalée', G2:'Graves homométriques contenant peu de fines', G3:'Graves silteuses ou argileuses, granulométrie étalée', G4:'Graves silteuses ou argileuses, mal graduées',
  F:'Sol fin (plus de 35 % < 63 µm) : sous-classe F1 à F4 à préciser', I:'Sol intermédiaire (15 à 35 % de fines) : I1 ou I2', 'S · G':'Sol sableux ou graveleux (15 % de fines au plus) : sous-classe à préciser', VC:'Sol à gros éléments (Dmax > 63 mm)' };
const GTR_IC = { F2:[.95, 1.05, 1.15, 1.3], F3:[.85, 1, 1.1, 1.25], F4:[.8, 1, 1.1, 1.2], I2:[.85, 1, 1.15, 1.25] };
const gtrEtat = (k, ic) => { const t = GTR_IC[k]; if (!t || !ok(ic)) return null; return ic <= t[0] ? 'th' : ic <= t[1] ? 'h' : ic <= t[2] ? 'm' : ic <= t[3] ? 's' : 'ts'; };
function gtrClass(p63, p2m, dmax, ip, vbs, cu){
  const hasIp = ok(ip), hasV = ok(vbs);
  if (!ok(p63)) return { miss:['courbe granulométrique'] };
  if (ok(dmax) && dmax > 63) return { cls:'VC', other:'Dmax > 63 mm : classe VC, à rattacher à la classe de la fraction 0/63 mm' };
  if (p63 > 35) {
    if (hasIp && ip > 12) return { cls:ip <= 22 ? 'F2' : ip <= 40 ? 'F3' : ip <= 55 ? 'F4' : 'F4+', by:'IP' };
    if (hasV) return { cls:vbs <= 2.5 ? 'F1' : vbs <= 6 ? 'F2' : vbs <= 8 ? 'F3' : 'F4', by:'VBS' };
    if (hasIp) return { cls:'F1', by:'IP' };
    return { cls:'F', miss:['VBS ou IP (Atterberg à ±1,5 m)'] };
  }
  if (p63 > 15) {
    if (hasV) return { cls:vbs <= 1.5 ? 'I1' : 'I2', by:'VBS' };
    if (hasIp) return { cls:ip <= 12 ? 'I1' : 'I2', by:'IP' };
    return { cls:'I', miss:['VBS ou IP (Atterberg à ±1,5 m)'] };
  }
  if (!ok(p2m)) return { cls:'S · G', miss:['passant à 2 mm'] };
  if (!ok(cu)) return { cls:'S · G', miss:['Cu (la courbe doit atteindre 10 %)'] };
  const sand = (p2m - p63) >= (100 - p2m);
  return { cls:(sand ? 'S' : 'G') + (cu >= 6 ? (p63 <= 5 ? 1 : 3) : (p63 <= 5 ? 2 : 4)) };
}
function gtrUse(K, p63, vbs){
  const c = K.cls, ins = ok(vbs) && ((p63 <= 5 && vbs < 0.2) || (p63 <= 10 && vbs < 0.1));
  if (c === 'F1' || c === 'F2') return { cdf:['cond', 'traitement obligatoire (liant hydraulique ± chaux)'], rem:['cond', 'selon l’état hydrique (th : inutilisable en l’état)'] };
  if (c === 'F3') return { cdf:['cond', 'traitement : chaux + liant, ou chaux seule (étude)'], rem:['cond', 'selon l’état hydrique (th : inutilisable en l’état)'] };
  if (c === 'F4') return { cdf:['no', 'sols normalement inutilisables'], rem:['cond', 'remblai de faible hauteur, traitement et étude spécifique'] };
  if (c === 'F4+') return { cdf:['no', 'sols normalement inutilisables'], rem:['no', 'non envisageable en l’état hors étude spécifique'] };
  if (c === 'I1' || c === 'I2') return { cdf:['cond', 'traitement obligatoire (liant ± chaux)'], rem:['cond', 'selon l’état hydrique'] };
  if (/^S/.test(c)) return ins ? { cdf:['cond', 'insensible à l’eau, mais peu traficable : en l’état ou traité'], rem:['ok', 'insensible à l’eau'] } : { cdf:['cond', 'sensible à l’eau : traitement au liant hydraulique'], rem:['cond', 'selon l’état hydrique'] };
  if (/^G/.test(c)) return ins ? { cdf:['ok', 'insensible à l’eau : en l’état (LA, MDE, gel, Dmax à vérifier)'], rem:['ok', 'insensible à l’eau'] } : { cdf:['cond', 'sensible à l’eau : traitement ou élimination des fines'], rem:['cond', 'selon l’état hydrique'] };
  return null;
}
function gtrMeteo(K, p63, vbs){
  const c = K.cls, ins = ok(vbs) && ((p63 <= 5 && vbs < 0.2) || (p63 <= 10 && vbs < 0.1)), N = { v:'no', t:'NON', c:'' }, NA = { v:'na', t:'non précisé', c:'' };
  const Z = (v, t, c) => ({ v, t, c });
  if (c === 'F1' || c === 'F2') return { cells:[N, N, Z('cond', 'traitement liant ± chaux', '0122')], note:'' };
  if (c === 'F3') return { cells:[N, Z('cond', 'chaux + liant, ou chaux seule', '0132 / 0142'), Z('cond', 'chaux + liant, ou chaux seule', '0132 / 0142')], note:'F3 : évaporation importante = NON ; sol sec déconseillé (humidification difficile).' };
  if (c === 'F4' || c === 'F4+') return { cells:[N, N, N], note:'Sols normalement inutilisables en couche de forme.' };
  if (c === 'I1') return { cells:[N, N, Z('cond', 'traitement liant ± chaux', '0121')], note:'' };
  if (c === 'I2') return { cells:[N, N, Z('cond', 'traitement chaux + liant', '0131')], note:'' };
  if (/^S/.test(c)) return ins ? { cells:[NA, Z('ok', 'en l’état', '0000'), Z('cond', 'liant ou en l’état', '0152 / 0000')], note:'Insensible à l’eau si grains résistants (LA, MDE) ; sinon traitement obligatoire (0152).' } : { cells:[N, N, Z('cond', 'traitement liant hydraulique', '0112')], note:'' };
  if (/^G/.test(c)) return ins ? { cells:[Z('ok', 'en l’état', '0000'), Z('ok', 'en l’état', '0000'), Z('ok', 'en l’état ou liant', '0000 / 0111')], note:'Si grains résistants (LA, MDE) ; vérifier gel et Dmax (fascicule 1).' } : { cells:[NA, N, Z('cond', 'liant, ou élimination des fines', '0111')], note:'' };
  return null;
}
function gtrPlat(K, et, ins, nappeOk){
  const c = K.cls, T = {
    PST1:['PST1', 'AR1 · 20 MPa', '75 cm', '100 cm'],
    PST2:['PST2', 'AR1 · 20 MPa', '50 cm', '75 cm'],
    'PST3a':['PST3 (arase AR1)', 'AR1 · 20 MPa', '40 cm', '65 cm'],
    'PST3b':['PST3 (arase AR2)', 'AR2 · 50 MPa', '30 cm', '40 cm'],
    PST4:['PST4', 'AR2 · 50 MPa', 'réglage 10-15 cm*', '40 cm'],
    PST5:['PST5', 'AR2 · 50 MPa', 'réglage 10-15 cm*', '40 cm'],
    PST6:['PST6', 'AR2 · 50 MPa', 'réglage 10-15 cm*', '40 cm'] };
  let keys = [], why = '';
  if (/^S/.test(c) && ins) { keys = ['PST5']; why = 'sable insensible à l’eau (VBS faible) : PST5'; }
  else if (/^G/.test(c) && ins) { keys = ['PST6']; why = 'grave insensible à l’eau (VBS faible) : PST6'; }
  else if (c === 'F4+' || !c) return null;
  else if (et === 'th') { return { why:'état très humide (th) : PST0, pas de couche de forme sans reclassement (drainage, purge, substitution, traitement)', keys:[] }; }
  else if (et === 'h') { keys = ['PST1']; why = 'état humide (h) : PST1, ou traitement en place pour passer en PST3-4'; }
  else if (et === 'm' || et === 's') { keys = ['PST2', 'PST3a', 'PST3b']; why = 'état moyen ou sec : PST2, ou PST3 sans risque de remontée de nappe (drainage)'; }
  else { keys = ['PST1', 'PST2', 'PST3a']; why = 'état hydrique à préciser (Atterberg + w) : PST1 si humide, PST2-3 si moyen ou sec'; }
  return { why, keys, rows:keys.map(k => T[k]) };
}
function gtrBlock(e, R, sd, G, y0){
  const col = TYPECOL.granulo, p63 = ok(G.pAt(.063)) ? G.pAt(.063) : R.out.p80, p2m = G.pAt(2);
  const PV = e.pvLu || {};   // valeurs imprimées dans le PV : prioritaires, le calcul sur la courbe ne sert que pour ce qui n'y figure pas
  let dmax = null; for (const r of G.rows) { if (r.pas >= 95) { dmax = r.d; break; } }
  const D10 = ok(PV.d10) ? PV.d10 : G.dAt(10), D60 = ok(PV.d60) ? PV.d60 : G.dAt(60), cu = ok(PV.cu) ? PV.cu : ok(D10) && ok(D60) && D10 > 0 ? D60 / D10 : null;
  let at = null, wn = null; essaisOf(e.sd).forEach(x => { const dz = Math.abs(x.z - e.z); if (dz > 1.5) return; const o = compute(x).out;
    if (x.key === 'atterberg' && ok(o.IP) && (!at || dz < at.dz)) at = { ip:o.IP, wL:o.wL, dz, z:x.z };
    if (x.key === 'w' && ok(o.w) && (!wn || dz < wn.dz)) wn = { w:o.w, dz, z:x.z }; });
  if (ok(e.par.dmax) && e.par.dmax > (dmax || 0)) dmax = e.par.dmax; // Dmax mesuré, repris du PV
  if (!at && ok(PV.ip)) at = { ip:PV.ip, wL:null, dz:0, z:e.z };   // IP de la fiche d'identification du PV, faute d'Atterberg voisin
  const vbs = ok(e.par.vbs) ? e.par.vbs : null; let K = gtrClass(p63, p2m, dmax, at ? at.ip : null, vbs, cu);
  let ic = at && wn && at.ip > 0 && ok(at.wL) ? (at.wL - wn.w) / at.ip : null; if (!ok(ic) && ok(PV.ic)) ic = PV.ic; let et = gtrEtat(K.cls, ic);
  // classe inscrite sur le PV du laboratoire (« G1 », « F2 th », « VC2G1 ins ») : lue d'abord, le calcul n'est qu'un repli
  const pv = typeof e.par.clsPv === 'string' ? /^(VC[12]|F4\+|[FISG]\d)(\S*)(?:\s+(th|h|m|s|ts|ins))?$/.exec(e.par.clsPv.trim()) : null;
  if (pv) { const vc = pv[1].indexOf('VC') === 0; K = vc ? { cls:'VC', sub:pv[1] + pv[2], other:'Dmax > 63 mm : classe ' + pv[1] + (pv[2] ? ' (fraction 0/63 mm : ' + pv[2] + ')' : '') + ' lue sur le PV' } : { cls:pv[1] }; et = pv[3] && pv[3] !== 'ins' ? pv[3] : (vc ? null : et); }
  const KB = K.cls === 'VC' ? { cls:(/[FISG]\d/.exec(K.sub || '') || [null])[0] } : K; // classe VC : règles de la fraction 0/63 mm
  const U = KB.cls && gtrUse(KB, p63, vbs);
  const st = sd && (sd.strata || []).find(s => e.z >= s.top && e.z < s.base), lay = st && (S.proj.layers || []).find(l => l.id === st.layerId);
  let g = ll(40, y0 - 14, 984, y0 - 14, { c:'var(--line)', w:1 }) + lt(40, y0 + 6, 'Classification GTR 2024 (fascicule 2, annexe 1)', { s:12.5, w:700, c:'var(--ink)' }) + lt(984, y0 + 6, 'classe de nature', { a:'end', s:10.5 });
  g += lr(40, y0 + 20, 90, 70, { r:10, f:tint(col, 14), c:col, w:1.4 }) + lt(85, y0 + 62, K.sub || K.cls || '?', { a:'middle', s:(K.sub || K.cls || '').length > 3 ? 17 : 32, w:700, c:'var(--ink)' });
  const inp = [`< 63 µm ${ok(p63) ? fx(p63, 0) + ' %' : '—'}`, `< 2 mm ${ok(p2m) ? fx(p2m, 0) + ' %' : '—'}`, `Dmax ${ok(dmax) ? fx(dmax, dmax < 10 ? 1 : 0) + ' mm' : '—'}${ok(e.par.dmax) ? ' (PV)' : ''}`, `Cu ${ok(cu) ? fx(cu, 1) : '—'}${ok(PV.cu) ? ' (PV)' : ''}`, `IP ${at ? fx(at.ip, 1) + ' (à ' + fx(at.z, 2) + ' m)' : '—'}`, `VBS ${ok(vbs) ? fx(vbs, 2) : '—'}`];
  g += lt(150, y0 + 34, esc(GTR_NOM[K.cls] || (K.other || 'Classe à préciser')), { s:12, w:700, c:'var(--ink)' }) + lt(150, y0 + 51, inp.join('  ·  '), { s:10.5 });
  if (K.miss) g += lt(150, y0 + 76, `À renseigner : ${K.miss.join(', ')}${/VBS/.test(K.miss[0]) ? ' (champ « VBS » dans les paramètres de l’essai)' : ''}`, { s:11.5, w:700, c:LV.warn });
  else if (U) {
    g += lt(150, y0 + 68, et ? `État hydrique indicatif : ${et} (Ic = ${fx(ic, 2)}, w mesurée à ${fx(wn.z, 2)} m)` : GTR_IC[KB.cls] ? 'État hydrique : ajouter un Atterberg et une teneur en eau proches (±1,5 m), ou IPI / w sur wOPN' : 'État hydrique : IPI ou w sur wOPN requis (Ic non défini pour cette classe)', { s:10.5, w:et ? 700 : 400, c:et ? 'var(--ink)' : 'var(--mut)' });
    const lv = { ok:['Possible', 'var(--ok)'], cond:['Sous conditions', 'var(--rv)'], no:['Déconseillé', 'var(--warn)'] };
    [['Remblai', U.rem, y0 + 89]].forEach(([n, v, y]) => { const L = lv[v[0]]; g += lt(150, y, n, { s:11.5, w:700, c:'var(--ink)' }) + lr(255, y - 12, 96, 16, { r:8, f:tint(L[1], 16), c:L[1], w:1 }) + lt(303, y, L[0], { a:'middle', s:10.5, w:700, c:'var(--ink)' }) + lt(361, y, esc(v[1]), { s:10.5 }); });
    const M = gtrMeteo(KB, p63, vbs);
    if (M) {
      g += lt(40, y0 + 128, 'Couche de forme selon la météo (annexe 3)', { s:12, w:700, c:'var(--ink)' }) + lt(984, y0 + 128, 'code GWTS', { a:'end', s:10 });
      [['Pluie forte', '++'], ['Pluie faible', '+'], ['Pas de pluie', '= ou −']].forEach((h, i) => { const x = 40 + i * 320, c = M.cells[i], L = c.v === 'ok' ? 'var(--ok)' : c.v === 'cond' ? 'var(--rv)' : c.v === 'no' ? 'var(--warn)' : 'var(--mut)';
        g += lr(x, y0 + 138, 304, 62, { r:9, f:tint(L, 10), c:L, w:1.2 }) + lt(x + 12, y0 + 156, `${h[0]}  (${h[1]})`, { s:10.5, w:600 }) + lt(x + 12, y0 + 175, esc(c.t), { s:c.v === 'no' ? 13 : 11.5, w:700, c:'var(--ink)' }) + (c.c ? lt(x + 12, y0 + 192, `code ${c.c}`, { s:10, m:1 }) : ''); });
      if (M.note) g += lt(40, y0 + 216, esc(M.note), { s:10.5 });
    }
  }
  const th = st ? st.base - st.top : null;
  g += lt(40, y0 + 238, st ? `Couche de sol de l’essai : ${esc(lay ? lay.name : 'couche')} de ${fx(st.top, 2)} à ${fx(st.base, 2)} m, soit ${fx(th, 2)} m d’épaisseur` : 'Couches de sol du sondage non renseignées : épaisseur inconnue', { s:11, w:600, c:'var(--ink)' });
  const insS = ok(vbs) && ((p63 <= 5 && vbs < 0.2) || (p63 <= 10 && vbs < 0.1)), PL = U ? gtrPlat(KB, et, insS) : null, YP = y0 + 266;
  g += ll(40, YP - 14, 984, YP - 14, { c:'var(--line)', w:1 }) + lt(40, YP + 4, 'Plate-forme : PST, arase et épaisseur (fascicule 1, § 4.3)', { s:12.5, w:700, c:'var(--ink)' }) + lt(984, YP + 4, 'couche de forme non traitée, règles sécuritaires', { a:'end', s:10.5 });
  if (PL) {
    g += lt(40, YP + 22, esc(PL.why), { s:11, w:600, c:'var(--ink)' });
    if (PL.rows && PL.rows.length) {
      [['Cas de PST', 40], ['Classe d’arase (portance long terme)', 260], ['PF2', 620], ['PF2qs', 800]].forEach(h => { g += lt(h[1], YP + 44, h[0], { s:10, w:600 }); });
      PL.rows.forEach((r, i) => { const y = YP + 63 + i * 19; g += lr(40, y - 13, 944, 18, { r:5, f:i % 2 ? 'none' : tint(col, 8) }) + lt(46, y, r[0], { s:11, w:700, c:'var(--ink)' }) + lt(260, y, r[1], { s:11, c:'var(--ink)' }) + lt(620, y, r[2], { s:11, w:600, c:'var(--ink)' }) + lt(800, y, r[3], { s:11, w:600, c:'var(--ink)' }); });
    }
    const YT = YP + 63 + (PL.rows ? PL.rows.length : 0) * 19 + 8;
    g += lt(40, YT, 'Traité (chaux, liants) : au moins PST3, arase ≥ 35 MPa à court terme. F3 à la chaux seule : 50 cm (PF2) · 60 cm (PF2qs) · 70 cm (PF3) sur AR1 ;', { s:10.5 })
      + lt(40, YT + 15, 'liants hydrauliques : 25 à 55 cm selon la classe mécanique du mélange (tableaux 22 et 23). PF3 non traité : étude d’optimisation.', { s:10.5 });
    g += lt(40, YT + 36, '* si le sol de la PST a les caractéristiques d’un matériau de couche de forme (étude). Trafic de chantier élevé : majorer de 10 à 20 cm.', { s:10 });
    g += lt(40, YT + 50, 'Géotextile de séparation : −10 cm en PST1. PST, arase et PF déduits de la nature et de l’état hydrique seuls :', { s:10 });
    g += lt(40, YT + 64, 'contexte, drainage et nappe à confirmer ; sous-classes à valider par étude.', { s:10 });
  }
  return g;
}
function lvGranulo(e, R, sd){
  const G = lvGranuloData(R), p2 = G.pAt(.002), p63 = G.pAt(.063), pg = G.pAt(2), p80 = R.out.p80;
  let g = '';
  const sv = (y, label) => lr(40, y, 130, 20, { r:4, f:'var(--pan)', c:'var(--ink)', w:1.4 }) + lp(`M48 ${y + 10}h114`, { c:'var(--mut)', w:1, d:'1.5 2.5' }) + lt(180, y + 14, label, { s:11, m:1, c:'var(--ink)' });
  const dots = (xs, y, r, f) => xs.map(x => lc(x, y, r, { f, o:.9 })).join('');
  g += dots([58, 82, 110, 138, 154], 34, 5, LV.gravel) + sv(46, '2 mm') + dots([54, 70, 92, 114, 134, 150, 162], 66, 3, LV.sand);
  g += sv(76, '0,5 mm') + dots([52, 64, 78, 92, 106, 120, 134, 148, 160], 96, 2, LV.silt) + sv(106, '80 µm');
  g += lp('M40 136h130l-14 26h-102z', { f:'var(--pan)', c:'var(--ink)', w:1.4 }) + dots([62, 74, 84, 96, 106, 118, 128, 138, 148], 154, 1.3, LV.clay) + dots([70, 90, 112, 134], 147, 1.1, LV.clay);
  g += lt(105, 184, 'Tamisage', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(105, 199, 'grains > 80 µm', { a:'middle', s:10.5 });
  g += lr(262, 40, 40, 120, { r:6, f:tint(LV.water, 14), c:'var(--ink)', w:1.4 }) + lr(278, 54, 8, 66, { r:3, f:'var(--pan)', c:'var(--ink)', w:1.2 }) + lc(282, 126, 6, { f:'var(--pan)', c:'var(--ink)', w:1.2 });
  [[270, 70], [296, 84], [272, 104], [292, 118], [268, 136], [280, 148], [296, 150], [272, 152], [288, 140], [298, 128], [268, 120]].forEach(([x, y], i) => { g += lc(x, y, i % 3 ? 1.2 : 1.8, { f:LV.clay, o:.85 }); });
  g += lt(282, 184, 'Sédimentométrie', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(282, 199, 'grains < 80 µm', { a:'middle', s:10.5 });
  /* composition */
  const seg = [];
  if (ok(pg)) seg.push({ n:'Gravier', v:100 - pg, c:LV.gravel });
  if (ok(pg) && ok(p63)) seg.push({ n:'Sable', v:pg - p63, c:LV.sand });
  if (ok(p63) && ok(p2)) { seg.push({ n:'Limon', v:p63 - p2, c:LV.silt }); seg.push({ n:'Argile', v:p2, c:LV.clay }); }
  else if (ok(p63)) seg.push({ n:'Fines < 63 µm', v:p63, c:LV.silt, h:1 });
  const bx = 372, bw = 600, by = 44, bh = 30;
  g += lt(bx, 22, 'Composition de l’échantillon', { s:12.5, w:700, c:'var(--ink)' });
  if (seg.length) {
    let x = bx;
    seg.forEach(s => { const wv = Math.max(0, s.v) / 100 * bw; g += `<g><title>${esc(s.n)} : ${fx(s.v, 1)} %</title>${lr(x, by, wv, bh, { f:s.c, c:'var(--pan)', w:1.5, d:s.h ? '3 2' : '' })}</g>`; if (wv > 44) g += lt(x + wv / 2, by - 6, s.n, { a:'middle', s:11, w:600, c:'var(--ink)' }); if (wv > 26) g += lt(x + wv / 2, by + 19, fx(s.v, 0) + ' %', { a:'middle', s:11.5, m:1, w:700, c:s.n === 'Argile' ? '#fff' : 'var(--ink)' }); x += wv; });
    g += lr(bx, by, bw, bh, { r:0, c:'var(--ink)', w:1 });
  } else g += lr(bx, by, bw, bh, { c:'var(--line2)', d:'4 3' }) + lt(bx + bw / 2, by + 19, 'Courbe à compléter (3 points minimum)', { a:'middle', s:11 });
  if (ok(p80)) g += lt(bx, 98, `${fx(p80, 0)} % de fines (< 80 µm) : ${p80 > 35 ? 'sol fin' : 'sol grenu'}`, { s:12, w:600, c:'var(--ink)' }) + lt(bx + bw, 98, 'repère GTR : 35 %', { a:'end', s:10.5 });
  /* diamètres caractéristiques */
  const PVL = e.pvLu || {}, D = [['D10', ok(PVL.d10) ? PVL.d10 : G.dAt(10)], ['D30', ok(PVL.d30) ? PVL.d30 : G.dAt(30)], ['D60', ok(PVL.d60) ? PVL.d60 : G.dAt(60)]], Cu = ok(PVL.cu) ? PVL.cu : ok(D[0][1]) && ok(D[2][1]) ? D[2][1] / D[0][1] : null, Cc = ok(PVL.cc) ? PVL.cc : ok(D[0][1]) && ok(D[1][1]) && ok(D[2][1]) ? D[1][1] * D[1][1] / (D[0][1] * D[2][1]) : null;
  const cards = [...D.map(([k, v]) => [k, ok(v) ? fx(v, v < .1 ? 4 : 3) : '—', 'mm']), ['Cu', fx(Cu, 1), ''], ['Cc', fx(Cc, 2), '']];
  cards.forEach((c, i) => { const x = bx + i * 121; g += lr(x, 116, 114, 52, { r:7, f:tint(TYPECOL.granulo, 10) }) + lt(x + 57, 134, c[0], { a:'middle', s:11.5, w:700, c:'var(--ink)' }) + lt(x + 57, 154, c[1], { a:'middle', s:14, m:1, w:700, c:'var(--ink)' }) + (c[2] ? lt(x + 57, 164, c[2], { a:'middle', s:9.5 }) : ''); });
  g += lt(bx, 188, 'Cu = D60 / D10  ·  Cc = D30² / (D10 · D60)', { s:11, m:1 });
  if (ok(Cu)) g += lt(bx, 208, `Granulométrie ${Cu < 2 ? 'serrée (uniforme)' : Cu < 5 ? 'moyennement étalée' : 'étalée'}`, { s:12, w:600, c:'var(--ink)' }) + lt(bx + bw, 208, 'repère indicatif', { a:'end', s:10.5 });
  g += gtrBlock(e, R, sd, G, 250);
  return { title:'Tamisage, sédimentométrie et classification GTR', sub:'de la courbe aux fractions, puis à la classe du sol', W:1000, H:730, g, aria:`Granulométrie : ${ok(p80) ? fx(p80, 0) + ' % de fines' : 'courbe à compléter'}` };
}
function lvGranuloPlot(e, R){
  const G = lvGranuloData(R); if (!G.has) return `<div class="lv-empty">Saisir au moins 3 points (diamètre, % passant) pour tracer la courbe granulométrique.</div>`;
  const W = 900, H = 330, ax = lvAx({ W, H, ml:50, mr:16, mt:32, mb:42, x0:.001, x1:100, y0:0, y1:100, xlog:true, xl:'diamètre des grains (mm, échelle logarithmique)', yl:'% passant cumulé', ny:5 }), col = TYPECOL.granulo, pts = G.rows.filter(r => r.d >= .001);
  let g = ax.g;
  [[.001, .002, 'Argile', LV.clay], [.002, .063, 'Limon', LV.silt], [.063, 2, 'Sable', LV.sand], [2, 63, 'Gravier', LV.gravel], [63, 100, 'Cailloux', '#9A968C']].forEach(([a, b, n, c]) => {
    const x1 = ax.X(a), x2 = ax.X(b); g += lr(x1, 32, x2 - x1, ax.ph, { f:c, o:.2 }) + ll(x1, 32, x1, 32 + ax.ph, { c:'var(--line2)', w:1 });
    if (x2 - x1 > 40) g += lt((x1 + x2) / 2, 47, n, { a:'middle', s:11.5, w:700, c:'var(--ink)' });
  });
  const line = pts.map((r, i) => `${i ? 'L' : 'M'}${ax.X(r.d).toFixed(1)} ${ax.Y(r.pas).toFixed(1)}`).join('');
  if (pts.length > 1) g += lp(`${line}L${ax.X(pts[pts.length - 1].d).toFixed(1)} ${ax.Y(0)}L${ax.X(pts[0].d).toFixed(1)} ${ax.Y(0)}z`, { f:tint(col, 14) }) + lp(line, { c:col, w:2.4 });
  pts.forEach(r => { g += `<g><title>${fx(r.d, r.d < .1 ? 4 : 3)} mm : ${fx(r.pas, 1)} % passant</title>${lc(ax.X(r.d), ax.Y(r.pas), 4, { f:col, c:'var(--pan)', w:1.5 })}</g>`; });
  [['D10', 10], ['D30', 30], ['D60', 60]].forEach(([k, p]) => { const d = G.dAt(p); if (!ok(d) || d < .001) return; g += ll(ax.X(.001), ax.Y(p), ax.X(d), ax.Y(p), { c:'var(--mut)', w:1, d:'4 3' }) + ll(ax.X(d), ax.Y(p), ax.X(d), ax.Y(0), { c:'var(--mut)', w:1, d:'4 3' }) + lt(ax.X(d) + 5, ax.Y(0) - 7, `${k} = ${fx(d, d < .1 ? 4 : 3)} mm`, { s:11, w:700, c:'var(--ink)', h:1 }) + lt(ax.X(.001) + 6, ax.Y(p) - 5, p + ' %', { s:10.5, h:1 }); });
  const p80 = R.out.p80; if (ok(p80)) g += ll(ax.X(.08), ax.Y(0), ax.X(.08), 32, { c:LV.warn, w:1.2, d:'2 3' }) + lc(ax.X(.08), ax.Y(p80), 5, { f:LV.warn, c:'var(--pan)', w:1.5 }) + lt(ax.X(.08) + 8, ax.Y(p80) - 8, `80 µm : ${fx(p80, 0)} %`, { s:11.5, w:700, c:LV.warn, h:1 });
  return `<svg class="lv" viewBox="0 0 ${W} ${H}" style="--tc:${col}" role="img" aria-label="Courbe granulométrique sur fond de classes : argile, limon, sable, gravier">${g}</svg>`;
}

/* --- Limites d'Atterberg : cône, échelle de consistance, abaque de plasticité --- */
const ICLS = ic => ic < 0 ? 'liquide' : ic < .25 ? 'très molle' : ic < .5 ? 'molle' : ic < .75 ? 'plastique' : ic <= 1 ? 'ferme' : 'ferme à dure';
const IPCL = ip => ip <= 12 ? ['peu plastique', 'F1'] : ip <= 22 ? ['moyennement plastique', 'F2'] : ip <= 40 ? ['plastique', 'F3'] : ip <= 55 ? ['très plastique', 'F4'] : ['très plastique', 'F4+'];
function lvAtterberg(e, R, sd){
  const o = R.out, wL = o.wL, wP = o.wP, IP = o.IP, col = TYPECOL.atterberg, wS = ok(e.par.wS) && ok(o.wP) && e.par.wS > 0 && e.par.wS < o.wP ? e.par.wS : null;
  let wn = null; essaisOf(e.sd).forEach(x => { if (x.key !== 'w') return; const w = compute(x).out.w; if (!ok(w)) return; const dz = Math.abs(x.z - e.z); if (dz <= 1.5 && (!wn || dz < wn.dz)) wn = { w, dz, z:x.z }; });
  let g = '';
  /* cône de pénétration */
  g += lr(36, 168, 110, 44, { r:9, f:LV.soil, c:'var(--ink)', w:1.4 }) + lp('M64 96h54l-27 78z', { f:'var(--pan)', c:'var(--ink)', w:1.5 }) + ll(91, 96, 91, 62, { c:'var(--ink)', w:3 }) + lr(76, 52, 30, 12, { r:3, f:'var(--line2)', c:'var(--ink)', w:1 });
  g += lt(91, 46, '80 g', { a:'middle', s:11, w:700, c:'var(--ink)' }) + lt(130, 120, '30°', { s:11 }) + ll(36, 168, 160, 168, { c:LV.water, w:1, d:'3 3' }) + arrow(156, 168, 156, 190, col, 1.6) + ll(148, 190, 164, 190, { c:col, w:1.2 });
  g += lt(168, 182, 'enfoncement', { s:10.5 }) + lt(168, 196, (ok(e.par.penL) && e.par.penL > 0 ? e.par.penL : 20) + ' mm = wL', { s:12, w:700, c:col }) + lt(91, 232, 'Cône de pénétration', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(91, 247, 'pâte de sol remaniée', { a:'middle', s:10.5 });
  /* échelle de consistance */
  const x0 = 262, w0 = 700, wmax = Math.max(ok(wL) ? wL * 1.35 : 40, wn ? wn.w * 1.15 : 0, 40), X = v => x0 + v / wmax * w0, by = 56, bh = 26;
  g += lt(x0, 24, 'Échelle de consistance', { s:12.5, w:700, c:'var(--ink)' }) + lt(x0 + w0, 24, 'teneur en eau croissante →', { a:'end', s:10.5 });
  if (ok(wL) && ok(wP) && wP < wL) {
    g += (wS ? lr(x0, by, X(wS) - x0, bh, { f:LV.sand, o:.9 }) + lr(X(wS), by, X(wP) - X(wS), bh, { f:LV.sand, o:.5 }) : lr(x0, by, X(wP) - x0, bh, { f:LV.sand, o:.9 })) + lr(X(wP), by, X(wL) - X(wP), bh, { f:tint(col, 38) }) + lr(X(wL), by, x0 + w0 - X(wL), bh, { f:tint(LV.water, 28) }) + lr(x0, by, w0, bh, { c:'var(--ink)', w:1 });
    g += (wS ? (X(wS) - x0 > 34 ? lt((x0 + X(wS)) / 2, by + 17, 'solide', { a:'middle', s:11, w:600, c:'var(--ink)' }) : '') + (X(wP) - X(wS) > 56 ? lt((X(wS) + X(wP)) / 2, by + 17, 'semi-solide', { a:'middle', s:10.5, w:600, c:'var(--ink)' }) : '') : lt((x0 + X(wP)) / 2, by + 17, 'solide', { a:'middle', s:11, w:600, c:'var(--ink)' })) + lt((X(wP) + X(wL)) / 2, by + 17, 'plastique', { a:'middle', s:11.5, w:700, c:'var(--ink)' }) + lt((X(wL) + x0 + w0) / 2, by + 17, 'liquide', { a:'middle', s:11, w:600, c:'var(--ink)' });
    g += ll(X(wP), by - 6, X(wP), by + bh, { c:'var(--ink)', w:1.4 }) + ll(X(wL), by - 6, X(wL), by + bh, { c:'var(--ink)', w:1.4 });
    if (wS) g += ll(X(wS), by - 6, X(wS), by + bh, { c:'var(--ink)', w:1.1, d:'3 2' }) + lt(X(wS) + (X(wP) - X(wS) < 48 ? 3 : 0), by - 10, `wS ${fx(wS, 1)}`, { a:X(wP) - X(wS) < 48 ? 'end' : 'middle', s:11.5, w:700, c:'var(--ink)', m:1 });
    g += lt(X(wP), by - 10, `wP ${fx(wP, 1)}`, { a:'middle', s:11.5, w:700, c:'var(--ink)', m:1 }) + lt(X(wL), by - 10, `wL ${fx(wL, 1)}`, { a:'middle', s:11.5, w:700, c:'var(--ink)', m:1 });
    g += lp(`M${X(wP)} ${by + bh + 12}v6h${X(wL) - X(wP)}v-6`, { c:col, w:1.5 }) + lt((X(wP) + X(wL)) / 2, by + bh + 34, `IP = ${fx(IP, 1)}`, { a:'middle', s:12.5, w:700, c:col });
    if (wn) { const xw = X(wn.w); g += lp(`M${xw} ${by + bh + 1}l-6 10h12z`, { f:LV.warn, c:'var(--pan)', w:1 }) + lt(xw, by + bh + 62, `w naturelle ${fx(wn.w, 1)} %`, { a:xw > x0 + w0 - 70 ? 'end' : 'middle', s:11.5, w:700, c:LV.warn }); }
  } else g += lr(x0, by, w0, bh, { c:'var(--line2)', d:'4 3' }) + lt(x0 + w0 / 2, by + 17, 'Renseigner wL et wP pour afficher les domaines', { a:'middle', s:11 });
  /* abaque de plasticité de Casagrande (classification LCPC / USCS) */
  const cx = 320, cy = 420, cw = 620, ch = 210, PMAX = 60, PX = v => cx + v / 100 * cw, PY = v => cy - Math.min(v, PMAX) / PMAX * ch, LA = w => .73 * (w - 20), LU = w => .9 * (w - 8);
  g += lt(x0, 190, 'Abaque de plasticité de Casagrande', { s:12.5, w:700, c:'var(--ink)' }) + lt(x0 + w0, 190, 'LCPC · USCS', { a:'end', s:10.5 });
  g += `<defs><clipPath id="lvcz"><rect x="${cx}" y="${cy - ch}" width="${cw}" height="${ch}"/></clipPath><pattern id="lvcm" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" style="stroke:var(--mut);stroke-width:1"/></pattern></defs>` + lr(cx, cy - ch, cw, ch, { f:'var(--pan)', c:'var(--line2)' });
  [10, 20, 30, 40, 50].forEach(v => { g += ll(cx, PY(v), cx + cw, PY(v), { c:'var(--line)', w:.7, d:'2 3' }); });
  [10, 20, 30, 40, 60, 70, 80, 90].forEach(v => { g += ll(PX(v), cy - ch, PX(v), cy, { c:'var(--line)', w:.7, d:'2 3' }); });
  g += `<g clip-path="url(#lvcz)">` + lp(`M${PX(20)} ${PY(0)}L${PX(100)} ${PY(LA(100))}L${PX(100)} ${PY(0)}Z`, { f:tint(col, 9) })
    + lp(`M${PX(0)} ${PY(4)}H${PX(4 / .73 + 20)}L${PX(7 / .73 + 20)} ${PY(7)}H${PX(0)}Z`, { f:'url(#lvcm)', c:'var(--mut)', w:.6 })
    + ll(PX(20), PY(0), PX(100), PY(LA(100)), { c:'var(--ink)', w:1.6 }) + ll(PX(8), PY(0), PX(100), PY(LU(100)), { c:'var(--mut)', w:1, d:'5 3' }) + '</g>';
  g += ll(PX(50), PY(0), PX(50), PY(PMAX), { c:'var(--ink)', w:1.1 });
  [0, 20, 40, 60, 80, 100].forEach(v => { g += lt(PX(v), cy + 13, String(v), { a:'middle', s:10.5 }); });
  [0, 10, 20, 30, 40, 50, 60].forEach(v => { g += lt(cx - 6, PY(v) + 4, String(v), { a:'end', s:10.5 }); });
  g += lt(PX(33), PY(16), 'Ap · CL', { a:'middle', s:11, w:700, c:'var(--ink)', h:1 }) + lt(PX(63), PY(46), 'At · CH', { a:'middle', s:11, w:700, c:'var(--ink)', h:1 })
    + lt(PX(38), PY(3.2), 'Lp · ML · OL', { a:'middle', s:10.5, w:600, c:'var(--ink)', h:1 }) + lt(PX(76), PY(15), 'Lt · MH · OH', { a:'middle', s:10.5, w:600, c:'var(--ink)', h:1 }) + lt(PX(1), PY(8.6), 'CL-ML', { s:9.5, w:600, c:'var(--mut)', h:1 })
    + lt(PX(98), PY(LA(98)) + 30, 'ligne A', { a:'end', s:10.5, w:700, c:'var(--ink)', h:1 }) + lt(PX(70), PY(57.5), 'ligne U', { a:'end', s:10, c:'var(--mut)', h:1 }) + lt(PX(50) + 4, PY(PMAX) + 12, 'wL 50', { s:10, c:'var(--mut)' })
    + lt(cx + cw / 2, cy + 29, 'wL (%)', { a:'middle', s:11, c:'var(--ink)' }) + lt(cx - 32, cy - ch / 2, 'IP (%)', { a:'middle', s:11, c:'var(--ink)', t:`rotate(-90 ${cx - 32} ${cy - ch / 2})` });
  if (ok(wL) && ok(IP)) { const px = PX(Math.min(100, wL)), py = PY(Math.max(0, IP)); g += `<g><title>wL ${fx(wL, 1)} % · IP ${fx(IP, 1)} %</title>${lc(px, py, 6, { f:col, c:'var(--pan)', w:2 })}</g>` + lt(Math.min(px, PX(88)), py + 20 < cy - 14 ? py + 20 : py - 12, `wL ${fx(wL, 0)} · IP ${fx(IP, 0)}`, { a:'middle', s:10.5, w:700, c:col, h:1 }); }
  /* lecture, en colonne sous le cône */
  const tx = 36; let ty = 296;
  if (ok(wL) && ok(IP)) {
    const A = LA(wL), cl = IPCL(IP), above = IP >= A, hi = wL >= 50, band = above && IP >= 4 && IP <= 7 && wL < 7 / .73 + 20;
    const zone = band ? 'Argile limoneuse (CL-ML)' : above ? (hi ? 'Argile très plastique (At · CH)' : 'Argile peu plastique (Ap · CL)') : (hi ? 'Limon très plastique (Lt · MH)' : 'Limon peu plastique (Lp · ML)');
    g += lt(tx, ty, zone, { s:12, w:700, c:'var(--ink)' }) + lt(tx, ty + 15, `ligne A à wL ${fx(wL, 0)} % : IP = ${fx(Math.max(0, A), 1)}`, { s:10.5 }) + (above ? '' : lt(tx, ty + 28, 'sous la ligne A : limon ou sol organique', { s:10.5 }));
    if (!above) ty += 13;
    if (IP > LU(wL) + .5) g += lt(tx, ty + 30, 'Au-dessus de la ligne U : valeur à vérifier', { s:10.5, w:700, c:LV.warn });
    g += lt(tx, ty + 46, `IP = ${fx(IP, 1)} : ${cl[0]}`, { s:12, w:700, c:'var(--ink)' }) + lt(tx, ty + 61, `classe ${cl[1]} si sol fin (GTR 2024)`, { s:10.5 });
    if (wn && IP > 0) { const ic = (wL - wn.w) / IP; g += lt(tx, ty + 80, `Ic = ${fx(ic, 2)} : consistance ${ICLS(ic)}`, { s:12, w:700, c:LV.warn }) + lt(tx, ty + 95, `w mesurée à ${fx(wn.z, 2)} m · Ic = (wL − w) / IP`, { s:10.5 }); }
    else g += lt(tx, ty + 80, 'Ic : ajouter une teneur en eau', { s:11.5 }) + lt(tx, ty + 95, 'proche de ce prélèvement (±1,5 m)', { s:10.5 });
    { const gp = IP < 12 ? ['faible', 'var(--ok)'] : IP < 25 ? ['moyen', 'var(--rv)'] : IP < 40 ? ['élevé', 'var(--warn)'] : ['très élevé', 'var(--warn)'], ic2 = wn && IP > 0 ? (wL - wn.w) / IP : null;
      g += lr(tx, ty + 104, 214, 22, { r:11, f:tint(gp[1], 14), c:gp[1], w:1.2 }) + lt(tx + 107, ty + 119, `Gonflement potentiel : ${gp[0]}`, { a:'middle', s:11.5, w:700, c:'var(--ink)' });
      const wrapT = (t, n) => { const L = ['']; t.split(' ').forEach(x => { if ((L[L.length - 1] + ' ' + x).trim().length > n) L.push(x); else L[L.length - 1] = (L[L.length - 1] + ' ' + x).trim(); }); return L; };
      const gl = wrapT(ic2 == null ? 'Ic requis pour savoir s’il gonfle vraiment' : ic2 > 1 ? 'Sol sec (Ic > 1) : gonflement maximal si apport d’eau' : ic2 > 0 ? 'Sol plastique : gonflement possible, croissant avec Ic' : 'Sol saturé (Ic ≤ 0) : plutôt retrait au séchage', 38);
      g += gl.map((l, i) => lt(tx, ty + 141 + i * 13, l, { s:10.5 })).join('') + lt(tx, ty + 143 + gl.length * 13, 'IP < 12 · 25 · 40 ; VBS > 6-8 : argile active', { s:10 }); }
  } else g += lt(tx, ty, 'Valeurs de wL et wP attendues', { s:11.5 });

  /* couche, confinement in situ et retrait */
  const Y0 = 520;
  g += ll(40, Y0 - 16, 984, Y0 - 16, { c:'var(--line)', w:1 }) + lt(40, Y0, 'Couche, confinement et retrait', { s:12.5, w:700, c:'var(--ink)' }) + lt(984, Y0, 'contraintes in situ au niveau de l’essai', { a:'end', s:10.5 });
  const stt = sd && (sd.strata || []).find(s => e.z >= s.top && e.z < s.base), lay = stt && (S.proj.layers || []).find(l => l.id === stt.layerId), sg = sd ? sigmaAt(S.proj, sd, e.z) : null;
  [['profondeur z', fx(e.z, 2), 'm'], ['épaisseur de la couche', stt ? fx(stt.base - stt.top, 2) : '—', 'm'], ['σv0 totale', sg ? fx(sg.sv, 0) : '—', 'kPa'], ['u', sg ? fx(sg.u, 0) : '—', 'kPa'], ['σ’v0 effective', sg ? fx(sg.eff, 0) : '—', 'kPa'], ['wP − wS', wS ? fx(wP - wS, 1) : '—', '%']].forEach((c, i) => { const x = 40 + i * 158; g += lr(x, Y0 + 12, 150, 58, { r:7, f:tint(col, 9) }) + lt(x + 75, Y0 + 28, c[0], { a:'middle', s:10, w:600, c:'var(--ink)' }) + lt(x + 75, Y0 + 51, c[1], { a:'middle', s:16, m:1, w:700, c:'var(--ink)' }) + lt(x + 75, Y0 + 64, c[2], { a:'middle', s:9.5 }); });
  const NT = [];
  NT.push(stt ? `Couche : ${lay ? lay.name : 'sol'} de ${fx(stt.top, 2)} à ${fx(stt.base, 2)} m${lay && ok(lay.gam) ? ` · γ = ${fx(lay.gam, 1)} kN/m³` : ''}` : 'Couches du sondage non renseignées : épaisseur et contraintes approchées');
  if (sd && ok(sd.nappe)) NT.push(e.z < sd.nappe ? `Prélèvement ${fx(sd.nappe - e.z, 1)} m au-dessus de la nappe (${fx(sd.nappe, 2)} m) : sol non saturé, exposé au retrait–gonflement` : `Prélèvement ${fx(e.z - sd.nappe, 1)} m sous la nappe (${fx(sd.nappe, 2)} m) : sol saturé`);
  else NT.push('Nappe non renseignée : u pris nul');
  if (wS) NT.push(wn ? (wn.w > wS ? `w naturelle ${fx(wn.w, 1)} % > wS ${fx(wS, 1)} % : le sol peut encore se contracter en séchant` : `w naturelle ${fx(wn.w, 1)} % ≤ wS ${fx(wS, 1)} % : retrait achevé, plus de variation de volume`) : `wS = ${fx(wS, 1)} % · indice de retrait wP − wS = ${fx(wP - wS, 1)} %`);
  else NT.push('Limite de retrait wS non saisie (facultative : champ « wS » dans les paramètres de l’essai)');
  NT.forEach((t, i) => { g += lt(40, Y0 + 88 + i * 16, esc(t), { s:i ? 11 : 11.5, w:i ? 400 : 600, c:i ? 'var(--mut)' : 'var(--ink)' }); });
  return { title:'Cône, consistance et plasticité', sub:'où se situe le sol entre l’état solide et l’état liquide', W:1000, H:656, g, aria:`Limites d'Atterberg : wL ${fx(wL, 1)} %, wP ${fx(wP, 1)} %, IP ${fx(IP, 1)} %` };
}

/* --- Œdomètre : cellule, compressibilité, surconsolidation --- */
function lvOedo(e, R, sd){
  const o = R.out, col = TYPECOL.oedo, sg = sd ? sigmaAt(S.proj, sd, e.z) : null, ocr = ok(o.sigp) && sg && sg.eff > 0 ? o.sigp / sg.eff : null;
  let g = '';
  g += lc(100, 38, 17, { f:'var(--pan)', c:'var(--ink)', w:1.5 }) + lp('M100 38l8 -9', { c:'var(--ink)', w:1.6 }) + lt(100, 66, 'comparateur', { a:'middle', s:10 }) + lr(94, 56, 12, 4, { f:'var(--ink)' });
  g += lr(92, 70, 16, 38, { r:2, f:'var(--line2)', c:'var(--ink)', w:1.2 }) + arrow(168, 12, 168, 66, col, 2.2) + lt(176, 30, 'σ’v', { s:13, w:700, c:col }) + lt(176, 46, '×2 / palier', { s:10 });
  g += lr(56, 108, 90, 12, { f:tint('#888', 30), c:'var(--ink)', w:1.2 }) + lr(56, 120, 90, 46, { f:LV.soil, c:'var(--ink)', w:2.6 }) + lr(56, 166, 90, 12, { f:tint('#888', 30), c:'var(--ink)', w:1.2 });
  for (let i = 0; i < 9; i++) g += ll(60 + i * 10, 109, 66 + i * 10, 119, { c:'var(--mut)', w:.8 }) + ll(60 + i * 10, 167, 66 + i * 10, 177, { c:'var(--mut)', w:.8 });
  g += lr(44, 100, 114, 90, { r:4, f:tint(LV.water, 12), c:LV.water, w:1.2, d:'4 3' }) + lt(101, 142, 'éprouvette', { a:'middle', s:10.5, w:700, c:'#fff' }) + lr(44, 190, 114, 8, { r:2, f:'var(--ink)', o:.75 });
  g += lt(101, 216, 'Cellule œdométrique', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(101, 231, 'drainage haut et bas, immergée', { a:'middle', s:10.5 });
  /* jauges */
  const gx = 286, gw = 200;
  const gauge = (x, y, title, segs, v, vmax, lab) => {
    let s = lt(x, y - 12, title, { s:12, w:700, c:'var(--ink)' }); let a = x;
    segs.forEach(q => { const w = (q[1] - q[0]) / vmax * gw; s += lr(a, y, w, 14, { f:tint(q[3], 60), c:'var(--pan)', w:1 }) + lt(a + w / 2, y + 28, q[2], { a:'middle', s:10 }); a += w; });
    if (ok(v)) { const xv = x + Math.min(v, vmax) / vmax * gw; s += lp(`M${xv} ${y + 16}l-6 -9h12z`, { f:'var(--ink)' }) + lt(x + gw, y - 12, fx(v, 2 + (vmax < 1 ? 1 : 0)), { a:'end', s:12.5, m:1, w:700, c:'var(--ink)' }); } else s += lt(x + gw / 2, y + 12, lab || '', { a:'middle', s:10.5, c:'var(--ink)' });
    return s;
  };
  g += gauge(gx, 34, 'Compressibilité (Cc)', [[0, .1, 'faible', '#6FAF73'], [.1, .3, 'moyenne', '#E0B84E'], [.3, .6, 'forte', '#D6684A']], o.Cc, .6, '');
  g += gauge(gx + 240, 34, 'Surconsolidation (OCR)', [[0, .9, 'sous', '#D6684A'], [.9, 1.2, 'normal', '#6FAF73'], [1.2, 3, 'surconsolidé', '#7B8FD0']], ocr, 3, 'σ’v0 inconnu');
  g += lt(gx, 92, 'repère indicatif : < 0,1 · 0,1 à 0,3 · > 0,3', { s:10 }) + lt(gx + 240, 92, 'OCR = σ’p / σ’v0 · < 0,9 · 0,9 à 1,2 · > 1,2', { s:10 });
  const cards = [['σ’p', fx(o.sigp, 0), 'kPa'], ['σ’v0', sg && sg.eff > 0 ? fx(sg.eff, 0) : '—', 'kPa'], ['e0', fx(o.e0, 2), ''], ['Cc', fx(o.Cc, 3), ''], ['Cs', fx(o.Cs, 3), ''], ['Cs / Cc', ok(o.Cs) && ok(o.Cc) && o.Cc > 0 ? fx(o.Cs / o.Cc, 2) : '—', '']];
  cards.forEach((c, i) => { const x = gx + (i % 3) * 152, y = 122 + Math.floor(i / 3) * 62; g += lr(x, y, 144, 52, { r:8, f:tint(col, 11) }) + lt(x + 12, y + 19, c[0], { s:11.5, w:700, c:'var(--ink)' }) + lt(x + 12, y + 41, c[1], { s:17, m:1, w:700, c:'var(--ink)' }) + (c[2] ? lt(x + 12 + 11 * (c[1].length) + 4, y + 41, c[2], { s:10.5 }) : ''); });
  return { title:'Cellule œdométrique et indicateurs', sub:'compressibilité et histoire des contraintes', H:244, g, aria:`Œdomètre : σ'p ${fx(o.sigp, 0)} kPa, Cc ${fx(o.Cc, 3)}` };
}
function lvOedoPlot(e, R, sd){
  const D = R.det; if (!D || !D.L || D.L.length < 4) return `<div class="lv-empty">Saisir au moins 5 paliers (σ’v, e) pour tracer la courbe œdométrique.</div>`;
  const col = TYPECOL.oedo, L = D.L, U = D.U || [], all = L.concat(U), smin = Math.min(...all.map(r => r.s)), smax = Math.max(...all.map(r => r.s)), emn = Math.min(...all.map(r => r.e)), emx = Math.max(...all.map(r => r.e)), pad = (emx - emn || .1) * .08;
  const W = 900, H = 340, x0 = Math.pow(10, Math.floor(Math.log10(smin))), x1 = Math.pow(10, Math.ceil(Math.log10(smax))), ax = lvAx({ W, H, ml:56, mr:16, mt:28, mb:42, x0, x1:x1 > x0 ? x1 : x0 * 10, y0:emn - pad, y1:emx + pad, xlog:true, xl:'contrainte effective σ’v (kPa, échelle logarithmique)', yl:'indice des vides e', ny:5 });
  let g = ax.g; const sp = D.sigp, vi = D.vir, o = R.out, sg = sd ? sigmaAt(S.proj, sd, e.z) : null;
  const path = a => a.map((r, i) => `${i ? 'L' : 'M'}${ax.X(r.s).toFixed(1)} ${ax.Y(r.e).toFixed(1)}`).join('');
  if (ok(sp) && vi) { const xe = L[L.length - 1].s, yp = vi.a + vi.b * Math.log10(sp), ye = vi.a + vi.b * Math.log10(xe); g += lp(`M${ax.X(sp)} ${ax.Y(yp)}L${ax.X(xe)} ${ax.Y(ye)}`, { c:'#C0623E', w:2, d:'6 4' }) + lt((ax.X(sp) + ax.X(xe)) / 2 + 8, (ax.Y(yp) + ax.Y(ye)) / 2 - 10, `Cc = ${fx(o.Cc, 3)}`, { s:12, w:700, c:'#C0623E', h:1 }); }
  g += lp(path(L), { c:col, w:2.6 });
  if (U.length > 1) g += lp(path(U), { c:'var(--mut)', w:2, d:'5 3' }) + lt(ax.X(U[Math.floor(U.length / 2)].s) + 8, ax.Y(U[Math.floor(U.length / 2)].e) - 8, `Cs = ${fx(o.Cs, 3)}`, { s:12, w:700, c:'var(--mut)', h:1 });
  L.forEach(r => { g += `<g><title>σ’v ${fx(r.s, 0)} kPa · e = ${fx(r.e, 3)} (chargement)</title>${lc(ax.X(r.s), ax.Y(r.e), 4, { f:col, c:'var(--pan)', w:1.5 })}</g>`; });
  U.slice(1).forEach(r => { g += `<g><title>σ’v ${fx(r.s, 0)} kPa · e = ${fx(r.e, 3)} (déchargement)</title>${lc(ax.X(r.s), ax.Y(r.e), 3.5, { f:'var(--pan)', c:'var(--mut)', w:1.6 })}</g>`; });
  if (ok(sp)) g += ll(ax.X(sp), 28, ax.X(sp), 28 + ax.ph, { c:LV.warn, w:1.6, d:'3 3' }) + lt(ax.X(sp) + 6, 44, `σ’p = ${fx(sp, 0)} kPa`, { s:12, w:700, c:LV.warn, h:1 });
  if (sg && sg.eff > 0 && sg.eff >= x0 && sg.eff <= x1) g += ll(ax.X(sg.eff), 28, ax.X(sg.eff), 28 + ax.ph, { c:LV.water, w:1.4, d:'2 3' }) + lt(ax.X(sg.eff) - 6, 60, `σ’v0 = ${fx(sg.eff, 0)} kPa`, { a:'end', s:11.5, w:700, c:LV.water, h:1 });
  g += lc(W - 120, 44, 4, { f:col, c:'var(--pan)', w:1.5 }) + lt(W - 112, 48, 'chargement', { s:11, c:'var(--ink)' }) + lc(W - 120, 62, 3.5, { f:'var(--pan)', c:'var(--mut)', w:1.6 }) + lt(W - 112, 66, 'déchargement', { s:11, c:'var(--ink)' });
  return `<svg class="lv" viewBox="0 0 ${W} ${H}" style="--tc:${col}" role="img" aria-label="Courbe œdométrique e en fonction de log σ'v, avec σ'p, Cc et Cs">${g}</svg>`;
}

/* --- Triaxial : cellule et cercles de Mohr --- */
function lvTriax(e, R, sd){
  const P = e.par, D = R.det, col = TYPECOL.triax, mode = P.mode || 'CU', uu = mode === 'UU';
  let g = '';
  g += lr(52, 52, 112, 130, { r:8, f:tint(LV.water, 10), c:'var(--ink)', w:1.6 }) + lr(86, 88, 44, 74, { r:3, f:LV.soil, c:'var(--ink)', w:1.6 }) + lr(82, 80, 52, 8, { r:2, f:'var(--line2)', c:'var(--ink)' }) + lr(82, 162, 52, 8, { r:2, f:'var(--line2)', c:'var(--ink)' });
  g += lr(103, 26, 10, 54, { f:'var(--ink)' }) + arrow(108, 4, 108, 28, col, 2.2) + lt(120, 16, 'Δσ1', { s:12.5, w:700, c:col });
  [[58, 112, 82, 112], [158, 112, 134, 112], [58, 136, 82, 136], [158, 136, 134, 136]].forEach(([a, b, c, d]) => { g += arrow(a, b, c, d, LV.water, 1.8); });
  g += lt(30, 128, 'σ3', { a:'middle', s:12.5, w:700, c:LV.water }) + lt(186, 128, 'σ3', { a:'middle', s:12.5, w:700, c:LV.water });
  g += lp('M108 170v22q0 6 6 6h44', { c:'var(--ink)', w:1.4 }) + lc(172, 198, 10, { f:'var(--pan)', c:'var(--ink)', w:1.4 }) + lt(172, 202, 'u', { a:'middle', s:11, w:700, c:'var(--ink)' }) + lr(58, 56, 100, 3, { f:LV.water, o:.5 });
  g += lt(108, 222, 'Cellule triaxiale', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(108, 237, { UU:'UU : non consolidé, non drainé', CU:'CU+u : consolidé, non drainé', CD:'CD : consolidé, drainé' }[mode] || mode, { a:'middle', s:10.5 });
  /* cercles de Mohr */
  const rows = e.brut.filter(r => ok(r.s3) && ok(r.dq));
  const circ = uu ? rows.map(r => ({ c:r.s3 + r.dq / 2, r:r.dq / 2, s3:r.s3 })) : (D && D.pts ? D.pts.map(p => ({ c:p.p, r:p.q, s3:p.s3p })) : []);
  if (!circ.length) return { title:'Cellule triaxiale et cercles de Mohr', sub:'', H:250, g:g + lr(262, 24, 480, 190, { c:'var(--line2)', d:'4 3' }) + lt(502, 124, 'Saisir au moins une éprouvette (σ3, Δσ1)', { a:'middle', s:11.5 }), aria:'Triaxial : données à saisir' };
  const fit = D && D.fit, xmax = Math.max(...circ.map(c => c.c + c.r)) * 1.07, ymax = Math.max(...circ.map(c => c.r), uu ? R.out.cu || 0 : 0, fit ? fit.c : 0) * 1.3;
  const M = lvMohr(xmax, ymax, 306, 190, 430, 160, uu ? 'contrainte normale σ (kPa), totale' : 'contrainte normale effective σ’ (kPa)', 'τ (kPa)');
  g += M.g;
  const cols = [col, '#C4851E', '#3E8E7E', '#7B8FD0', '#B5535C'];
  circ.forEach((c, i) => { const k = cols[i % cols.length]; g += `<g><title>σ3${uu ? '' : '’'} = ${fx(c.s3, 0)} kPa · centre ${fx(c.c, 1)} · rayon ${fx(c.r, 1)} kPa</title>${lp(`M${M.X(c.c - c.r).toFixed(1)} ${M.Y(0)}A${(c.r * M.sc).toFixed(1)} ${(c.r * M.sc).toFixed(1)} 0 0 1 ${M.X(c.c + c.r).toFixed(1)} ${M.Y(0)}`, { f:tint(k, 12), c:k, w:2 })}</g>`; });
  circ.forEach((c, i) => { g += lt(M.X(c.c), M.Y(c.r) - 5, 'σ3' + (uu ? '' : '’') + ' ' + fx(c.s3, 0), { a:'middle', s:10.5, c:cols[i % cols.length], w:700, h:1 }); });
  if (uu && ok(R.out.cu)) g += ll(M.X(0), M.Y(R.out.cu), M.X(xmax), M.Y(R.out.cu), { c:col, w:2.2, d:'7 4' }) + lt(M.X(xmax) - 6, M.Y(R.out.cu) - 7, `cu = ${fx(R.out.cu, 1)} kPa`, { a:'end', s:12.5, w:700, c:col, h:1 });
  else if (fit) g += lvEnv(M, fit.c, fit.phi, xmax, ymax, col);
  else g += lt(M.X(xmax / 2), M.Y(ymax * .9), 'Au moins 3 éprouvettes pour l’enveloppe (c’, φ’)', { a:'middle', s:11 });
  return { title:'Cellule triaxiale et cercles de Mohr', sub:uu ? 'cu = demi-différence des contraintes à la rupture' : 'enveloppe de rupture : cohésion c’ et angle de frottement φ’', H:250, g, aria:`Triaxial ${mode} : ${uu ? 'cu ' + fx(R.out.cu, 1) + ' kPa' : "c' " + fx(R.out.c, 1) + " kPa, phi' " + fx(R.out.phi, 1) + ' degrés'}` };
}

/* --- Cisaillement à la boîte : boîte et droite de Coulomb --- */
function lvBoite(e, R){
  const D = R.det, pts = D && D.pts ? D.pts : [], fit = D && D.fit, col = TYPECOL.boite;
  let g = '';
  g += lr(52, 96, 110, 40, { f:'var(--pan)', c:'var(--ink)', w:1.6 }) + lr(52, 136, 110, 40, { f:'var(--pan)', c:'var(--ink)', w:1.6 }) + lr(62, 104, 90, 64, { f:LV.soil, c:'var(--ink)', w:1.2 }) + lr(62, 98, 90, 6, { f:tint('#888', 40), c:'var(--ink)', w:.8 }) + lr(62, 168, 90, 6, { f:tint('#888', 40), c:'var(--ink)', w:.8 });
  g += lr(56, 82, 102, 14, { r:2, f:'var(--line2)', c:'var(--ink)', w:1.2 }) + ll(52, 136, 162, 136, { c:col, w:2, d:'5 3' }) + lt(168, 140, 'plan de rupture', { s:10 });
  g += arrow(107, 30, 107, 78, col, 2.4) + lt(118, 48, 'σn', { s:13, w:700, c:col }) + arrow(214, 156, 168, 156, 'var(--ink)', 2.2) + lt(206, 176, 'T', { s:13, w:700, c:'var(--ink)' });
  g += lp('M52 118l-10 -8v16z', { f:'var(--ink)' }) + lt(107, 222, 'Boîte de cisaillement', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(107, 237, 'vitesse de cisaillement constante', { a:'middle', s:10.5 });
  if (!pts.length) return { title:'Boîte de cisaillement et droite de Coulomb', sub:'', H:250, g:g + lr(262, 24, 480, 190, { c:'var(--line2)', d:'4 3' }) + lt(502, 124, 'Saisir au moins 3 éprouvettes (σn, τ)', { a:'middle', s:11.5 }), aria:'Boîte : données à saisir' };
  const xmax = Math.max(...pts.map(p => p.sn)) * 1.12, ymax = Math.max(...pts.map(p => p.tau), fit ? fit.c + xmax * Math.tan(fit.phi * Math.PI / 180) : 0) * 1.12;
  const M = lvMohr(xmax, ymax, 306, 190, 430, 160, 'contrainte normale σn (kPa)', 'τ à la rupture (kPa)');
  g += M.g;
  if (fit) g += lvEnv(M, fit.c, fit.phi, xmax, ymax, col);
  pts.forEach((p, i) => { g += `<g><title>éprouvette ${i + 1} : σn ${fx(p.sn, 0)} kPa · τ ${fx(p.tau, 1)} kPa</title>${lc(M.X(p.sn), M.Y(p.tau), 5.5, { f:col, c:'var(--pan)', w:2 })}</g>`; });
  if (fit) g += lt(M.X(xmax) - 4, M.Y(0) - 8, `R² = ${fx(fit.r2, 3)}`, { a:'end', s:11.5, w:700, c:'var(--ink)', h:1 });
  return { title:'Boîte de cisaillement et droite de Coulomb', sub:'τ = c’ + σn · tan φ’', H:250, g, aria:`Cisaillement : c' ${fx(R.out.c, 1)} kPa, phi' ${fx(R.out.phi, 1)} degrés` };
}

/* --- Assemblage de la fiche visuelle --- */
function labRender(e){
  const box = $('labv'); if (!box) return;
  const C = CATALOGUE[e.key], sd = sdOf(e.sd), F = { w:lvW, granulo:lvGranulo, atterberg:lvAtterberg, oedo:lvOedo, triax:lvTriax, boite:lvBoite, spt:lvSpt }[e.key], PL = { granulo:lvGranuloPlot, oedo:lvOedoPlot }[e.key];
  if (!sd || !F) { box.innerHTML = ''; return; }
  const R = compute(e);
  let h = '';
  try {
    const v = F(e, R, sd, C);
    h = `<div class="labv${e.key === 'spt' ? ' lv-spt' : ''}"><div class="lv-top">${lvSample(e, sd, C)}<div class="lv-card lv-ov"><div class="lv-h"><b>Sondage ${esc(sd.name)} : vue d’ensemble</b><span>cliquer un essai pour l’ouvrir</span></div>${sdOverview(sd, essaisOf(sd.id))}</div></div><div class="lv-card lv-main"><div class="lv-h"><b>${esc(v.title)}</b><span>${esc(v.sub || '')}</span></div><div class="lv-scroll"><svg class="lv" viewBox="0 0 ${v.W || 760} ${v.H}" style="--tc:${TYPECOL[e.key]}" role="img" aria-label="${esc(v.aria)}">${v.g}</svg></div></div>`;
    if (PL) h += `<div class="lv-card lv-plot lvp-${e.key}"><div class="lv-h"><b>${{ granulo:'Courbe granulométrique', oedo:'Courbe œdométrique e – log σ’v', spt:'Profil des N du sondage' }[e.key]}</b><span>${{ granulo:'classes de grains en fond, diamètres caractéristiques repérés', oedo:'construction de Casagrande : σ’p, Cc et Cs', spt:'compacité en fond, essai courant cerclé' }[e.key]}</span></div><div class="lv-scroll">${PL(e, R, sd)}</div></div>`;
    if (e.key === 'spt') h += profCard(e, sd);
    h += '</div>';
  } catch (err) { console.error(err); h = ''; }
  box.innerHTML = h;
}

/* --- Liste : mini-visuel de résultat sur chaque essai de laboratoire --- */
function labGlyph(e, R){
  const col = TYPECOL[e.key] || '#888', o = R.out || {}, W = 46, H = 18, w = (a, b) => ok(a) && ok(b);
  let s = '';
  if (e.key === 'w' && ok(o.w)) { const v = Math.min(1, o.w / 60) * 40; s = lr(3, 7, 40, 5, { r:2.5, f:tint('#888', 25) }) + lr(3, 7, v, 5, { r:2.5, f:LV.water }); }
  else if (e.key === 'granulo' && R.rows && R.rows.length >= 3) { const p = R.rows.filter(r => r.d >= .001).map(r => [3 + (Math.log10(r.d) + 3) / 5 * 40, 16 - r.pas / 100 * 14]); if (p.length > 1) s = lp('M' + p.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') + `L${p[p.length - 1][0].toFixed(1)} 16L${p[0][0].toFixed(1)} 16z`, { f:tint(col, 22), c:col, w:1.4 }); }
  else if (e.key === 'atterberg' && w(o.wL, o.wP) && o.wP < o.wL) { const m = o.wL * 1.35, X = v => 3 + v / m * 40; s = lr(3, 6, X(o.wP) - 3, 7, { f:LV.sand }) + lr(X(o.wP), 6, X(o.wL) - X(o.wP), 7, { f:col, o:.65 }) + lr(X(o.wL), 6, 43 - X(o.wL), 7, { f:tint(LV.water, 45) }); }
  else if (e.key === 'oedo' && R.det && R.det.L && R.det.L.length > 2) { const A = R.det.L.concat(R.det.U || []), sm = A.map(r => r.x), ev = A.map(r => r.e), x0 = Math.min(...sm), x1 = Math.max(...sm), y0 = Math.min(...ev), y1 = Math.max(...ev), P = r => (3 + (r.x - x0) / ((x1 - x0) || 1) * 40).toFixed(1) + ' ' + (3 + (r.e - y0) / ((y1 - y0) || 1) * 12).toFixed(1); s = lp('M' + R.det.L.map(P).join('L'), { c:col, w:1.5 }) + ((R.det.U || []).length > 1 ? lp('M' + R.det.U.map(P).join('L'), { c:'var(--mut)', w:1.2, d:'2 2' }) : ''); }
  else if ((e.key === 'triax' || e.key === 'boite') && R.det && R.det.fit && R.det.fit.reg) { const rg = R.det.fit.reg, pts = e.key === 'triax' ? R.det.pts.map(p => [p.p, p.q]) : R.det.pts.map(p => [p.sn, p.tau]), xm = Math.max(...pts.map(p => p[0])) * 1.1, ym = Math.max(...pts.map(p => p[1]), rg.a + rg.b * xm) * 1.1, X = v => 3 + v / xm * 40, Y = v => 16 - Math.max(0, v) / ym * 13; s = lp(`M${X(0).toFixed(1)} ${Y(rg.a).toFixed(1)}L${X(xm).toFixed(1)} ${Y(rg.a + rg.b * xm).toFixed(1)}`, { c:col, w:1.5 }) + pts.map(p => lc(X(p[0]).toFixed(1), Y(p[1]).toFixed(1), 1.8, { f:col })).join(''); }
  else if (e.key === 'triax' && o.cu) { s = ll(3, 8, 43, 8, { c:col, w:1.6, d:'4 2' }) + lp('M12 14a8 8 0 0 1 16 0', { c:col, w:1.2 }); }
  return s ? `<svg class="lgl" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>` : '';
}

/* --- Liste : coupe-résumé du sondage sélectionné (lithologie, nappe, essais en place et de laboratoire) --- */
function sdOverview(sd, es){
  const st = (sd.strata || []).slice().sort((a, b) => a.top - b.top), lays = S.proj.layers || [], Ly = id => lays.find(x => x.id === id) || {};
  const ex = es.map(e => { const C = CATALOGUE[e.key], R = compute(e); return { e, C, lab:LABK.includes(e.key), z0:C.profile && R.rows && R.rows.length > 1 ? R.rows[0].z : e.z, z1:C.profile && R.rows && R.rows.length > 1 ? R.rows[R.rows.length - 1].z : e.z }; });
  const zmax = Math.max(2, st.length ? st[st.length - 1].base : 0, ...ex.map(x => x.z1 + .3));
  const T = 26, H = clamp(Math.round(zmax * 7), 100, 230), Y = z => T + z / zmax * H, W = 268, cx = 28, cw = 24, ax = 100, bx = 182;
  let g = lt(cx + cw / 2, 13, 'Sol', { a:'middle', s:10.5, w:700, c:'var(--ink)' }) + lt(ax, 13, 'En place', { a:'middle', s:10.5, w:700, c:'var(--ink)' }) + lt(bx + 20, 13, 'Laboratoire', { a:'middle', s:10.5, w:700, c:'var(--ink)' });
  const tk = niceTicks(0, zmax, Math.max(3, Math.round(H / 38)));
  tk.t.forEach(v => { g += ll(cx - 4, Y(v), cx, Y(v), { c:'var(--mut)' }) + lt(cx - 6, Y(v) + 3.5, v.toFixed(tk.dec).replace('.', ','), { a:'end', s:9.5 }); });
  if (st.length) st.forEach(s => { const y1 = Y(Math.max(0, s.top)), y2 = Y(Math.min(zmax, s.base)); g += `<g><title>${esc(Ly(s.layerId).name || 'Couche')} · ${fx(s.top, 2)} → ${fx(s.base, 2)} m</title>${lr(cx, y1, cw, y2 - y1, { f:Ly(s.layerId).color || '#ddd', c:'var(--ink)', w:.6 })}</g>`; });
  else g += lr(cx, Y(0), cw, H, { c:'var(--line2)', d:'3 3' });
  g += ll(cx - 4, Y(0), cx + cw + 4, Y(0), { c:'var(--ink)', w:1.6 });
  if (ok(sd.nappe) && sd.nappe < zmax) g += ll(cx - 2, Y(sd.nappe), W - 4, Y(sd.nappe), { c:LV.water, w:1, d:'4 3', o:.9 }) + lt(W - 6, Y(sd.nappe) - 3, 'nappe ' + fx(sd.nappe, 1) + ' m', { a:'end', s:9.5, c:LV.water });
  const place = (list, x0) => { let last = -99, k = 0; list.sort((a, b) => a.z0 - b.z0).forEach(it => { const y = Y(it.z0); if (y - last < 11) k++; else k = 0; last = y; it.px = x0 + k * 12; it.py = y; }); };
  const insitu = ex.filter(x => !x.lab), lab = ex.filter(x => x.lab);
  place(insitu, ax - 14); place(lab, bx);
  ex.forEach(x => {
    const col = TYPECOL[x.e.key] || '#888', sel = x.e.id === S.selE, fade = x.e.statut === 'ecarte' ? .35 : 1, tx = x.lab ? x.px : x.px, lbl = `${esc(x.C.short)} · ${fx(x.e.z, 2)} m`;
    let sh = '';
    g += ll(cx + cw, x.py, x.px - 5, x.py, { c:'var(--line)', w:.6 });
    if (x.C.profile && x.z1 > x.z0) sh = lp(`M${x.px} ${Y(x.z0)}V${Y(x.z1)}`, { c:col, w:4, o:fade }) + ll(x.px - 4, Y(x.z0), x.px + 4, Y(x.z0), { c:col, w:1.4 }) + ll(x.px - 4, Y(x.z1), x.px + 4, Y(x.z1), { c:col, w:1.4 });
    else if (x.lab) sh = lr(x.px - 5, x.py - 5, 10, 10, { r:2.5, f:col, c:sel ? 'var(--ink)' : 'var(--pan)', w:sel ? 2 : 1.2, o:fade });
    else sh = lc(x.px, x.py, 5, { f:col, c:sel ? 'var(--ink)' : 'var(--pan)', w:sel ? 2 : 1.2, o:fade });
    if (x.e.statut === 'revoir') sh += lc(x.px + 5, x.py - 5, 2.6, { f:LV.warn, c:'var(--pan)', w:.8 });
    g += `<g class="ovm" data-act="selE" data-id="${esc(x.e.id)}" data-k="${x.e.key}" role="button" tabindex="0" aria-label="${lbl}"><title>${lbl} · ${esc(STATUTS[x.e.statut] ? STATUTS[x.e.statut].l : '')}</title>${lc(x.px, x.py, 9, { f:'transparent' })}${sh}</g>`;
  });
  const nIn = insitu.length, nLab = lab.length, types = [...new Set(ex.map(x => x.e.key))];
  return `<div class="sdov"><svg viewBox="0 0 ${W} ${T + H + 6}" role="group" aria-label="Coupe-résumé du sondage ${esc(sd.name)}">${g}</svg><div class="cap"><span>${fx(zmax, 1)} m</span><span>${st.length} couche${st.length > 1 ? 's' : ''}</span><span>${nIn} en place</span><span>${nLab} labo</span></div><div class="lg">${types.map(k => `<span><i style="background:${TYPECOL[k] || '#888'}"></i>${esc(CATALOGUE[k].short)}</span>`).join('')}</div></div>`;
}

/* --- SPT : essai de pénétration au carottier fendu --- */
const SPTCL = [[0, 4, 'très lâche', '#D6684A'], [4, 10, 'lâche', '#E3A04A'], [10, 30, 'moyen', '#E6D27A'], [30, 50, 'dense', '#8DBB7A'], [50, 80, 'très dense', '#4F9C7C']];
function lvSpt(e, R){
  const P = e.par, col = TYPECOL.spt, N = R.out.N, refus = [P.n0, P.n1, P.n2].some(v => ok(v) && v > 50), n60 = n60Of(e, N);
  let g = '';
  /* schéma : mouton, tige, carottier en trois enfoncements de 15 cm */
  g += lr(78, 6, 52, 30, { r:4, f:'var(--line2)', c:'var(--ink)', w:1.5 }) + lt(104, 25, '63,5 kg', { a:'middle', s:11, w:700, c:'var(--ink)' });
  g += lr(99, 36, 10, 78, { f:'var(--ink)' }) + lr(86, 114, 36, 7, { r:2, f:'var(--line2)', c:'var(--ink)', w:1.2 });
  g += arrow(150, 34, 150, 12, col, 1.6) + ll(144, 34, 156, 34, { c:col, w:1.2 }) + lt(160, 26, 'chute 76 cm', { s:10.5, c:col });
  g += lr(30, 134, 150, 102, { f:tint(LV.soil, 55) }) + ll(30, 134, 180, 134, { c:'var(--ink)', w:1.8 }) + lr(94, 121, 20, 14, { f:'var(--ink)', o:.35 });
  const seg = [['N0', P.n0, 'amorçage', 'var(--line2)'], ['N1', P.n1, '', tint(col, 45)], ['N2', P.n2, '', tint(col, 70)]];
  seg.forEach((s, i) => { const y = 142 + i * 28; g += lr(92, y, 24, 26, { f:s[3], c:'var(--ink)', w:1.3, d:i ? '' : '3 2' }) + ll(120, y + 13, 134, y + 13, { c:'var(--mut)' }) + lt(138, y + 17, `${s[0]} · 15 cm`, { s:11, w:600, c:'var(--ink)' }); });
  g += lt(104, 252, 'Carottier fendu', { a:'middle', s:12, w:700, c:'var(--ink)' }) + lt(104, 267, 'battu sur 45 cm', { a:'middle', s:10.5 });
  /* coups par 15 cm */
  const bx = 290, by = 214, bh = 150, vmax = Math.max(50, ...[P.n0, P.n1, P.n2].filter(ok)), H = v => Math.min(v, vmax) / vmax * bh;
  g += lt(bx, 22, 'Coups par 15 cm', { s:12.5, w:700, c:'var(--ink)' });
  [0, 25, 50].forEach(v => { g += ll(bx - 6, by - H(v), bx + 190, by - H(v), { c:'var(--line)', w:.7 }) + lt(bx - 10, by - H(v) + 4, String(v), { a:'end', s:10.5 }); });
  [['N0', P.n0, 'non compté'], ['N1', P.n1, ''], ['N2', P.n2, '']].forEach(([k, v, n], i) => { const x = bx + 8 + i * 62; if (ok(v)) g += lr(x, by - H(v), 46, H(v), { f:i ? tint(col, i === 1 ? 50 : 80) : 'var(--line2)', c:'var(--ink)', w:1.2, d:i ? '' : '3 2' }) + lt(x + 23, by - H(v) - 6, fx(v, 0) + (v > 50 ? '' : ''), { a:'middle', s:13, w:700, m:1, c:'var(--ink)' }); g += lt(x + 23, by + 16, k, { a:'middle', s:11.5, w:700, c:'var(--ink)' }) + (n ? lt(x + 23, by + 29, n, { a:'middle', s:10 }) : ''); });
  g += ll(bx, by, bx + 190, by, { c:'var(--ink)', w:1.2 });
  if (ok(P.n1) && ok(P.n2)) g += lp(`M${bx + 70} ${by + 38}v6h108v-6`, { c:col, w:1.5 }) + lt(bx + 124, by + 60, 'N = N1 + N2', { a:'middle', s:12, w:700, c:col });
  /* résultat et compacité */
  const rx = 520, rw = 220;
  g += lr(rx, 12, rw, 62, { r:10, f:tint(col, 12) }) + lt(rx + 14, 34, 'N', { s:12, w:700, c:'var(--ink)' }) + lt(rx + 14, 62, refus ? 'refus' : fx(N, 0), { s:28, w:700, m:1, c:'var(--ink)' }) + lt(rx + rw - 14, 34, 'N60', { a:'end', s:12, w:700, c:'var(--ink)' }) + lt(rx + rw - 14, 62, refus ? '–' : fx(n60, 1), { a:'end', s:22, w:700, m:1, c:'var(--ink)' });
  g += lt(rx, 92, ok(P.er) ? (() => { const c = sptCoef(e); return c.cb * c.cs * c.cr !== 1 ? `N60 = N · CE · CB · CS · CR = N × ${fx(c.ce, 2)} × ${fx(c.cb, 2)} × ${fx(c.cs, 2)} × ${fx(c.cr, 2)}` : `N60 = N × ER / 60 = N × ${fx(P.er, 0)} / 60`; })() : 'N60 = N × ER / 60 : renseigner ER (%)', { s:10.5, m:1 });
  g += lt(rx, 116, 'Compacité (sols grenus)', { s:12, w:700, c:'var(--ink)' }) + lt(rx + rw, 116, 'repère indicatif', { a:'end', s:10 });
  const sx = v => rx + Math.min(v, 60) / 60 * rw; let k = '';
  SPTCL.forEach(c => { const a = sx(c[0]), b = sx(Math.min(c[1], 60)); k += lr(a, 144, b - a, 16, { f:c[3], c:'var(--pan)', w:1, o:.85 }); });
  [4, 10, 30, 50].forEach(v => { k += lt(sx(v), 139, String(v), { a:'middle', s:10 }); });
  g += k;
  if (ok(N)) { const x = sx(N); g += lp(`M${x} 162l-6.5 10h13z`, { f:'var(--ink)' }) + lt(x, 190, (SPTCL.find(c => N >= c[0] && N < c[1]) || SPTCL[4])[2], { a:x > rx + rw - 40 ? 'end' : x < rx + 40 ? 'start' : 'middle', s:12, w:700, c:'var(--ink)' }); }
  g += lt(rx, 224, 'Sols fins : lire N avec prudence', { s:10.5 }) + lt(rx, 238, '(ne pas déduire une cohésion directement)', { s:10.5 });
  if (refus) g += lr(rx, 250, rw, 22, { r:6, f:tint(LV.warn, 22) }) + lt(rx + 10, 265, 'Refus : plus de 50 coups pour 15 cm', { s:11, w:700, c:'var(--ink)' });
  return { title:'Essai de pénétration au carottier fendu', sub:'N = coups pour les deux derniers enfoncements de 15 cm', H:282, g, aria:`SPT : N ${refus ? 'refus' : fx(N, 0)}` };
}
function lvSptPlot(e, R, sd){
  const all = essaisOf(sd.id).filter(x => x.key === 'spt').map(x => { const P = x.par, o = compute(x).out, rf = [P.n0, P.n1, P.n2].some(v => ok(v) && v > 50); return { x, z:x.z, N:o.N, rf, has:ok(P.n1) && ok(P.n2) }; }).filter(r => r.has).sort((a, b) => a.z - b.z);
  if (!all.length) return `<div class="lv-empty">Saisir N1 et N2 pour situer cet essai dans le profil SPT du sondage.</div>`;
  const st = (sd.strata || []).slice().sort((a, b) => a.top - b.top), lays = S.proj.layers || [], Ly = id => lays.find(q => q.id === id) || {}, col = TYPECOL.spt;
  const zmax = Math.max(...all.map(r => r.z), st.length ? st[st.length - 1].base : 0, 4) * 1.04, W = 900, mt = 26, ph = 300, ml = 90, pw = 770, H = mt + ph + 40, NM = 60;
  const X = v => ml + Math.min(v, NM) / NM * pw, Y = z => mt + z / zmax * ph;
  let g = '';
  SPTCL.forEach(c => { g += lr(X(c[0]), mt, X(Math.min(c[1], NM)) - X(c[0]), ph, { f:c[3], o:.13 }); const w = X(Math.min(c[1], NM)) - X(c[0]); if (w > 50) g += lt(X(c[0]) + w / 2, mt - 8, c[2], { a:'middle', s:11, w:600, c:'var(--ink)' }); });
  g += lr(ml, mt, pw, ph, { c:'var(--line2)' });
  [0, 10, 20, 30, 40, 50, 60].forEach(v => { g += ll(X(v), mt, X(v), mt + ph, { c:'var(--line)', w:.7 }) + lt(X(v), mt + ph + 15, String(v), { a:'middle', s:11 }); });
  const tk = niceTicks(0, zmax, 7); tk.t.forEach(v => { if (v <= zmax) g += ll(ml - 4, Y(v), ml, Y(v), { c:'var(--mut)' }) + lt(ml - 8, Y(v) + 4, v.toFixed(tk.dec).replace('.', ','), { a:'end', s:11 }) + ll(ml, Y(v), ml + pw, Y(v), { c:'var(--line)', w:.5 }); });
  st.forEach(s => { const y1 = Y(Math.max(0, s.top)), y2 = Y(Math.min(zmax, s.base)); g += `<g><title>${esc(Ly(s.layerId).name || 'Couche')} · ${fx(s.top, 2)} → ${fx(s.base, 2)} m</title>${lr(ml - 38, y1, 14, y2 - y1, { f:Ly(s.layerId).color || '#ddd', c:'var(--ink)', w:.6 })}</g>`; });
  if (ok(sd.nappe) && sd.nappe < zmax) g += ll(ml, Y(sd.nappe), ml + pw, Y(sd.nappe), { c:LV.water, w:1.3, d:'5 3' }) + lt(ml + pw - 6, Y(sd.nappe) - 5, 'nappe ' + fx(sd.nappe, 1) + ' m', { a:'end', s:11, w:600, c:LV.water });
  const okp = all.filter(r => ok(r.N) || r.rf);
  const pt = r => [X(r.rf ? NM : r.N), Y(r.z)];
  const line = okp.map((r, i) => (i ? 'L' : 'M') + pt(r).map(v => v.toFixed(1)).join(' ')).join('');
  if (okp.length > 1) g += lp(line, { c:col, w:2, o:.8 });
  okp.forEach(r => { const [px, py] = pt(r), cur = r.x.id === e.id; g += `<g><title>${fx(r.z, 2)} m · ${r.rf ? 'refus' : 'N = ' + fx(r.N, 0)}</title>${r.rf ? lp(`M${px - 6} ${py - 6}l12 12M${px - 6} ${py + 6}l12 -12`, { c:LV.warn, w:2.4 }) : lc(px, py, cur ? 6.5 : 4.5, { f:cur ? col : 'var(--pan)', c:col, w:cur ? 2.5 : 2 })}</g>`; if (cur) g += lc(px, py, 11, { c:col, w:1.4 }) + lt(px + 16, py + 4, r.rf ? 'refus' : 'N = ' + fx(r.N, 0) + ' à ' + fx(r.z, 2) + ' m', { s:12, w:700, c:'var(--ink)', h:1, a:px > ml + pw - 140 ? 'end' : 'start' }); });
  g += lt(ml + pw / 2, H - 4, 'N (coups / 30 cm)', { a:'middle', s:11.5, c:'var(--ink)' }) + lt(14, mt + ph / 2, 'profondeur (m)', { a:'middle', s:11.5, c:'var(--ink)', t:`rotate(-90 14 ${mt + ph / 2})` });
  return `<svg class="lv" viewBox="0 0 ${W} ${H}" role="img" aria-label="Profil des N du SPT en fonction de la profondeur">${g}</svg>`;
}



function labViz(e){
  const C = CATALOGUE[e.key], sd = sdOf(e.sd), F = { w:lvW, granulo:lvGranulo, atterberg:lvAtterberg, oedo:lvOedo, triax:lvTriax, boite:lvBoite, spt:lvSpt }[e.key], PL = { granulo:lvGranuloPlot, oedo:lvOedoPlot }[e.key];
  if (!sd || !F) return null;
  const R = compute(e);
  const v = F(e, R, sd, C);
  return { title:v.title, sub:v.sub || '', W:v.W || 760, H:v.H, g:v.g, aria:v.aria, tc:TYPECOL[e.key], plot:PL ? PL(e, R, sd) : '' };
}
const GD_STRIP = { pressio:{ p:'Pl', gk:'pmt' }, cpt:{ p:'qc', gk:'cpt' }, pdg:{ p:'qd', gk:'dp' } };
const SEUIL_DEF = {
  pdg:{ l:'Pénétromètre dynamique', n:['meuble', 'moyen', 'compact', 'très compact'], p:'qd', P:{ qd:{ l:'qd', u:'MPa', t:[2, 5, 10], d:1, f:r => r.qd }, nd:{ l:'Nd10', u:'coups/10 cm', t:null, d:0, f:r => r.nd }, cr:{ l:'couple', u:'N·m', t:null, d:0, f:r => r.cr } } },
  cpt:{ l:'CPT', n:['mou', 'moyen', 'ferme', 'très ferme'], p:'qc', P:{ qc:{ l:'qc', u:'MPa', t:[1, 5, 15], d:1, f:r => r.qc }, fs:{ l:'fs', u:'MPa', t:null, d:3, f:r => r.fs }, u2:{ l:'u2', u:'kPa', t:null, d:0, f:r => r.u2 }, rf:{ l:'Rf = fs/qc', u:'%', t:[1, 2, 4], d:1, f:r => ok(r.fs) && r.qc > 0 ? r.fs / r.qc * 100 : null } } },
  pressio:{ l:'Pressiomètre', n:['mou', 'moyen', 'ferme', 'très ferme'], p:'Pl', P:{ Pn:{ l:'p*LM', u:'MPa', t:[0.4, 1.2, 2], d:2, f:o => plNet(o, o.p0) }, Pl:{ l:'pLM', u:'MPa', t:[0.4, 1.2, 3], d:2, f:o => o.Pl }, EM:{ l:'EM', u:'MPa', t:[5, 15, 40], d:1, f:o => o.EM }, Pf:{ l:'pfM', u:'MPa', t:null, d:2, f:o => o.Pf } } },
  forage:{ l:'Paramètres de forage', n:['très décomprimé', 'décomprimé', 'compact', 'horizon dur'], p:'Ir', pf:'CR', P:{ Ir:{ l:'Ir', u:'', t:[0.3, 0.5, 0.8], d:2, f:r => r.Ir }, Es:{ l:'Es : énergie spécifique (Teale)', u:'MJ/m³', t:null, d:1, f:r => r.Es }, Rdn:{ l:'Rd net = PO net · CR net / VIA', u:'', t:null, d:0, f:r => r.Rdn }, POn:{ l:'PO net', u:'bar', t:null, d:0, f:r => r.POn }, CRn:{ l:'CR net', u:'bar', t:null, d:0, f:r => r.CRn }, CR:{ l:'CR', u:'bar', t:null, d:0, f:r => r.CR }, VIA:{ l:'VIA', u:'m/h', t:null, d:0, f:r => r.VIA }, PO:{ l:'PO', u:'bar', t:null, d:0, f:r => r.PO }, PI:{ l:'PI', u:'bar', t:null, d:1, f:r => r.PI }, Id:{ l:'Id', u:'', t:null, d:1, f:r => r.Id } } } };
const interpCol = (i, n) => { const a = [239, 227, 189], b = [122, 82, 48], t = n > 1 ? i / (n - 1) : 0; return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * t).toString(16).padStart(2, '0')).join(''); };
const interpDark = (i, n) => n > 1 && i / (n - 1) > 0.45;
function seuilGet(k, pOv, raw){ const r = seuilGet0(k, pOv); if (raw || pOv || !GD_STRIP[k]) return r; let q = {}; try { q = (S.seuils || {}); } catch (x) { /* ignoré */ }
  if (q[k] && q[k].mode === 'perso') return r; const d = SEUIL_DEF[k]; return Object.assign({}, r, { guide:true, k0:k, gk:GD_STRIP[k].gk, p:GD_STRIP[k].p, P:d.P[GD_STRIP[k].p], t:d.P[GD_STRIP[k].p].t }); }
function gdStripCls(g, vals){                                       // classe du guide ISO 22476 d'après la lithologie de la couche au milieu du segment
  const fb = seuilCls(seuilGet(g.k0, g.p), vals);
  return (m, seg) => { const z = seg ? (seg.top + seg.base) / 2 : null, nm = GD_SD && ok(z) ? lithoAt(GD_SD, z) : '', fam = gdFam(nm), G = GD_GRID[g.gk], gr = g.gk === 'dp' ? G.all : (fam && G[fam]);
    if (!gr) return fb(m); const c = gdCls(gr, m), i = gr.n.indexOf(c); return [i, (g.gk === 'dp' ? '' : GD_FAM[fam] + ' : ') + c, gr.n.length]; };
}
function seuilGet0(k, pOv){ let q = {}; try { q = (S.seuils || {}); } catch (x) { /* ignoré */ }
  const d = SEUIL_DEF[k], u = q[k] || {}, pk = pOv && d.P[pOv] ? pOv : (u.p && d.P[u.p] ? u.p : d.p), P = d.P[pk], bt = u.byP && u.byP[pk];
  return { p:pk, P, t:Array.isArray(bt) && bt.length === 3 && bt.every(ok) ? bt : (u.byP && pk in u.byP ? null : P.t), n:Array.isArray(u.n) && u.n.length === 4 ? u.n.map((x, i) => String(x || '').trim() || d.n[i]) : d.n, l:d.l }; }
function seuilCls(g, vals){ if (g.guide) return gdStripCls(g, vals); let t = g.t; if (!t) { const v = vals.filter(ok).sort((a, b) => a - b), n = v.length; t = n ? [v[Math.floor(n / 3)], v[Math.floor(n * 2 / 3)], v[Math.min(n - 1, Math.floor(n * .92))]] : [1, 2, 3]; } return m => m < t[0] ? [0, g.n[0]] : m < t[1] ? [1, g.n[1]] : m < t[2] ? [2, g.n[2]] : [3, g.n[3]]; }
function seuilStrip(k, rows, x, w, Y, z0, z1, mt, H, mb){ let g = seuilGet(k); if (SEUIL_DEF[k].pf && !rows.some(r => ok(g.P.f(r)))) g = seuilGet(k, SEUIL_DEF[k].pf); const P = g.P; return interpDraw(interpSegs(rows, P.f, g.guide ? gdBounds() : null), seuilCls(g, rows.map(P.f)), x, w, Y, z0, z1, mt, H, mb, 'Couches (' + P.l + ')', P.u, P.d, g.guide ? 'guide ISO 22476' : ''); }
/* étendue en profondeur de chaque essai ponctuel : milieu entre essais voisins, mais arrêtée à la limite de couche pour que la bande suive la lithologie tracée sur la courbe */
function gdExt(zs){ const st = GD_SD ? (GD_SD.strata || []).slice().sort((a, b) => a.top - b.top) : [], si = z => { let k = st.findIndex(q => z >= q.top && z < q.base); return k < 0 ? st.length - 1 : k; };
  return zs.map((z, i) => { let lo = i ? (zs[i - 1] + z) / 2 : z, hi = i < zs.length - 1 ? (z + zs[i + 1]) / 2 : z;
    if (st.length) { const k = si(z); if (i && si(zs[i - 1]) !== k) lo = st[k].top; if (i < zs.length - 1 && si(zs[i + 1]) !== k) hi = st[k].base; } return [lo, hi]; }); }
/* bandes d'essais ponctuels : une par couche (haut et bas = limites de couche tracées sur la courbe), scindées seulement si la classe change dans la couche */
function gdBlocks(Q, cls){
  const st = GD_SD ? (GD_SD.strata || []).slice().sort((a, b) => a.top - b.top) : []; if (!st.length) return Q.map(o => ({ top:o.z, base:o.z, m:o.v }));
  const out = []; st.forEach((q, k) => { const P = Q.filter(o => (o.z >= q.top && o.z < q.base) || (k === st.length - 1 && o.z >= q.base)); if (!P.length) return;
    const grp = []; P.forEach(o => { const c = cls(o.v, { top:o.z, base:o.z })[1], l = grp[grp.length - 1]; if (l && l.c === c) l.pts.push(o); else grp.push({ c, pts:[o] }); });
    const zb = Math.max(q.base, P[P.length - 1].z);
    grp.forEach((g, gi) => { const lo = gi ? (grp[gi - 1].pts[grp[gi - 1].pts.length - 1].z + g.pts[0].z) / 2 : q.top, hi = gi < grp.length - 1 ? (g.pts[g.pts.length - 1].z + grp[gi + 1].pts[0].z) / 2 : zb; out.push({ top:lo, base:hi, m:mean(g.pts.map(p => p.v)), ex:true }); }); });
  return out;
}
const gdBounds = () => GD_SD ? (GD_SD.strata || []).map(q => q.base) : [];
/* interprétation automatique des couches (segmentation de la mesure), bande à droite du profil */
function interpSegs(rows, f, bounds){
  const P = rows.filter(r => ok(f(r))).map(r => [r.z, f(r)]); if (P.length < 6) return [];
  const n = P.length, c1 = [0], c2 = [0]; P.forEach(p => { c1.push(c1[c1.length - 1] + p[1]); c2.push(c2[c2.length - 1] + p[1] * p[1]); });
  const sse = (a, b) => { const m = b - a; if (m <= 0) return 0; const s1 = c1[b] - c1[a]; return c2[b] - c2[a] - s1 * s1 / m; };
  const dz = (P[n - 1][0] - P[0][0]) / Math.max(1, n - 1) || 0.1, mn = Math.max(3, Math.ceil(0.5 / dz)), out = [];
  const rec = (a, b, d) => { const tot = sse(a, b); let best = null; if (d < 4 && b - a >= 2 * mn && tot > 0) for (let k = a + mn; k <= b - mn; k++) { const v = sse(a, k) + sse(k, b); if (!best || v < best.v) best = { k, v }; }
    if (best && (tot - best.v) / tot > 0.16 && out.length < 12) { rec(a, best.k, d + 1); rec(best.k, b, d + 1); } else out.push([a, b]); };
  rec(0, n, 0);
  let cuts = out; if (bounds && bounds.length) { cuts = []; out.forEach(([a, b]) => { let s0 = a; bounds.forEach(zb => { for (let i = s0 + 1; i < b; i++) if (P[i - 1][0] < zb && P[i][0] >= zb) { cuts.push([s0, i]); s0 = i; break; } }); cuts.push([s0, b]); }); }
  return cuts.map(([a, b]) => ({ top:P[a][0], base:P[b - 1][0], m:(c1[b] - c1[a]) / (b - a) }));
}
function interpStrip(rows, f, cls, x, w, Y, z0, z1, mt, H, mb, title, unit, dec){ return interpDraw(interpSegs(rows, f), cls, x, w, Y, z0, z1, mt, H, mb, title, unit, dec); }
/* libellé centré dans une bande : retour à la ligne selon la largeur, groupe centré verticalement, éléments omis si la bande est trop basse */
function interpLabel(cx, ya, h, w, fam, nm, val, col){
  const wrap = (t, fs) => { const mx = Math.max(6, Math.floor((w - 8) / (fs * 0.56))), out = []; let cur = ''; String(t).split(/\s+/).forEach(wd => { if (cur && (cur + ' ' + wd).length > mx) { out.push(cur); cur = wd; } else cur = cur ? cur + ' ' + wd : wd; }); if (cur) out.push(cur); return out; };
  const mk = parts => parts.map(p => wrap(p[0], p[1]).map(l => ({ t:l, fs:p[1], b:p[2] }))).flat(), tot = L => L.reduce((a, l) => a + l.fs * 1.25, 0);
  const sets = [mk([[fam, 9, 0], [nm, 10.5, 1], [val, 10, 0]].filter(p => p[0])), mk([[nm, 10.5, 1], [val, 10, 0]]), mk([[nm, 10, 1]]), mk([[nm, 8.5, 1]])];
  const L = sets.find(S0 => tot(S0) <= h - 4); if (!L) return '';
  let y = ya + h / 2 - tot(L) / 2; return L.map(l => { y += l.fs * 1.25; return `<text x="${cx}" y="${(y - l.fs * 0.28).toFixed(1)}" text-anchor="middle" style="font-size:${l.fs}px;font-weight:${l.b ? 700 : 400};fill:${col}">${l.t}</text>`; }).join('');
}
function interpDraw(segs0, cls, x, w, Y, z0, z1, mt, H, mb, title, unit, dec, sub){
  const segs = []; segs0.filter(q => q.base > z0 && q.top < z1).forEach(q => { const l = segs[segs.length - 1]; if (l && !q.ex && !l.ex && cls(l.m, l)[1] === cls(q.m, q)[1]) { const a = l.base - l.top + 1e-6, b = q.base - q.top + 1e-6; l.m = (l.m * a + q.m * b) / (a + b); l.base = q.base; } else segs.push({ top:q.top, base:q.base, m:q.m, ex:q.ex }); }); let g = `<text x="${x + w / 2}" y="${mt - 24}" text-anchor="middle" style="fill:var(--ink);font-weight:600">${title}</text><text x="${x + w / 2}" y="${mt - 10}" text-anchor="middle" style="font-size:10px">${sub || 'interprétation auto'}</text>`;
  g += `<rect x="${x}" y="${mt}" width="${w}" height="${H - mt - mb}" fill="var(--pan)" class="fr"/>`;
  if (!segs.length) return g + `<text x="${x + w / 2}" y="${mt + 20}" text-anchor="middle" style="font-size:10px">mesures insuffisantes</text>`;
  segs.forEach((q, i) => { const ta = q.ex ? q.top : i ? (segs[i - 1].base + q.top) / 2 : z0, tb = q.ex ? q.base : i < segs.length - 1 ? (q.base + segs[i + 1].top) / 2 : z1, ya = Y(Math.max(ta, z0)), yb = Y(Math.min(tb, z1)), c = cls(q.m, q), h = yb - ya, nC = c[2] || 4, dk = interpDark(c[0], nC), tc = dk ? '#fff' : '#3a2e18', pp = String(c[1]).split(' : '), fam = pp.length > 1 ? pp[0] : '', nm = pp[pp.length - 1];
    g += `<g><title>${fx(ta, 2)} → ${fx(tb, 2)} m · ${c[1]} · moyenne ${fx(q.m, dec)} ${unit}</title><rect x="${x}" y="${ya}" width="${w}" height="${h}" fill="${interpCol(c[0], nC)}" stroke="var(--pan)" stroke-width="1.5"/>`
      + interpLabel(x + w / 2, ya, h, w, fam, nm, fx(q.m, dec) + ' ' + unit, tc) + '</g>'; });
  return g;
}
let PV_H = null, PV_KEEP = null, PV_T = 0;
const FETAL = { d:{ l:'Étalonnage début', c:'#7c3aed' }, f:{ l:'Étalonnage fin', c:'#dc2626' } };
const etalRows = (q, id) => (q.rows || []).filter(r => ok(r.z)).map(r => ({ z:r.z, VIA:ok(r.VIA) ? r.VIA : null, PO:ok(r.PO) ? r.PO : null, CR:ok(r.CR) ? r.CR : null, PI:ok(r.PI) ? r.PI : null, Id:ok(r.PO) && ok(r.CR) && ok(r.VIA) && r.VIA > 0 ? r.PO * r.CR / r.VIA : null }));
const EQ_MAT = { ciment:{ l:'Ciment', c:'#b9b9b9' }, bentonite:{ l:'Bentonite', c:'#8b6f4e' }, sable:{ l:'Sable et gravier (massif filtrant)', c:'#e8b84a' }, deblais:{ l:'Déblais / remblai', c:'#d9cfbd' } };
const EQ_TUB = { plein:'Tube plein', crepine:'Crépine', tete:'Tube de tête' };
const EQ_TC = { plein:'#2e9e3e', crepine:'#2e9e3e', tete:'#2e9e3e' };
const EQ_DEFC = { ciment:'#b9b9b9', bentonite:'#8b6f4e', sable:'#e8b84a', deblais:'#d9cfbd', plein:'#2e9e3e', crepine:'#2e9e3e' };
function eqColSet(k, v, keep){ if (EQ_MAT[k]) EQ_MAT[k].c = v; else { EQ_TC[k] = v; if (k === 'plein') EQ_TC.tete = v; } if (keep) return; try { const q = JSON.parse(localStorage.getItem('dep.eqcol') || '{}'); q[k] = v; localStorage.setItem('dep.eqcol', JSON.stringify(q)); } catch (x) { /* ignoré */ } }
(() => { try { const q = JSON.parse(localStorage.getItem('dep.eqcol') || '{}'); Object.keys(q).forEach(k => { if (EQ_DEFC[k] && /^#[0-9a-f]{6}$/i.test(q[k])) eqColSet(k, q[k], true); }); } catch (x) { /* ignoré */ } })();

const eqHas = sd => !!(sd && sd.equip && ((sd.equip.tubes || []).length || (sd.equip.fills || []).length || (sd.equip.eau || []).length));
function eqDraw(sd, x, w, Y, z0, z1, pre, lbl){
  const q = sd.equip; if (!q) return ''; const cx = x + w / 2, wo = w * .8, wt = w * .46, cl = (a, b) => [Math.max(a, z0), Math.min(b, z1)], e2 = esc;
  let s = `<defs><pattern id="eqcr${pre}" width="1.2" height="1.2" patternUnits="userSpaceOnUse"><rect width="1.2" height="1.2" fill="${EQ_TC.crepine}"/><circle cx=".6" cy=".6" r=".3" fill="#d7f5d9"/></pattern></defs>`;
  (q.fills || []).forEach(f => { const [a, b] = cl(f.z0, f.z1); if (!(b > a)) return; const m = EQ_MAT[f.m] || EQ_MAT.ciment; s += `<rect x="${cx - wo / 2}" y="${Y(a)}" width="${wo}" height="${Y(b) - Y(a)}" fill="${m.c}" stroke="#666" stroke-width=".12"><title>${e2(m.l)} · ${fx(f.z0, 2)}–${fx(f.z1, 2)} m</title></rect>`; });
  let zb = null; (q.tubes || []).forEach(t => { const [a, b] = cl(t.z0, t.z1); zb = zb === null ? t.z1 : Math.max(zb, t.z1); if (!(b > a)) return; const h = Y(b) - Y(a);
    s += `<rect x="${cx - wt / 2}" y="${Y(a)}" width="${wt}" height="${h}" fill="${t.t === 'crepine' ? `url(#eqcr${pre})` : (EQ_TC[t.t] || EQ_TC.plein)}" stroke="#14331a" stroke-width=".25"><title>${e2(EQ_TUB[t.t] || '')}${t.d ? ', ø ' + e2(t.d) : ''} · ${fx(t.z0, 2)}–${fx(t.z1, 2)} m</title></rect>`;
    if (lbl !== false && h > 8) { const ym = (Y(a) + Y(b)) / 2, nm = (EQ_TUB[t.t] || '') + (t.d ? ' ø' + t.d : ''), full = nm + ' · ' + fx(t.z0, 1) + '–' + fx(t.z1, 1) + ' m', tx = full.length * 1.25 < h - 3 ? full : nm.length * 1.25 < h - 3 ? nm : (EQ_TUB[t.t] || '').slice(0, 4) + '.'; s += `<text x="${cx + .85}" y="${ym}" font-size="2.3" font-weight="700" text-anchor="middle" transform="rotate(-90 ${cx + .85} ${ym})" fill="#fff" stroke="#0f3d1a" stroke-width=".55" paint-order="stroke" stroke-linejoin="round">${e2(tx)}</text>`; } });
  if (q.fond !== false && zb !== null && zb >= z0 && zb <= z1) s += `<path d="M${cx - wt / 2} ${Y(zb)}h${wt}l-.8 1.6h${-(wt - 1.6)}z" fill="#9a9a9a" stroke="#444" stroke-width=".2"/>`;
  if (q.capot === 'bouche') s += `<ellipse cx="${cx}" cy="${Y(Math.max(0, z0))}" rx="${wt / 2}" ry="1" fill="#6b4a1e" stroke="#333" stroke-width=".2"/>`;
  else if (q.capot === 'affleurant') s += `<rect x="${cx - wo / 2 - 1}" y="${Y(Math.max(0, z0)) - 1.4}" width="${wo + 2}" height="1.4" fill="#555"/>`;
  (q.eau || []).forEach(v => { if (!(v.z >= z0 && v.z <= z1)) return; const y = Y(v.z); s += `<g><line x1="${x}" x2="${x + w}" y1="${y}" y2="${y}" stroke="#1d4ed8" stroke-width=".25" stroke-dasharray="1.2 .8"/><path d="M${x + .6} ${y}l1.6 -1.2v2.4z" fill="#1d4ed8"/>${(() => { const d1 = fx(v.z, 2) + ' m', d2 = v.date ? coupeDate(v.date).slice(0, 6) + coupeDate(v.date).slice(8, 10) : '', wl = Math.max(d1.length * 1.15, d2.length * 1.0) + 1.6, hl = d2 ? 6.4 : 3.6; return `<rect x="${x + w - wl - .3}" y="${y - hl / 2}" width="${wl}" height="${hl}" rx=".8" fill="#fff" fill-opacity=".94" stroke="#1d4ed8" stroke-width=".18"/><text x="${x + w - .3 - wl / 2}" y="${d2 ? y - .5 : y + .8}" font-size="2.1" font-weight="700" text-anchor="middle" fill="#1d4ed8">${e2(d1)}</text>${d2 ? `<text x="${x + w - .3 - wl / 2}" y="${y + 2.4}" font-size="1.9" text-anchor="middle" fill="#1d4ed8">${e2(d2)}</text>` : ''}`; })()}</g>`; });
  return s;
}
const FTOOLS = {
  tariere:{ l:'Tarière', d:'<path d="M12 2v17"/><path d="M6.5 5.2q5.5 1.6 11 0M6.5 9.2q5.5 1.6 11 0M6.5 13.2q5.5 1.6 11 0M6.5 17q5.5 1.6 11 0"/><path d="M9.2 19.6l2.8 3.2 2.8-3.2z"/>' },
  tricone:{ l:'Tricône', d:'<path d="M9 2h6v4l3 2v3H6V8l3-2z"/><path d="M5 12.5l3.2 8.5 3.8-1.6V12.5zM12 12.5v6.9l3.8 1.6 3.2-8.5z"/><path d="M9.5 21l2.5-3 2.5 3"/>' },
  carottier:{ l:'Carottier', d:'<path d="M7 2v15M17 2v15M7 2h10"/><path d="M7 17l1.7 4.5 1.65-4.5 1.65 4.5 1.65-4.5 1.65 4.5 1.7-4.5"/><path d="M10.2 4v12.5M13.8 4v12.5" stroke-dasharray="1.5 1.5"/>' },
  mft:{ l:'Marteau fond de trou', d:'<path d="M9.5 2h5v5h-5z"/><path d="M7 7h10v9H7z"/><path d="M7 16q5 7 10 0"/><circle cx="9.6" cy="19" r=".8"/><circle cx="12" cy="20.4" r=".8"/><circle cx="14.4" cy="19" r=".8"/><path d="M10.2 9.5v4M13.8 9.5v4" stroke-dasharray="1.2 1.2"/>' },
  lames:{ l:'Trépan à lames (PDC)', d:'<path d="M10 2h4v5h-4z"/><path d="M12 7L5.5 18l3.2 3.5M12 7l6.5 11-3.2 3.5M12 7v14.5"/><path d="M5.5 18h13"/>' },
  battage:{ l:'Battage / pointe', d:'<path d="M9 2h6v7H9z"/><path d="M12 9v5"/><path d="M8 14h8l-4 8z"/><path d="M9.5 5.5h5"/>' },
  pelle:{ l:'Pelle mécanique', d:'<path d="M2 22h12M3 22v-3h10v3"/><path d="M4.5 19v-4.5h5V19"/><path d="M8.5 14.5L12.5 5l5.5 3.5"/><path d="M18 8.5l2.2 8"/><path d="M20.2 16.5l-3.4 3.2h5.2z"/>' },
  manuel:{ l:'Outils manuels (pioche, pelle…)', d:'<path d="M4.5 21L16 6.5"/><path d="M11 3.5q7-.5 9.5 6"/><path d="M19.5 21L9 7.5"/><path d="M5.2 3.2L2.8 8.4 7.4 10l2.4-4.7z"/>' }
};
const toolIc = (k, px, col) => FTOOLS[k] ? `<svg class="ftool" viewBox="0 0 24 24" width="${px || 22}" height="${px || 22}" fill="none" stroke="${col || 'currentColor'}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${FTOOLS[k].d}</svg>` : '';
const toolOf = (sd, meta) => { if (sd && sd.outil && FTOOLS[sd.outil.k]) return sd.outil.k; const t = String((meta && meta.outil) || '').toLowerCase(); return /pelle|pelleteuse|rétro|retro|tranch/.test(t) && !/manuel/.test(t) ? 'pelle' : /manuel|pioche|bêche|beche/.test(t) ? 'manuel' : /tari/.test(t) ? 'tariere' : /tric|molette/.test(t) ? 'tricone' : /carott/.test(t) ? 'carottier' : /mft|marteau|fond de trou/.test(t) ? 'mft' : /pdc|lame|trépan|trepan/.test(t) ? 'lames' : /batt|pointe/.test(t) ? 'battage' : ''; };

const coupeTicks = t => {
  const a = t.min, b = t.max, rng = b - a; if (!(rng > 0)) return [];
  const kk = t.K || {}; let st = ok(kk.tick) && kk.tick > 0 ? kk.tick : 0;
  if (!st) { const tgt = Math.max(2, Math.floor((t.w - 2) / 9)), p10 = Math.pow(10, Math.floor(Math.log10(rng / tgt))); st = [1, 2, 2.5, 5, 10, 20, 25, 50].map(f => f * p10).find(x => Math.floor(rng / x + 1e-9) + 1 <= tgt) || rng; }
  if (rng / st > 60) st = rng / 60;
  const dec = Math.max(0, Math.min(4, Math.ceil(-Math.log10(st) - 1e-9))), v = [];
  for (let k = Math.ceil(a / st - 1e-9); k * st <= b + st * 1e-9; k++) v.push(Number((k * st).toFixed(6)));
  const out = v.map(x => ({ v:x, dec }));
  if (!out.length || out[0].v - a > st * 0.5) out.unshift({ v:a, dec });
  if (b - out[out.length - 1].v > st * 0.5) out.push({ v:b, dec });
  return out;
};
const niceMax = v => { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };
const INTERP_PAL = ['#efe3bd', '#dcc387', '#b98d52', '#7a5230'];
function coupeInterp(es){
  const out = [];
  [['forage', 'Forage', 'mwd', 'cr'], ['pdg', 'PDG', 'in', 'qd'], ['cpt', 'CPT', 'in', 'qc'], ['pressio', 'Pressio.', 'pm', 'sh']].forEach(([k, sh, grp, after]) => {
    const L = es.filter(e => e.key === k); if (!L.length) return;
    GD_SD = sdOf(L[0].sd); const g = seuilGet(k), P = g.P, sets = [];
    if (k === 'pressio') {
      const Q = L.map(e => ({ z:e.z, v:P.f(compute(e).out) })).filter(o => ok(o.z) && ok(o.v)).sort((a, b) => a.z - b.z);
      if (Q.length) sets.push({ pt:true, ex:!!g.guide, Qp:Q, segs:Q.map(o => ({ top:o.z, base:o.z, m:o.v })), vals:Q.map(o => o.v) });
    } else L.forEach(e => { const rows = (compute(e).rows || []).filter(r => ok(r.z)); sets.push({ pt:false, segs:interpSegs(rows, P.f, g.guide ? gdBounds() : null), vals:rows.map(P.f).filter(ok) }); });
    sets.forEach((set, si) => {
      if (!set.segs.length) return;
      const cls = seuilCls(g, set.vals), mg = []; if (set.ex) set.segs = gdBlocks(set.Qp.map(o => ({ z:o.z, v:o.v })), cls);
      set.segs.forEach(q => { const l = mg[mg.length - 1], c = cls(q.m, q); if (l && !set.ex && l.c[1] === c[1]) { const a = l.base - l.top + 1e-6, b = q.base - q.top + 1e-6; l.m = (l.m * a + q.m * b) / (a + b); l.base = q.base; } else mg.push({ top:q.top, base:q.base, m:q.m, c }); });
      mg.forEach((q, i) => { q.ta = set.ex ? q.top : i ? (mg[i - 1].base + q.top) / 2 : (set.pt ? q.top - 0.5 : q.top); q.tb = set.ex ? q.base : i < mg.length - 1 ? (q.base + mg[i + 1].top) / 2 : (set.pt ? q.base + 0.5 : q.base); });
      out.push({ id:'i_' + k + (sets.length > 1 ? '_' + (si + 1) : ''), grp, after, kind:'interp', title:'Couches ' + sh + (sets.length > 1 ? ' ' + (si + 1) : ''), unit:'sur ' + P.l, fixed:18, pts:[], series:[], isegs:mg, dec:P.d, u:P.u });
    });
  });
  return out;
}
/* libellé des essais écartés sur la coupe (réglage « Essais écartés ») : '' = non affichés */
const coupeEcLab = C => (C && C.ecart === '__autre' ? String(C.ecartTxt || '').trim() : (C && C.ecart) || '');
const EC_GRP = { pressio:'pm', forage:'mwd', cpt:'in', spt:'in', pdg:'in', scisso:'in', w:'in', atterberg:'in' };
function coupeTracks(sd, all, offE, ecLab){
  /* essais écartés avec un libellé : leurs valeurs ne sont pas tracées, le libellé est écrit à leur profondeur */
  const ecs = ecLab ? S.dep.essais.filter(e => e.sd === sd.id && e.statut === 'ecarte' && !(offE && offE[e.id]) && ok(e.z)) : [];
  const es = S.dep.essais.filter(e => e.sd === sd.id && (all || e.statut === 'retenu') && !(ecLab && e.statut === 'ecarte') && !(offE && offE[e.id])), T = [];
  const c = ['#1d4ed8', '#dc2626', '#059669', '#9333ea', '#d97706'];
  const via = [], po = [], pi = [], cr = [], em = [], pf = [], pl = [], sh = [], rat = [], obs = [], qc = [], fs = [], N = [], qd = [], vcu = [], vcr = [], w = [], wl = [], wp = [], ann = [], iann = [];
  let zEnd = null, zStart = null; const cal = {}, etl = {}, mz = { vides:[], decomp:[], tiges:[] };   // mz : zones MWD (vides francs, terrains décomprimés) et ajouts de tiges, reportés sur les pistes de forage
  es.forEach(e => {
    const R = compute(e), z = e.z;
    if (e.key === 'pressio') {
      const p0 = ok(R.p0) ? R.p0 : 0, ex = !!(R.pl && (R.pl.mode === 'extrapolée' || R.pl.mode === 'dernier palier')), pn = plNet(R.out, p0), pfn = pfNet(R.out, p0);
      if (ok(pn)) pl.push({ eid:e.id, z, v:pn, pre:ex ? '> ' : '' }); if (ok(pfn)) pf.push({ eid:e.id, z, v:pfn, pre:'' }); if (ok(R.out.EM)) em.push({ eid:e.id, z, v:R.out.EM, pre:'' });
      if (ok(R.p0)) sh.push({ eid:e.id, z, v:R.p0, pre:'' });
      if (ok(R.out.EM) && ok(pn) && pn > 0) rat.push({ eid:e.id, z, t:(ex ? '<' : '') + fx(R.out.EM / pn, 1) });
      if (e.com && e.com.trim()) obs.push({ eid:e.id, z, t:e.com.trim() });
    }
    else if (e.key === 'cpt') R.rows.forEach(r => { qc.push({ eid:e.id, z:r.z, v:r.qc }); if (ok(r.fs)) fs.push({ eid:e.id, z:r.z, v:r.fs * 100 }); });
    else if (e.key === 'spt' && ok(R.out.N)) N.push({ eid:e.id, z, v:R.out.N });
    else if (e.key === 'pdg') R.rows.forEach(r => { if (ok(r.qd)) qd.push({ eid:e.id, z:r.z, v:r.qd }); });
    else if (e.key === 'scisso') R.rows.forEach(r => { if (ok(r.cu)) vcu.push({ eid:e.id, z:r.z, v:r.cu }); if (ok(r.cur)) vcr.push({ eid:e.id, z:r.z, v:r.cur }); });
    else if (e.key === 'forage') R.rows.forEach(r => { if (ok(r.VIA)) via.push({ eid:e.id, z:r.z, v:r.VIA }); if (ok(r.PO)) po.push({ eid:e.id, z:r.z, v:r.PO }); if (ok(r.PI)) pi.push({ eid:e.id, z:r.z, v:r.PI }); if (ok(r.CR)) cr.push({ eid:e.id, z:r.z, v:r.CR });
      if (ok(r.z)) { zEnd = zEnd === null ? r.z : Math.max(zEnd, r.z); zStart = zStart === null ? r.z : Math.min(zStart, r.z); } });
    if (e.key === 'forage') { const zz = R.rows.filter(r => ok(r.z)).map(r => r.z); ['VIA', 'PO', 'PI', 'CR'].forEach(k => { const d = e.par['c' + k + 'd'], f = e.par['c' + k + 'f']; if ((ok(d) || ok(f)) && zz.length) cal[k] = { d:ok(d) ? d : f, f:ok(f) ? f : d, zs:Math.min(...zz), ze:Math.max(...zz) }; }); if (zz.length && e.etal) ['d', 'f'].forEach(ph => { const q = e.etal[ph]; if (!q) return; let ER = etalRows(q); if (!ER.length) return; if (ph === 'f') { const sh = Math.max(...zz) - Math.max(...ER.map(r => r.z)); ER = ER.map(r => Object.assign({}, r, { z:r.z + sh })); } ['VIA', 'PO', 'PI', 'CR'].forEach(k => { const pt = ER.filter(r => ok(r[k])).map(r => ({ z:r.z, v:r[k] })); if (pt.length > 1) (etl[k] = etl[k] || []).push({ ph, pts:pt }); }); }); }
    if (e.key === 'forage' && R.rows.length > 1) { const A = mwdAnnot(e, R.rows.map(r => Object.assign({}, r))); A.vides.forEach(v => mz.vides.push([v[0], v[1]])); (A.decomp || []).forEach(d => mz.decomp.push([d[0], d[1], !!d[2]])); (A.tiges || []).forEach(t => mz.tiges.push(t)); }
    if (e.key === 'w' && ok(R.out.w)) w.push({ eid:e.id, z, v:R.out.w });
    else if (e.key === 'atterberg') { if (ok(R.out.wL)) wl.push({ eid:e.id, z, v:R.out.wL }); if (ok(R.out.wP)) wp.push({ eid:e.id, z, v:R.out.wP }); if (ok(R.out.IP)) { const cl = IPCL(R.out.IP), gp = R.out.IP < 12 ? 'faible' : R.out.IP < 25 ? 'moyen' : R.out.IP < 40 ? 'élevé' : 'très élevé'; iann.push({ eid:e.id, z, t:`IP ${fx(R.out.IP, 0)} · ${cl[1]} · gonfl. ${gp}` }); } }
    else if (e.key === 'oedo' && ok(R.out.sigp)) ann.push({ eid:e.id, z, t:`Œdomètre : σ'p ${fx(R.out.sigp, 0)} kPa · Cc ${fx(R.out.Cc, 2)}` });
    else if (e.key === 'triax') ann.push({ eid:e.id, z, t:'Triaxial : ' + (ok(R.out.cu) ? `cu ${fx(R.out.cu, 0)} kPa` : `c' ${fx(R.out.c, 0)} kPa · φ' ${fx(R.out.phi, 0)}°`) });
    else if (e.key === 'boite' && ok(R.out.c)) ann.push({ eid:e.id, z, t:`Boîte : c' ${fx(R.out.c, 0)} kPa · φ' ${fx(R.out.phi, 0)}°` });
    else if (e.key === 'proctor' && ok(R.out.wopt)) ann.push({ eid:e.id, z, t:`Proctor ${e.par.mode === 'OPM' ? 'modifié' : 'normal'} : w ${fx(R.out.wopt, 1)} % · ρd max ${fx(R.out.rhodmax, 2)}` });
    else if (e.key === 'cbr' && (ok(R.out.CBR) || ok(R.out.IPI))) ann.push({ eid:e.id, z, t:ok(R.out.IPI) ? `IPI ${fx(R.out.IPI, 0)} %` : `CBR ${fx(R.out.CBR, 0)} %${e.par.type === 'CBRs' ? ' (immergé)' : ''}` });
    else if (e.key === 'granulo' && ok(R.out.p80)) ann.push({ eid:e.id, z, t:`Granulométrie : <80 µm ${fx(R.out.p80, 0)} %` });
  });
  const srt = a => a.sort((x, y) => x.z - y.z);
  const add1 = (id, grp, kind, title, unit, pts, extra) => { if (pts.length) T.push(Object.assign({ id, grp, kind, title, unit, pts:srt(pts), series:[] }, extra || {})); };
  const addM = (id, grp, title, unit, series) => { const ser = series.filter(s => s.data.length); if (ser.length) T.push({ id, grp, kind:'multi', title, unit, pts:[], series:ser.map(s => Object.assign(s, { data:srt(s.data) })) }); };
  /* groupe 1 : paramètres de forage (une piste par paramètre, aires remplies) */
  add1('via', 'mwd', 'area', 'VIA', '(m/h)', via, { col:c[0], cal:cal['VIA'], etal:etl['VIA'], zones:mz });
  add1('po', 'mwd', 'area', 'PO', '(bar)', po, { col:'#9b2226', cal:cal['PO'], etal:etl['PO'], zones:mz });
  add1('pi', 'mwd', 'area', 'PI', '(bar)', pi, { col:c[2], cal:cal['PI'], etal:etl['PI'], zones:mz });
  add1('cr', 'mwd', 'area', 'CR', '(bar)', cr, { col:'#ea580c', cal:cal['CR'], etal:etl['CR'], zones:mz });
  /* groupe 2 : pressiomètre, EM / PF / PL / σhs / EM÷PL / observation */
  add1('em', 'pm', 'ell', 'EM', '(MPa)', em, { col:'#111', d:1 });
  add1('pf', 'pm', 'pts', 'PF', '(MPa)', pf, { col:'#15803d', shape:'circle', d:2 });
  add1('pl', 'pm', 'pts', 'PL', '(MPa)', pl, { col:'#dc2626', shape:'tri', d:2 });
  add1('sh', 'pm', 'pts', 'σhs', '(MPa)', sh, { col:'#1d4ed8', shape:'diamond', d:2 });
  add1('rat', 'pm', 'text', 'EM/PL', '', rat, { fixed:11 });
  add1('obs', 'pm', 'obs', 'Observation essai pressiométrique', '', obs, { fixed:28 });
  if (ecs.some(e => e.key === 'pressio') && !T.some(t => t.grp === 'pm')) T.push({ id:'em', grp:'pm', kind:'ell', title:'EM', unit:'(MPa)', pts:[], series:[], col:'#111', d:1 });   // seul essai pressiométrique écarté : piste vide pour son libellé
  /* autres essais */
  addM('qc', 'in', 'CPT', 'qc (MPa) · fs (×100)', [{ n:'qc', ty:'CPT', data:qc, col:c[0], line:true }, { n:'fs ×100', ty:'CPT', data:fs, col:c[2], line:true }]);
  addM('spt', 'in', 'SPT', 'N (coups)', [{ n:'N', ty:'SPT', d:0, data:N, col:c[1], shape:'cross', line:false }]);
  addM('qd', 'in', 'Pénétromètre dyn.', 'qd (MPa)', [{ n:'qd', ty:'Pénétromètre dynamique', data:qd, col:c[3], line:true }]);
  addM('vcu', 'in', 'Scissomètre', 'cu (kPa)', [{ n:'cu', ty:'Scissomètre', data:vcu, col:c[1], line:true }, { n:'cu rés.', ty:'Scissomètre', data:vcr, col:c[4], line:true }]);
  addM('w', 'in', 'Identification', 'w · wL · wP (%)', [{ n:'w', ty:'Teneur en eau', d:1, data:w, col:c[0], shape:'circle', line:false }, { n:'wL', ty:'Limites d\'Atterberg', d:1, data:wl, col:c[1], shape:'square', line:false }, { n:'wP', ty:'Limites d\'Atterberg', d:1, data:wp, col:c[2], shape:'diamond', line:false }]);
  if (ann.length) T.push({ id:'lab', grp:'lab', kind:'ann', title:'Labo mécanique', unit:'résultats', ann:srt(ann), pts:[], series:[] });
  if (iann.length) T.push({ id:'ilab', grp:'lab', kind:'ann', title:'Interprétation labo', unit:'résultats', ann:srt(iann), pts:[], series:[] });
  coupeInterp(es).forEach(it => { let i = -1; T.forEach((t, j) => { if (t.id === it.after) i = j; }); if (i < 0) T.forEach((t, j) => { if (t.grp === it.grp) i = j; }); if (i < 0) i = T.length - 1; T.splice(i + 1, 0, it); });
  if (eqHas(sd)) T.unshift({ id:'equip', grp:'eq', kind:'equip', title:'Équipement', unit:'', fixed:24, pts:[], series:[] });
  T.zEnd = zEnd; T.zStart = zStart;
  T.ec = ecs.map(e => ({ eid:e.id, z:e.z, grp:EC_GRP[e.key] || 'lab', t:ecLab }));
  return T;
}
const coupeDate = v => { if (!v) return ''; const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v); }; // date seule, sans l'heure
const coupeWrap = (t, n) => { const out = []; String(t).split(/\n/).forEach(par => { let cur = ''; par.split(/\s+/).forEach(wd => { if ((cur + ' ' + wd).trim().length > n && cur) { out.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); }); out.push(cur); }); return out; };
function coupeLogo(){ return S.logo || ''; }

const CP_FIGS = (() => {
  const st = 'stroke="#222" stroke-width=".16" fill="none"', dot = (x, y, r = .32) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#222"/>`;
  return {
    none:{ l:'Aucun (couleur seule)' },
    remblai:{ l:'Remblai', w:5, h:5, d:`<path d="M.6 4.2l1-1.7l1 1.7z" ${st}/>${dot(3.9, 1.2)}<path d="M3.2 3.4l1.2 1.2M4.4 3.4l-1.2 1.2" ${st}/>` },
    limon:{ l:'Limon', w:5, h:4, d:`<path d="M.4 1.2h1.8M2.9 3.2h1.8" ${st}/>` },
    limsab:{ l:'Limon sableux', w:5, h:4, d:`<path d="M.4 1.2h1.8M2.9 3.2h1.8" ${st}/>${dot(3.6, 1)}${dot(1, 3.1)}` },
    argile:{ l:'Argile', w:4, h:3, d:`<path d="M0 .8h4M0 2.3h4" ${st}/>` },
    argsab:{ l:'Argile sableuse', w:4, h:4, d:`<path d="M0 1h4M0 3h4" ${st}/>${dot(1, 2)}${dot(3, 2)}` },
    sable:{ l:'Sable', w:3.2, h:3.2, d:`${dot(.8, .8)}${dot(2.4, 2.2)}${dot(.4, 2.6, .25)}` },
    sabgrav:{ l:'Sable graveleux', w:5, h:5, d:`${dot(.8, .8)}${dot(3.6, 3.4)}<circle cx="3.2" cy="1.2" r=".7" ${st}/>${dot(1.2, 3.8, .25)}` },
    grave:{ l:'Grave', w:6, h:6, d:`<circle cx="1.6" cy="1.6" r=".85" ${st}/><circle cx="4.4" cy="3.8" r=".7" ${st}/>${dot(4.6, 1)}${dot(1.2, 4.4)}` },
    galets:{ l:'Galets', w:8, h:8, d:`<circle cx="2" cy="2" r="1.5" ${st}/><circle cx="6" cy="5.6" r="1.7" ${st}/><circle cx="1.6" cy="6.4" r="1" ${st}/>` },
    tourbe:{ l:'Tourbe / sol organique', w:4.5, h:4, d:`<path d="M.4 1.2l.9 1.5l.9-1.5M2.8 3.2l.7 1M3.8 2.4l.5 .8" ${st}/>` },
    craie:{ l:'Craie', w:6, h:5, d:`${dot(1, 1)}${dot(4, 3.4)}<path d="M2.2 1.4h1.4M.4 4h1.4" ${st}/>` },
    calcaire:{ l:'Calcaire', w:8, h:4, d:`<path d="M0 0h8M0 4h8M0 0v4M4 4v-4" ${st}/>` },
    marne:{ l:'Marne', w:6, h:4, d:`<path d="M0 1h6M0 3.4h6M3 1v2.4" ${st}/>` },
    gres:{ l:'Grès', w:4, h:4, d:`${dot(1, 1)}${dot(3, 3)}<path d="M2.6 .6h1M.6 2.8h1" ${st}/>` },
    schiste:{ l:'Schiste', w:5, h:3, d:`<path d="M0 1.5q1.25-1.2 2.5 0t2.5 0" ${st}/>` },
    roche:{ l:'Roche / substratum', w:4, h:4, d:`<path d="M0 4l4-4M-1 1l2-2M3 5l2-2" ${st}/>` },
    granite:{ l:'Granite / roche massive', w:4, h:4, d:`<path d="M1 2h2M2 1v2" ${st}/>` },
    /* --- figurés complémentaires (conventions usuelles des notices Infoterre/BRGM et des coupes géotechniques) --- */
    terrev:{ l:'Terre végétale', w:6, h:5, d:`<path d="M1 3.8v-1.8M1 2.8l.6-.9M1 2.8l-.6-.9M4 4.8v-1.8M4 3.8l.6-.9M4 3.8l-.6-.9" ${st}/>` },
    enrobe:{ l:'Enrobé / chaussée', w:4, h:4, d:`${dot(1, 1, .45)}${dot(3, 3, .45)}${dot(3, 1, .28)}${dot(1, 3, .28)}` },
    beton:{ l:'Béton / dalle', w:6, h:6, d:`<path d="M.8 1.2h1.6l-.8 1.3z" ${st}/>${dot(4.4, 4.4, .3)}${dot(4.6, 1.4, .25)}${dot(1.2, 4.6, .25)}` },
    remblgrav:{ l:'Remblai graveleux', w:6, h:6, d:`<path d="M.6 2.4l.9-1.5l.9 1.5z" ${st}/><circle cx="4.3" cy="4.3" r=".8" ${st}/>${dot(4.6, 1.2)}${dot(1.4, 4.8, .25)}` },
    limarg:{ l:'Limon argileux', w:5, h:4, d:`<path d="M.2 1h2M3 1h2M0 3h5" ${st}/>` },
    arglim:{ l:'Argile limoneuse', w:5, h:4, d:`<path d="M0 .9h5M0 2.8h1.8M3 2.8h2" ${st}/>` },
    argrav:{ l:'Argile graveleuse', w:6, h:5, d:`<path d="M0 1h6M0 4.3h6" ${st}/><circle cx="3" cy="2.65" r=".7" ${st}/>` },
    argsilex:{ l:'Argile à silex', w:7, h:6, d:`<path d="M0 .8h7M0 5.2h7" ${st}/><path d="M1.8 2.4l1.3-.5l.9 1l-.8 1l-1.4-.3z" ${st}/><path d="M5.2 3.2l.8-.3l.5.6l-.6.5z" fill="#222"/>` },
    vase:{ l:'Vase / argile molle', w:5, h:4, d:`<path d="M0 1q1.25 1 2.5 0t2.5 0M0 3q1.25 1 2.5 0t2.5 0" ${st}/>` },
    loess:{ l:'Lœss', w:5, h:4, d:`<path d="M.4 1h1.1M3 1h1.1M1.6 3h1.1M4 3h.7" ${st}/>${dot(2.4, 1.9, .2)}` },
    sablim:{ l:'Sable limoneux', w:5, h:4, d:`<path d="M.3 1.1h1.5" ${st}/>${dot(3.4, 1, .3)}${dot(1.2, 3, .3)}<path d="M3 3.2h1.7" ${st}/>` },
    sabarg:{ l:'Sable argileux', w:5, h:4, d:`<path d="M0 1h5M0 3h5" ${st}/>${dot(1.2, 2)}${dot(3.6, 2)}` },
    sabfin:{ l:'Sable fin', w:2.4, h:2.4, d:`${dot(.6, .6, .2)}${dot(1.8, 1.8, .2)}` },
    sabgros:{ l:'Sable grossier', w:4, h:4, d:`${dot(1, 1, .5)}${dot(3, 2.8, .5)}${dot(.6, 3.2, .32)}` },
    gravsab:{ l:'Grave sableuse', w:6, h:6, d:`<circle cx="1.6" cy="1.6" r=".85" ${st}/><circle cx="4.4" cy="3.8" r=".7" ${st}/>${dot(4.6, 1, .25)}${dot(1.2, 4.4, .25)}${dot(2.8, 5.2, .25)}${dot(3.2, 2.6, .25)}` },
    gravarg:{ l:'Grave argileuse', w:6, h:6, d:`<path d="M0 3h6M0 5.6h6" ${st}/><circle cx="1.8" cy="1.5" r=".8" ${st}/><circle cx="4.6" cy="1.7" r=".6" ${st}/>` },
    gravlim:{ l:'Grave limoneuse', w:6, h:6, d:`<path d="M.4 3.4h1.8M3.4 5.4h1.8" ${st}/><circle cx="1.8" cy="1.5" r=".8" ${st}/><circle cx="4.6" cy="1.7" r=".6" ${st}/>` },
    cailloutis:{ l:'Cailloutis', w:5, h:5, d:`<path d="M.6 1.4l.8-.8l1 .5l-.2 .9z" ${st}/><path d="M3 3.8l.9-.7l.9 .6l-.5 .9z" ${st}/>${dot(4, 1, .25)}${dot(1, 4, .25)}` },
    blocs:{ l:'Blocs', w:10, h:10, d:`<path d="M1 3l2.5-2l3 .8l.6 2.8l-3 1.8l-2.8-1z" ${st}/><path d="M6.2 8l1.8-1.2l1.4 .8l-.4 1.4z" ${st}/>` },
    alluv:{ l:'Alluvions', w:8, h:8, d:`<circle cx="2" cy="2" r="1.2" ${st}/><circle cx="6" cy="5.4" r="1.3" ${st}/>${dot(5.8, 1.4)}${dot(1.6, 5.8)}${dot(3.6, 7, .25)}<path d="M3.4 4h1.2" ${st}/>` },
    eboulis:{ l:'Éboulis / colluvions', w:8, h:7, d:`<path d="M.8 2.4l1.6-1.6l1.6 .9l-.4 1.7l-1.8 .3z" ${st}/><path d="M5 5.6l1.4-1.2l1.2 .8l-.4 1.2z" ${st}/>${dot(6, 1.4, .3)}${dot(2, 5.8, .3)}` },
    craiemarn:{ l:'Craie marneuse', w:6, h:5, d:`${dot(1, 1)}${dot(4, 3.4)}<path d="M0 2.6h6" ${st}/>` },
    craiesilex:{ l:'Craie à silex', w:7, h:6, d:`${dot(1, 1)}${dot(5, 1.6)}<path d="M2.6 3.7l.9-.4l.7 .7l-.5 .7l-1 -.1z" ${st}/>${dot(3.3, 4, .22)}` },
    silex:{ l:'Silex', w:6, h:6, d:`<path d="M.8 2.6l1.3-1.3l1.5 .8l-.3 1.7l-1.7 .3z" ${st}/>${dot(2.1, 2.2, .3)}<path d="M4 5l.8-.6l.6 .6l-.5 .6z" ${st}/>` },
    calcmarn:{ l:'Calcaire marneux', w:8, h:5, d:`<path d="M0 0h8M0 5h8M0 0v2.5M4 2.5v-2.5M0 2.5h8M4 2.5v2.5" ${st}/>` },
    marncalc:{ l:'Marne calcaire', w:6, h:5, d:`<path d="M0 1h6M0 4h6M0 2.5h6M3 1v1.5M1.5 2.5v1.5M4.5 2.5v1.5" ${st}/>` },
    dolomie:{ l:'Dolomie', w:8, h:4, d:`<path d="M0 0h8M0 4h8M0 0v4M4 4v-4M0 4l2-4M4 4l2-4" ${st}/>` },
    gypse:{ l:'Gypse / évaporites', w:6, h:4, d:`<path d="M0 2h6M1 0l1 2l-1 2M4 0l1 2l-1 2" ${st}/>` },
    conglom:{ l:'Conglomérat / poudingue', w:9, h:8, d:`<circle cx="2.4" cy="2.2" r="1.5" ${st}/><circle cx="6.6" cy="2.6" r="1.1" ${st}/><circle cx="4.4" cy="6" r="1.4" ${st}/>${dot(7.6, 6.4, .3)}${dot(1, 6.4, .3)}` },
    argilite:{ l:'Argilite / marne indurée', w:5, h:3, d:`<path d="M0 .8h5M0 2.3h5M1 .8v1.5M3.6 .8v1.5" ${st}/>` },
    gneiss:{ l:'Gneiss / micaschiste', w:6, h:4, d:`<path d="M0 1q1.5-1 3 0t3 0M.6 3h1.6M3.4 3h2" ${st}/>` },
    basalte:{ l:'Basalte / roche volcanique', w:6, h:6, d:`<path d="M1 1.2h1.2M1.6.6v1.2M4 4.2h1.2M4.6 3.6v1.2" ${st}/><path d="M3.6 1.2l.8 1.2l.8-1.2M.6 4.4l.8 1.2l.8-1.2" ${st}/>` },
    tuf:{ l:'Tuf / travertin', w:6, h:5, d:`<circle cx="1.4" cy="1.4" r=".7" ${st}/><circle cx="4.4" cy="3.4" r=".9" ${st}/>${dot(4.6, 1, .22)}${dot(1.2, 3.8, .22)}` },
    cavite:{ l:'Cavité / vide', w:5, h:5, d:`<circle cx="2.5" cy="2.5" r="1.8" ${st}/><circle cx="2.5" cy="2.5" r=".5" ${st}/>` }
  };
})();
/* regroupement et mots-clés (saisie assistée du nom de couche, figurés automatiques) */
const CP_FIG_META = {
  'Anthropique': ['remblai', 'remblgrav', 'terrev', 'enrobe', 'beton'],
  'Sols fins': ['limon', 'limarg', 'argile', 'arglim', 'argsab', 'limsab', 'argrav', 'argsilex', 'vase', 'loess', 'tourbe'],
  'Sols grenus': ['sabfin', 'sable', 'sabgros', 'sablim', 'sabarg', 'sabgrav', 'gravsab', 'grave', 'gravarg', 'gravlim', 'cailloutis', 'galets', 'blocs', 'alluv', 'eboulis'],
  'Roches sédimentaires': ['craie', 'craiemarn', 'craiesilex', 'silex', 'calcaire', 'calcmarn', 'marncalc', 'marne', 'argilite', 'dolomie', 'gypse', 'gres', 'conglom', 'tuf'],
  'Roches métamorphiques et magmatiques': ['schiste', 'gneiss', 'granite', 'basalte', 'roche'],
  'Divers': ['cavite']
};
const CP_FIG_KW = { remblai:'remblai,deblai', remblgrav:'remblai gravel', terrev:'terre vegetale,humus', enrobe:'enrobe,chaussee,bitume', beton:'beton,dalle', limon:'limon', limarg:'limon argileu', argile:'argile', arglim:'argile limoneu', argsab:'argile sableu', limsab:'limon sableu', argrav:'argile gravel', argsilex:'argile silex', vase:'vase,argile molle', loess:'loess', tourbe:'tourbe,organique', sabfin:'sable fin', sable:'sable', sabgros:'sable grossier', sablim:'sable limoneu', sabarg:'sable argileu', sabgrav:'sable gravel', gravsab:'grave sableu', grave:'grave,gravier', gravarg:'grave argileu', gravlim:'grave limoneu', cailloutis:'cailloutis', galets:'galets', blocs:'bloc', alluv:'alluvion', eboulis:'eboulis,colluvion', craie:'craie', craiemarn:'craie marneu', craiesilex:'craie silex', silex:'silex', calcaire:'calcaire', calcmarn:'calcaire marneu', marncalc:'marne calcaire', marne:'marne', argilite:'argilite', dolomie:'dolomie', gypse:'gypse', gres:'gres', conglom:'conglomerat,poudingue', tuf:'tuf,travertin', schiste:'schiste', gneiss:'gneiss,micaschiste', granite:'granite', basalte:'basalte,volcanique', roche:'substratum,roche', cavite:'cavite,vide' };
Object.entries(CP_FIG_META).forEach(([g, ks]) => ks.forEach(k => { if (CP_FIGS[k]) CP_FIGS[k].g = g; }));
Object.entries(CP_FIG_KW).forEach(([k, v]) => { if (CP_FIGS[k]) CP_FIGS[k].kw = v.split(','); });
/* noms courants de formations (Infoterre, notices géologiques) proposés à la saisie → figuré associé */
const CP_NOMS = [
  ['Terre végétale', 'terrev'], ['Remblais divers', 'remblai'], ['Remblais sablo-graveleux', 'remblgrav'], ['Enrobé / structure de chaussée', 'enrobe'], ['Dalle béton', 'beton'],
  ['Limons des plateaux', 'limon'], ['Limons argileux', 'limarg'], ['Limons sableux', 'limsab'], ['Lœss', 'loess'], ['Argile plastique', 'argile'], ['Argiles de Gault', 'argile'], ['Argile à silex', 'argsilex'], ['Argile limoneuse', 'arglim'], ['Argile sableuse', 'argsab'], ['Vase', 'vase'], ['Tourbe', 'tourbe'],
  ['Sables de Fontainebleau', 'sabfin'], ['Sables de Beauchamp', 'sable'], ['Sables glauconieux', 'sable'], ['Sable limoneux', 'sablim'], ['Sable argileux', 'sabarg'], ['Sable graveleux', 'sabgrav'], ['Graves alluviales', 'alluv'], ['Alluvions modernes', 'alluv'], ['Alluvions anciennes', 'alluv'], ['Colluvions', 'eboulis'], ['Éboulis', 'eboulis'], ['Cailloutis', 'cailloutis'], ['Galets', 'galets'], ['Blocs', 'blocs'],
  ['Craie blanche', 'craie'], ['Craie altérée', 'craie'], ['Craie compacte', 'craie'], ['Craie marneuse', 'craiemarn'], ['Craie à silex', 'craiesilex'], ['Silex', 'silex'],
  ['Calcaire grossier', 'calcaire'], ['Calcaire marneux', 'calcmarn'], ['Marne calcaire', 'marncalc'], ['Marnes et caillasses', 'marne'], ['Argilite', 'argilite'], ['Dolomie', 'dolomie'], ['Gypse', 'gypse'], ['Grès', 'gres'], ['Poudingue', 'conglom'], ['Tuf / travertin', 'tuf'],
  ['Schistes', 'schiste'], ['Gneiss', 'gneiss'], ['Granite altéré', 'granite'], ['Basalte', 'basalte'], ['Substratum rocheux', 'roche'], ['Cavité / vide', 'cavite']
];
const cpFigDefs = (used, pre, k) => [...used].filter(f => CP_FIGS[f] && CP_FIGS[f].d).map(f => { const F = CP_FIGS[f]; return `<pattern id="fg_${pre}${f}_${k}" width="${F.w}" height="${F.h}" patternUnits="userSpaceOnUse">${F.d}</pattern>`; }).join('');
function cpOutils(){ return ['Tricône', 'Marteau fond de trou (MFT)', 'Taillant à lames', 'Taillant PDC', 'Tarière continue', 'Tarière creuse', 'Carottier simple', 'Carottier double', 'Tube battu']; }
/* étiquette de valeur d'un point : du côté opposé à la courbe (voisins), centrée sur le point, sans sortir de la piste */
function cpValPos(P, i, t, fs, txt){
  const [a, y] = P[i], nb = [P[i - 1], P[i + 1]].filter(Boolean), w = String(txt).length * fs * .55 + .6;
  const mx = nb.length ? nb.reduce((s, q) => s + q[0], 0) / nb.length : a;
  let left = mx > a + .3; const gap = 1.9;
  if (left && a - gap - w < t.x + .8) left = false; else if (!left && a + gap + w > t.x + t.w - .8) left = true;
  return { x: left ? a - gap : a + gap, y: y + fs * .36, anc: left ? 'end' : 'start' };
}
const CP_HALO = ' stroke="#fff" stroke-width=".55" paint-order="stroke" stroke-linejoin="round" font-weight="600"';
function coupeZmax(sd, trk, opt){
  const st = sd.strata || []; let z = Math.max(0, ...st.map(s => s.base), ok(sd.nappe) ? sd.nappe : 0);
  trk.forEach(t => { t.pts.forEach(d => { z = Math.max(z, d.z); }); t.series.forEach(s => s.data.forEach(d => { z = Math.max(z, d.z); })); (t.ann || []).forEach(a => { z = Math.max(z, a.z); }); });
  /* sans piste de données (sondage à la tarière, à la pelle…) : l'axe s'arrête à la fin du sondage, sans mètre en trop */
  if (!trk.length) return z > 0 ? Math.round(z * 100) / 100 : 1;   // l'axe s'arrête exactement à la base du sondage (ex. 1,05 m)
  return z > 0 ? Math.round(z * 100) / 100 : 1;   // l'axe s'arrête à la plus grande profondeur (piste la plus profonde ou base de la dernière strate)
}
const CP_DEF = { fs:1, lw:1, font:'Arial, Helvetica, sans-serif', margin:8, th:15, wAx:9, wCo:9, wLi:0, wNm:0, nmCol:true, wEau:8, wEch:14, wTc:12, step:0.5, grid:true, gridCol:'#cccccc', gridDash:false, vgrid:true, vgridCol:'#dddddd', calLab:true, litNames:true, litOp:0.75, waterCol:'#0369a1', litFig:true, hdr:true, hLogo:true, hForage:true, hBox:true, legend:true, foot:true };
function cpLegend(trk, PW, M){
  const it = [], e2 = esc, wT = n => 9 + String(n).length * 1.42, tx = (x, y, t, ex) => `<text x="${x}" y="${y - .2}" font-size="2.5" fill="#1e293b"${ex || ''}>${e2(t)}</text>`;
  const ln = (c, d, sw) => (x, y) => `<line x1="${x}" x2="${x + 6}" y1="${y - 1}" y2="${y - 1}" stroke="${c}" stroke-width="${sw}"${d ? ` stroke-dasharray="${d}"` : ''}/>`;
  if (trk.some(t => t.kind === 'area')) { it.push({ w:wT('moyenne'), svg:(x, y) => ln('#333', '2 1.2', .3)(x, y) + tx(x + 7.5, y, 'moyenne') }); it.push({ w:wT('maximum'), svg:(x, y) => ln('#333', '', .3)(x, y) + tx(x + 7.5, y, 'maximum') }); }
  if (trk.some(t => t.etal && (t.K.etalC ?? t.K.cal) !== false)) [['d', 'étalonnage début (enregistrement)'], ['f', 'étalonnage fin (enregistrement)']].forEach(([ph, lb]) => { if (trk.some(t => t.etal && t.etal.some(q => q.ph === ph))) it.push({ w:wT(lb), svg:(x, y) => ln(FETAL[ph].c, '1.6 .9', .4)(x, y) + tx(x + 7.5, y, lb) }); });
  { const Z = trk.filter(t => t.zones && t.K.zones !== false).map(t => t.zones), sq = (c, op) => (x, y) => `<rect x="${x}" y="${y - 2.2}" width="6" height="2.4" fill="${c}" fill-opacity="${op}" stroke="${c}" stroke-width=".15"/>`;
    if (Z.some(z => z.vides.length)) it.push({ w:wT('vide franc (MWD)'), svg:(x, y) => sq('#dc2626', .3)(x, y) + tx(x + 7.5, y, 'vide franc (MWD)') });
    if (Z.some(z => z.decomp.length)) it.push({ w:wT('terrain décomprimé (MWD)'), svg:(x, y) => sq('#d97706', .22)(x, y) + tx(x + 7.5, y, 'terrain décomprimé (MWD)') });
    if (Z.some(z => z.tiges.length)) it.push({ w:wT('ajout de tige'), svg:(x, y) => ln('#64748b', '1.2 .8', .3)(x, y) + tx(x + 7.5, y, 'ajout de tige') }); }
  if (trk.some(t => t.cal && t.K.cal !== false && t.K.calLine !== false)) it.push({ w:wT('étalonnage (début → fin)'), svg:(x, y) => ln('#e11d48', '2.4 1.4', .7)(x, y) + tx(x + 7.5, y, 'étalonnage (début → fin)') });
  const sw = (s, x, y) => { const c = s.col, cx = x + 1.5, cy = y - 1; return s.shape === 'circle' ? `<circle cx="${cx}" cy="${cy}" r="1" fill="${c}"/>` : s.shape === 'square' ? `<rect x="${cx - 1}" y="${cy - 1}" width="2" height="2" fill="${c}"/>` : s.shape === 'diamond' ? `<path d="M${cx} ${cy - 1.4}l1.4 1.4l-1.4 1.4l-1.4 -1.4z" fill="${c}"/>` : s.shape === 'cross' ? `<path d="M${cx - 1} ${cy - 1}l2 2M${cx + 1} ${cy - 1}l-2 2" stroke="${c}" stroke-width=".5"/>` : `<line x1="${x}" x2="${x + 3}" y1="${cy}" y2="${cy}" stroke="${c}" stroke-width=".5"/>`; };
  trk.forEach(t => t.series.forEach(s => { const lab = s.n + (s.ty ? ' · ' + s.ty : ''); it.push({ w:wT(lab) - 3, svg:(x, y) => sw(s, x, y) + tx(x + 4, y, lab) }); }));
  if (trk.some(t => t.kind === 'interp')) { const n = 'Couches : classes du guide ISO 22476 selon la lithologie (ou seuils du projet), du plus meuble au plus compact'; it.push({ w:wT(n) + 5, svg:(x, y) => INTERP_PAL.map((c, i) => `<rect x="${x + i * 2.6}" y="${y - 2.2}" width="2.4" height="2.4" fill="${c}" stroke="#555" stroke-width=".15"/>`).join('') + tx(x + 11.5, y, n) }); }
  if (trk.some(t => t.id === 'pl' || t.id === 'rat')) { const n = 'PL/PF : valeurs nettes (pLM*, pfM*) · « > » = pLM extrapolée ou prise au dernier palier'; it.push({ w:wT(n), svg:(x, y) => tx(x, y, n, ' fill="#555"') }); }
  const maxW = PW - 2 * M - 6, rows = []; let cur = [], cw = 0; it.forEach(i => { if (cur.length && cw + i.w > maxW) { rows.push(cur); cur = []; cw = 0; } cur.push(i); cw += i.w; }); if (cur.length) rows.push(cur);
  return { rows };
}
const cpHdrH = (G, LG) => G.hdr ? 40 + (G.legend && LG && LG.rows.length ? 2.5 + LG.rows.length * 4.8 : 0) : 0;
function coupeSvg(sd, opt){
  const pre = opt.pre || '', G = Object.assign({}, CP_DEF, opt.g || {}), KT = id => (opt.tk && opt.tk[id]) || {}, P = S.proj, land = opt.orient === 'l', PW = land ? 297 : 210, PH = land ? 210 : 297, M = G.margin, mm = 1000 / opt.scale, meta = sd.meta || {};
  const st = (sd.strata || []).slice().sort((a, b) => a.top - b.top);
  const off = opt.off || {}, ord = opt.order || [], oi = id => { const i = ord.indexOf(id); return i < 0 ? 999 : i; };
  const TZ = coupeTracks(sd, opt.all, opt.offE, coupeEcLab(opt)), trk = TZ.filter(t => !off[t.id]).sort((a, b) => oi(a.id) - oi(b.id));
  trk.forEach(t => { const kk = Object.assign({}, CP_TDEF[t.kind] || {}, KT(t.id)); t.K = kk; if (kk.title) t.title = kk.title; if (kk.unit) t.unit = kk.unit; if (kk.col) { if (t.col) t.col = kk.col; if (t.series.length) t.series[0].col = kk.col; } if (ok(kk.w) && kk.w > 0) t.fixed = kk.w; });
  /* fin réelle du sondage : dernière mesure ou base de la dernière strate (l'axe, lui, est arrondi au mètre) */
  const zS = Math.max(0, ...(sd.strata || []).map(q => q.base));   // base de la dernière strate
  let zEnd = zS; trk.forEach(t => { t.pts.forEach(d => { zEnd = Math.max(zEnd, d.z); }); t.series.forEach(q => q.data.forEach(d => { zEnd = Math.max(zEnd, d.z); })); });
  let zmax = coupeZmax(sd, trk, opt); const zlo = ok(opt.zmin) ? opt.zmin : 0; if (ok(opt.zmax) && opt.zmax > zlo) zmax = opt.zmax; if (zmax <= zlo) zmax = zlo + 1;
  const LG = G.legend ? cpLegend(trk, PW, M) : null, HB = 40, HH = cpHdrH(G, LG), TH = G.th, FT = (G.legend && !G.hdr) || G.foot ? 9 : 4, bodyH = PH - 2 * M - HH - TH - FT, pd = (zmax - zlo) <= bodyH / mm + 1e-9 ? (zmax - zlo) : bodyH / mm >= 1 ? Math.floor(bodyH / mm) : Math.max(0.1, Math.floor(bodyH / mm * 10) / 10), pages = Math.ceil((zmax - zlo) / pd);   // une coupe qui tient dans la hauteur de page n'est pas découpée, même si sa profondeur n'est pas un nombre entier de mètres
  const hasZt = ok(sd.zt) && !off.co, lay = id => (P.layers || []).find(l => l.id === id);
  /* colonnes : axe, cote, lithologie, eau, puis pistes avec un axe de profondeur à chaque changement de groupe */
  const wAx = G.wAx, wCo = hasZt ? G.wCo : 0, wEau = ok(sd.nappe) && !off.ea ? G.wEau : 0;
  /* sondage carotté : échantillons et taux de carottage, lus dans le relevé du sondage (texte modifiable : « EI n°1 (0 – 1,5 m) · … », « 0 – 1,5 m : 83 % · … ») */
  const ech = cpEchOf(sd), tcr = cpCarotOf(sd), wEch = ech.length && !off.ec ? G.wEch : 0, wTc = tcr.length && !off.tc ? G.wTc : 0;
  /* sans piste, la lithologie et le nom des couches se partagent toute la largeur de la page (au lieu d'un tableau étroit et d'un grand vide à droite) */
  const noT = !trk.length, nmOn = G.litNames && G.nmCol && !off.nm, wRest = PW - 2 * M - (off.ax ? 0 : wAx) - wCo - wEau - wEch - wTc;
  const wLi = off.li ? 0 : noT && !nmOn ? wRest : (G.wLi || (noT ? Math.min(45, wRest / 2) : (trk.length >= 6 ? 22 : 32)));
  const wNm = wLi && nmOn ? (noT ? Math.max(20, wRest - wLi) : (G.wNm || (trk.length >= 6 ? 24 : 30))) : 0;   // sans piste : le nom remplit toujours le reste de la page
  const cols = []; if (!off.ax) cols.push({ k:'ax', w:wAx }); if (hasZt) cols.push({ k:'co', w:wCo }); if (wLi) cols.push({ k:'li', w:wLi }); if (wNm) cols.push({ k:'nm', w:wNm }); if (wEau) cols.push({ k:'ea', w:wEau }); if (wEch) cols.push({ k:'ec', w:wEch }); if (wTc) cols.push({ k:'tc', w:wTc });
  let lg = null; trk.forEach(t => { if (lg !== null && t.grp !== lg && !off.ax) cols.push({ k:'ax2', w:wAx }); lg = t.grp; cols.push({ k:'t', t, w:t.fixed || 0 }); });
  const fixedW = cols.reduce((a, c) => a + (c.k === 't' ? c.w : c.w), 0), nFlex = cols.filter(c => c.k === 't' && !c.w).length;
  const wFlex = nFlex ? Math.max(8, (PW - 2 * M - fixedW) / nFlex) : 0;   // les pistes se partagent toute la largeur restante : pas de vide à droite
  { const libre = PW - 2 * M - fixedW - nFlex * wFlex, c = [...cols].reverse().find(q => q.k === 't'); if (libre > 0.5 && c) c.w += libre; }   // pistes toutes à largeur imposée : la dernière prend le reste
  let x = M; const X = {}; cols.forEach(c => { if (c.k === 't') { c.w = c.w || wFlex; c.t.x = x; c.t.w = c.w; } c.x = x; if (!X[c.k]) X[c.k] = x; x += c.w; });
  const xr = x, f1 = v => fx(v, v % 1 ? 1 : 0), e2 = esc, date = new Date().toLocaleDateString('fr-FR');
  const zs = ok(TZ.zStart) ? TZ.zStart : 0, ze = ok(TZ.zEnd) ? TZ.zEnd : (st.length ? Math.max(...st.map(s => s.base)) : zmax);
  const logo = coupeLogo();
  const figOf = lid => { const lc = (opt.lit && opt.lit[lid]) || {}; if (lc.fig) return lc.fig === 'none' ? '' : lc.fig; const l = lay(lid), nm = String(lc.name || (l && l.name) || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return /remblai/.test(nm) ? 'remblai' : /tourbe|organi/.test(nm) ? 'tourbe' : /argile.*sab/.test(nm) ? 'argsab' : /limon.*sab|sab.*limon/.test(nm) ? 'limsab' : /sab.*grav|grav.*sab/.test(nm) ? 'sabgrav' : /argile|glaise/.test(nm) ? 'argile' : /limon/.test(nm) ? 'limon' : /sable|sablo/.test(nm) ? 'sable' : /galet/.test(nm) ? 'galets' : /grave/.test(nm) ? 'grave' : /marne/.test(nm) ? 'marne' : /craie/.test(nm) ? 'craie' : /calcaire/.test(nm) ? 'calcaire' : /gres/.test(nm) ? 'gres' : /schiste/.test(nm) ? 'schiste' : /granit/.test(nm) ? 'granite' : /roche|substratum/.test(nm) ? 'roche' : ''; };
  let out = '';
  for (let k = 0; k < pages; k++) {
    const z0 = zlo + k * pd, z1 = Math.min(zmax, z0 + pd), top = M + HH + TH, Y = z => top + (z - z0) * mm, bot = Y(z1);
    let g = `<defs>` + cpFigDefs(new Set(st.map(q => figOf(q.layerId)).filter(Boolean)), pre, k);
    trk.forEach(t => { if (t.kind === 'area') g += `<linearGradient id="ga_${pre}${t.id}_${k}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${t.col}" stop-opacity=".05"/><stop offset="1" stop-color="${t.col}" stop-opacity=".62"/></linearGradient>`; if (t.col) g += `<pattern id="ht_${pre}${t.id}_${k}" width="1.6" height="1.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".8" height="1.6" fill="${t.col}"/><rect x=".8" width=".8" height="1.6" fill="#bbb"/></pattern>`; });
    g += `</defs><rect x="0" y="0" width="${PW}" height="${PH}" fill="#fff"/>`;
    /* en-tête */
    if (G.hdr) {
    const W = PW - 2 * M, lbl = (xx, yy, a) => `<text x="${xx}" y="${yy}" font-size="2.15" letter-spacing=".18" fill="#64748b">${e2(String(a).toUpperCase())}</text>`, val = (xx, yy, a, col, mw) => a ? `<text x="${xx}" y="${yy}" font-size="${Math.max(2.1, Math.min(3.3, (mw || 50) / (String(a).length * .5))).toFixed(2)}" font-weight="600" fill="${col || '#0f172a'}">${e2(a)}</text>` : `<line x1="${xx}" x2="${xx + 22}" y1="${yy + .6}" y2="${yy + .6}" stroke="#cbd5e1" stroke-width=".25"/>`;
    g += `<rect x="${M}" y="${M}" width="${W}" height="${HH - 3}" rx="2.2" fill="#f8fafc" stroke="#257482" stroke-width=".45"/><path d="M${M} ${M + 8}V${M + 2.2}Q${M} ${M} ${M + 2.2} ${M}H${M + W - 2.2}Q${M + W} ${M} ${M + W} ${M + 2.2}V${M + 8}z" fill="#257482"/><text x="${M + 3}" y="${M + 5.4}" font-size="2.9" font-weight="700" letter-spacing=".35" fill="#eaf6f8">COUPE DE SONDAGE</text><text x="${M + W / 2}" y="${M + 5.7}" font-size="4.2" font-weight="700" text-anchor="middle" fill="#fff">${e2(typeSondage(sd))} <tspan fill="#fff">${e2(sd.name)}</tspan></text>`;
    const lx0 = M + 2.5, mx0 = M + W * 0.30, rx0 = M + W * 0.52, rw = W * 0.47;
    if (logo && G.hLogo) g += `<image href="${logo}" x="${lx0}" y="${M + 9.3}" width="${W * 0.22}" height="8.4" preserveAspectRatio="xMinYMid meet"/>`;
    if (G.hLogo) { const b0 = logo ? 20 : 13; g += lbl(lx0, M + b0, 'Chantier') + val(lx0, M + b0 + 4.4, P.name || '', '', mx0 - lx0 - 3) + lbl(lx0, M + b0 + 9, 'N° de dossier') + val(lx0, M + b0 + 13.4, P.dossier || '', '', mx0 - lx0 - 3); }
    g += `<text x="${lx0}" y="${M + HB - 4.3}" font-size="2.1" fill="#555">${hasZt ? 'Tête ' + fx(sd.zt, 2) + ' m NGF' : ''}${hasZt && ok(sd.nappe) ? ' · ' : ''}${ok(sd.nappe) ? 'Eau ' + fx(sd.nappe, 2) + ' m' + (sd.nappeDate ? ' (mesure du ' + coupeDate(sd.nappeDate).slice(0, 10) + ')' : '') : ''}${hasZt || ok(sd.nappe) ? ' · ' : ''}1/${opt.scale} · ${opt.all ? 'tous statuts' : 'retenus'}</text>`;
    if (G.hForage) g += lbl(mx0, M + 12, 'Machine') + val(mx0, M + 16, meta.machine || '') + lbl(mx0, M + 21, 'Outil de forage') + val(mx0, M + 25, meta.outil || (sd.outil && FTOOLS[sd.outil.k] ? FTOOLS[sd.outil.k].l : '')) + lbl(mx0, M + 30, "Diamètre de l'outil") + val(mx0, M + 34, (v => /^\d+(?:[.,]\d+)?$/.test(v) ? v + ' mm' : v)(String(meta.diam || (sd.outil && sd.outil.d) || '').trim()));
    { const tk0 = toolOf(sd, meta); if (G.hForage && tk0) g += `<g transform="translate(${(rx0 - 14).toFixed(1)} ${M + 13}) scale(.45)" fill="none" stroke="#222" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><title>${e2(FTOOLS[tk0].l)}</title>${FTOOLS[tk0].d}</g>`; }
    if (G.hBox) {
    g += `<rect x="${rx0}" y="${M + 9.2}" width="${rw}" height="27.4" rx="2" fill="#fff" stroke="#cbd5e1" stroke-width=".3"/>`;
    const c2 = rx0 + rw * 0.52;
    g += lbl(rx0 + 2, M + 12.6, 'Date de début') + val(rx0 + 2, M + 16.8, coupeDate(meta.debut)) + lbl(rx0 + 2, M + 21.6, 'Date de fin') + val(rx0 + 2, M + 25.8, coupeDate(meta.fin));
    const prof = st.length ? Math.max(...st.map(s => s.base)) : zmax;
    g += hasZt ? lbl(c2, M + 12.6, 'Cote en tête') + val(c2, M + 16.8, fx(sd.zt, 2) + ' m NGF') + lbl(c2, M + 21.6, 'Profondeur du sondage') + val(c2, M + 25.8, fx(prof, 2) + ' m')
      : lbl(c2, M + 12.6, 'Cote début') + val(c2, M + 16.8, fx(zs, 2).replace(',00', '') + ' m') + lbl(c2, M + 21.6, 'Profondeur du sondage') + val(c2, M + 25.8, fx(prof, 2) + ' m');
    }
    if (LG && LG.rows.length) { const y0 = M + HB - 2.5; g += `<rect x="${M + .2}" y="${y0}" width="${W - .4}" height="${LG.rows.length * 4.8 + 1.4}" fill="#eef2f6"/><line x1="${M}" x2="${M + W}" y1="${y0}" y2="${y0}" stroke="#94a3b8" stroke-width=".25"/>`; LG.rows.forEach((r, ri) => { let lx = M + 2.5; const yy = y0 + 4.2 + ri * 4.8; r.forEach(i => { g += i.svg(lx, yy); lx += i.w; }); }); }
    }
    /* en-têtes de colonnes */
    const hy = M + HH, dj = d => d && d.eid ? ` data-e="${d.eid}"` : '';
    const hdr = (xx, ww, a, b, t) => {
      let s = `<rect x="${xx}" y="${hy}" width="${ww}" height="${TH}" fill="#eef3f0" stroke="#000" stroke-width=".25"/>`;
      if (t && t.col && (!t.K || t.K.hatch !== false)) s += `<rect x="${xx}" y="${hy}" width="${ww}" height="1.6" fill="url(#ht_${pre}${t.id}_${k})"/>`;
      const lines = coupeWrap(a, Math.max(6, Math.floor(ww / 1.5))); const y0 = hy + (t && t.col ? 5.2 : 4.4);
      lines.slice(0, 4).forEach((ln, i) => { s += `<text x="${xx + ww / 2}" y="${y0 + i * 2.9}" font-size="2.6" font-weight="700" text-anchor="middle">${e2(ln)}${i === lines.length - 1 && b && !t ? '' : ''}</text>`; });
      if (b && !(t && t.max)) s += `<text x="${xx + ww / 2}" y="${y0 + lines.length * 2.9 - 0.2}" font-size="2.1" text-anchor="middle" fill="#333">${e2(b)}</text>`;
      return s;
    };
    cols.forEach(c => {
      if (c.k === 'ax' || c.k === 'ax2') g += hdr(c.x, c.w, 'Prof.', '(m)'); else if (c.k === 'co') g += hdr(c.x, c.w, 'Cote', '(m NGF)'); else if (c.k === 'li') g += hdr(c.x, c.w, 'Lithologie', ''); else if (c.k === 'nm') g += hdr(c.x, c.w, 'Nom de la couche', ''); else if (c.k === 'ea') g += hdr(c.x, c.w, 'Eau', ''); else if (c.k === 'ec') g += hdr(c.x, c.w, 'Échan-', 'tillons'); else if (c.k === 'tc') g += hdr(c.x, c.w, 'Carot-', 'tage (%)');
      else { const t = c.t; const mx = t.pts.length && t.kind !== 'text' && t.kind !== 'obs' ? niceMax(Math.max(0, ...t.pts.map(d => d.v), ...(t.etal || []).flatMap(q => q.pts.map(d => d.v)), ...(t.cal ? [t.cal.d, t.cal.f].filter(ok) : []))) : (t.series.length ? niceMax(Math.max(0, ...t.series.flatMap(s => s.data.map(d => d.v)))) : 0); t.max = mx || 0; { const kk = t.K || {}; t.min = ok(kk.min) ? kk.min : 0; if (ok(kk.max)) t.max = kk.max; if (t.max <= t.min) t.max = t.min + 1; if (t.kind === 'interp') t.max = 0; }
        g += `<g class="cpj" data-trk="${t.id}">` + hdr(t.x, t.w, t.title + (t.unit && t.kind !== 'multi' && t.kind !== 'ann' && t.kind !== 'interp' ? ' ' + t.unit : ''), t.kind === 'multi' || t.kind === 'ann' || t.kind === 'interp' ? t.unit : '', t.max ? Object.assign({}, t, { max:1 }) : t);
        if (t.max) { const tk = coupeTicks(t), px = v => t.x + 1 + (v - t.min) / (t.max - t.min) * (t.w - 2); tk.forEach(q => { const xx = px(q.v), first = Math.abs(q.v - t.min) < 1e-9, last = Math.abs(q.v - t.max) < 1e-9; g += `<text x="${first ? xx : last ? xx : xx}" y="${hy + TH - 1.4}" font-size="2.1" text-anchor="${first ? 'start' : last ? 'end' : 'middle'}"${first || last ? '' : ' fill="#555"'}>${fx(q.v, q.dec)}</text><line x1="${xx}" x2="${xx}" y1="${hy + TH}" y2="${hy + TH - 0.9}" stroke="#000" stroke-width=".2"/>`; }); } g += '</g>'; }
    });
    g += `<clipPath id="cp${pre}${k}"><rect x="${M}" y="${top}" width="${xr - M}" height="${bot - top}"/></clipPath>`;
    /* corps */
    let b = `<rect x="${M}" y="${top}" width="${xr - M}" height="${bot - top}" fill="#fff"/>`;
    const step = G.step || (opt.scale <= 50 ? 0.5 : opt.scale <= 200 ? 1 : 5);
    if (G.grid) for (let z = Math.ceil(z0 / step) * step; z <= z1 + 1e-9; z += step) b += `<line x1="${M}" x2="${xr}" y1="${Y(z)}" y2="${Y(z)}" stroke="${G.gridCol}" stroke-width="${Number.isInteger(z) ? .15 : .08}"${G.gridDash ? ' stroke-dasharray="2.5 1.5"' : ''}/>`;
    if (wLi && !st.length) b += `<g class="cpj" data-ns="1" style="cursor:pointer"><title>Double-clic : saisir les couches</title><rect x="${X.li}" y="${top}" width="${wLi}" height="14" fill="transparent"/><text x="${X.li + wLi / 2}" y="${top + 8}" font-size="2.4" text-anchor="middle" fill="#888">Aucune strate définie · double-clic pour saisir</text></g>`;
    const nmL = [];
    (wLi ? st : []).forEach(s => { if (s.base <= z0 || s.top >= z1) return; const l = lay(s.layerId), lc = (opt.lit && opt.lit[s.layerId]) || {}, ya = Y(Math.max(s.top, z0)), yb = Y(Math.min(s.base, z1)), hgt = yb - ya, fig = G.litFig && figOf(s.layerId) && CP_FIGS[figOf(s.layerId)] && CP_FIGS[figOf(s.layerId)].d ? figOf(s.layerId) : '', nm = lc.name || (l ? l.name : '?');
      b += `<g class="cpj" data-l="${e2(s.layerId)}"><title>Clic : choisir le figuré · glisser les limites</title><rect x="${X.li}" y="${ya}" width="${wLi}" height="${hgt}" fill="${lc.col || (l && l.color) || '#ddd'}" fill-opacity="${G.litOp}"/>${fig ? `<rect x="${X.li}" y="${ya}" width="${wLi}" height="${hgt}" fill="url(#fg_${pre}${fig}_${k})"/>` : ''}<rect x="${X.li}" y="${ya}" width="${wLi}" height="${hgt}" fill="none" stroke="#000" stroke-width=".25"/>`;
      if (wNm) nmL.push({ s, ya, yb, nm });
      else if (hgt >= 5 && G.litNames) b += `<text x="${X.li + wLi / 2}" y="${(ya + yb) / 2 + 1}" font-size="2.6" text-anchor="middle" stroke="#fff" stroke-width="${fig ? .7 : 0}" paint-order="stroke">${e2(nm)}</text>`;
      b += '</g>'; });
    /* colonne « Nom de la couche » : chaque nom garde la place qu'il lui faut ; quand une couche est trop mince,
       sa limite part de la vraie profondeur côté lithologie puis se casse en biais jusqu'au bloc décalé (style des coupes de sondage) */
    let ecB = '';
    /* essais écartés : libellé encadré à leur profondeur, sur les pistes de leur famille d'essais (toutes les pistes à défaut) */
    (TZ.ec || []).forEach(q => { if (q.z < z0 - 1e-9 || q.z > z1 + 1e-9) return; let G2 = trk.filter(t => t.grp === q.grp && ok(t.x)); if (!G2.length) G2 = trk.filter(t => ok(t.x)); if (!G2.length) return;
      const x0 = Math.min(...G2.map(t => t.x)), x1 = Math.max(...G2.map(t => t.x + t.w)), cx = (x0 + x1) / 2, w = Math.max(10, Math.min(x1 - x0 - 2, q.t.length * 1.6 + 4)), y = Math.min(Math.max(Y(q.z), top + 2.6), bot - 2.6);
      ecB += `<g class="cpj" data-e="${e2(q.eid)}"><title>Essai écarté · clic : ouvrir l'essai</title><rect x="${cx - w / 2}" y="${y - 2.4}" width="${w}" height="4.8" fill="#fff" stroke="#888" stroke-width=".2"/><text x="${cx}" y="${y + 1}" font-size="2.8" font-weight="700" fill="#dc2626" text-anchor="middle"${q.t.length * 1.6 > w - 2 ? ` textLength="${w - 2}" lengthAdjust="spacingAndGlyphs"` : ''}>${e2(q.t)}</text></g>`; });
    if (wNm && nmL.length) {
      const cw = Math.max(6, Math.floor((wNm - 2) / 1.35)), y0 = nmL[0].ya, yN = nmL[nmL.length - 1].yb;
      nmL.forEach(q => { q.L = coupeWrap(q.nm, cw).slice(0, 4); q.need = q.L.length * 3 + 1; });
      let prev = y0; nmL.forEach(q => { q.b = Math.max(q.yb, prev + q.need); prev = q.b; });
      let nxt = Math.max(yN, bot); for (let i = nmL.length - 1; i >= 0; i--) { const q = nmL[i]; q.b = Math.max(i ? nmL[i - 1].yb : y0, Math.min(q.b, nxt)); nxt = q.b - q.need; }
      nmL.forEach((q, i) => { q.a = i ? nmL[i - 1].b : y0; if (q.b < q.a) q.b = q.a; });
      const kx = Math.min(3.5, wNm * 0.18);
      b += `<rect x="${X.nm}" y="${y0}" width="${wNm}" height="${Math.max(yN, nmL[nmL.length - 1].b) - y0}" fill="#fff" stroke="#000" stroke-width=".25"/>`;
      nmL.forEach((q, i) => {
        const h = q.b - q.a, fit = Math.max(1, Math.floor((h - 1) / 3)), L = q.L.slice(0, fit), last = i === nmL.length - 1;
        b += `<g class="cpj" data-l="${e2(q.s.layerId)}" data-nm="1"><title>Clic : renommer la couche</title><rect x="${X.nm}" y="${q.a}" width="${wNm}" height="${Math.max(0, h)}" fill="transparent"/>`;
        L.forEach((t, j) => { b += `<text x="${X.nm + wNm / 2}" y="${(q.a + q.b) / 2 + 1 - (L.length - 1) * 1.5 + j * 3}" font-size="2.6" text-anchor="middle">${e2(t)}</text>`; });
        if (!last || Math.abs(q.b - q.yb) > 0.05) b += Math.abs(q.b - q.yb) > 0.05
          ? `<path d="M${X.nm} ${q.yb}L${X.nm + kx} ${q.b}H${X.nm + wNm}" fill="none" stroke="#000" stroke-width=".25"/>`
          : `<line x1="${X.nm}" x2="${X.nm + wNm}" y1="${q.yb}" y2="${q.yb}" stroke="#000" stroke-width=".25"/>`;
        b += '</g>';
      });
    }
    /* graduations de profondeur et de cote ; la base du sondage est repérée par sa valeur exacte (prof. et cote), en retirant la graduation qui la chevauche */
    cols.forEach(c => { if (c.k !== 'ax' && c.k !== 'ax2' && c.k !== 'co') return;
      const lab = (z, bold) => `<text x="${c.x + c.w - 1.5}" y="${Y(z) + 1 + (z <= z0 + 1e-9 ? 1.6 : z >= z1 - 1e-9 ? -1.1 : 0)}" font-size="2.5" text-anchor="end"${bold ? ' font-weight="700"' : ''}${c.k === 'co' ? ' fill="#555"' : ''}>${c.k === 'co' ? fx(sd.zt - z, bold ? 2 : 1) : (bold ? fx(z, 2) : f1(z))}</text>`;
      const hasEnd = zEnd > z0 + 1e-9 && zEnd <= z1 + 1e-9 && Math.abs(zEnd - Math.round(zEnd / step) * step) > 1e-6;
      for (let z = Math.ceil(z0 / step) * step; z <= z1 + 1e-9; z += step) { if (hasEnd && Math.abs(z - zEnd) * mm < 3.4) continue; b += lab(z, false); }
      if (hasEnd) b += lab(zEnd, true);
    });
    cols.forEach(c => { if (c.k === 'ax' || c.k === 'ax2' || c.k === 'co') b += `<rect x="${c.x}" y="${top}" width="${c.w}" height="${bot - top}" fill="none" stroke="#000" stroke-width=".25"/>`; });
    /* pistes de données */
    /* fin du sondage dans la colonne lithologie : même repère que les pistes (trait + étiquette), bas grisé non décrit */
    if (wLi && !noT && zS > z0 && zS < z1) { const y = Y(zS), xa = X.li, wa = wLi + wNm; b += `<rect x="${xa}" y="${y}" width="${wa}" height="${bot - y}" fill="#efefef" stroke="none"/><line x1="${xa}" x2="${xa + wa}" y1="${y}" y2="${y}" stroke="#000" stroke-width=".35"/><rect x="${xa + wa / 2 - 5}" y="${Math.min(y, bot - 2.6) - 2.2}" width="10" height="4.4" rx="1.5" fill="#fff" stroke="#333" stroke-width=".4"/><text x="${xa + wa / 2}" y="${Math.min(y, bot - 2.6) + .9}" font-size="2.4" text-anchor="middle">${fx(zS, 2)}</text>`; }
    const pxOf = (t, v) => t.x + 1 + clamp((v - t.min) / (t.max - t.min), 0, 1) * (t.w - 2), lab = (a, d) => fx(a, d);
    let bT = 0;
    const drawTrk = t => {
      b += `<rect x="${t.x}" y="${top}" width="${t.w}" height="${bot - top}" fill="none" stroke="#000" stroke-width=".25"/>`; bT = b.length;
      if (t.kind === 'equip') { b += `<g class="cpj" data-eqm="1" style="cursor:pointer"><title>Double-clic : modifier l'équipement</title>${eqDraw(sd, t.x, t.w, Y, z0, z1, pre + k)}</g>`; return; }
      if (t.kind === 'interp') { t.isegs.filter(q => q.tb > z0 && q.ta < z1).forEach(q => { const ya = Y(Math.max(q.ta, z0)), yb = Y(Math.min(q.tb, z1)), h = yb - ya, dk = interpDark(q.c[0], q.c[2] || 4), fc = dk ? '#fff' : '#3a2e18', nm = String(q.c[1]).split(' : ').pop(), fs0 = Math.min(2.3, (t.w - 1.2) / (nm.length * .5));
          b += `<g><title>${fx(q.ta, 2)} → ${fx(q.tb, 2)} m · ${e2(nm)} · moyenne ${fx(q.m, t.dec)} ${e2(t.u)}</title><rect x="${t.x}" y="${ya}" width="${t.w}" height="${h}" fill="${interpCol(q.c[0], q.c[2] || 4)}" stroke="#fff" stroke-width=".3"/>`;
          if (h >= 4) b += `<text x="${t.x + t.w / 2}" y="${(ya + yb) / 2 + (h >= 9 ? -.4 : .8)}" font-size="${fs0.toFixed(2)}" text-anchor="middle" fill="${fc}" font-weight="700">${e2(nm)}</text>`;
          if (h >= 9) b += `<text x="${t.x + t.w / 2}" y="${(ya + yb) / 2 + 2.6}" font-size="2" text-anchor="middle" fill="${fc}">${fx(q.m, t.dec)} ${e2(t.u)}</text>`;
          b += '</g>'; }); return; }
      if (t.kind === 'ann') { let last = -1e9; t.ann.filter(a => a.z >= z0 && a.z <= z1).forEach(a => { let y = Math.max(Y(a.z), last + 3.2); last = y; const av = t.w - 2.8; let tx = a.t, fs = 2.1; if (tx.length * fs * .5 > av) tx = tx.replace('Granulométrie : ', 'Granulo. '); if (tx.length * fs * .5 > av) fs = Math.max(1.5, av / (tx.length * .5)); const tl = tx.length * fs * .5 > av ? ` textLength="${av.toFixed(1)}" lengthAdjust="spacingAndGlyphs"` : ''; b += `<line${dj(a)} x1="${t.x}" x2="${t.x + 1.5}" y1="${Y(a.z)}" y2="${Y(a.z)}" stroke="#000" stroke-width=".3"/><text${dj(a)} x="${t.x + 2}" y="${y + .8}" font-size="${fs.toFixed(2)}"${tl}>${e2(tx)}</text>`; }); return; }
      if (t.kind === 'text') { t.pts.filter(d => d.z >= z0 && d.z <= z1).forEach(d => { b += `<text${dj(d)} x="${t.x + t.w / 2}" y="${Y(d.z) + .8}" font-size="${2.4 * (t.K.valfs || 1)}" text-anchor="middle">${e2(d.t)}</text>`; }); return; }
      if (t.kind === 'obs') { t.pts.filter(d => d.z >= z0 && d.z <= z1).forEach(d => { const L = coupeWrap(d.t, Math.floor(t.w / 1.25)); L.slice(0, 6).forEach((ln, i) => { b += `<text${dj(d)} x="${t.x + t.w / 2}" y="${Y(d.z) + .8 + (i - (Math.min(L.length, 6) - 1) / 2) * 3}" font-size="${2.2 * (t.K.valfs || 1)}" text-anchor="middle">${e2(ln)}</text>`; }); }); return; }
      if (G.vgrid) coupeTicks(t).filter(q => q.v > t.min + 1e-9 && q.v < t.max - 1e-9).map(q => (q.v - t.min) / (t.max - t.min) * (t.w - 2) / t.w + 1 / t.w).forEach(r => { b += `<line x1="${t.x + t.w * r}" x2="${t.x + t.w * r}" y1="${top}" y2="${bot}" stroke="${G.vgridCol}" stroke-width="${G.gridDash ? .15 : .1}" stroke-dasharray="${G.gridDash ? '2.5 1.5' : '.8 .8'}"/>`; });
      if (t.kind === 'multi') { t.series.forEach(s => {
        const pts = s.data.map(d => [pxOf(t, d.v), Y(d.z)]);
        if (s.line && pts.length > 1) b += `<polyline${dj(s.data[0])} fill="none" stroke="${s.col}" stroke-width="${.4 * (t.K.lw || 1)}" points="${pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')}"/>`;
        if (s.shape) pts.forEach(([a, y], ii) => { const dd2 = dj(s.data[ii]); b += s.shape === 'circle' ? `<circle${dd2} cx="${a}" cy="${y}" r="1" fill="${s.col}"/>` : s.shape === 'square' ? `<rect${dd2} x="${a - 1}" y="${y - 1}" width="2" height="2" fill="${s.col}"/>` : s.shape === 'diamond' ? `<path${dd2} d="M${a} ${y - 1.4}l1.4 1.4l-1.4 1.4l-1.4 -1.4z" fill="${s.col}"/>` : `<path${dd2} d="M${a - 1} ${y - 1}l2 2M${a + 1} ${y - 1}l-2 2" stroke="${s.col}" stroke-width=".5"/>`; });
        if (s.shape && t.K.labels !== false) pts.forEach((_, ii) => { const d3 = s.data[ii], tx = fx(d3.v, ok(s.d) ? s.d : 1), fs = 2.2 * (t.K.valfs || 1), q = cpValPos(pts, ii, t, fs, tx); b += `<text${dj(d3)} x="${q.x}" y="${q.y}" font-size="${fs}" text-anchor="${q.anc}" fill="${s.col}"${CP_HALO}>${tx}</text>`; }); }); return; }
      let d0 = t.pts; if (d0.length > 1800) { const s2 = Math.ceil(d0.length / 1800); d0 = d0.filter((_, i) => i % s2 === 0 || i === d0.length - 1); }
      const pts = d0.map(d => [pxOf(t, d.v), Y(d.z), d]);
      if (t.kind === 'area') {
        const fm = t.K.fillMode || (t.K.fill === false ? 'none' : 'grad');
        const mean = t.pts.reduce((a, d) => a + d.v, 0) / t.pts.length, mx = Math.max(...t.pts.map(d => d.v));
        b += `<polygon${dj(t.pts[0])}${ok(t.K.op) && t.K.op < 1 ? ` fill-opacity="${clamp(t.K.op, 0.05, 1)}"` : ''} points="${t.x + 1},${pts[0][1].toFixed(2)} ${pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')} ${t.x + 1},${pts[pts.length - 1][1].toFixed(2)}" fill="${fm === 'none' ? 'none' : fm === 'grad' ? `url(#ga_${pre}${t.id}_${k})` : t.col}" stroke="none"/><polyline${dj(t.pts[0])} fill="none" stroke="${fm === 'solid' ? '#000' : t.col}" stroke-width="${.3 * (t.K.lw || 1)}" points="${pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')}"/>`;
        if (t.K.mean !== false) b += `<line x1="${pxOf(t, mean)}" x2="${pxOf(t, mean)}" y1="${top}" y2="${bot}" stroke="${t.col}" stroke-width=".3" stroke-dasharray="2 1.2"/>`;
        if (t.K.maxLine !== false) b += `<line x1="${pxOf(t, mx)}" x2="${pxOf(t, mx)}" y1="${top}" y2="${bot}" stroke="${t.col}" stroke-width=".3"/>`;
        if (t.zones && t.K.zones !== false) {   // vides francs (rouge), terrains décomprimés ou bourrage (orange), ajouts de tiges (tireté gris), comme sur le profil MWD d'Essais bruts
          const band = (a, c, op, tt) => { const ya = Y(Math.max(a[0], z0)), yb = Y(Math.min(a[1], z1)); return a[1] < z0 || a[0] > z1 ? '' : `<rect x="${t.x}" y="${ya.toFixed(2)}" width="${t.w}" height="${Math.max(.6, yb - ya).toFixed(2)}" fill="${c}" fill-opacity="${op}"><title>${tt}</title></rect>`; };
          t.zones.decomp.forEach(a => { b += band(a, '#d97706', .22, `${a[2] ? 'Bourrage probable' : 'Terrain décomprimé'} ${fx(a[0], 2)} → ${fx(a[1], 2)} m`); });
          t.zones.vides.forEach(a => { b += band(a, '#dc2626', .3, `Vide franc ${fx(a[0], 2)} → ${fx(a[1], 2)} m`); });
          t.zones.tiges.forEach(zt => { if (zt >= z0 && zt <= z1) b += `<line x1="${t.x}" x2="${t.x + t.w}" y1="${Y(zt).toFixed(2)}" y2="${Y(zt).toFixed(2)}" stroke="#64748b" stroke-width=".3" stroke-dasharray="1.2 .8"><title>Ajout de tige à ${fx(zt, 2)} m</title></line>`; });
        }
        if (t.etal && (t.K.etalC ?? t.K.cal) !== false) t.etal.forEach(q => { const pe = q.pts.filter(d => d.z >= z0 && d.z <= z1); if (pe.length > 1) b += `<polyline fill="none" stroke="${FETAL[q.ph].c}" stroke-width=".35" stroke-dasharray="1.6 .9" points="${pe.map(d => pxOf(t, d.v).toFixed(2) + ',' + Y(d.z).toFixed(2)).join(' ')}"/>`; });
        if (t.cal && t.K.cal !== false) { const cv = t.cal, cc = t.K.calCol || '#e11d48', x1 = pxOf(t, cv.d), x2 = pxOf(t, cv.f), y1 = Y(cv.zs), y2 = Y(cv.ze); b += `${t.K.calLine !== false ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${cc}" stroke-width=".7" stroke-dasharray="2.4 1.4"/>` : ''}<circle cx="${x1}" cy="${y1}" r="1" fill="${cc}"/><circle cx="${x2}" cy="${y2}" r="1" fill="${cc}"/>`; if (G.calLab) b += `<text x="${x1 + 1.5}" y="${y1 + 3}" font-size="1.9" fill="${cc}">${fx(cv.d, 1)}</text><text x="${x2 + 1.5}" y="${y2 - 1.5}" font-size="1.9" fill="${cc}">${fx(cv.f, 1)}</text>`; }
        const zf = t.pts[t.pts.length - 1].z; if (t.K.badge !== false && zf >= z0 && zf <= z1) { const y = Y(zf); b += `<line x1="${t.x}" x2="${t.x + t.w}" y1="${y}" y2="${y}" stroke="${t.col}" stroke-width=".35"/><rect x="${t.x + t.w / 2 - 5}" y="${Math.min(y, bot - 2.6) - 2.2}" width="10" height="4.4" rx="1.5" fill="#fff" stroke="#333" stroke-width=".4"/><text x="${t.x + t.w / 2}" y="${Math.min(y, bot - 2.6) + .9}" font-size="2.4" text-anchor="middle">${fx(zf, 2)}</text>`; }
        return; }
      if (pts.length > 1 && t.K.line !== false) b += `<polyline fill="none" stroke="${t.kind === 'ell' ? (t.K.col || '#111') : t.col}" stroke-width="${(t.kind === 'ell' ? .45 : .4) * (t.K.lw || 1)}" points="${pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')}"/>`;
      const sz = t.K.size || 1, vf = 2.3 * (t.K.valfs || 1), lb = t.K.labels !== false, dd = ok(t.K.dec) ? t.K.dec : t.d;
      const placed = [];
      const P2 = pts.map(p => [p[0], p[1]]);
      pts.forEach(([a, y, d], pi) => {
        if (y < top - 4 || y > bot + 4) return; const txt = (d.pre || '') + lab(d.v, dd);
        if (t.kind === 'ell') {
          const rx = Math.min(4.2 * sz, t.w / 2 - .6), ry = 2.3 * sz; let cy = clamp(y, top + ry + .3, bot - ry - .3); const ax = clamp(a, t.x + rx + .3, t.x + t.w - rx - .3);   // la bulle reste dans sa piste (ni sur les bords, ni sur les graduations)
          for (let it = 0; it < 12; it++) { const hit = placed.find(q => Math.abs(ax - q.a) < rx + q.rx - .2 && Math.abs(cy - q.cy) < ry + q.ry - .1); if (!hit) break; cy = hit.cy + hit.ry + ry + .15; }   // évite le chevauchement : la bulle descend, un trait la relie au point réel
          placed.push({ a:ax, cy, rx, ry });
          if (Math.abs(cy - y) > .3 || Math.abs(ax - a) > .3) b += `<line x1="${a}" y1="${y}" x2="${ax}" y2="${cy}" stroke="#222" stroke-width=".25"/><circle cx="${a}" cy="${y}" r=".55" fill="#222"/>`;
          b += `<ellipse${dj(d)} cx="${ax}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${t.K.fillCol || '#ffeb3b'}" stroke="#222" stroke-width=".3"/>`; if (lb) b += `<text${dj(d)} x="${ax}" y="${cy + vf * .38}" font-size="${vf}" text-anchor="middle">${txt}</text>`; }
        else { b += `<g${dj(d)} transform="translate(${a} ${y}) scale(${sz})">` + (t.shape === 'circle' ? `<circle r="1.1" fill="${t.col}"/>` : t.shape === 'tri' ? `<path d="M-1.3 -1.1h2.6l-1.3 2.4z" fill="${t.col}"/>` : `<path d="M0 -1.5l1.3 1.5l-1.3 1.5l-1.3 -1.5z" fill="${t.col}"/>`) + '</g>';
          if (lb) { const q = cpValPos(P2, pi, t, vf, txt); b += `<text${dj(d)} x="${q.x + (q.anc === 'start' ? .4 * sz : -.4 * sz)}" y="${q.y}" font-size="${vf}" text-anchor="${q.anc}" fill="${t.col}"${CP_HALO}>${txt}</text>`; } }
      });
    };
    /* opacité de la piste : remplissage seul pour les aires (la courbe reste nette), toute la piste sinon */
    trk.forEach(t => { drawTrk(t); const op = ok(t.K.op) ? clamp(t.K.op, 0.05, 1) : 1; if (op < 1 && t.kind !== 'area' && t.kind !== 'equip' && b.length > bT) b = b.slice(0, bT) + `<g opacity="${op}">` + b.slice(bT) + '</g>'; });
    /* niveau d'eau */
    if (wEau && sd.nappe >= z0 && sd.nappe <= z1) { const y = Y(sd.nappe); b += `<line x1="${X.ea}" x2="${xr}" y1="${y}" y2="${y}" stroke="${G.waterCol}" stroke-width=".4" stroke-dasharray="2 1"/><path d="M${X.ea + wEau / 2 - 2} ${y - 3.5}h4l-2 3.5z" fill="${G.waterCol}"/><text x="${X.ea + wEau / 2}" y="${y + 4}" font-size="2.2" text-anchor="middle" fill="${G.waterCol}">${fx(sd.nappe, 1)}</text>${sd.nappeDate ? `<text x="${X.ea + wEau / 2}" y="${y + 7}" font-size="1.8" text-anchor="middle" fill="${G.waterCol}" stroke="#fff" stroke-width=".5" paint-order="stroke">${e2(coupeDate(sd.nappeDate).slice(0, 6) + coupeDate(sd.nappeDate).slice(8, 10))}</text>` : ''}`; }
    if (wEau) b += `<rect x="${X.ea}" y="${top}" width="${wEau}" height="${bot - top}" fill="none" stroke="#000" stroke-width=".25"/>`;
    /* échantillons : une case par prélèvement, libellé centré (coupé sur plusieurs lignes si la case le permet) */
    if (wEch) { ech.forEach(q => { if (q.base <= z0 || q.top >= z1) return; const ya = Y(Math.max(q.top, z0)), yb = Y(Math.min(q.base, z1)), h = yb - ya, L = coupeWrap(q.txt, Math.max(4, Math.floor((wEch - 1.5) / 1.2))).slice(0, Math.max(1, Math.floor((h - .6) / 2.6)));
        b += `<g><title>${e2(q.txt)} : ${fx(q.top, 2)} → ${fx(q.base, 2)} m</title><rect x="${X.ec + .6}" y="${ya + .3}" width="${wEch - 1.2}" height="${Math.max(.4, h - .6)}" fill="#e0f2fe" stroke="#0369a1" stroke-width=".25"/>`
          + L.map((t, i) => `<text x="${X.ec + wEch / 2}" y="${(ya + yb) / 2 + 1 + (i - (L.length - 1) / 2) * 2.6}" font-size="2.2" text-anchor="middle">${e2(t)}</text>`).join('') + '</g>'; });
      b += `<rect x="${X.ec}" y="${top}" width="${wEch}" height="${bot - top}" fill="none" stroke="#000" stroke-width=".25"/>`; }
    /* taux de carottage : barre de 0 à 100 % par passe (au-delà de 100 %, barre pleine), valeur écrite */
    if (wTc) { const x0 = X.tc + .6, ww = wTc - 1.2;
      [50].forEach(v => { b += `<line x1="${x0 + ww * v / 100}" x2="${x0 + ww * v / 100}" y1="${top}" y2="${bot}" stroke="#ddd" stroke-width=".2" stroke-dasharray="1 .8"/>`; });
      tcr.forEach(q => { if (q.base <= z0 || q.top >= z1) return; const ya = Y(Math.max(q.top, z0)), yb = Y(Math.min(q.base, z1)), h = yb - ya, f = clamp(q.pct, 0, 100) / 100;
        b += `<g><title>Taux de carottage ${fx(q.pct, 0)} % : ${fx(q.top, 2)} → ${fx(q.base, 2)} m</title><rect x="${x0}" y="${ya}" width="${ww * f}" height="${h}" fill="#a8a29e" fill-opacity=".55" stroke="#57534e" stroke-width=".25"/>${h >= 3 ? `<text x="${X.tc + wTc / 2}" y="${(ya + yb) / 2 + 1}" font-size="2.3" text-anchor="middle" stroke="#fff" stroke-width=".6" paint-order="stroke">${fx(q.pct, 0)} %</text>` : ''}</g>`; });
      b += `<rect x="${X.tc}" y="${top}" width="${wTc}" height="${bot - top}" fill="none" stroke="#000" stroke-width=".25"/>`; }
    b += ecB;   // libellés des essais écartés, par-dessus les pistes
    /* poignées de glissement (aperçu uniquement) : limites de couches et niveau d'eau */
    if (opt.edit) {
      /* poignées de largeur des colonnes : bord droit de chaque en-tête */
      cols.forEach(c => { const xe = c.x + c.w, gk = { ax:'wAx', ax2:'wAx', co:'wCo', li:'wLi', nm:'wNm', ea:'wEau', ec:'wEch', tc:'wTc' }[c.k]; if (!gk && c.k !== 't') return; if (noT && (c.k === 'nm' || (c.k === 'li' && !nmOn))) return;
        g += `<g class="cpdrag cpcol" data-dk="col" data-ck="${gk || 'trk'}" data-tid="${c.t ? e2(c.t.id) : ''}" data-x="${xe}" data-w="${c.w}"><line class="hit" x1="${xe}" x2="${xe}" y1="${top - TH}" y2="${top}"/><path class="grip" d="M${xe - 1.1} ${top - TH / 2 - 1.6}h.7v3.2h-.7z M${xe + .4} ${top - TH / 2 - 1.6}h.7v3.2h-.7z"/><title>Glisser pour changer la largeur de la colonne (${fx(c.w, 0)} mm)</title></g>`; });
      if (wLi) st.forEach((s, i) => { if (i >= st.length - 1 || s.base <= z0 || s.base >= z1) return; const y = Y(s.base); b += `<g class="cpdrag" data-dk="lim" data-i="${i}"><line class="hit" x1="${X.li}" x2="${X.li + wLi}" y1="${y}" y2="${y}"/><path class="grip" d="M${X.li - 1.8} ${y - 1.2}l1.8 1.2l-1.8 1.2z M${X.li + wLi + 1.8} ${y - 1.2}l-1.8 1.2l1.8 1.2z"/><title>Glisser pour déplacer la limite (${fx(s.base, 2)} m)</title></g>`; });
      if (wEau && ok(sd.nappe) && sd.nappe >= z0 && sd.nappe <= z1) { const y = Y(sd.nappe); b += `<g class="cpdrag" data-dk="nap"><line class="hit" x1="${X.ea}" x2="${xr}" y1="${y}" y2="${y}"/><title>Glisser pour déplacer le niveau d'eau (${fx(sd.nappe, 2)} m)</title></g>`; }
    }
    g += `<g clip-path="url(#cp${pre}${k})">${b}</g>`;
    if (noT) { const zf = st.length ? Math.max(...st.map(s => s.base)) : zmax; if (zf > z0 && zf <= z1 + 1e-9) g += `<text x="${M + 2}" y="${Y(zf) + 4}" font-size="2.4" font-weight="700" transform="translate(${(cols.filter(c => c.k === 'ax' || c.k === 'ax2' || c.k === 'co').reduce((a, c) => a + c.w, 0)).toFixed(1)} 0)">Fin du sondage à ${fx(zf, Number.isInteger(zf) ? 0 : 2)} m</text>`; }
    else if (z1 >= zEnd - 1e-9) g += `<text x="${M + 2}" y="${bot + 4.5}" font-size="2.4" font-weight="700">Fin du sondage à ${fx(zS || zEnd, Number.isInteger(zS || zEnd) ? 0 : 2)} m</text>`;
    /* pied : légende + pagination */
    const ly = PH - M - 1;
    if (G.legend && !G.hdr && LG) LG.rows.forEach((r, ri) => { let lx = M; const yy = ly - (LG.rows.length - 1 - ri) * 4.2; r.forEach(i => { g += i.svg(lx, yy); lx += i.w; }); });
    if (G.foot) g += `<text x="${PW - M}" y="${ly}" font-size="2.4" text-anchor="end">${date} · Page ${k + 1} / ${pages}</text>`;
    if (G.fs !== 1) g = g.replace(/font-size="([\d.]+)"/g, (m, v) => `font-size="${(v * G.fs).toFixed(2)}"`);
    if (G.lw !== 1) g = g.replace(/stroke-width="([\d.]+)"/g, (m, v) => `stroke-width="${(v * G.lw).toFixed(3)}"`);
    out += `<div class="cpage" style="--pw:${PW}mm;--ph:${PH}mm"><svg viewBox="0 0 ${PW} ${PH}" xmlns="http://www.w3.org/2000/svg" font-family="${esc(G.font)}" data-w="${PW}" data-h="${PH}"${opt.edit ? ` data-sd="${e2(sd.id)}" data-z0="${z0}" data-z1="${z1}" data-top="${top}" data-mm="${mm}"` : ''}>${g}</svg></div>`;
  }
  return { html:out, pages };
}
function coupeList(C){ return S.proj.sondages.filter(q => C.pick && C.pick[q.id]); }
function coupeBuild(C, edit){
  let html = '', pages = 0, n = 0;
  coupeList(C).forEach((sd, i) => { const r = coupeSvg(sd, Object.assign({}, C, { pre:'s' + i + '_', edit:!!edit, scale: (C.scales && C.scales[sd.id]) || C.scale })); html += r.html; pages += r.pages; n++; });
  return { html, pages, n };
}
function coupeUnion(C){ const m = {}, l = coupeList(C), act = sdOf(C.sd); (act && !l.includes(act) ? l.concat([act]) : l).forEach(sd => coupeTracks(sd, C.all, C.offE, coupeEcLab(C)).forEach(t => { if (!m[t.id]) m[t.id] = t; })); return Object.values(m); }
function coupeModels(){ try { return JSON.parse(localStorage.getItem('dep.coupeModels') || '{}'); } catch (x) { return {}; } }
const CP_LABEL = { ax:'Profondeurs', co:'Altitude NGF', li:'Lithologie', nm:'Nom de la couche', ea:'Niveau d\'eau', ec:'Échantillons', tc:'Taux de carottage' };
/* lecture du relevé du sondage (meta.echant, meta.carot) : « EI n°1 (0 – 1,5 m) · EI n°2 (1,5 – 3 m) », « 0 – 1,5 m : 83 % · 1,5 – 3 m : 89 % » ; tiret, trait d'union ou « à » acceptés */
const cpNum = t => +String(t).replace(',', '.');
const cpEchOf = sd => String((sd.meta || {}).echant || '').split(/\s*[·;\n]\s*/).map(p => { const m = /^(.*?)\s*\(?\s*(\d+(?:[.,]\d+)?)\s*(?:–|-|à)\s*(\d+(?:[.,]\d+)?)\s*m?\s*\)?\s*$/.exec(p.trim()); return m ? { txt:m[1].trim() || 'Échantillon', top:cpNum(m[2]), base:cpNum(m[3]) } : null; }).filter(q => q && q.base > q.top);
const cpCarotOf = sd => String((sd.meta || {}).carot || '').split(/\s*[·;\n]\s*/).map(p => { const m = /^(\d+(?:[.,]\d+)?)\s*(?:–|-|à)\s*(\d+(?:[.,]\d+)?)\s*m?\s*:\s*(\d+(?:[.,]\d+)?)\s*%?$/.exec(p.trim()); return m ? { top:cpNum(m[1]), base:cpNum(m[2]), pct:cpNum(m[3]) } : null; }).filter(q => q && q.base > q.top);
const CP_GRP = { eq:'Équipement de forage', mwd:'Paramètres de forage', pm:'Pressiomètre', in:'Autres essais en place / labo', lab:'Autres essais en place / labo' };

const CP_GF_LOOK = [
  ['Texte et traits', [['fs','Taille du texte (×)','range',0.6,1.8,0.05],['lw','Épaisseur des traits (×)','range',0.5,2.5,0.1],['font','Police','sel',[['Arial, Helvetica, sans-serif','Arial'],['Times New Roman, serif','Times'],['Courier New, monospace','Courier'],['Verdana, sans-serif','Verdana']]]]],
  ['Largeur des colonnes', [['th','Hauteur des en-têtes (mm)','num',10,26],['wAx','Profondeur (mm)','num',6,16],['wCo','Altitude (mm)','num',6,16],['wLi','Lithologie (mm, 0 = auto)','num',0,60],['wNm','Nom de la couche (mm, 0 = auto)','num',0,60],['wEau','Eau (mm)','num',5,20],['wEch','Échantillons (mm)','num',8,30],['wTc','Taux de carottage (mm)','num',8,30]]],
  ['Grille', [['grid','Lignes horizontales','ck'],['gridCol','Couleur des lignes horizontales','color'],['vgrid','Lignes verticales dans les pistes','ck'],['vgridCol','Couleur des lignes verticales','color'],['gridDash','Grille en pointillés','ck']]],
  ['Eau et étalonnage', [['waterCol','Couleur du niveau d\'eau','color'],['calLab','Valeurs d\'étalonnage sur la coupe','ck']]]
];
const CP_GF_HEAD = [['hdr','En-tête','ck'],['hLogo','… logo et dossier','ck'],['hForage','… bloc forage','ck'],['hBox','… cadre Paramètres de forage','ck'],['legend','Légende','ck'],['foot','Date et pagination','ck']];
const CP_GF_LIT = [['litFig','Afficher les figurés','ck'],['litNames','Afficher les noms des couches','ck'],['nmCol','Noms dans une colonne « Nom de la couche »','ck'],['litOp','Opacité des couleurs','range',0.2,1,0.05]];
/* apparence par défaut des pistes (modifiable piste par piste ; « Réinitialiser » y revient) */
const CP_TDEF = { area: { fillMode:'solid', cal:false, calCol:'#0b0a0a', op:0.5 } };
const CP_TF = {
  common: [['title','Titre','text'],['unit','Unité / sous-titre','text'],['col','Couleur','color'],['op','Opacité','range',0.1,1,0.05],['min','Échelle min (vide = auto)','numo'],['max','Échelle max (vide = auto)','numo'],['tick','Pas des graduations (vide = auto)','numo'],['w','Largeur (mm, vide = auto)','numo'],['hatch','Bande hachurée d\'en-tête','ck1']],
  area: [['fillMode','Style de remplissage','sel',[['grad','Dégradé'],['solid','Uni, courbe noire'],['solidc','Uni, courbe de même couleur'],['none','Sans remplissage']]],['cal','Étalonnage début → fin (valeurs et trait)','ck1'],['calLine','Trait reliant le début et la fin','ck1'],['etalC','Courbes d\'étalonnage (début, fin)','ck1'],['zones','Vides, décompressions et ajouts de tiges','ck1'],['calCol','Couleur de l\'étalonnage','color','#e11d48'],['mean','Ligne de moyenne','ck1'],['maxLine','Ligne de maximum','ck1'],['badge','Badge de profondeur finale','ck1'],['lw','Épaisseur du trait (×)','range',0.5,3,0.1]],
  pts: [['labels','Valeurs affichées','ck1'],['line','Relier les points','ck1'],['size','Taille des marqueurs (×)','range',0.5,2.5,0.1],['valfs','Taille des valeurs (×)','range',0.6,2,0.1],['dec','Décimales','numo'],['lw','Épaisseur du trait (×)','range',0.5,3,0.1]],
  ell: [['labels','Valeurs affichées','ck1'],['line','Relier les points','ck1'],['fillCol','Couleur des ellipses','color','#ffeb3b'],['size','Taille des ellipses (×)','range',0.5,2,0.1],['valfs','Taille des valeurs (×)','range',0.6,2,0.1],['dec','Décimales','numo'],['lw','Épaisseur du trait (×)','range',0.5,3,0.1]],
  text: [['valfs','Taille du texte (×)','range',0.6,2,0.1]], obs: [['valfs','Taille du texte (×)','range',0.6,2,0.1]], multi: [['lw','Épaisseur du trait (×)','range',0.5,3,0.1]], ann: []
};
function coupeLayers(C){ const ids = [...new Set(coupeList(C).flatMap(q => (q.strata || []).map(x => x.layerId)))]; return ids.map(id => (S.proj.layers || []).find(l => l.id === id)).filter(Boolean); }
function cpAutoFig(name){ const nrm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[œ]/g, 'oe'), n = nrm(name); if (!n.trim()) return null;
  const ex = CP_NOMS.find(([a]) => nrm(a) === n); if (ex) return ex[1];
  let best = null, sc = 0; Object.keys(CP_FIGS).forEach(k => { if (k === 'none') return; (CP_FIGS[k].kw || []).forEach(a => { const ws = a.split(' '); if (ws.every(x => n.includes(x))) { const v = ws.join('').length + (ws.length > 1 ? 5 : 0); if (v > sc) { sc = v; best = k; } } }); }); return best; }

const { GD_FAM, gdNorm, gdFam, GD_GRID, gdCls } = GEOCORE;
const coupeApi = { coupeBuild, coupeTracks, coupeUnion, coupeLayers, coupeList, cpAutoFig, CP_DEF, CP_FIGS, CP_FIG_META, CP_NOMS, CP_TF, CP_TDEF, CP_GF_LOOK, CP_GF_HEAD, CP_GF_LIT, CP_LABEL, CP_GRP, FTOOLS, setEqCol: (k, v) => eqColSet(k, v, true), setSeuils: v => { S.seuils = v; }, setLogo: v => { S.logo = v; } };
const touchAll = () => { cEp++; };
return { coupeApi, labViz, SONDE_CAT, newSonde, normSonde, PE_METHODES, interpX, linreg, GEO: GEOCORE, n60Of, newEssai, normEssai, rowsGD, rowsOf, rowOf, resultOf, essaisOf, mwdAnnot, CATALOGUE, METHODES, compute, calOf, sondeCalc, sondeOf, touchAll, STATUTS };
}
