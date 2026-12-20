// @ts-nocheck
/* Coupes imprimables (sondage, pistes d'essais, en-tête, légende, colonnes Formation / Lithologie / Faciès) : extrait du
   moteur (engine.js) sans changement de calcul ni de rendu ; le test « rendu figé » (coupeSnap.test.ts) le garantit.
   `S` : état du moteur (projet, dépouillement, logo, seuils) ; `D` : utilitaires et calculs du moteur dont la coupe dépend. */
import { CP_FIGS, cpAutoFig } from '../figures'
import { INTERP_PAL, EC_GRP, CP_HALO, CP_DEF, CP_LABEL, CP_GRP, CP_GF_LOOK, CP_GF_HEAD, CP_GF_LIT, CP_TDEF, CP_TF } from './reglages'
import { coupeTicks, niceMax, coupeEcLab, coupeDate, coupeWrap, cpFigDefs, cpOutils, cpValPos, coupeZmax, cpHdrH, coupeModels, cpNum, cpEchOf, cpCarotOf } from './outils'
import { typeSondage } from '../../typeSondage'

export function createCoupe(S, D) {
const { FETAL, FTOOLS, GEOCORE, IPCL, clamp, compute, eqDraw, eqHas, esc, etalRows, fx, gdBlocks, gdBounds, interp, interpCol, interpDark, interpSegs, lc, mean, mwdAnnot, num, ok, pfNet, plNet, sdOf, seuilCls, seuilGet, toolOf } = D;
function coupeInterp(es){
  const out = [];
  [['forage', 'Forage', 'mwd', 'cr'], ['pdg', 'PDG', 'in', 'qd'], ['cpt', 'CPT', 'in', 'qc'], ['pressio', 'Pressio.', 'pm', 'sh']].forEach(([k, sh, grp, after]) => {
    const L = es.filter(e => e.key === k); if (!L.length) return;
    D.setGD_SD(sdOf(L[0].sd)); const g = seuilGet(k), P = g.P, sets = [];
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
function coupeLogo(){ return S.logo || ''; }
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
  /* colonne « Formation » : formations saisies (page Couches) des strates du sondage, couches consécutives d'une même formation regroupées */
  const foOn = !off.fo && !off.li && st.some(s => { const l = lay(s.layerId); return l && l.form && String(l.form).trim(); }), wFo = foOn ? (G.wFo || 18) : 0;
  const noT = !trk.length, nmOn = G.litNames && G.nmCol && !off.nm, wRest = PW - 2 * M - (off.ax ? 0 : wAx) - wCo - wFo - wEau - wEch - wTc;
  const wLi = off.li ? 0 : noT && !nmOn ? wRest : (G.wLi || (noT ? Math.min(45, wRest / 2) : (trk.length >= 6 ? 22 : 32)));
  const wNm = wLi && nmOn ? (noT ? Math.max(20, wRest - wLi) : (G.wNm || (trk.length >= 6 ? 24 : 30))) : 0;   // sans piste : le nom remplit toujours le reste de la page
  const cols = []; if (!off.ax) cols.push({ k:'ax', w:wAx }); if (hasZt) cols.push({ k:'co', w:wCo }); if (wFo) cols.push({ k:'fo', w:wFo }); if (wLi) cols.push({ k:'li', w:wLi }); if (wNm) cols.push({ k:'nm', w:wNm }); if (wEau) cols.push({ k:'ea', w:wEau }); if (wEch) cols.push({ k:'ec', w:wEch }); if (wTc) cols.push({ k:'tc', w:wTc });
  let lg = null; trk.forEach(t => { if (lg !== null && t.grp !== lg && !off.ax) cols.push({ k:'ax2', w:wAx }); lg = t.grp; cols.push({ k:'t', t, w:t.fixed || 0 }); });
  const fixedW = cols.reduce((a, c) => a + (c.k === 't' ? c.w : c.w), 0), nFlex = cols.filter(c => c.k === 't' && !c.w).length;
  const wFlex = nFlex ? Math.max(8, (PW - 2 * M - fixedW) / nFlex) : 0;   // les pistes se partagent toute la largeur restante : pas de vide à droite
  { const libre = PW - 2 * M - fixedW - nFlex * wFlex, c = [...cols].reverse().find(q => q.k === 't'); if (libre > 0.5 && c) c.w += libre; }   // pistes toutes à largeur imposée : la dernière prend le reste
  let x = M; const X = {}; cols.forEach(c => { if (c.k === 't') { c.w = c.w || wFlex; c.t.x = x; c.t.w = c.w; } c.x = x; if (!X[c.k]) X[c.k] = x; x += c.w; });
  const xr = x, f1 = v => fx(v, v % 1 ? 1 : 0), e2 = esc, date = new Date().toLocaleDateString('fr-FR');
  const zs = ok(TZ.zStart) ? TZ.zStart : 0, ze = ok(TZ.zEnd) ? TZ.zEnd : (st.length ? Math.max(...st.map(s => s.base)) : zmax);
  const logo = coupeLogo();
  const figOf = lid0 => { const lid = figRep(lid0), lc = (opt.lit && opt.lit[lid]) || {}; if (lc.fig) return lc.fig === 'none' ? '' : lc.fig; const l = lay(lid); return cpAutoFig(lc.litho || (l && l.litho) || lc.name || (l && l.name) || '') || ''; };
  /* nom écrit dans la coupe : stratigraphie (formation) ou lithologie, selon le réglage de la coupe (« auto » = celui de l'appli) */
  const nomMode = G.nomMode === 'strat' || G.nomMode === 'litho' ? G.nomMode : (opt.nomApp === 'litho' ? 'litho' : 'strat');
  /* figuré : en mode Stratigraphie, toutes les couches d'une formation prennent celui de sa première couche */
  const figRep = lid => { if (nomMode !== 'strat') return lid; const l = lay(lid); if (!l) return lid; const k = fkey(l), l0 = (P.layers || []).find(q => fkey(q) === k); return l0 ? l0.id : lid; };
  /* couleur d'une couche : en mode Stratigraphie, couleur unique de sa formation (choisie page Couches, à défaut celle de sa première couche) */
  const fkey = l => String((l && ((l.form && String(l.form).trim()) || l.name)) || '').trim().toLowerCase();
  const colOf = lid => { const l = lay(lid), lc = (opt.lit && opt.lit[lid]) || {}; if (nomMode !== 'strat' || !l) return lc.col || (l && l.color) || '#ddd';
    const k = fkey(l), fi = (P.formations || []).find(f => String(f.name || '').trim().toLowerCase() === k); if (fi && fi.color) return fi.color;
    const l0 = (P.layers || []).find(q => fkey(q) === k); return (l0 && l0.color) || l.color || '#ddd'; };
  const nomOf = lid => { const l = lay(lid), lc = (opt.lit && opt.lit[lid]) || {}, fl = lc.fig && lc.fig !== 'none' && CP_FIGS[lc.fig] ? CP_FIGS[lc.fig].l : '';
    const strat = (lc.name && lc.name !== fl ? lc.name : '') || (l ? ((!foOn && l.form && l.form.trim()) || l.name) : '?');   // un nom égal au libellé du figuré (anciens réglages) n'est pas une formation
    return nomMode === 'litho' ? (lc.litho || (l && l.litho) || fl || strat) : strat; };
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
      if (c.k === 'ax' || c.k === 'ax2') g += hdr(c.x, c.w, 'Prof.', '(m)'); else if (c.k === 'co') g += hdr(c.x, c.w, 'Cote', '(m NGF)'); else if (c.k === 'fo') g += hdr(c.x, c.w, 'Formation', ''); else if (c.k === 'li') g += hdr(c.x, c.w, 'Lithologie', ''); else if (c.k === 'nm') g += hdr(c.x, c.w, 'Faciès', ''); else if (c.k === 'ea') g += hdr(c.x, c.w, 'Eau', ''); else if (c.k === 'ec') g += hdr(c.x, c.w, 'Échan-', 'tillons'); else if (c.k === 'tc') g += hdr(c.x, c.w, 'Carot-', 'tage (%)');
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
    (wLi ? st : []).forEach(s => { if (s.base <= z0 || s.top >= z1) return; const l = lay(s.layerId), lc = (opt.lit && opt.lit[s.layerId]) || {}, ya = Y(Math.max(s.top, z0)), yb = Y(Math.min(s.base, z1)), hgt = yb - ya, fig = G.litFig && figOf(s.layerId) && CP_FIGS[figOf(s.layerId)] && CP_FIGS[figOf(s.layerId)].d ? figOf(s.layerId) : '', nm = nomOf(s.layerId);
      b += `<g class="cpj" data-l="${e2(s.layerId)}"><title>Clic : choisir le figuré · glisser les limites</title><rect x="${X.li}" y="${ya}" width="${wLi}" height="${hgt}" fill="${colOf(s.layerId)}" fill-opacity="${G.litOp}"/>${fig ? `<rect x="${X.li}" y="${ya}" width="${wLi}" height="${hgt}" fill="url(#fg_${pre}${fig}_${k})"/>` : ''}<rect x="${X.li}" y="${ya}" width="${wLi}" height="${hgt}" fill="none" stroke="#000" stroke-width=".25"/>`;
      if (wNm) nmL.push({ s, ya, yb, nm });
      else if (hgt >= 5 && G.litNames) b += `<text x="${X.li + wLi / 2}" y="${(ya + yb) / 2 + 1}" font-size="2.6" text-anchor="middle" stroke="#fff" stroke-width="${fig ? .7 : 0}" paint-order="stroke">${e2(nm)}</text>`;
      b += '</g>'; });
    /* colonne « Faciès » (nom de la couche) : chaque nom garde la place qu'il lui faut ; quand une couche est trop mince,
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
    if (wFo) {   /* colonne « Formation » : un bloc par suite de couches de la même formation */
      const fk = s => { const l = lay(s.layerId); return l ? (String(l.form || '').trim() || l.name) : '?'; }, bl = [];
      st.forEach(s => { if (s.base <= z0 || s.top >= z1) return; const nm = fk(s), p = bl[bl.length - 1]; if (p && p.nm.toLowerCase() === nm.toLowerCase() && Math.abs(p.base - s.top) < 1e-6) p.base = s.base; else bl.push({ nm, top:s.top, base:s.base }); });
      /* même mise en page que la colonne Faciès : un nom trop long pour sa formation repousse la limite, qui part de la vraie
         profondeur côté lithologie (à droite) puis se casse en biais jusqu'au bloc décalé */
      const cw = Math.max(5, Math.floor((wFo - 2) / 1.3));
      bl.forEach(q => { q.ya = Y(Math.max(q.top, z0)); q.yb = Y(Math.min(q.base, z1)); q.L = coupeWrap(q.nm, cw).slice(0, 4); q.need = q.L.length * 2.8 + 1; });
      if (bl.length) {
        const y0 = bl[0].ya, yN = bl[bl.length - 1].yb;
        let prev = y0; bl.forEach(q => { q.b = Math.max(q.yb, prev + q.need); prev = q.b; });
        let nxt = Math.max(yN, bot); for (let i = bl.length - 1; i >= 0; i--) { const q = bl[i]; q.b = Math.max(i ? bl[i - 1].yb : y0, Math.min(q.b, nxt)); nxt = q.b - q.need; }
        bl.forEach((q, i) => { q.a = i ? bl[i - 1].b : y0; if (q.b < q.a) q.b = q.a; });
        const kx = Math.min(3.5, wFo * 0.18), xr = X.fo + wFo;
        b += `<rect x="${X.fo}" y="${y0}" width="${wFo}" height="${Math.max(yN, bl[bl.length - 1].b) - y0}" fill="#fff" stroke="#000" stroke-width=".25"/>`;
        bl.forEach((q, i) => {
          const h = q.b - q.a, L = q.L.slice(0, Math.max(1, Math.floor((h - 1) / 2.8 + 1e-6))), last = i === bl.length - 1;
          L.forEach((t, j) => { b += `<text x="${X.fo + wFo / 2}" y="${(q.a + q.b) / 2 + 1 - (L.length - 1) * 1.4 + j * 2.8}" font-size="2.4" font-weight="600" text-anchor="middle">${e2(t)}</text>`; });
          if (!last || Math.abs(q.b - q.yb) > 0.05) b += Math.abs(q.b - q.yb) > 0.05
            ? `<path d="M${xr} ${q.yb}L${xr - kx} ${q.b}H${X.fo}" fill="none" stroke="#000" stroke-width=".25"/>`
            : `<line x1="${X.fo}" x2="${xr}" y1="${q.yb}" y2="${q.yb}" stroke="#000" stroke-width=".25"/>`;
        });
      }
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
    if (wLi && !noT && zS > z0 && zS < z1) { const y = Y(zS), xa = wFo ? X.fo : X.li, wa = wFo + wLi + wNm; b += `<rect x="${xa}" y="${y}" width="${wa}" height="${bot - y}" fill="#efefef" stroke="none"/><line x1="${xa}" x2="${xa + wa}" y1="${y}" y2="${y}" stroke="#000" stroke-width=".35"/><rect x="${xa + wa / 2 - 5}" y="${Math.min(y, bot - 2.6) - 2.2}" width="10" height="4.4" rx="1.5" fill="#fff" stroke="#333" stroke-width=".4"/><text x="${xa + wa / 2}" y="${Math.min(y, bot - 2.6) + .9}" font-size="2.4" text-anchor="middle">${fx(zS, 2)}</text>`; }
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
      cols.forEach(c => { const xe = c.x + c.w, gk = { ax:'wAx', ax2:'wAx', co:'wCo', fo:'wFo', li:'wLi', nm:'wNm', ea:'wEau', ec:'wEch', tc:'wTc' }[c.k]; if (!gk && c.k !== 't') return; if (noT && (c.k === 'nm' || (c.k === 'li' && !nmOn))) return;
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
function coupeLayers(C){ const ids = [...new Set(coupeList(C).flatMap(q => (q.strata || []).map(x => x.layerId)))]; return ids.map(id => (S.proj.layers || []).find(l => l.id === id)).filter(Boolean); }
const { GD_FAM, gdNorm, gdFam, GD_GRID, gdCls } = GEOCORE;
return { CP_DEF, CP_GF_HEAD, CP_GF_LIT, CP_GF_LOOK, CP_GRP, CP_LABEL, CP_TDEF, CP_TF, coupeBuild, coupeDate, coupeLayers, coupeList, coupeTracks, coupeUnion };
}
