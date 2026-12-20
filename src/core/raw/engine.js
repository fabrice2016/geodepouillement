// @ts-nocheck
import { typeSondage } from '../typeSondage'
import { CP_FIGS, CP_FIG_META, CP_NOMS, cpAutoFig } from './figures'
import { createCatalogue } from './catalogue'
import { createCoupe } from './coupe/imprimable'
import { createPressio } from './essais/pressio'
import { createPistes } from './coupe/pistes'
import { createGeneriques } from './essais/generiques'
import { createLaboFiches } from './essais/laboFiches'
import { lt, ll, lr, lp, lc, tint, arrow } from './svg'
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
const { GD_FAM, gdNorm, gdFam, GD_GRID, gdCls } = GEOCORE;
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

/* ---------- 2. Catalogue des essais : module catalogue.js ---------- */
const { STATUTS, CATALOGUE } = createCatalogue();

/* ---------- 3. Contraintes in situ (même calcul que GéoDépouillement) ---------- */
const parp = (proj, k, d) => { const q = proj && proj.par; return q && ok(q[k]) ? q[k] : d; };
const sigmaAt = (proj, sd, d) => GEOCORE.stress(proj, sd, d);
/* écart relatif toléré entre p2 et pfMi avant alerte (la norme ne chiffre pas « proche » : seuil indicatif) */
const P2_PFMI_TOL = 0.2;
const p0Calc =(proj, sd, z) => proj && sd && ok(z) ? GEOCORE.p0Auto(proj, sd, z) : null;

/* ---------- 4. Méthodes de calcul ---------- */
/* SPT : N60 = N · CE · CB · CS · CR (NF EN ISO 22476-3), CE = ER / 60 ; CB, CS et CR valent 1 s'ils ne sont pas renseignés */
const sptCoef = e => { const P = e.par || {}, f = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : 1; }, z = e.z, cr = P.cr === 'auto' && ok(z) ? (z < 4 ? 0.75 : z < 6 ? 0.85 : z < 10 ? 0.95 : 1) : 1; return { ce:ok(P.er) ? P.er / 60 : null, cb:f(P.cb), cs:f(P.cs), cr }; };
const n60Of = (e, N) => { const c = sptCoef(e); return ok(N) && ok(c.ce) ? N * c.ce * c.cb * c.cs * c.cr : null; };
const DP_APP = { PANDA:{ M:2, H:null, A:2, mT:1.2 }, 'DPSH-B':{ M:63.5, H:0.75, A:20, mT:6.3 }, 'DPSH-A':{ M:63.5, H:0.5, A:20, mT:6.3 }, DPH:{ M:50, H:0.5, A:15, mT:6.3 }, DPM:{ M:30, H:0.5, A:15, mT:3.0 }, DPL:{ M:10, H:0.5, A:10, mT:3.0 } };
/* pressiomètre : module essais/pressio.js */
const { PRESSIO, PE_METHODES, SONDE_CAT, calOf, newSonde, normSonde, sondeCalc, sondeOf } = createPressio(S, { CATALOGUE, P2_PFMI_TOL, PAL, clamp, clone, fx, interp, linreg, mean, ok, p0Calc, uid });
const METHODES = { pressio:PRESSIO };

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
/* module essais/generiques.js */
createGeneriques(S, { GEOCORE, METHODES, PAL, compute, fx, interpX, linreg, mean, med, n60Of, natSpline, ok, rd, sigmaAt, essaisOf: (...a) => essaisOf(...a) });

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
/* module essais/laboFiches.js */
const { IPCL, labViz } = createLaboFiches(S, { CATALOGUE, STATUTS, TYPECOL, clamp, compute, esc, essaisOf, fx, interpX, lithoAt, n60Of, niceTicks, ok, profCard, sdOf, sigmaAt, sptCoef });
/* module coupe/pistes.js */
const { FETAL, FTOOLS, eqColSet, eqDraw, eqHas, etalRows, gdBlocks, gdBounds, interpCol, interpDark, interpSegs, setGD_SD, seuilCls, seuilGet, toolOf } = createPistes(S, { GD_FAM, GD_GRID, esc, fx, gdCls, gdFam, lithoAt, mean, ok, plNet });
/* coupes imprimables : module coupe/imprimable.js */
const { CP_DEF, CP_GF_HEAD, CP_GF_LIT, CP_GF_LOOK, CP_GRP, CP_LABEL, CP_TDEF, CP_TF, coupeBuild, coupeDate, coupeLayers, coupeList, coupeTracks, coupeUnion } = createCoupe(S, { FETAL, FTOOLS, GEOCORE, IPCL, clamp, compute, eqDraw, eqHas, esc, etalRows, fx, gdBlocks, gdBounds, interp, interpCol, interpDark, interpSegs, lc, mean, mwdAnnot, num, ok, pfNet, plNet, sdOf, seuilCls, seuilGet, toolOf, setGD_SD });
const coupeApi = { coupeBuild, coupeTracks, coupeUnion, coupeLayers, coupeList, cpAutoFig, CP_DEF, CP_FIGS, CP_FIG_META, CP_NOMS, CP_TF, CP_TDEF, CP_GF_LOOK, CP_GF_HEAD, CP_GF_LIT, CP_LABEL, CP_GRP, FTOOLS, setEqCol: (k, v) => eqColSet(k, v, true), setSeuils: v => { S.seuils = v; }, setLogo: v => { S.logo = v; } };
const touchAll = () => { cEp++; };
return { coupeApi, labViz, SONDE_CAT, newSonde, normSonde, PE_METHODES, interpX, linreg, GEO: GEOCORE, n60Of, newEssai, normEssai, rowsGD, rowsOf, rowOf, resultOf, essaisOf, mwdAnnot, CATALOGUE, METHODES, compute, calOf, sondeCalc, sondeOf, touchAll, STATUTS };
}
