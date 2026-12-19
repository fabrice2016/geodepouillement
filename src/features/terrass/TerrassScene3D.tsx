import * as React from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Download, LocateFixed } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { groupColor } from '@/core/calc'
import { fmtNum } from '@/lib/utils'
import type { Project } from '@/core/types'
import { bordDe, decoupe, echantillon, surfaces, type Modele } from './modele'
import { usePhase, usePhasage } from './phasage'

const DAL_EP = 0.15 // épaisseur figurée du dallage / plancher (m)
const C = { deb: '#fb923c', rem: '#4ade80', sub: '#d6d3d1', cf: '#e7d8b5', dal: '#e2e8f0', sem: '#94a3b8', gb: '#cbd5e1', fou: '#fed7aa', nappe: '#3b82f6', sd: '#1e293b', sol: '#d6c7a1' }

/** Bloc 3D des terrassements : couches de sol, déblais retirés, purges, remblais, fouilles, fondations et dallage selon la phase */
export default function TerrassScene3D({ project, m, hSem }: { project: Project; m: Modele; hSem: number }) {
  const phase = usePhase(), { vides, vs } = usePhasage(), ph = phase === 0 ? 6 : phase
  const host = React.useRef<HTMLDivElement>(null), labHost = React.useRef<HTMLDivElement>(null)
  const st = React.useRef<{ gl?: THREE.WebGLRenderer; sc?: THREE.Scene; cam?: THREE.PerspectiveCamera; ctl?: OrbitControls; root?: THREE.Group; dirty?: boolean; labels: { el: HTMLDivElement; v: THREE.Vector3 }[]; plane: THREE.Plane; placed?: boolean }>({ labels: [], plane: new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6) })
  const [ve, setVe] = React.useState(() => Number(localStorage.getItem('gd.terrass.ve')) || 2)
  const [cut, setCut] = React.useState(100) // découpe du bloc (% de la largeur, d'ouest en est)
  const [voir, setVoir] = React.useState({ sd: true, nappe: true, lab: true })
  const garde = (v: number) => { setVe(v); try { localStorage.setItem('gd.terrass.ve', String(v)) } catch { /* stockage indisponible */ } }

  // moteur : créé une fois
  React.useEffect(() => {
    const el = host.current!
    const w = el.clientWidth, h = el.clientHeight
    const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    gl.setPixelRatio(Math.min(1.5, window.devicePixelRatio)); gl.setSize(w, h); gl.localClippingEnabled = true
    el.appendChild(gl.domElement)
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, w / h, 0.1, 10000)
    sc.add(new THREE.AmbientLight(0xffffff, 0.75))
    const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(-60, 140, 90); sc.add(sun)
    const ctl = new OrbitControls(cam, gl.domElement); ctl.enableDamping = true; ctl.addEventListener('change', () => { st.current.dirty = true })
    Object.assign(st.current, { gl, sc, cam, ctl, dirty: true })
    const v = new THREE.Vector3()
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      ctl.update()
      if (!st.current.dirty) return
      st.current.dirty = false
      gl.render(sc, cam)
      const W = el.clientWidth, H = el.clientHeight
      for (const q of st.current.labels) { v.copy(q.v).project(cam); const vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; q.el.style.display = vis ? '' : 'none'; if (vis) q.el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -100%)` }
    }
    loop()
    const ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; gl.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); st.current.dirty = true })
    ro.observe(el)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); gl.dispose(); el.removeChild(gl.domElement) }
  }, [])

  // découpe
  // le bloc est construit jusqu'à la colonne de découpe (face coupée fermée, aux couleurs des couches) ; le plan coupe le reste
  const icut = cut >= 100 ? m.nx : Math.max(1, Math.round((m.nx * cut) / 100))
  React.useEffect(() => { st.current.plane.constant = icut >= m.nx ? 1e6 : -(m.nx * m.step) / 2 + icut * m.step + 1e-3; st.current.dirty = true }, [icut, m])

  // contenu : reconstruit à chaque changement de phase ou de réglage
  React.useEffect(() => {
    const S0 = st.current, sc = S0.sc!, labs = labHost.current!
    if (S0.root) { sc.remove(S0.root); S0.root.traverse((o) => { const q = o as THREE.Mesh; q.geometry?.dispose(); (q.material as THREE.Material | undefined)?.dispose?.() }) }
    labs.innerHTML = ''; S0.labels = []
    const root = new THREE.Group(); sc.add(root); S0.root = root
    const { x0, y0, step, nx, ny } = m, W1 = nx + 1
    const cx = x0 + (nx * step) / 2, cy = y0 + (ny * step) / 2, zref = m.zMax
    const X = (x: number) => x - cx, Z = (y: number) => -(y - cy), Y = (z: number) => (z - zref) * ve
    const clip = [S0.plane]
    const mat = (c: string, op = 1, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...extra })
    const add = (pos: number[], ma: THREE.Material, order = 0, edges?: string) => {
      if (!pos.length) return
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
      const me = new THREE.Mesh(g, ma); me.renderOrder = order; root.add(me)
      if (edges) { const eg = new THREE.EdgesGeometry(g, 40); root.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: edges, transparent: true, opacity: 0.5, clippingPlanes: clip }))) }
    }
    /**
     * Volume entre deux surfaces de la grille, fermé par des parois là où il s'arrête.
     * clip : champ signé (≥ 0 gardé) ; les cellules traversées sont découpées exactement sur son isoligne 0
     * (carrés marchants), où l'épaisseur est nulle (pied ou crête de talus sur le contour de l'emprise) : pas de marches.
     */
    const prism = (T: ArrayLike<number>, B: ArrayLike<number>, inc: (n: number) => boolean = () => true, min = 0.01, clip?: ArrayLike<number>) => {
      const out: number[] = []
      const th = (n: number) => T[n] - B[n]
      const ids = (i: number, j: number) => { const a = j * W1 + i; return [a, a + 1, a + W1 + 1, a + W1] }
      const bad = (n: number) => !inc(n) || Number.isNaN(T[n]) || Number.isNaN(B[n])
      const full = (i: number, j: number) => {
        if (i < 0 || j < 0 || i >= icut || j >= ny) return false
        const c = ids(i, j)
        if (c.some(bad)) return false
        if (clip && c.some((n) => clip[n] < 0)) return false
        return Math.max(...c.map(th)) > min
      }
      const P = (i: number, j: number, top: boolean) => { const n = j * W1 + i; out.push(X(x0 + i * step), Y(top ? T[n] : Math.min(B[n], T[n])), Z(y0 + j * step)) }
      const wall = (a: [number, number], b: [number, number]) => { P(a[0], a[1], true); P(b[0], b[1], true); P(b[0], b[1], false); P(a[0], a[1], true); P(b[0], b[1], false); P(a[0], a[1], false) }
      const tri = (p: number[][], top: boolean) => { for (let q = 1; q + 1 < p.length; q++) { const o = top ? [0, q, q + 1] : [0, q + 1, q]; for (const r of o) out.push(p[r][0], p[r][1], p[r][2]) } }
      for (let j = 0; j < ny; j++) for (let i = 0; i < Math.min(nx, icut); i++) {
        if (full(i, j)) {
          P(i, j, true); P(i + 1, j, true); P(i + 1, j + 1, true); P(i, j, true); P(i + 1, j + 1, true); P(i, j + 1, true)
          P(i, j, false); P(i + 1, j + 1, false); P(i + 1, j, false); P(i, j, false); P(i, j + 1, false); P(i + 1, j + 1, false)
          // parois là où le volume s'arrête (sauf contre une cellule découpée : épaisseur nulle sur le contour)
          const cut = (a: number, b: number) => !!clip && a >= 0 && b >= 0 && a < icut && b < ny && ids(a, b).some((n) => clip[n] < 0) && ids(a, b).some((n) => clip[n] >= 0)
          if (!full(i, j - 1) && !cut(i, j - 1)) wall([i, j], [i + 1, j])
          if (!full(i + 1, j) && !cut(i + 1, j)) wall([i + 1, j], [i + 1, j + 1])
          if (!full(i, j + 1) && !cut(i, j + 1)) wall([i + 1, j + 1], [i, j + 1])
          if (!full(i - 1, j) && !cut(i - 1, j)) wall([i, j + 1], [i, j])
          continue
        }
        if (!clip) continue
        const c = ids(i, j)
        if (c.some(bad)) continue
        const v = c.map((n) => clip[n])
        if (v.every((q) => q < 0) || v.every((q) => q >= 0)) continue
        if (Math.max(...c.filter((n, q) => v[q] >= 0).map(th)) <= min) continue
        const G: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
        const top: number[][] = [], bot: number[][] = []
        for (let e = 0; e < 4; e++) {
          const na = c[e], nb = c[(e + 1) % 4], a = v[e], b = v[(e + 1) % 4], ga = G[e], gb = G[(e + 1) % 4]
          if (a >= 0) { const x = X(x0 + ga[0] * step), z = Z(y0 + ga[1] * step); top.push([x, Y(T[na]), z]); bot.push([x, Y(Math.min(B[na], T[na])), z]) }
          if ((a >= 0) !== (b >= 0)) {
            const t = a / (a - b), x = X(x0 + (ga[0] + (gb[0] - ga[0]) * t) * step), z = Z(y0 + (ga[1] + (gb[1] - ga[1]) * t) * step)
            const yb = Y(B[na] + (B[nb] - B[na]) * t) // épaisseur nulle sur le contour
            top.push([x, yb, z]); bot.push([x, yb, z])
          }
        }
        tri(top, true); tri(bot, false)
      }
      return out
    }
    const box = (x: number, y: number, b: number, zt: number, zb: number, c: string, op = 1, edge = '#334155') => {
      const g = new THREE.BoxGeometry(b, Math.max(0.01, (zt - zb) * ve), b), me = new THREE.Mesh(g, mat(c, op))
      me.position.set(X(x), (Y(zt) + Y(zb)) / 2, Z(y)); me.renderOrder = op < 1 ? 2 : 0; root.add(me)
      const eg = new THREE.EdgesGeometry(g), li = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: edge, clippingPlanes: clip })); li.position.copy(me.position); root.add(li)
    }
    const label = (txt: string, x: number, y: number, z: number, color = '#0f172a', bold = false) => {
      if (x > x0 + icut * step + 0.01) return
      const el = document.createElement('div')
      el.textContent = txt
      el.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;font-size:11px;${bold ? 'font-weight:700;' : 'font-weight:600;'}color:${color};text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 2px #fff;pointer-events:none`
      labs.appendChild(el); S0.labels.push({ el, v: new THREE.Vector3(X(x), Y(z), Z(y)) })
    }

    const { sol, sub, rem } = surfaces(m, phase)
    const N = sol.length
    // fond du bloc : 2 m sous le point le plus bas des travaux
    let zLow = Infinity
    for (let n = 0; n < N; n++) zLow = Math.min(zLow, sol[n], m.des[n] - m.purge[n])
    for (const p of m.plots) zLow = Math.min(zLow, p.z)
    const zBot = zLow - 2
    const K = m.order.length
    if (K) for (let k = 0; k < K; k++) {
      const T = new Float32Array(N), B = new Float32Array(N)
      for (let n = 0; n < N; n++) { T[n] = Math.max(zBot, Math.min(m.S[k][n], sol[n])); B[n] = Math.max(zBot, Math.min(m.S[k + 1][n], sol[n])) }
      const L = project.layers.find((l) => l.id === m.order[k])
      add(prism(T, B), mat(L?.color ?? C.sol), 0, new THREE.Color(L?.color ?? C.sol).multiplyScalar(0.55).getStyle())
    }
    // sous le dernier sondage : terrain non reconnu, grisé
    const S_K = K ? m.S[K] : null
    const T0 = new Float32Array(N), B0 = new Float32Array(N).fill(zBot)
    for (let n = 0; n < N; n++) T0[n] = Math.max(zBot, Math.min(S_K ? S_K[n] : sol[n], sol[n]))
    add(prism(T0, B0), mat(K ? '#e5e7eb' : C.sol, K ? 0.55 : 1), 0, '#9ca3af')

    // déblais retirés (fantôme)
    if (ph >= 2 && vides) {
      const T = new Float32Array(N), B = new Float32Array(N)
      for (let n = 0; n < N; n++) { T[n] = m.tn[n]; const k = m.emp[n], zf = k >= 0 && m.plein[n] ? m.emps[k].zFini : null; B[n] = Math.min(m.tn[n], ph >= 6 && zf !== null ? Math.max(zf, m.des[n]) : m.des[n]) } // phase 6 : le fantôme s'arrête sur le dallage
      add(prism(T, B, (n) => m.tn[n] - m.des[n] > -0.01, 0.03, m.dedans), mat(C.deb, 0.18), 3)
    }
    // purges : matériau de substitution
    if (ph >= 3) {
      const B = new Float32Array(N); for (let n = 0; n < N; n++) B[n] = sub[n] - m.purge[n]
      add(prism(sub, B, (n) => !Number.isNaN(sub[n]) || m.purge[n] <= 0.01), mat(C.sub), 0, '#78716c')
    }
    // remblais
    if (ph >= 4) {
      const T = new Float32Array(N), B = new Float32Array(N)
      for (let n = 0; n < N; n++) { T[n] = Number.isNaN(rem[n]) ? m.tn[n] : rem[n]; B[n] = m.tn[n] }
      add(prism(T, B, () => true, 0.03, m.dedans), mat(C.rem), 0, '#15803d')
    }
    // fouilles, puis fondations (semelle + gros béton au-delà de l'épaisseur maximale)
    if (ph === 5) for (const p of m.plots) box(p.x, p.y, p.b, p.zFF, p.z, vides ? C.fou : '#ffffff', vides ? 0.35 : 0.12, '#ea580c')
    if (ph >= 6) for (const p of m.plots) {
      const h = p.zFF - p.z
      if (h > hSem + 0.01) { box(p.x, p.y, p.b, p.z + hSem, p.z, C.sem); box(p.x, p.y, p.b, p.zFF, p.z + hSem, C.gb) } else box(p.x, p.y, p.b, p.zFF, p.z, C.sem)
    }
    // dallage sur couche de forme, ou plancher porté sur vide sanitaire : sur le fond de forme plein de l'emprise (talus exclus)
    if (ph >= 6) m.emps.forEach((e, k) => {
      const zf = e.zFini
      if (zf === null) return
      const { polys, bords } = decoupe(m, bordDe(m, k)) // contour exact (interpolé), sans marches
      const slab = (zt: number, zb: number, c: string) => {
        if (zt - zb < 0.005) return
        const out: number[] = [], yt = Y(zt), yb = Y(zb)
        for (const P of polys) for (let q = 1; q + 1 < P.length; q++) {
          const A = P[0], B = P[q], D = P[q + 1]
          out.push(X(A[0]), yt, Z(A[1]), X(B[0]), yt, Z(B[1]), X(D[0]), yt, Z(D[1]))
          out.push(X(A[0]), yb, Z(A[1]), X(D[0]), yb, Z(D[1]), X(B[0]), yb, Z(B[1]))
        }
        const li: number[] = []
        for (const [a, b] of bords) {
          out.push(X(a[0]), yt, Z(a[1]), X(b[0]), yt, Z(b[1]), X(b[0]), yb, Z(b[1]), X(a[0]), yt, Z(a[1]), X(b[0]), yb, Z(b[1]), X(a[0]), yb, Z(a[1]))
          li.push(X(a[0]), yt, Z(a[1]), X(b[0]), yt, Z(b[1]), X(a[0]), yb, Z(a[1]), X(b[0]), yb, Z(b[1]))
        }
        add(out, mat(c))
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(li, 3))
        root.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#64748b', clippingPlanes: clip })))
      }
      if (vs) {
        slab(zf, zf - DAL_EP, C.dal)
        m.plots.filter((p) => Math.abs(p.zFF - e.zFF) < 0.01).forEach((p) => box(p.x, p.y, 0.3, zf - DAL_EP, p.zFF, C.sem))
      } else { slab(zf - DAL_EP, e.zFF, C.cf); slab(zf, zf - DAL_EP, C.dal) }
    })
    // emprises : contour posé sur le terrain (crête du déblai ou pied du remblai, où le terrain naturel n'est pas touché) et nom
    m.emps.forEach((e) => {
      const col = groupColor(project, e.grp), pts: THREE.Vector3[] = []
      e.pts.forEach(([xa, ya], q) => {
        const [xb, yb] = e.pts[(q + 1) % e.pts.length], k = Math.max(1, Math.ceil(Math.hypot(xb - xa, yb - ya) / (step / 2)))
        for (let r = 0; r < k; r++) { const x = xa + ((xb - xa) * r) / k, y = ya + ((yb - ya) * r) / k; pts.push(new THREE.Vector3(X(x), Y(echantillon(m, m.tn, x, y)) + 0.03, Z(y))) }
      })
      pts.push(pts[0].clone())
      const lm = new THREE.LineBasicMaterial({ color: col, clippingPlanes: clip, depthTest: false, transparent: true, opacity: 0.9 })
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lm); ln.renderOrder = 6; root.add(ln)
      if (voir.lab) {
        const c = e.pts.reduce((s, q) => [s[0] + q[0] / e.pts.length, s[1] + q[1] / e.pts.length], [0, 0])
        const zTop = Math.max(e.zFini ?? e.zFF, ...e.pts.map(([x, y]) => echantillon(m, m.tn, x, y)))
        label(e.grp || 'Sans ouvrage', c[0], c[1], zTop + 1.2 / ve, col, true)
      }
    })
    // nappe
    if (voir.nappe && m.nappe) {
      const T = m.nappe, B = new Float32Array(N); for (let n = 0; n < N; n++) B[n] = T[n] - 0.001
      add(prism(T, B, (n) => T[n] > zBot, -1), mat(C.nappe, 0.28), 4)
    }
    // sondages
    if (voir.sd) m.sond.forEach((s) => {
      if (s.x > x0 + icut * step + 0.01) return
      const zb = Math.max(zBot, s.fond), r = Math.max(0.08, step * 0.18)
      const g = new THREE.CylinderGeometry(r, r, Math.max(0.01, (s.tn - zb) * ve), 10), me = new THREE.Mesh(g, mat(C.sd, 0.85))
      me.position.set(X(s.x), (Y(s.tn) + Y(zb)) / 2, Z(s.y)); me.renderOrder = 5; root.add(me)
      if (voir.lab) { const zs = Math.max(s.tn, ph >= 4 ? echantillon(m, m.des, s.x, s.y) : s.tn); label(s.nom, s.x, s.y, zs + 0.4 / ve) }
    })
    // repère : nord
    label('N ↑', x0 + (Math.min(icut, nx) * step) / 2, y0 + ny * step + step * 2, zref, '#334155', true)

    // cadrage initial
    if (!S0.placed) {
      const ext = Math.max(nx, ny) * step
      S0.cam!.position.set(ext * 0.55, ext * 0.7, ext * 0.95); S0.ctl!.target.set(0, (Y(zBot) + Y(zref)) / 2, 0); S0.ctl!.update(); S0.placed = true
    }
    S0.dirty = true
  }, [project, m, phase, ph, vides, vs, ve, hSem, voir, icut])

  const recadrer = () => { st.current.placed = false; const ext = Math.max(m.nx, m.ny) * m.step; st.current.cam!.position.set(ext * 0.55, ext * 0.7, ext * 0.95); st.current.ctl!.target.set(0, -((m.zMax - m.zMin) * ve) / 2, 0); st.current.ctl!.update(); st.current.dirty = true }
  const png = () => { const gl = st.current.gl; if (!gl) return; gl.render(st.current.sc!, st.current.cam!); const a = document.createElement('a'); a.href = gl.domElement.toDataURL('image/png'); a.download = 'terrassements-3d.png'; a.click() }
  const leg = [
    ...m.order.map((id) => { const L = project.layers.find((l) => l.id === id); return [L?.color ?? C.sol, L?.name ?? '?'] as [string, string] }),
    ...(ph >= 2 && vides ? [[C.deb, 'Déblais retirés']] : []), ...(ph >= 3 && m.vol.purge > 0.5 ? [[C.sub, 'Purge · substitution']] : []), ...(ph >= 4 && m.vol.rem > 0.5 ? [[C.rem, 'Remblai']] : []),
    ...(ph === 5 && m.plots.length ? [[C.fou, 'Fouilles ouvertes']] : []), ...(ph >= 6 && m.plots.length ? [[C.sem, 'Semelle'], ...(m.plots.some((p) => p.zFF - p.z > hSem + 0.01) ? [[C.gb, 'Gros béton']] : [])] : []),
    ...(ph >= 6 ? (vs ? [[C.dal, 'Plancher porté · vide sanitaire']] : [[C.cf, 'Couche de forme'], [C.dal, 'Dallage']]) : []), ...(voir.nappe && m.nappe ? [[C.nappe, 'Nappe']] : []),
  ] as [string, string][]

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 text-xs">
        <span className="flex items-center gap-2">Exagération verticale<span className="w-24"><Slider min={1} max={5} step={0.5} value={[ve]} onValueChange={([v]) => garde(v)} aria-label="Exagération verticale" /></span><b className="num w-7">×{fmtNum(ve, 1)}</b></span>
        <span className="flex items-center gap-2" title="Couper le bloc d'ouest en est pour voir l'intérieur">Découpe<span className="w-28"><Slider min={5} max={100} step={1} value={[cut]} onValueChange={([v]) => setCut(v)} aria-label="Découpe du bloc" /></span></span>
        <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={voir.sd} onCheckedChange={(v) => setVoir({ ...voir, sd: v })} />Sondages</label>
        {m.nappe && <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={voir.nappe} onCheckedChange={(v) => setVoir({ ...voir, nappe: v })} />Nappe</label>}
        <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={voir.lab} onCheckedChange={(v) => setVoir({ ...voir, lab: v })} />Étiquettes</label>
        <span className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" className="h-8" onClick={recadrer}><LocateFixed /> Recadrer</Button>
          <Button variant="outline" size="sm" className="h-8" onClick={png}><Download /> PNG</Button>
        </span>
      </div>
      <div className="relative h-[560px] overflow-hidden bg-gradient-to-b from-slate-50 to-white dark:from-slate-900 dark:to-slate-950">
        <div ref={host} className="absolute inset-0" />
        <div ref={labHost} className="pointer-events-none absolute inset-0" />
        <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-muted-foreground">Glisser : tourner · clic droit : déplacer · molette : zoom</p>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2 text-xs">
        {leg.map(([c, t]) => <span key={t} className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border" style={{ background: c }} />{t}</span>)}
        <span className="ml-auto text-muted-foreground">Couches et terrain interpolés entre sondages ; fondations figurées par un plot de 1,2 m au droit de chaque sondage.</span>
      </div>
    </>
  )
}
