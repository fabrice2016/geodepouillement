// @ts-nocheck
/* Coupes imprimables : pistes et colonnes communes (seuils et classes des bandes Guide ISO, bandes interprétées par faciès, étalonnage MWD, équipement piézométrique, outils de forage).
   Extrait du moteur (engine.js) sans changement ; les tests « figés » (*Snap.test.ts) le garantissent.
   `S` : état du moteur ; `D` : utilitaires et calculs du moteur dont ce module dépend. */
import { coupeDate } from './outils'

export function createPistes(S, D) {
const { GD_FAM, GD_GRID, esc, fx, gdCls, gdFam, lithoAt, mean, ok, plNet } = D;
let GD_SD = null;
const setGD_SD = v => { GD_SD = v; };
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

return { FETAL, FTOOLS, eqColSet, eqDraw, eqHas, etalRows, gdBlocks, gdBounds, interpCol, interpDark, interpSegs, setGD_SD, seuilCls, seuilGet, toolOf };
}
