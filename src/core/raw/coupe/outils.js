// @ts-nocheck
/* Coupes imprimables : petits utilitaires sans état (graduations, dates, découpage du texte, figurés, relevés du sondage) */
import { CP_FIGS } from '../figures'

const ok = v => typeof v === 'number' && isFinite(v); // même test que le socle du moteur (GEOCORE.ok)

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
/* libellé des essais écartés sur la coupe (réglage « Essais écartés ») : '' = non affichés */
const coupeEcLab = C => (C && C.ecart === '__autre' ? String(C.ecartTxt || '').trim() : (C && C.ecart) || '');
const coupeDate = v => { if (!v) return ''; const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v); }; // date seule, sans l'heure
const coupeWrap = (t, n) => { const out = []; String(t).split(/\n/).forEach(par => { let cur = ''; par.split(/\s+/).forEach(wd => { if ((cur + ' ' + wd).trim().length > n && cur) { out.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); }); out.push(cur); }); return out; };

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
function coupeZmax(sd, trk, opt){
  const st = sd.strata || []; let z = Math.max(0, ...st.map(s => s.base), ok(sd.nappe) ? sd.nappe : 0);
  trk.forEach(t => { t.pts.forEach(d => { z = Math.max(z, d.z); }); t.series.forEach(s => s.data.forEach(d => { z = Math.max(z, d.z); })); (t.ann || []).forEach(a => { z = Math.max(z, a.z); }); });
  /* sans piste de données (sondage à la tarière, à la pelle…) : l'axe s'arrête à la fin du sondage, sans mètre en trop */
  if (!trk.length) return z > 0 ? Math.round(z * 100) / 100 : 1;   // l'axe s'arrête exactement à la base du sondage (ex. 1,05 m)
  return z > 0 ? Math.round(z * 100) / 100 : 1;   // l'axe s'arrête à la plus grande profondeur (piste la plus profonde ou base de la dernière strate)
}
const cpHdrH = (G, LG) => G.hdr ? 40 + (G.legend && LG && LG.rows.length ? 2.5 + LG.rows.length * 4.8 : 0) : 0;
function coupeModels(){ try { return JSON.parse(localStorage.getItem('dep.coupeModels') || '{}'); } catch (x) { return {}; } }
/* lecture du relevé du sondage (meta.echant, meta.carot) : « EI n°1 (0 – 1,5 m) · EI n°2 (1,5 – 3 m) », « 0 – 1,5 m : 83 % · 1,5 – 3 m : 89 % » ; tiret, trait d'union ou « à » acceptés */
const cpNum = t => +String(t).replace(',', '.');
const cpEchOf = sd => String((sd.meta || {}).echant || '').split(/\s*[·;\n]\s*/).map(p => { const m = /^(.*?)\s*\(?\s*(\d+(?:[.,]\d+)?)\s*(?:–|-|à)\s*(\d+(?:[.,]\d+)?)\s*m?\s*\)?\s*$/.exec(p.trim()); return m ? { txt:m[1].trim() || 'Échantillon', top:cpNum(m[2]), base:cpNum(m[3]) } : null; }).filter(q => q && q.base > q.top);
const cpCarotOf = sd => String((sd.meta || {}).carot || '').split(/\s*[·;\n]\s*/).map(p => { const m = /^(\d+(?:[.,]\d+)?)\s*(?:–|-|à)\s*(\d+(?:[.,]\d+)?)\s*m?\s*:\s*(\d+(?:[.,]\d+)?)\s*%?$/.exec(p.trim()); return m ? { top:cpNum(m[1]), base:cpNum(m[2]), pct:cpNum(m[3]) } : null; }).filter(q => q && q.base > q.top);

export { coupeTicks, niceMax, coupeEcLab, coupeDate, coupeWrap, cpFigDefs, cpOutils, cpValPos, coupeZmax, cpHdrH, coupeModels, cpNum, cpEchOf, cpCarotOf }
