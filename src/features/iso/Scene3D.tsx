import * as React from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { depthMax } from '@/core/calc'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import { colorOf, isoSegs, levelAt, planGrid, pointsOf, ramp, rampCss, type ParamOpt, type Pt } from './field'
import { Legend } from './shared'
import { buildVolumes } from './volume'
import type { IsoCfg } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

export interface SceneApi { view: (k: 'iso' | 'front' | 'side' | 'top') => void; png: () => string | null }

export default function Scene3D({ project, list, opt, cfg, api }: { project: Project; list: Sondage[]; opt?: ParamOpt; cfg: IsoCfg; api: React.MutableRefObject<SceneApi | null> }) {
  const mount = React.useRef<HTMLDivElement>(null)
  const st = React.useRef<{ cam?: THREE.PerspectiveCamera; ctl?: OrbitControls; d?: number; maxD?: number; ve?: number; gl?: THREE.WebGLRenderer; sc?: THREE.Scene }>({})
  const log = !!opt?.param.log
  const filt = React.useMemo(() => ({ layer: cfg.layer || undefined, slice: cfg.slice ? { z: cfg.sz, h: cfg.sh } : undefined }), [cfg.layer, cfg.slice, cfg.sz, cfg.sh])
  const data = React.useMemo(() => list.map((s) => (opt ? pointsOf(project, s, opt, 0.5, filt) : [] as Pt[])), [project, list, opt, filt])
  const range = React.useMemo(() => { const v = data.flat().map((p) => p.v); return v.length ? { lo: Math.min(...v), hi: Math.max(...v) } : null }, [data])
  const bands = cfg.fmode === 'bands', n = Math.max(3, cfg.nlev)

  React.useEffect(() => {
    const el = mount.current!
    const w = el.clientWidth, h = el.clientHeight
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(w, h)
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(40, w / h, 0.1, 8000)
    scene.add(new THREE.AmbientLight(0xffffff, 0.8))
    const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(60, 120, 80); scene.add(sun)
    const ve = cfg.ve
    const pos = list.map((s) => ({ s, ...posOf(project, s) }))
    const cx = pos.reduce((a, p) => a + p.x, 0) / (pos.length || 1), cy = pos.reduce((a, p) => a + p.y, 0) / (pos.length || 1)
    const extent = Math.max(30, ...pos.map((p) => Math.hypot(p.x - cx, p.y - cy)))
    const maxD = Math.max(5, ...list.map(depthMax))
    const zref = cfg.ngf ? Math.max(0, ...list.map((s) => (ok(s.zt) ? s.zt : 0))) : 0
    const ztop = (s: Sondage) => (cfg.ngf && ok(s.zt) ? s.zt : 0)
    const Y = (s: Sondage, d: number) => (ztop(s) - d - zref) * ve
    const P3 = (p: { x: number; y: number }) => new THREE.Vector3(p.x - cx, 0, -(p.y - cy))
    const rad = Math.max(0.8, extent / 28)
    const col = (v: number) => { const [r, g, b] = range ? colorOf(v, range.lo, range.hi, log, bands, n) : ramp(0); return new THREE.Color(`rgb(${r},${g},${b})`) }
    const dispose: { dispose: () => void }[] = []
    const add = <T extends THREE.Object3D>(o: T, parent: THREE.Object3D = scene) => { parent.add(o); return o }
    const grid = new THREE.GridHelper(extent * 3, 12, 0x888888, 0xcccccc); grid.position.y = 0.01
    ;(grid.material as THREE.Material).opacity = 0.35; (grid.material as THREE.Material).transparent = true; scene.add(grid)
    const labelEls: { el: HTMLDivElement; v: THREE.Vector3 }[] = []
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'; el.appendChild(host)
    const hidden = new Set(cfg.volHide)
    const mode = cfg.v3

    pos.forEach(({ s, x, y }, i) => {
      const g = new THREE.Group(); g.position.copy(P3({ x, y }))
      // lithologie (volume des couches) ou tubes de verre colorés par la valeur
      if (mode === 'vol' || mode === 'curves' || mode === 'fence' || mode === 'slab' || mode === 'cont') {
        // en mode volume, le sondage est une carotte fine qui traverse le modèle (les couches sont dessinées en volume plus bas)
        const op = mode === 'vol' ? 1 : 0.35, rr = mode === 'vol' ? rad * 0.32 : rad
        s.strata.forEach((t) => {
          const hgt = Math.max(0.05, (t.base - t.top) * ve), l = project.layers.find((q) => q.id === t.layerId)
          const m = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, hgt, 16), new THREE.MeshLambertMaterial({ color: l?.color ?? '#ccc', transparent: op < 1, opacity: op, depthWrite: op >= 1 }))
          m.position.y = (Y(s, t.top) + Y(s, t.base)) / 2; g.add(m); dispose.push(m.geometry, m.material as THREE.Material)
        })
        if (mode === 'vol' && opt && range) data[i].forEach((p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.45, 12, 10), new THREE.MeshLambertMaterial({ color: col(p.v) })); m.position.set(rad * 0.5, Y(s, p.z), 0); g.add(m); dispose.push(m.geometry, m.material as THREE.Material) })
      } else if (mode === 'tubes') {
        const pts = data[i]
        const bot = depthMax(s)
        const edges = [0, ...pts.slice(0, -1).map((p, k) => (p.z + pts[k + 1].z) / 2), bot]
        if (!pts.length) s.strata.forEach((t) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, Math.max(0.05, (t.base - t.top) * ve), 22), new THREE.MeshLambertMaterial({ color: 0xcccccc, transparent: true, opacity: 0.3 })); m.position.y = (Y(s, t.top) + Y(s, t.base)) / 2; g.add(m); dispose.push(m.geometry, m.material as THREE.Material) })
        pts.forEach((p, k) => { const a = edges[k], b = edges[k + 1]; const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, Math.max(0.05, (b - a) * ve), 22), new THREE.MeshLambertMaterial({ color: col(p.v), transparent: true, opacity: 0.85 })); m.position.y = (Y(s, a) + Y(s, b)) / 2; g.add(m); dispose.push(m.geometry, m.material as THREE.Material) })
      }
      if (mode === 'curves' && range && data[i].length > 1) {
        const k = (rad * 4 * cfg.cw) / ((range.hi - range.lo) || 1)
        const lp = data[i].map((p) => new THREE.Vector3(rad * 1.3 + (p.v - range.lo) * k, Y(s, p.z), 0))
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(lp), new THREE.LineBasicMaterial({ color: 0x111827 })); g.add(line); dispose.push(line.geometry, line.material as THREE.Material)
        const base = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(rad * 1.3, Y(s, 0), 0), new THREE.Vector3(rad * 1.3, Y(s, depthMax(s)), 0)]), new THREE.LineBasicMaterial({ color: 0x9ca3af })); g.add(base); dispose.push(base.geometry, base.material as THREE.Material)
      }
      if (ok(s.nappe)) { const d = new THREE.Mesh(new THREE.CylinderGeometry(rad * 2.6, rad * 2.6, 0.12, 28), new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.55 })); d.position.y = Y(s, s.nappe); g.add(d); dispose.push(d.geometry, d.material as THREE.Material) }
      if (cfg.xray && mode === 'vol') { const tt = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.05, rad * 1.05, depthMax(s) * ve, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.18, side: THREE.DoubleSide })); tt.position.y = Y(s, depthMax(s) / 2); g.add(tt); dispose.push(tt.geometry, tt.material as THREE.Material) }
      scene.add(g)
      if (cfg.names) {
        const lab = document.createElement('div'); lab.textContent = s.name
        lab.style.cssText = 'position:absolute;font:600 11px Inter,system-ui,sans-serif;color:#111827;text-shadow:0 0 3px #fff,0 0 3px #fff;transform:translate(-50%,-100%);white-space:nowrap'
        host.appendChild(lab); labelEls.push({ el: lab, v: new THREE.Vector3(x - cx, (ztop(s) - zref) * ve + 1.5, -(y - cy)) })
      }
    })

    // volume des couches : interfaces interpolées entre sondages, couches fermées (toit, base, parois)
    if (mode === 'vol') {
      const V = buildVolumes({ project, list, xy: pos.map((p) => ({ x: p.x, y: p.y })), ngf: cfg.ngf })
      V?.vols.forEach((L) => {
        if (hidden.has(L.layerId)) return
        const a = L.pos, b = new Float32Array(a.length)
        for (let q = 0; q < a.length; q += 3) { b[q] = a[q] - cx; b[q + 1] = (a[q + 1] - zref) * ve; b[q + 2] = -(a[q + 2] - cy) }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(b, 3)); geo.computeVertexNormals()
        const op = cfg.vop
        const mat = new THREE.MeshLambertMaterial({ color: L.color, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        const m = new THREE.Mesh(geo, mat); m.renderOrder = op < 1 ? 1 : 0; scene.add(m); dispose.push(geo, mat)
        // arêtes vives (contour des couches) pour lire les limites
        const eg = new THREE.EdgesGeometry(geo, 35), el2 = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: new THREE.Color(L.color).multiplyScalar(0.55), transparent: true, opacity: Math.min(1, op + 0.2) }))
        scene.add(el2); dispose.push(eg, el2.material as THREE.Material)
      })
    }

    // rideaux : champ interpolé entre sondages consécutifs
    if (mode === 'fence' && range && list.length > 1) {
      const val = (arr: Pt[], z: number) => { let sw = 0, sv = 0; for (const p of arr) { const d = Math.abs(p.z - z); if (d > cfg.fdist * 1.5) continue; const w = 1 / (d * d + 0.05); sw += w; sv += w * (log ? Math.log10(p.v) : p.v) } return sw ? (log ? Math.pow(10, sv / sw) : sv / sw) : null }
      for (let i = 0; i < list.length - 1; i++) {
        const a = pos[i], b = pos[i + 1], da = Math.max(2, depthMax(a.s)), db = Math.max(2, depthMax(b.s)), dm = Math.max(da, db)
        const TW = 48, TH = Math.max(16, Math.round(dm * 6))
        const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH
        const c2 = cv.getContext('2d')!, im = c2.createImageData(TW, TH)
        for (let r = 0; r < TH; r++) { const z = ((r + 0.5) / TH) * dm; const va = val(data[i], z), vb = val(data[i + 1], z); for (let q = 0; q < TW; q++) { const u = (q + 0.5) / TW; const v = va !== null && vb !== null ? va * (1 - u) + vb * u : va !== null ? (u < 0.5 ? va : null) : vb !== null ? (u > 0.5 ? vb : null) : null; if (v === null || z > da * (1 - u) + db * u) continue; const [rr, gg, bb] = colorOf(v, range.lo, range.hi, log, bands, n); im.data.set([rr, gg, bb, Math.round(cfg.fop * 255)], (r * TW + q) * 4) } }
        c2.putImageData(im, 0, 0)
        const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.LinearFilter
        const pa = P3(a), pb = P3(b), len = pa.distanceTo(pb) || 1
        const geo = new THREE.PlaneGeometry(len, dm * ve)
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }))
        m.position.set((pa.x + pb.x) / 2, -(dm * ve) / 2, (pa.z + pb.z) / 2); m.rotation.y = -Math.atan2(pb.z - pa.z, pb.x - pa.x)
        scene.add(m); dispose.push(geo, m.material as THREE.Material, tex)
      }
    }
    // plan de coupe horizontal : valeurs interpolées à la profondeur choisie
    if ((mode === 'slab' || mode === 'cont') && range) {
      const half = Math.max(cfg.sh, 0.25)
      const V = pos.map((p) => { const v = pointsOf(project, p.s, opt!, 0.5, { layer: cfg.layer || undefined, slice: { z: cfg.sz, h: half } }).map((q) => q.v); return v.length ? { x: p.x, y: p.y, v: v.reduce((s2, q) => s2 + q, 0) / v.length } : null }).filter(Boolean) as { x: number; y: number; v: number }[]
      const gr = planGrid(V, { log, cell: Math.max(0.3, extent / (mode === 'cont' ? 110 : 60)) })
      if (gr) {
        const cv = document.createElement('canvas'); cv.width = gr.nx; cv.height = gr.ny
        const c2 = cv.getContext('2d')!, im = c2.createImageData(gr.nx, gr.ny)
        for (let j = 0; j < gr.ny; j++) for (let i = 0; i < gr.nx; i++) { const v = gr.vals[j * gr.nx + i]; if (Number.isNaN(v)) continue; const [r, g, b] = colorOf(v, range.lo, range.hi, log, bands, n); im.data.set([r, g, b, Math.round(cfg.fop * 255)], ((gr.ny - 1 - j) * gr.nx + i) * 4) }
        c2.putImageData(im, 0, 0)
        const tex = new THREE.CanvasTexture(cv)
        const geo = new THREE.PlaneGeometry(gr.x1 - gr.x0, gr.y1 - gr.y0)
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }))
        m.rotation.x = -Math.PI / 2; m.position.set((gr.x0 + gr.x1) / 2 - cx, (-cfg.sz - zref) * ve, -((gr.y0 + gr.y1) / 2 - cy)); scene.add(m); dispose.push(geo, m.material as THREE.Material, tex)
        const yy = (-cfg.sz - zref) * ve + 0.03
        const W3 = (i: number) => gr.x0 + (i / gr.nx) * (gr.x1 - gr.x0) - cx, Z3 = (j: number) => -(gr.y0 + (j / gr.ny) * (gr.y1 - gr.y0) - cy)
        const frame = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[gr.x0, gr.y0], [gr.x1, gr.y0], [gr.x1, gr.y1], [gr.x0, gr.y1]].map(([a, b]) => new THREE.Vector3(a - cx, yy, -(b - cy)))), new THREE.LineDashedMaterial({ color: 0x2a3b52, dashSize: 2, gapSize: 1.5, transparent: true, opacity: 0.5 }))
        frame.computeLineDistances(); scene.add(frame); dispose.push(frame.geometry, frame.material as THREE.Material)
        if (mode === 'cont') {
          const nl = Math.max(4, cfg.nlev), vv: number[] = []
          for (let k = 1; k < nl; k++) {
            const Lv = levelAt(k, nl, range.lo, range.hi, log), seg = isoSegs(gr.vals, gr.nx, gr.ny, Lv)
            seg.forEach(([a, b, c2, d2]) => vv.push(W3(a), yy, Z3(b), W3(c2), yy, Z3(d2)))
          }
          if (vv.length) { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(vv, 3)); const ln = new THREE.LineSegments(g2, new THREE.LineBasicMaterial({ color: 0x1f2937, transparent: true, opacity: 0.6 })); scene.add(ln); dispose.push(g2, ln.material as THREE.Material) }
        }
      }
    }

    const d = extent * 2.6 + maxD
    cam.position.set(d * 0.8, d * 0.6, d * 0.9)
    const ctl = new OrbitControls(cam, renderer.domElement)
    ctl.target.set(0, -maxD * ve * 0.4, 0); ctl.enableDamping = true; ctl.update()
    st.current = { cam, ctl, d, maxD, ve, gl: renderer, sc: scene }
    let raf = 0
    const tmp = new THREE.Vector3()
    const loop = () => {
      raf = requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam)
      const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight
      labelEls.forEach(({ el: e, v }) => { tmp.copy(v).project(cam); e.style.display = tmp.z < 1 ? 'block' : 'none'; e.style.left = `${(tmp.x * 0.5 + 0.5) * W}px`; e.style.top = `${(-tmp.y * 0.5 + 0.5) * H}px` })
    }
    loop()
    const ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix() })
    ro.observe(el)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose(); dispose.forEach((x) => x.dispose())
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      el.removeChild(renderer.domElement); el.removeChild(host)
    }
  }, [project, list, opt, data, range, cfg.v3, cfg.ve, cfg.vop, cfg.xray, cfg.cw, cfg.ngf, cfg.names, cfg.volHide, cfg.fop, cfg.fdist, cfg.fmode, cfg.nlev, cfg.sz, cfg.sh, cfg.layer, cfg.pal, cfg.palRev]) // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    api.current = {
      view: (k) => {
        const s = st.current; if (!s.cam || !s.ctl) return
        const d = s.d ?? 100, ty = -(s.maxD ?? 10) * (s.ve ?? 1) * 0.4
        const p = { iso: [0.8, 0.6, 0.9], front: [0, 0.15, 1.4], side: [1.4, 0.15, 0], top: [0, 1.8, 0.01] }[k]
        s.cam.position.set(d * p[0], d * p[1] + (k === 'top' ? 0 : 0), d * p[2]); s.ctl.target.set(0, ty, 0); s.ctl.update()
      },
      png: () => { const s = st.current; if (!s.gl || !s.sc || !s.cam) return null; s.gl.render(s.sc, s.cam); return s.gl.domElement.toDataURL('image/png') },
    }
  })

  const showLeg = opt && range && (cfg.v3 === 'tubes' || cfg.v3 === 'fence' || cfg.v3 === 'slab' || cfg.v3 === 'cont' || cfg.v3 === 'curves' || cfg.v3 === 'vol')
  return (
    <div className="relative overflow-hidden rounded-xl border bg-card">
      <div ref={mount} className="relative h-[calc(100vh-15rem)] min-h-[460px] w-full bg-gradient-to-b from-muted/40 to-background" />
      {showLeg && <div className="absolute bottom-3 right-3 rounded-lg border bg-card/90 p-2 shadow-sm backdrop-blur"><Legend opt={opt} lo={range.lo} hi={range.hi} log={log} bands={bands} n={n} /></div>}
      <div className="absolute bottom-3 left-3 rounded bg-card/80 px-2 py-1 text-[11px] text-muted-foreground backdrop-blur">Glisser : tourner · molette : zoom · clic droit : déplacer</div>
    </div>
  )
}
void rampCss
