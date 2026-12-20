// @ts-nocheck
/* Primitives SVG des fiches et des coupes : texte, trait, rectangle, chemin, cercle, teinte, flèche (sans état) */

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

export { lt, ll, lr, lp, lc, tint, arrow }
