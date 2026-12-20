// @ts-nocheck
/* Fiches visuelles des essais de laboratoire et du SPT (teneur en eau, granulométrie et classification GTR, Atterberg, œdomètre, triaxial, boîte, SPT) : schémas SVG et graphiques de la page Essais bruts.
   Extrait du moteur (engine.js) sans changement ; les tests « figés » (*Snap.test.ts) le garantissent.
   `S` : état du moteur ; `D` : utilitaires et calculs du moteur dont ce module dépend. */
import { lt, ll, lr, lp, lc, tint, arrow } from '../svg'

export function createLaboFiches(S, D) {
const { CATALOGUE, STATUTS, TYPECOL, clamp, compute, esc, essaisOf, fx, interpX, lithoAt, n60Of, niceTicks, ok, profCard, sdOf, sigmaAt, sptCoef } = D;
const LABK = ['w', 'granulo', 'atterberg', 'oedo', 'triax', 'boite', 'proctor', 'cbr'];
const LABREP = ['granulo', 'oedo', 'boite', 'spt'];
const LABV = LABK.concat('spt');                         // le tracé générique est remplacé par un tracé annoté
const LV = { water:'#3F8FD2', soil:'#B08A62', soilD:'#7C5B3A', sand:'#E6D3A1', silt:'#C9A97E', clay:'#98694B', gravel:'#BDB7AB', warn:'#D98A1F' };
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
return { IPCL, labViz };
}
