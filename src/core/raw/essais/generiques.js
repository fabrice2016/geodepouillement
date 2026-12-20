// @ts-nocheck
/* Méthodes des essais génériques (fiche QA/QC + séries ISO 22476 / 17892) : CPT, SPT, pénétromètre dynamique, paramètres de forage, teneur en eau, granulométrie, Atterberg, œdomètre, triaxial, boîte, scissomètre, Proctor, CBR / IPI. Chaque méthode s'inscrit dans METHODES (calc, vues).
   Extrait du moteur (engine.js) sans changement ; les tests « figés » (*Snap.test.ts) le garantissent.
   `S` : état du moteur ; `D` : utilitaires et calculs du moteur dont ce module dépend. */


export function createGeneriques(S, D) {
const { GEOCORE, METHODES, PAL, compute, essaisOf, fx, interpX, linreg, mean, med, n60Of, natSpline, ok, rd, sigmaAt } = D;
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
return {};
}
