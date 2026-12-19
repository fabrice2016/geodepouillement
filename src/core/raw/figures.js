// @ts-nocheck
/* Bibliothèque des figurés géologiques : coupes imprimables, coupes entre sondages, coupe de terrassement, profils.
   Unité : le millimètre de la page imprimée (motif répété). Dessins repris des conventions françaises (BRGM, notices
   géologiques) et de la planche USGS/FGDC des figurés lithologiques (n° 624 à 686), noms traduits en français.
   Les clés des figurés d'origine sont conservées : les choix déjà faits dans les projets restent valables. */
const K = '#222'
const n3 = v => Math.round(v * 1000) / 1000
const P = (d, w = .16, c = K) => `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`
const F = (d, c = K) => `<path d="${d}" fill="${c}"/>`
const dot = (x, y, r = .26) => `<circle cx="${n3(x)}" cy="${n3(y)}" r="${r}" fill="${K}"/>`
const ring = (x, y, r, w = .16) => `<circle cx="${n3(x)}" cy="${n3(y)}" r="${r}" stroke="${K}" stroke-width="${w}" fill="none"/>`
const ell = (x, y, rx, ry, a = 0, fill) => `<ellipse cx="${n3(x)}" cy="${n3(y)}" rx="${rx}" ry="${ry}"${a ? ` transform="rotate(${a} ${n3(x)} ${n3(y)})"` : ''} ${fill ? `fill="${fill}"` : `stroke="${K}" stroke-width=".16" fill="none"`}/>`
const bg = (w, h, c = K) => `<rect width="${w}" height="${h}" fill="${c}"/>`
/* répète un symbole centré en (x, y) sur les bords du motif pour que la répétition soit sans couture */
const rep = (W, H, x, y, e, fn) => { let s = ''; for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { const X = x + dx, Y = y + dy; if (X > -e && X < W + e && Y > -e && Y < H + e) s += fn(X, Y); } return s; }
const reps = (W, H, pts, e, fn) => pts.map(([x, y]) => rep(W, H, x, y, e, fn)).join('')
/* rangée de tirets (longueur L, pas p, décalage o) à la hauteur y sur la largeur W */
const dash = (W, y, L, p, o = 0) => { let d = ''; for (let x = o - p; x < W; x += p) { const a = Math.max(0, x), b = Math.min(W, x + L); if (b > a + .01) d += `M${n3(a)} ${n3(y)}H${n3(b)}`; } return d; }
/* briques : n rangées de hauteur hr à partir de y0, joints tous les bw décalés d'une demi-brique une rangée sur deux ; sl = joints obliques (dolomie) */
const brk = (W, n, hr, bw, y0 = 0, sl = 0, alt = true) => { let d = ''; for (let i = 0; i <= n; i++) d += `M0 ${n3(y0 + i * hr)}H${W}`;
  for (let i = 0; i < n; i++) { const off = alt && i % 2 ? bw / 2 : 0, ya = y0 + i * hr, yb = ya + hr; for (let x = off - bw; x <= W + 1e-9; x += bw) d += sl ? `M${n3(x)} ${n3(yb)}L${n3(x + sl)} ${n3(ya)}` : (x >= -1e-9 ? `M${n3(x)} ${n3(ya)}V${n3(yb)}` : ''); } return d; }
/* centres des briques (pour y placer un symbole) */
const brc = (W, n, hr, bw, y0 = 0, alt = true) => { const r = []; for (let i = 0; i < n; i++) { const off = alt && i % 2 ? bw / 2 : 0; for (let x = off + bw / 2; x <= W + 1e-9; x += bw) r.push([x % W, y0 + i * hr + hr / 2]); } return r; }
/* briques (8 × 4 mm, rangées de 2 mm) garnies d'un symbole */
const BW = 8, BH = 4, briques = (sym, e = 1.6, sl = 0) => ({ w: BW, h: BH, d: P(brk(BW, 2, 2, 4, 0, sl)) + reps(BW, BH, brc(BW, 2, 2, 4), e, sym) })
/* symboles */
const sDot = (x, y) => dot(x - .7, y + .2, .2) + dot(x + .7, y - .2, .2)
const sDash = (x, y) => P(`M${n3(x - .9)} ${n3(y)}h1.8`)
const sDotDash = (x, y) => P(`M${n3(x - 1.1)} ${n3(y)}h1`) + dot(x + .7, y, .18)
const sNod = (x, y) => ell(x, y, .75, .4) + dot(x, y, .14)
const sOol = (x, y) => ring(x - .6, y, .32) + ring(x + .6, y, .32)
const sCoq = (x, y) => P(`M${n3(x - 1)} ${n3(y - .2)}q.5 .7 1 0M${n3(x + .1)} ${n3(y + .3)}q.45 -.6 .9 0`)
const sPlus = (x, y, s = .45) => P(`M${n3(x - s)} ${n3(y)}h${2 * s}M${n3(x)} ${n3(y - s)}v${2 * s}`)
const sV = (x, y, s = .5) => P(`M${n3(x - s)} ${n3(y - s)}L${n3(x)} ${n3(y + s)}L${n3(x + s)} ${n3(y - s)}`)
const sCaret = (x, y, s = .55) => P(`M${n3(x - s)} ${n3(y + s * .8)}L${n3(x)} ${n3(y - s * .8)}L${n3(x + s)} ${n3(y + s * .8)}`)
const sX = (x, y, s = .45) => P(`M${n3(x - s)} ${n3(y - s)}l${2 * s} ${2 * s}M${n3(x + s)} ${n3(y - s)}l${-2 * s} ${2 * s}`)
const sTri = (x, y, s = .8) => P(`M${n3(x - s)} ${n3(y + s * .6)}L${n3(x)} ${n3(y - s * .7)}L${n3(x + s)} ${n3(y + s * .6)}Z`)
const sLos = (x, y, s = .35) => F(`M${n3(x - s)} ${n3(y)}L${n3(x)} ${n3(y - s)}L${n3(x + s)} ${n3(y)}L${n3(x)} ${n3(y + s)}Z`)

