// @ts-nocheck
/* Pressiomètre Ménard (NF EN ISO 22476-4:2012, annexes B et D) : sondes et leur étalonnage, pe(V) (linéaire, puissance,
   double hyperbole), dépouillement de l'essai, vues graphiques. Extrait du moteur (engine.js) sans changement de calcul ;
   le test « calcul figé » (pressioSnap.test.ts) le garantit.
   `S` : état du moteur (projet, dépouillement) ; `D` : utilitaires du moteur dont le pressiomètre dépend. */

import { lc, lt } from '../svg'

export function createPressio(S, D) {
const { CATALOGUE, P2_PFMI_TOL, PAL, clamp, clone, fx, interp, linreg, mean, ok, p0Calc, uid } = D;
/* ---------- 4. Méthodes de calcul (NF EN ISO 22476-4:2012, annexes B et D) ---------- */
const vcOf = c => ok(c.Vcdir) && c.Vcdir > 0 ? c.Vcdir : (ok(c.lc) && ok(c.di) && ok(c.Vp) ? 0.25 * Math.PI * c.lc * c.di * c.di / 1000 - c.Vp : null);   // B.4.2.2 (mm³ → cm³)
/* ---------- Sondes (étalonnage réutilisable) : valeurs de la sonde, calculées depuis les relevés de calibrage / d'étalonnage ou saisies ---------- */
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
const PRESSIO = {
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
return { PRESSIO, PE_METHODES, SONDE_CAT, calOf, newSonde, normSonde, sondeCalc, sondeOf };
}