/* rangées des alternances (largeur 8 mm) : chaque rangée renvoie son dessin et sa hauteur */
const ROW = {
  a: (y, i) => ({ h: 1.2, d: P(dash(8, y + .6, 2, 3, i % 2 ? 2 : .5)) }),                                 // argilite
  c: (y, i) => ({ h: 2, d: P(`M0 ${n3(y)}H8M0 ${n3(y + 2)}H8` + (i % 2 ? [2, 6] : [0, 4, 8]).map(x => `M${x} ${n3(y)}v2`).join('')) }),   // calcaire
  g: (y) => ({ h: 1.2, d: [.6, 2, 3.4, 4.8, 6.2, 7.6].map((x, k) => dot(x, y + .6, .17) + (k % 2 ? '' : dot(x + .7, y + .35, .12))).join('') }),   // grès
  s: (y, i) => ({ h: 1.2, d: P(dash(8, y + .6, 1, 4, i % 2 ? 2.5 : .5)) + [0, 4].map(x => dot(x + (i % 2 ? .5 : 2.5) + .6, y + .6, .15) + dot(x + (i % 2 ? .5 : 2.5) + 1.4, y + .6, .15)).join('') }),   // siltite
  k: (y, i) => ({ h: 2, d: P(`M0 ${n3(y)}H8M0 ${n3(y + 2)}H8` + (i % 2 ? [2, 6] : [0, 4, 8]).map(x => `M${x} ${n3(y)}v2`).join('')) + (i % 2 ? [0, 4, 8] : [2, 6]).map(x => dot(x - .5, y + 1, .17) + dot(x + .5, y + 1, .17)).join('') }),   // calcaire silteux
  m: (y, i) => ({ h: 1.2, d: P(dash(8, y + .6, 2, 3, i % 2 ? 2 : .5) + [0, 3, 6].map(x => `M${n3(x + (i % 2 ? 2 : .5) + 1)} ${n3(y + .25)}v.7`).join('')) }),   // argilite calcaire
  o: (y, i) => ({ h: 1.4, d: P(Array.from({ length: 3 }, (_, k) => { const x = k * 8 / 3 + (i % 2 ? 1.3 : 0); return `M${n3(x)} ${n3(y + .9)}q.6 -.7 1.2 0`; }).join(''), .26) + [1.9, 4.6, 7.2].map(x => dot((x + (i % 2 ? 1.3 : 0)) % 8, y + .55, .13)).join('') })   // grès à rides
}
const alt = seq => { let y = 0, d = ''; seq.split('').forEach((c, i) => { const r = ROW[c](y, i); d += r.d; y += r.h; }); return { w: 8, h: n3(y), d }; }

const FIG = {
  none: { l: 'Aucun (couleur seule)' },
  /* ---------- Anthropique ---------- */
  remblai: { l: 'Remblai', w: 5, h: 5, d: P('M.6 4.2l1-1.7l1 1.7z') + dot(3.9, 1.2, .3) + P('M3.2 3.4l1.2 1.2M4.4 3.4l-1.2 1.2') },
  remblgrav: { l: 'Remblai graveleux', w: 6, h: 6, d: P('M.6 2.4l.9-1.5l.9 1.5z') + ring(4.3, 4.3, .8) + dot(4.6, 1.2, .3) + dot(1.4, 4.8, .25) },
  terrev: { l: 'Terre végétale', w: 6, h: 5, d: P('M1 3.8v-1.8M1 2.8l.6-.9M1 2.8l-.6-.9M4 4.8v-1.8M4 3.8l.6-.9M4 3.8l-.6-.9') },
  enrobe: { l: 'Enrobé / chaussée', w: 4, h: 4, d: dot(1, 1, .45) + dot(3, 3, .45) + dot(3, 1, .28) + dot(1, 3, .28) },
  beton: { l: 'Béton / dalle', w: 6, h: 6, d: P('M.8 1.2h1.6l-.8 1.3z') + dot(4.4, 4.4, .3) + dot(4.6, 1.4, .25) + dot(1.2, 4.6, .25) },
  ciment: { l: 'Ciment / coulis', w: 3, h: 3, d: P('M0 3L3 0M-1 1L1 -1M2 4L4 2') },
  /* ---------- Sols fins ---------- */
  argile: { l: 'Argile', w: 8, h: 3, d: P(dash(8, .75, 3, 4, .5) + dash(8, 2.25, 3, 4, 2.5)) },
  arglim: { l: 'Argile limoneuse', w: 8, h: 4.5, d: P(dash(8, .75, 3, 4, .5) + dash(8, 3.75, 3, 4, 2.5)) + [1, 3, 5, 7].map(x => dot(x, 2.25, .2)).join('') },
  argsab: { l: 'Argile sableuse', w: 8, h: 4.5, d: P(dash(8, .75, 3, 4, .5) + dash(8, 3.75, 3, 4, 2.5)) + [.5, 1.9, 3.3, 4.7, 6.1, 7.5].map((x, k) => dot(x, k % 2 ? 2.6 : 1.9, .24)).join('') },
  argrav: { l: 'Argile graveleuse', w: 8, h: 4.5, d: P(dash(8, .75, 3, 4, .5) + dash(8, 3.75, 3, 4, 2.5)) + ring(2, 2.25, .6) + ring(6, 2.25, .45) },
  argsilex: { l: 'Argile à silex', w: 8, h: 6, d: P(dash(8, .75, 3, 4, .5) + dash(8, 5.25, 3, 4, 2.5)) + P('M1.8 2.4l1.3-.5l.9 1l-.8 1l-1.4-.3z') + F('M5.4 3.2l.8-.3l.5.6l-.6.5z') },
  argblocs: { l: 'Argile à blocs', w: 10, h: 8, d: P(dash(10, .9, 3, 5, .5) + dash(10, 7.1, 3, 5, 3)) + P('M1.2 4.6l1.4-1.5l2 .3l.5 1.8l-1.7 1.2l-1.9-.4z') + P('M6.6 3.6l1.3-.6l1 .9l-.6 1.1l-1.4-.2z') + dot(8.6, 5.8, .25) },
  limon: { l: 'Limon', w: 8, h: 3, d: P(dash(8, .75, 1.4, 4, .3) + dash(8, .75, 1.4, 4, 2.3)) + [1.3, 3.3, 5.3, 7.3].map(x => dot(x, 2.25, .18)).join('') },
  limarg: { l: 'Limon argileux', w: 8, h: 4.5, d: P(dash(8, .75, 1.4, 2, .3) + dash(8, 3.75, 3, 4, 2.5)) + [1.3, 3.3, 5.3, 7.3].map(x => dot(x, 2.25, .18)).join('') },
  limsab: { l: 'Limon sableux', w: 8, h: 4.5, d: P(dash(8, .75, 1.4, 2, .3) + dash(8, 3.75, 1.4, 2, 1.3)) + [.6, 2, 3.4, 4.8, 6.2, 7.6].map((x, k) => dot(x, k % 2 ? 2.6 : 1.9, .24)).join('') },
  loess: { l: 'Lœss', w: 4, h: 4, d: P('M.5 .3q.35 .7 0 1.5M2.1 2.3q.35 .7 0 1.5M1.3 1.4q.3 .6 0 1.3M3.1 .2q.3 .6 0 1.3M3.3 2.6q.3 .6 0 1.2') },
  loess2: { l: 'Lœss (variante 2)', w: 4, h: 4, d: P('M.6 .3q.45 .8 0 1.6M2.6 2.2q.45 .8 0 1.6M3.4 .4q.3 .6 0 1.1M1.2 2.5q.3 .6 0 1.1') },
  loess3: { l: 'Lœss argileux (variante 3)', w: 4, h: 5, d: P('M.5 .3q.35 .7 0 1.5M2.1 .6q.35 .7 0 1.5M3.3 .2q.3 .6 0 1.3M1.3 3.3q.3 .6 0 1.3M3.1 3.4q.3 .6 0 1.3') + P('M0 2.6h1.6M2.4 2.6h1.6') },
  vase: { l: 'Vase / argile molle', w: 5, h: 4, d: P('M0 1q1.25 1 2.5 0t2.5 0M0 3q1.25 1 2.5 0t2.5 0') },
  tourbe: { l: 'Tourbe / sol organique', w: 4, h: 4, d: P('M0 4L4 0M-1 1L1 -1M3 5L5 3M0 2L2 0M2 4L4 2') + F('M1 2.6l.5-.4l.5.3l-.2.6l-.6.1z') + F('M2.9 .6l.4-.3l.4.3l-.3.4z') },
  bentonite: { l: 'Bentonite', w: 8, h: 6, d: P('M2.4 1.4h1.6M4 1.1v.6M5.4 4.4h1.6M7 4.1v.6M.4 4.6h1.2M1.6 4.3v.6') + P('M0 3h8', .12) },
  argref: { l: 'Argile réfractaire (flint clay)', w: 1.2, h: 1.2, d: bg(1.2, 1.2, '#555') + dot(.3, .3, .16) + dot(.9, .9, .16) },
  argmur: { l: 'Argile à radicelles (mur de charbon)', w: 4, h: 6, d: P('M0 .5h4M0 5.5h4') + P('M.5 1.2v3l.3-.4M1.5 1.2v2.6M2.5 1.2v3l.3-.4M3.5 1.2v2.6') },
  till: { l: 'Till / diamicton', w: 8, h: 8, d: ring(1.6, 1.6, .7) + ring(5.6, 6, .6) + sLos(5.4, 1.4, .4) + sLos(1.8, 5.6, .35) + P('M3 3.6l1.6-.3M6.4 3.4l1.2.4M.6 7.4h1.2') + [.6, 3.4, 7.2, 4.4, 2.6, 7.4, 4].map((x, k) => dot(x, [3.4, 1, 1.8, 5, 7, 7.2, 4.6][k], .17)).join('') },
  till2: { l: 'Till / diamicton (variante 2)', w: 8, h: 8, d: ell(2, 2, .8, .55, 20) + ell(6, 5.6, .75, .5, -15) + sLos(6.2, 1.6, .35) + P('M3 4l1.6-.4M.6 6.4l1.2.5') + [1, 4, 7.4, 3.4, 5, 2].map((x, k) => dot(x, [4, 1.4, 3.4, 6.8, 3.6, 7.4][k], .15)).join('') },
  till3: { l: 'Till / diamicton (variante 3)', w: 8, h: 8, d: ell(2.2, 3, .8, .55, 15) + ell(6, 6.2, .7, .5, -10) + P('M.4 1h2.2M4.4 1.6h2.4M3 5h2M.4 6.6h1.6') + sLos(5.4, 3.6, .35) + [1, 3.6, 7, 2.6, 7.4].map((x, k) => dot(x, [4.6, 3.4, 4, 7.4, 1.6][k], .15)).join('') },
  /* ---------- Sols grenus ---------- */
  sabfin: { l: 'Sable fin', w: 1.4, h: 1.4, d: dot(.35, .35, .13) + dot(1.05, 1.05, .13) },
  sable: { l: 'Sable', w: 2, h: 2, d: dot(.5, .5, .19) + dot(1.5, 1.5, .19) },
  sabgros: { l: 'Sable grossier', w: 3, h: 3, d: dot(.75, .75, .3) + dot(2.25, 2.25, .3) },
  sablim: { l: 'Sable limoneux', w: 4, h: 4, d: dot(.5, .5, .19) + dot(1.5, 1.5, .19) + dot(2.5, .5, .19) + dot(3.5, 1.5, .19) + P('M.3 3h1.4M2.3 3h1.4') },
  sabarg: { l: 'Sable argileux', w: 8, h: 4, d: P(dash(8, .6, 3, 4, .5)) + [.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5].map((x, k) => dot(x, k % 2 ? 2.9 : 1.9, .19)).join('') },
  sabgrav: { l: 'Sable graveleux', w: 5, h: 5, d: dot(.8, .8, .22) + dot(3.6, 3.4, .22) + ring(3.2, 1.2, .7) + dot(1.2, 3.8, .2) + dot(2.2, 2.4, .2) + dot(4.4, 4.6, .2) },
  gravsab: { l: 'Grave sableuse', w: 6, h: 6, d: ring(1.6, 1.6, .85) + ring(4.4, 3.8, .7) + dot(4.6, 1, .22) + dot(1.2, 4.4, .22) + dot(2.8, 5.2, .22) + dot(3.2, 2.6, .22) },
  grave: { l: 'Grave', w: 6, h: 6, d: ring(1.6, 1.6, .85) + ring(4.4, 3.8, .7) + dot(4.6, 1, .3) + dot(1.2, 4.4, .3) },
  gravarg: { l: 'Grave argileuse', w: 6, h: 6, d: P('M0 3h2.6M3.6 3h2.4M0 5.6h6') + ring(1.8, 1.5, .8) + ring(4.6, 1.7, .6) },
  gravlim: { l: 'Grave limoneuse', w: 6, h: 6, d: P('M.4 3.4h1.4M3.4 5.4h1.4') + ring(1.8, 1.5, .8) + ring(4.6, 1.7, .6) + dot(3.2, 3.4, .18) + dot(.9, 5.4, .18) },
  cailloutis: { l: 'Cailloutis', w: 5, h: 5, d: P('M.6 1.4l.8-.8l1 .5l-.2 .9z') + P('M3 3.8l.9-.7l.9 .6l-.5 .9z') + dot(4, 1, .25) + dot(1, 4, .25) },
  galets: { l: 'Galets', w: 8, h: 8, d: ring(2, 2, 1.5) + ring(6, 5.6, 1.7) + ring(1.6, 6.4, 1) },
  blocs: { l: 'Blocs', w: 10, h: 10, d: P('M1 3l2.5-2l3 .8l.6 2.8l-3 1.8l-2.8-1z') + P('M6.2 8l1.8-1.2l1.4 .8l-.4 1.4z') },
  alluv: { l: 'Alluvions', w: 8, h: 8, d: ring(2, 2, 1.2) + ring(6, 5.4, 1.3) + dot(5.8, 1.4, .3) + dot(1.6, 5.8, .3) + dot(3.6, 7, .25) + P('M3.4 4h1.2') },
  terrasse: { l: 'Alluvions de terrasse', w: 8, h: 4, d: P('M0 1.4q2-1.2 4 0t4 0M0 3.2q2-1.2 4 0t4 0') + dot(2, 2.4, .2) + dot(6, .6, .2) },
  eboulis: { l: 'Éboulis / colluvions', w: 8, h: 7, d: P('M.8 2.4l1.6-1.6l1.6 .9l-.4 1.7l-1.8 .3z') + P('M5 5.6l1.4-1.2l1.2 .8l-.4 1.2z') + dot(6, 1.4, .3) + dot(2, 5.8, .3) },
  /* ---------- Craies et calcaires ---------- */
  craie: { l: 'Craie', w: 8, h: 4, d: P('M0 0h3M4 0h3.2M1.5 0v2M5.5 0v2M0 2h.8M1.6 2h3.6M6 2h2M3.5 2v2M7.5 2v2M0 4h3M4 4h3.2') },
  craiemarn: { l: 'Craie marneuse', w: 8, h: 4, d: P('M0 0h3M4 0h3.2M1.5 0v2M5.5 0v2M0 2h.8M1.6 2h3.6M6 2h2M3.5 2v2M7.5 2v2M0 4h3M4 4h3.2M2.6 1h1.8M5 3h1.6M.3 3h1.4') },
  craiesilex: { l: 'Craie à silex', w: 8, h: 4, d: P('M0 0h3M4 0h3.2M1.5 0v2M5.5 0v2M0 2h.8M1.6 2h3.6M6 2h2M3.5 2v2M7.5 2v2M0 4h3M4 4h3.2') + F('M2.8 .7l.7-.3l.6.4l-.3.6l-.8.1z') + F('M5.2 2.8l.6-.3l.5.4l-.4.5z') },
  calcaire: { l: 'Calcaire', ...briques(() => '') },
  calcmass: { l: 'Calcaire massif', w: 12, h: 8, d: P(brk(12, 2, 4, 6)) },
  calcmarn: { l: 'Calcaire marneux / argileux', w: BW, h: BH, d: P(brk(BW, 2, 2, 4)) + reps(BW, BH, [[2, 1], [4, 3]], 1.6, sDash) },
  marncalc: { l: 'Marne calcaire', w: 8, h: 5, d: P(brk(8, 1, 2, 4) + dash(8, 3, 2.6, 4, .7) + dash(8, 4.2, 2.6, 4, 2.7)) },
  calcsab: { l: 'Calcaire sableux', ...briques(sDot) },
  calclim: { l: 'Calcaire silteux', ...briques(sDotDash) },
  calcsilex: { l: 'Calcaire à silex', ...briques(sNod) },
  calcsilex2: { l: 'Calcaire à silex (variante 2)', w: BW, h: BH, d: P(brk(BW, 2, 2, 4)) + reps(BW, BH, [[2, 1], [4, 3]], 1.6, sNod) },
  calcool: { l: 'Calcaire oolithique', ...briques(sOol) },
  calcclas: { l: 'Calcaire détritique (bioclastique)', ...briques((x, y) => P(`M${n3(x - 1)} ${n3(y + .3)}l.4-.6l.3.5M${n3(x + .3)} ${n3(y - .2)}l.5.5l.3-.4`)) },
  calcbio: { l: 'Calcaire coquillier / fossilifère', ...briques(sCoq) },
  calcnod: { l: 'Calcaire noduleux', w: 8, h: 3.4, d: reps(8, 3.4, [[2, .85], [6, .85], [0, 2.55], [4, 2.55]], 2.1, (x, y) => P(`M${n3(x - 1.85)} ${n3(y)}l.6-.75h2.5l.6 .75l-.6 .75h-2.5z`)) },
  calcentr: { l: 'Calcaire à stratification oblique', w: 10, h: 5, d: P('M0 1.4q5 2.2 10 0M0 3q5-1.8 10 0M0 4.6q5 1.2 10 0M2 1.3l.2 .9M5 2.5l0 .9M8 1.3l-.2 .9M3.5 3.5l.1 .9M7 3.3l-.1 .9') },
  calcentrsil: { l: 'Calcaire à silex à stratification oblique', w: 10, h: 5, d: P('M0 1.4q5 2.2 10 0M0 3q5-1.8 10 0M0 4.6q5 1.2 10 0M2 1.3l.2 .9M8 1.3l-.2 .9M3.5 3.5l.1 .9') + sNod(5.4, 2.9) + sNod(1.6, 4.3) },
  calcentrsab: { l: 'Calcaire détritique sableux à silex, stratification oblique', w: 10, h: 5, d: P('M0 1.4q5 2.2 10 0M0 3q5-1.8 10 0M0 4.6q5 1.2 10 0') + sNod(5.4, 2.9) + [1.4, 3, 7.4, 8.6, 2.4, 6.4].map((x, k) => dot(x, [2, 2.4, 2.3, 3.8, 4.2, .6][k], .18)).join('') },
  calcterr: { l: 'Calcaire à terriers dolomitiques', w: BW, h: BH, d: P(brk(BW, 2, 2, 4)) + reps(BW, BH, [[2, 1], [4, 3]], 1.6, (x, y) => F(`M${n3(x - .9)} ${n3(y + .5)}l.5-1h1.3l-.5 1z`)) },
  calcdolo: { l: 'Calcaire dolomitique', w: BW, h: BH, d: P(brk(BW, 1, 2, 4) + brk(BW, 1, 2, 4, 2, 1).replace(/M0 2H8/, '')) },
  /* ---------- Dolomies ---------- */
  dolomie: { l: 'Dolomie', w: BW, h: BH, d: P(brk(BW, 2, 2, 4, 0, 1)) },
  dolsab: { l: 'Dolomie sableuse', ...briques(sDot, 1.6, 1) },
  dollim: { l: 'Dolomie silteuse', ...briques(sDotDash, 1.6, 1) },
  dolarg: { l: 'Dolomie argileuse', ...briques(sDash, 1.6, 1) },
  dolsilex: { l: 'Dolomie à silex', ...briques(sNod, 1.6, 1) },
  dolool: { l: 'Dolomie oolithique', ...briques((x, y) => sLos(x, y, .3), 1.6, 1) },
  dolentr: { l: 'Dolomie à stratification oblique', w: 10, h: 5, d: P('M0 1.4q5 2.2 10 0M0 3q5-1.8 10 0M0 4.6q5 1.2 10 0M2 1.9l.7-.9M5 3.4l.7-.9M8 1.9l.7-.9M3.4 4.3l.7-.9M7.2 4.1l.7-.9') },
  /* ---------- Marnes, argilites, schistes argileux ---------- */
  marne: { l: 'Marne', ...briques((x, y) => P(`M${n3(x - 1.3)} ${n3(y)}h2.6`)) },
  argilite: { l: 'Argilite (mudstone)', w: 6, h: 2, d: P(dash(6, .5, 2, 3, .3) + dash(6, 1.5, 2, 3, 1.8)) },
  schargi: { l: 'Schiste argileux (shale)', w: 4, h: 1.8, d: P('M0 .45h4M0 1.35h4') },
  schcalc: { l: 'Schiste calcareux', w: 8, h: 2.4, d: P(dash(8, .6, 2, 3, .5) + dash(8, 1.8, 2, 3, 2) + 'M1.5 .25v.7M4.5 .25v.7M7.5 .25v.7M3 1.45v.7M6 1.45v.7M0 1.45v.7') },
  schcarb: { l: 'Schiste charbonneux', w: 4, h: 2.4, d: P('M0 .3h4M0 1.5h4', .4) + P('M0 .9h4M0 2.1h4') },
  schbitum: { l: 'Schiste bitumineux', w: 4, h: 2, d: bg(4, 2) + P('M0 .5h4', .22, '#fff') + P('M0 1.4h4', .12, '#fff') },
  siltite: { l: 'Siltite', w: 4, h: 2, d: P('M0 0h4M0 2h4') + [.5, 1.5, 2.5, 3.5].map(x => dot(x, 1, .15)).join('') },
  /* ---------- Grès ---------- */
  gres: { l: 'Grès', w: 3, h: 3, d: dot(.75, .75, .2) + dot(2.25, 2.25, .2) + dot(2.25, .75, .13) + dot(.75, 2.25, .13) + P('M0 0h3M0 3h3', .12) },
  gresarg: { l: 'Grès argileux', w: 8, h: 3, d: [.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5].map((x, k) => dot(x, k % 2 ? 1.1 : .6, .18)).join('') + P(dash(8, 2.2, 2, 4, .7)) },
  grescalc: { l: 'Grès calcaire', w: 8, h: 4, d: P(brk(8, 2, 2, 4)) + reps(8, 4, brc(8, 2, 2, 4), 1.6, (x, y) => dot(x - .8, y, .17) + dot(x, y - .3, .17) + dot(x + .8, y + .1, .17)) },
  gresentr: { l: 'Grès à stratification oblique', w: 10, h: 5, d: [1.4, 3, 4.6].map(y0 => Array.from({ length: 12 }, (_, k) => { const t = k / 11, x = t * 10, y = y0 + (y0 === 3 ? -1 : 1) * 4 * t * (1 - t) * .9; return dot(x, y, .14); }).join('')).join('') + P('M3 2.4h1M6.4 3.8h1M1.6 4h.8') },
  grauwacke: { l: 'Grauwacke', w: 8, h: 2.4, d: [.4, 1.2, 2, 2.8, 4.4, 5.2, 6, 6.8].map(x => dot(x, .6, .13)).join('') + P(dash(8, 1.2, 1.4, 4, 3.1)) + [.4, 2.4, 3.2, 4, 4.8, 6.4, 7.2].map(x => dot(x, 1.8, .13)).join('') + P(dash(8, 1.8, 1, 4, 5.2) + dash(8, .6, 1, 8, 3)) },
  gresond: { l: 'Grauwacke à rides', w: 8, h: 2.8, d: alt('oo').d },
  /* ---------- Alternances (USGS 669 à 680) ---------- */
  altgs: { l: 'Alternance grès / siltite', ...alt('gsgs') },
  altga: { l: 'Alternance grès / argilite', ...alt('gaga') },
  altgo: { l: 'Alternance grès à rides / argilite', ...alt('oaoa') },
  altak: { l: 'Alternance argilite / calcaire silteux (argilite dominante)', ...alt('aakaak') },
  altac: { l: 'Alternance argilite / calcaire (argilite dominante)', ...alt('aaca') },
  altac2: { l: 'Alternance argilite / calcaire (argilite dominante, variante 2)', ...alt('acaac') },
  altmc: { l: 'Alternance argilite calcaire / calcaire (argilite dominante)', ...alt('mmcm') },
  altka: { l: 'Alternance calcaire silteux / argilite', ...alt('kaka') },
  altca: { l: 'Alternance calcaire / argilite', ...alt('caca') },
  altca2: { l: 'Alternance calcaire / argilite (variante 2)', ...alt('caac') },
  altcca: { l: 'Alternance calcaire / argilite (calcaire dominant)', ...alt('ccacca') },
  altcm: { l: 'Alternance calcaire / argilite calcaire', ...alt('cmcm') },
  /* ---------- Évaporites ---------- */
  gypse: { l: 'Gypse', w: 4, h: 4, d: sCaret(1, 1) + sCaret(3, 3) },
  anhydrite: { l: 'Anhydrite', w: 2.4, h: 2.4, d: P('M0 0L2.4 2.4M2.4 0L0 2.4') },
  sel: { l: 'Sel (halite)', w: 1.4, h: 1.4, d: P('M0 .7h1.4M.7 0v1.4') },
  sylvinite: { l: 'Sylvinite (sels de potasse)', w: 4, h: 4, d: P('M0 2h4M2 0v4') + ring(1, 1, .4) + ring(3, 3, .4) },
  /* ---------- Silex et chert ---------- */
  silex: { l: 'Silex', w: 6, h: 6, d: P('M.8 2.6l1.3-1.3l1.5 .8l-.3 1.7l-1.7 .3z') + dot(2.1, 2.2, .3) + P('M4 5l.8-.6l.6 .6l-.5 .6z') },
  chert: { l: 'Silex en bancs (chert)', w: 4, h: 2.6, d: reps(4, 2.6, [[2, .65], [0, 1.95]], 2.1, (x, y) => ell(x, y, 1.6, .45)) },
  chert2: { l: 'Silex en bancs (chert, variante 2)', w: 4, h: 2, d: bg(4, 2) + reps(4, 2, [[2, .5], [0, 1.5]], 2.1, (x, y) => ell(x, y, 1.6, .36, 0, '#fff')) },
  chertfoss: { l: 'Chert fossilifère en bancs', w: 4, h: 2.4, d: bg(4, 2.4) + reps(4, 2.4, [[1, .6], [3, .6], [0, 1.8], [2, 1.8]], 1, (x, y) => F(`M${n3(x - .8)} ${n3(y + .4)}L${n3(x)} ${n3(y - .45)}L${n3(x + .8)} ${n3(y + .4)}Z`, '#fff')) },
  /* ---------- Charbons ---------- */
  charbon: { l: 'Charbon', w: 2, h: 2, d: bg(2, 2) },
  charbimp: { l: 'Charbon impur / schisteux', w: 6, h: 3, d: bg(6, 3) + P('M.6 .9l.5-.5M1.2 .9l.5-.5M1.8 .9l.5-.5M3.6 2.3l.5-.5M4.2 2.3l.5-.5M4.8 2.3l.5-.5', .2, '#fff') },
  lignite: { l: 'Lignite', w: 6, h: 3, d: P(dash(6, .75, 2, 3, .4) + dash(6, 2.25, 2, 3, 1.9), .45) },
  /* ---------- Autres roches sédimentaires ---------- */
  conglom: { l: 'Conglomérat / poudingue', w: 9, h: 8, d: ell(2.4, 2.2, 1.6, 1.1, 15) + ell(6.6, 2.6, 1.1, .8, -20) + ell(4.4, 6, 1.5, 1, 5) + dot(7.8, 6.2, .3) + dot(1, 6.4, .3) + dot(4.6, 3.8, .2) },
  breche: { l: 'Brèche', w: 8, h: 7, d: sTri(2, 2, 1.1) + P('M5.2 2.8L6.8 1.4l.6 1.9z') + sTri(4.6, 5.4, .9) + P('M.6 5.6l1.2-.9l.4 1.3z') + dot(7, 5, .22) + dot(3.6, 3.4, .2) },
  tuf: { l: 'Tuf / travertin', w: 6, h: 5, d: ring(1.4, 1.4, .7) + ring(4.4, 3.4, .9) + dot(4.6, 1, .22) + dot(1.2, 3.8, .22) },
  phosphate: { l: 'Roche phosphatée nodulaire', w: 8, h: 6, d: ell(1.4, 1, .6, .28, 0, K) + ell(5.4, 1.8, .6, .28, 0, K) + ell(3.2, 3.6, .6, .28, 0, K) + ell(7, 4.6, .6, .28, 0, K) + ell(1, 5.2, .55, .26, 0, K) },
  fossil: { l: 'Roche fossilifère', w: 8, h: 6, d: P('M.8 1.6q.8 1 1.6 0M4.6 4.2q.8-1 1.6 0M5.4 1q.6 .8 1.2 0M1.4 4.8q.6-.8 1.2 0') },
  diatomite: { l: 'Diatomite', w: 8, h: 6, d: reps(8, 6, [[2, 1.4], [5.6, 2.6], [1.2, 4.6], [5, 5.2]], 1, (x, y) => ell(x, y, .6, .3) + P(`M${n3(x - .9)} ${n3(y)}h1.8`, .12)) },
  glauconie: { l: 'Glauconie', w: 8, h: 6, d: P('M1 1.4q.3-.4 .6 0t.6 0M4.8 2.4q.3-.4 .6 0t.6 0M2.4 4.6q.3-.4 .6 0t.6 0M6 5q.3-.4 .6 0t.6 0') },
  limonite: { l: 'Limonite (minerai de fer)', w: 6, h: 6, d: [[1.4, 1.4], [4.4, 2.6], [2.4, 4.6], [5.4, 5.4]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".55" fill="${K}"/>` + sPlus(x, y, .4).replace(/stroke="#222"/, 'stroke="#fff"')).join('') },
  siderite: { l: 'Sidérite', w: 6, h: 6, d: [[1.4, 1.4], [4.4, 2.6], [2.4, 4.6], [5.4, 5.4]].map(([x, y]) => ring(x, y, .55) + sPlus(x, y, .38)).join('') },
  /* ---------- Roches métamorphiques ---------- */
  schiste: { l: 'Schiste (métamorphique)', w: 5, h: 3, d: P('M0 1.5q1.25-1.2 2.5 0t2.5 0') },
  micasch: { l: 'Micaschiste', w: 5, h: 3, d: P('M0 1q1.25-1.2 2.5 0t2.5 0M.6 2.4h1.2M3 2.4h1.2') },
  gneiss: { l: 'Gneiss', w: 6, h: 4, d: P('M0 1q.75-.6 1.5 0t1.5 0M3.8 1h1.6M0 3h1.4M2.2 3q.75-.6 1.5 0t1.5 0') },
  migmatite: { l: 'Migmatite', w: 4, h: 2.4, d: P('M.3 .7q.45-.55 .9 0t.9 0M2.3 1.9q.45-.55 .9 0t.9 0M-1.7 1.9q.45-.55 .9 0t.9 0') },
  quartzite: { l: 'Quartzite', w: 5, h: 5, d: [[.6, .8], [2.2, .4], [3.9, 1.2], [1.4, 2.4], [3, 2.9], [4.5, 3.6], [.7, 4.1], [2.4, 4.5], [3.6, .1]].map(([x, y]) => dot(x, y, .13)).join('') + P('M1 1.4l.5.3M3.4 2l-.4.4M2 3.6l.5-.2M4 4.6l.4.2M.3 3l.3.4') },
  marbre: { l: 'Marbre', w: 10, h: 6, d: P(brk(10, 2, 3, 5)) + reps(10, 6, brc(10, 2, 3, 5), 1, (x, y) => sPlus(x, y, .5)) },
  ardoise: { l: 'Ardoise', w: 1.2, h: 1.2, d: P('M0 1.2L1.2 0M-.6 .6L.6 -.6M.6 1.8L1.8 .6', .13) },
  serpentine: { l: 'Serpentine', w: 6, h: 5, d: reps(6, 5, [[1.5, 1.2], [4.5, 2.5], [1.6, 3.9]], 1.2, (x, y) => ell(x, y, .9, .38) + P(`M${n3(x - .4)} ${n3(y)}h.8`, .12)) },
  roche: { l: 'Roche / substratum', w: 4, h: 4, d: P('M0 4l4-4M-1 1l2-2M3 5l2-2') },
  /* ---------- Roches magmatiques ---------- */
  granite: { l: 'Granite / socle', w: 3, h: 3, d: reps(3, 3, [[.75, .75], [2.25, 2.25]], .6, (x, y) => sPlus(x, y)) },
  dolerite: { l: 'Dolérite / diorite', w: 4, h: 4, d: reps(4, 4, [[1, 1], [3, 3]], .6, (x, y) => sX(x, y)) },
  porphyre: { l: 'Roche porphyrique', w: 7, h: 6, d: P('M1 1.4l1.1-.5l.3.6l-1.1.5z') + P('M4.8 2.8l.4-1l.6.2l-.4 1z') + P('M2.2 4.6l1.2.1v.6l-1.2-.1z') + P('M5.4 5l.9-.7l.4.4l-.9.7z') },
  volcan: { l: 'Roche volcanique (andésite, rhyolite)', w: 4, h: 4, d: reps(4, 4, [[1, 1], [3, 3]], .7, (x, y) => sV(x, y)) },
  basalte: { l: 'Basalte / coulée basaltique', w: 4, h: 4, d: P('M0 0v4M2 0v4M4 0v4M0 1.2h2M2 3.2h2M0 2.6l.5 .4M2 .6l.5 .5') },
  tufvolc: { l: 'Tuf / brèche volcanique', w: 6, h: 5, d: sV(1.2, 1.2) + sV(4.4, 3.6) + sTri(4.4, 1.2, .55) + sTri(1.4, 3.8, .55) },
  /* ---------- Divers ---------- */
  cavite: { l: 'Cavité / vide', w: 5, h: 5, d: ring(2.5, 2.5, 1.8) + ring(2.5, 2.5, .5) }
}

/* familles proposées dans la liste */
const META = {
  'Anthropique': ['remblai', 'remblgrav', 'terrev', 'enrobe', 'beton', 'ciment'],
  'Sols fins': ['argile', 'arglim', 'argsab', 'argrav', 'argsilex', 'argblocs', 'limon', 'limarg', 'limsab', 'loess', 'loess2', 'loess3', 'vase', 'tourbe', 'bentonite', 'argref', 'argmur', 'till', 'till2', 'till3'],
  'Sols grenus': ['sabfin', 'sable', 'sabgros', 'sablim', 'sabarg', 'sabgrav', 'gravsab', 'grave', 'gravarg', 'gravlim', 'cailloutis', 'galets', 'blocs', 'alluv', 'terrasse', 'eboulis'],
  'Craies et calcaires': ['craie', 'craiemarn', 'craiesilex', 'calcaire', 'calcmass', 'calcmarn', 'marncalc', 'calcsab', 'calclim', 'calcsilex', 'calcsilex2', 'calcool', 'calcclas', 'calcbio', 'calcnod', 'calcentr', 'calcentrsil', 'calcentrsab', 'calcterr', 'calcdolo'],
  'Dolomies': ['dolomie', 'dolsab', 'dollim', 'dolarg', 'dolsilex', 'dolool', 'dolentr'],
  'Marnes, argilites, schistes argileux': ['marne', 'argilite', 'schargi', 'schcalc', 'schcarb', 'schbitum', 'siltite'],
  'Grès': ['gres', 'gresarg', 'grescalc', 'gresentr', 'grauwacke', 'gresond'],
  'Alternances': ['altgs', 'altga', 'altgo', 'altak', 'altac', 'altac2', 'altmc', 'altka', 'altca', 'altca2', 'altcca', 'altcm'],
  'Évaporites': ['gypse', 'anhydrite', 'sel', 'sylvinite'],
  'Silex et chert': ['silex', 'chert', 'chert2', 'chertfoss'],
  'Charbons': ['charbon', 'charbimp', 'lignite'],
  'Autres roches sédimentaires': ['conglom', 'breche', 'tuf', 'phosphate', 'fossil', 'diatomite', 'glauconie', 'limonite', 'siderite'],
  'Roches métamorphiques': ['schiste', 'micasch', 'gneiss', 'migmatite', 'quartzite', 'marbre', 'ardoise', 'serpentine', 'roche'],
  'Roches magmatiques': ['granite', 'dolerite', 'porphyre', 'volcan', 'basalte', 'tufvolc'],
  'Divers': ['cavite']
}

/* mots-clés (sans accents) pour reconnaître le figuré d'après le nom de la couche */
const KW = { remblai: 'remblai,deblai', remblgrav: 'remblai gravel,remblai sablo', terrev: 'terre vegetale,humus', enrobe: 'enrobe,chaussee,bitume', beton: 'beton,dalle', ciment: 'ciment,coulis',
  argile: 'argile,glaise', arglim: 'argile limoneu', argsab: 'argile sableu', argrav: 'argile gravel', argsilex: 'argile silex', argblocs: 'argile blocs,argile a blocs', limon: 'limon', limarg: 'limon argileu', limsab: 'limon sableu',
  loess: 'loess', vase: 'vase,argile molle', tourbe: 'tourbe,organique', bentonite: 'bentonite', argref: 'argile refractaire,flint clay', argmur: 'radicelle,mur de charbon', till: 'till,diamicton,moraine',
  sabfin: 'sable fin', sable: 'sable', sabgros: 'sable grossier', sablim: 'sable limoneu', sabarg: 'sable argileu', sabgrav: 'sable gravel', gravsab: 'grave sableu', grave: 'grave,gravier', gravarg: 'grave argileu', gravlim: 'grave limoneu',
  cailloutis: 'cailloutis', galets: 'galets', blocs: 'bloc', alluv: 'alluvion', terrasse: 'terrasse', eboulis: 'eboulis,colluvion',
  craie: 'craie', craiemarn: 'craie marneu', craiesilex: 'craie silex', calcaire: 'calcaire', calcmass: 'calcaire massif', calcmarn: 'calcaire marneu,calcaire argileu', marncalc: 'marne calcaire', calcsab: 'calcaire sableu', calclim: 'calcaire silteu',
  calcsilex: 'calcaire silex,calcaire cherteu', calcool: 'oolith', calcclas: 'calcaire detritique,bioclastique', calcbio: 'coquillier,calcaire fossilifere,lumachelle', calcnod: 'calcaire noduleu', calcentr: 'calcaire stratification oblique', calcdolo: 'calcaire dolomitique',
  dolomie: 'dolomie,dolomite', dolsab: 'dolomie sableu', dollim: 'dolomie silteu', dolarg: 'dolomie argileu,dolomie marneu', dolsilex: 'dolomie silex', dolool: 'dolomie oolith', dolentr: 'dolomie stratification oblique',
  marne: 'marne', argilite: 'argilite,mudstone,claystone', schargi: 'schiste argileu,shale', schcalc: 'schiste calcareu,schiste calcaire', schcarb: 'schiste charbonneu,schiste carbone', schbitum: 'schiste bitumineu', siltite: 'siltite,siltstone',
  gres: 'gres', gresarg: 'gres argileu', grescalc: 'gres calcair,gres calcareu', gresentr: 'gres entrecroise,gres stratification oblique', grauwacke: 'grauwacke,greywacke',
  altga: 'alternance gres', altca: 'alternance calcaire,alternance marno-calcaire,marno-calcaire', altac: 'alternance argilite',
  gypse: 'gypse', anhydrite: 'anhydrite', sel: 'sel,halite', sylvinite: 'sylvinite,potasse', silex: 'silex', chert: 'chert', charbon: 'charbon,houille', charbimp: 'charbon impur', lignite: 'lignite',
  conglom: 'conglomerat,poudingue', breche: 'breche', tuf: 'tuf,travertin', phosphate: 'phosphat', fossil: 'fossilifere', diatomite: 'diatomite', glauconie: 'glauconi', limonite: 'limonite,minerai de fer', siderite: 'siderite',
  schiste: 'schiste', micasch: 'micaschiste', gneiss: 'gneiss', migmatite: 'migmatite', quartzite: 'quartzite', marbre: 'marbre', ardoise: 'ardoise', serpentine: 'serpentin', roche: 'substratum,roche',
  granite: 'granite,granit,granitoide,socle', dolerite: 'dolerite,diorite,gabbro', porphyre: 'porphyr', volcan: 'volcanique,andesite,rhyolite', basalte: 'basalte', tufvolc: 'tuf volcanique,breche volcanique,cinerite', cavite: 'cavite,vide' }

Object.entries(META).forEach(([g, ks]) => ks.forEach(k => { if (FIG[k]) FIG[k].g = g; }))
Object.entries(KW).forEach(([k, v]) => { if (FIG[k]) FIG[k].kw = v.split(','); })

/* noms courants de formations (Infoterre, notices géologiques) proposés à la saisie → figuré associé */
const NOMS = [
  ['Terre végétale', 'terrev'], ['Remblais divers', 'remblai'], ['Remblais sablo-graveleux', 'remblgrav'], ['Enrobé / structure de chaussée', 'enrobe'], ['Dalle béton', 'beton'],
  ['Limons des plateaux', 'limon'], ['Limons argileux', 'limarg'], ['Limons sableux', 'limsab'], ['Lœss', 'loess'], ['Argile plastique', 'argile'], ['Argiles de Gault', 'argile'], ['Argile à silex', 'argsilex'], ['Argile limoneuse', 'arglim'], ['Argile sableuse', 'argsab'], ['Argile à blocs', 'argblocs'], ['Vase', 'vase'], ['Tourbe', 'tourbe'], ['Moraine', 'till'],
  ['Sables de Fontainebleau', 'sabfin'], ['Sables de Beauchamp', 'sable'], ['Sables glauconieux', 'sable'], ['Sable limoneux', 'sablim'], ['Sable argileux', 'sabarg'], ['Sable graveleux', 'sabgrav'], ['Graves alluviales', 'alluv'], ['Alluvions modernes', 'alluv'], ['Alluvions anciennes', 'terrasse'], ['Colluvions', 'eboulis'], ['Éboulis', 'eboulis'], ['Cailloutis', 'cailloutis'], ['Galets', 'galets'], ['Blocs', 'blocs'],
  ['Craie blanche', 'craie'], ['Craie altérée', 'craie'], ['Craie compacte', 'craie'], ['Craie marneuse', 'craiemarn'], ['Craie à silex', 'craiesilex'], ['Silex', 'silex'],
  ['Calcaire grossier', 'calcaire'], ['Calcaire massif', 'calcmass'], ['Calcaire marneux', 'calcmarn'], ['Calcaire oolithique', 'calcool'], ['Calcaire coquillier', 'calcbio'], ['Marne calcaire', 'marncalc'], ['Marnes et caillasses', 'marne'], ['Marno-calcaire', 'altca'], ['Argilite', 'argilite'],
  ['Dolomie', 'dolomie'], ['Gypse', 'gypse'], ['Anhydrite', 'anhydrite'], ['Grès', 'gres'], ['Grès argileux', 'gresarg'], ['Siltite', 'siltite'], ['Poudingue', 'conglom'], ['Brèche', 'breche'], ['Tuf / travertin', 'tuf'], ['Charbon', 'charbon'], ['Lignite', 'lignite'],
  ['Schistes', 'schiste'], ['Schiste argileux', 'schargi'], ['Micaschiste', 'micasch'], ['Gneiss', 'gneiss'], ['Migmatite', 'migmatite'], ['Quartzite', 'quartzite'], ['Marbre', 'marbre'], ['Ardoise', 'ardoise'],
  ['Granite altéré', 'granite'], ['Granite sain', 'granite'], ['Basalte', 'basalte'], ['Roche volcanique', 'volcan'], ['Substratum rocheux', 'roche'], ['Cavité / vide', 'cavite']
]

const nrm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe')
/* figuré déduit du nom d'une couche (nom exact d'une formation connue, sinon le mot-clé le plus précis) */
function autoFig(name) { const n = nrm(name); if (!n.trim()) return null;
  const ex = NOMS.find(([a]) => nrm(a) === n); if (ex) return ex[1];
  let best = null, sc = 0; Object.keys(FIG).forEach(k => { if (k === 'none') return; (FIG[k].kw || []).forEach(a => { const ws = a.split(' '); if (ws.every(x => n.includes(x))) { const v = ws.join('').length + (ws.length > 1 ? 5 : 0); if (v > sc) { sc = v; best = k; } } }); }); return best; }

export { FIG as CP_FIGS, META as CP_FIG_META, NOMS as CP_NOMS, autoFig as cpAutoFig }
