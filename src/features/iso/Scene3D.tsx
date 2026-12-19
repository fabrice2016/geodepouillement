import * as React from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { depthMax } from '@/core/calc'
import { fmtNum } from '@/lib/utils'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import { colorOf, isoSegs, levelAt, planGrid, pointsOf, ramp, rampCss, type ParamOpt, type Pt } from './field'
import { Legend } from './shared'
import { buildVolumes, buildWater, fieldSampler } from './volume'
import type { IsoCfg } from '@/store/ui'
import type { Project, Sondage } from '@/core/types'

export interface SceneApi { view: (k: 'iso' | 'front' | 'side' | 'top') => void; png: () => string | null; /** modèle glTF binaire (.glb), pour Blender */ glb?: () => Promise<Blob | null> }

export default function Scene3D({ project, list, opt, cfg, api }: { project: Project; list: Sondage[]; opt?: ParamOpt; cfg: IsoCfg; api: React.MutableRefObject<SceneApi | null> }) {
  const mount = React.useRef<HTMLDivElement>(null)
  const st = React.useRef<{ cam?: THREE.PerspectiveCamera; ctl?: OrbitControls; d?: number; maxD?: number; ve?: number; gl?: THREE.WebGLRenderer; sc?: THREE.Scene; dirty?: boolean; placed?: boolean; root?: THREE.Group; labels?: { el: HTMLDivElement; v: THREE.Vector3; dy?: number }[]; anim?: (() => void) | null }>({})
  const [info, setInfo] = React.useState<{ i: number | null; az: number | null; Vsat: number; allZt: boolean } | null>(null)
  const log = !!opt?.param.log
  const filt = React.useMemo(() => ({ layer: cfg.layer || undefined, slice: cfg.slice ? { z: cfg.sz, h: cfg.sh } : undefined }), [cfg.layer, cfg.slice, cfg.sz, cfg.sh])
  const data = React.useMemo(() => list.map((s) => (opt ? pointsOf(project, s, opt, 0.5, filt) : [] as Pt[])), [project, list, opt, filt])
  const range = React.useMemo(() => { const v = data.flat().map((p) => p.v); return v.length ? { lo: Math.min(...v), hi: Math.max(...v) } : null }, [data])
  const bands = cfg.fmode === 'bands', n = Math.max(3, cfg.nlev)

  // calculs lourds mis en cache : positions, modèle de couches, nappe, champ du paramètre
  const pos = React.useMemo(() => list.map((s) => ({ s, ...posOf(project, s) })), [project, list])
  const vol = React.useMemo(() => (cfg.v3 === 'vol' ? buildVolumes({ project, list, xy: pos, ngf: cfg.ngf, wallStep: cfg.vcol === 'param' ? 0.6 : 0 }) : null), [project.sondages, project.layers, list, pos, cfg.ngf, cfg.v3, cfg.vcol]) // eslint-disable-line react-hooks/exhaustive-deps
  const water = React.useMemo(() => {
    if (!vol) return null
    const W = list.map((s, i) => ({ s, i })).filter(({ s }) => ok(s.nappe))
    if (!W.length) return null
    const allZt = W.every(({ s }) => ok(s.zt))
    return buildWater(vol.grid, W.map(({ i }) => [pos[i].x, pos[i].y]), W.map(({ s }) => (allZt ? (s.zt as number) : 0) - (s.nappe as number)), W.map(({ s }) => (cfg.ngf && ok(s.zt) ? (s.zt as number) : 0) - (s.nappe as number)))
  }, [vol, list, pos, cfg.ngf])
  const allPts = React.useMemo(() => list.map((s) => (opt ? pointsOf(project, s, opt, 0.5) : [] as Pt[])), [project, list, opt])
  const sampler = React.useMemo(() => {
    if (!vol || !opt || cfg.vcol !== 'param') return null
    const byLayer = cfg.vfield === 'layer'
    // profils par sondage (altitude, valeur) : tous les points (champ continu) ou rangés par couche
    const prof = list.map((s, i) => {
      const z0 = cfg.ngf && ok(s.zt) ? (s.zt as number) : 0, m = new Map<string, { e: number; v: number }[]>()
      const st = [...s.strata].sort((a, b) => a.top - b.top)
      allPts[i].forEach((p) => { const t = byLayer ? st.find((q) => p.z >= q.top && p.z <= q.base) : null; if (byLayer && !t) return; const k = t ? t.layerId : '*'; const arr = m.get(k) ?? []; arr.push({ e: z0 - p.z, v: p.v }); m.set(k, arr) })
      m.forEach((arr) => arr.sort((a, b) => b.e - a.e))
      return m
    })
    const f = fieldSampler(pos.map((p) => [p.x, p.y]), prof, byLayer ? Math.max(0.5, cfg.fdist) : Infinity, log)
    return byLayer ? f : (_l: string, x: number, y: number, e: number) => f('*', x, y, e)
  }, [vol, opt, cfg.vcol, cfg.vfield, cfg.ngf, cfg.fdist, list, allPts, pos, log])

  // couleurs du champ volumique par sommet : recalculées seulement si le champ, la palette ou l'échelle change (pas l'opacité)
  const volCols = React.useMemo(() => {
    if (!vol || !sampler || !range) return null
    return vol.vols.map((L) => {
      const a = L.pos, cols = new Float32Array(a.length), base = new THREE.Color(L.color).lerp(new THREE.Color('#e5e7eb'), 0.55)
      const cache = new Map<string, [number, number, number]>()
      for (let q = 0; q < a.length; q += 3) {
        const key = `${a[q].toFixed(2)}|${a[q + 1].toFixed(2)}|${a[q + 2].toFixed(2)}`
        let c3 = cache.get(key)
        if (!c3) { const v = sampler(L.layerId, a[q], a[q + 2], a[q + 1]); if (v === null) c3 = [base.r, base.g, base.b]; else { const [r, g2, b2] = colorOf(v, range.lo, range.hi, log, bands, n); c3 = [r / 255, g2 / 255, b2 / 255] } cache.set(key, c3) }
        cols[q] = c3[0]; cols[q + 1] = c3[1]; cols[q + 2] = c3[2]
      }
      return cols
    })
  }, [vol, sampler, range, log, bands, n, cfg.pal, cfg.palRev])

  const veB = cfg.wFlow || cfg.wAnim ? cfg.ve : 1 // échelle verticale « cuite » dans la géométrie

  // scène, caméra et contrôles : créés une seule fois ; l'image n'est redessinée que si quelque chose change
  React.useEffect(() => {
    const el = mount.current!
    const w = el.clientWidth, h = el.clientHeight
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio)); renderer.setSize(w, h)
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(40, w / h, 0.1, 8000)
    scene.add(new THREE.AmbientLight(0xffffff, 0.8))
    const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(60, 120, 80); scene.add(sun)
    const ctl = new OrbitControls(cam, renderer.domElement); ctl.enableDamping = true
    st.current = { ...st.current, cam, ctl, gl: renderer, sc: scene, dirty: true, placed: false }
    ctl.addEventListener('change', () => { st.current.dirty = true })
    let raf = 0
    const tmp = new THREE.Vector3()
    const loop = () => {
      raf = requestAnimationFrame(loop)
      ctl.update()
      const s = st.current
      if (s.anim) { s.anim(); s.dirty = true }
      if (!s.dirty) return
      s.dirty = false
      renderer.render(scene, cam)
      const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight
      ;(s.labels ?? []).forEach(({ el: e, v, dy }) => { tmp.copy(v); tmp.y = tmp.y * (s.root?.scale.y ?? 1) + (dy ?? 0); tmp.project(cam); e.style.display = tmp.z < 1 ? 'block' : 'none'; e.style.left = `${(tmp.x * 0.5 + 0.5) * W}px`; e.style.top = `${(-tmp.y * 0.5 + 0.5) * H}px` })
    }
    loop()
    const ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix(); st.current.dirty = true })
    ro.observe(el)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose(); el.removeChild(renderer.domElement) }
  }, [])

  // contenu de la scène : reconstruit quand les données ou les réglages changent (la caméra est conservée)
  React.useEffect(() => {
    const el = mount.current!
    const S0 = st.current
    if (!S0.sc || !S0.cam || !S0.ctl) return
    const root = new THREE.Group(); S0.sc.add(root)
    const scene = root
    const ve = veB
    let anim: (() => void) | null = null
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
    const grid = new THREE.GridHelper(extent * 3, 12, 0x888888, 0xcccccc); grid.position.y = 0.01
    ;(grid.material as THREE.Material).opacity = 0.35; (grid.material as THREE.Material).transparent = true; scene.add(grid)
    const labelEls: { el: HTMLDivElement; v: THREE.Vector3; dy?: number }[] = [] // dy : décalage vertical en unités de scène, non exagéré
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'; el.appendChild(host)
    const hidden = new Set(cfg.volHide)
    const mode = cfg.v3

    // mode « tubes » : tous les tronçons sont dessinés en instances (2 appels de dessin au lieu d'un par tronçon)
    const tubeGrey: { x: number; z: number; y: number; h: number }[] = [], tubeCol: { x: number; z: number; y: number; h: number; c: THREE.Color }[] = []

    pos.forEach(({ s, x, y }, i) => {
      const g = new THREE.Group(); g.position.copy(P3({ x, y }))
      // lithologie (volume des couches) ou tubes de verre colorés par la valeur
      if (mode === 'vol' || mode === 'curves' || mode === 'fence' || mode === 'slab' || mode === 'cont') {
        // en mode volume, le sondage est une carotte fine qui traverse le modèle (les couches sont dessinées en volume plus bas)
        const op = mode === 'vol' ? 1 : 0.35, rr = mode === 'vol' ? rad * 0.32 : rad
        // champ volumique : le bloc seul (comme l'ancienne application), sans carottes ni points
        if (!(mode === 'vol' && cfg.vcol === 'param')) s.strata.forEach((t) => {
          const hgt = Math.max(0.05, (t.base - t.top) * ve), l = project.layers.find((q) => q.id === t.layerId)
          const m = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, hgt, 16), new THREE.MeshLambertMaterial({ color: l?.color ?? '#ccc', transparent: op < 1, opacity: op, depthWrite: op >= 1 }))
          m.position.y = (Y(s, t.top) + Y(s, t.base)) / 2; g.add(m); dispose.push(m.geometry, m.material as THREE.Material)
        })
        if (mode === 'vol' && cfg.vcol !== 'param' && opt && range) data[i].forEach((p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.45, 12, 10), new THREE.MeshLambertMaterial({ color: col(p.v) })); m.position.set(rad * 0.5, Y(s, p.z), 0); m.userData.unY = true; g.add(m); dispose.push(m.geometry, m.material as THREE.Material) })
      } else if (mode === 'tubes') {
        const pts = data[i]
        const bot = depthMax(s)
        const edges = [0, ...pts.slice(0, -1).map((p, k) => (p.z + pts[k + 1].z) / 2), bot]
        const w = P3({ x, y })
        if (!pts.length) s.strata.forEach((t) => tubeGrey.push({ x: w.x, z: w.z, y: (Y(s, t.top) + Y(s, t.base)) / 2, h: Math.max(0.05, (t.base - t.top) * ve) }))
        pts.forEach((p, k) => { const a = edges[k], b = edges[k + 1]; tubeCol.push({ x: w.x, z: w.z, y: (Y(s, a) + Y(s, b)) / 2, h: Math.max(0.05, (b - a) * ve), c: col(p.v) }) })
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
        host.appendChild(lab); labelEls.push({ el: lab, v: new THREE.Vector3(x - cx, (ztop(s) - zref) * ve, -(y - cy)), dy: 1.5 })
      }
    })
    if (mode === 'tubes' && (tubeGrey.length || tubeCol.length)) {
      const unit = new THREE.CylinderGeometry(rad, rad, 1, 22); dispose.push(unit)
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3()
      const build = (list2: { x: number; z: number; y: number; h: number; c?: THREE.Color }[], mat: THREE.Material, order: number) => {
        const im = new THREE.InstancedMesh(unit, mat, list2.length)
        list2.forEach((t, k) => { M.compose(one.set(t.x, t.y, t.z), q, new THREE.Vector3(1, t.h, 1)); im.setMatrixAt(k, M); if (t.c) im.setColorAt(k, t.c) })
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true
        im.frustumCulled = false; im.renderOrder = order; scene.add(im); dispose.push(mat, im)
      }
      if (tubeGrey.length) build(tubeGrey, new THREE.MeshLambertMaterial({ color: 0xcccccc, transparent: true, opacity: 0.3, depthWrite: false }), 1)
      if (tubeCol.length) build(tubeCol, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), 0)
    }

    // volume des couches : interfaces interpolées entre sondages, couches fermées (toit, base, parois)
    if (mode === 'vol' && vol) {
      const T3 = (a: Float32Array) => { const b = new Float32Array(a.length); for (let q = 0; q < a.length; q += 3) { b[q] = a[q] - cx; b[q + 1] = (a[q + 1] - zref) * ve; b[q + 2] = -(a[q + 2] - cy) } return b }
      const byParam = cfg.vcol === 'param' && !!volCols
      vol.vols.forEach((L, vi) => {
        if (hidden.has(L.layerId)) return
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(T3(L.pos), 3)); geo.computeVertexNormals()
        if (byParam && volCols) geo.setAttribute('color', new THREE.BufferAttribute(volCols[vi], 3))
        const op = cfg.vop
        const mat = new THREE.MeshLambertMaterial({ color: byParam ? 0xffffff : L.color, vertexColors: byParam, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
        const m = new THREE.Mesh(geo, mat); m.renderOrder = op < 1 ? 1 : 0; m.userData.vop = true; scene.add(m); dispose.push(geo, mat)
        // arêtes vives (contour des couches) pour lire les limites ; en champ continu, seulement le contour du bloc
        if (byParam && cfg.vfield !== 'layer') return
        const eg = new THREE.EdgesGeometry(geo, 35), el2 = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: new THREE.Color(L.color).multiplyScalar(0.55), transparent: true, opacity: Math.min(1, op + 0.2) }))
        scene.add(el2); dispose.push(eg, el2.material as THREE.Material)
      })
      // maillage fin de la surface du terrain, arêtes du bloc, nord et axe des cotes
      {
        const g = vol.grid, NX = g.nx + 1, top = g.S[0], bot = g.S[g.S.length - 1], vv: number[] = []
        const P = (i: number, j: number, A: Float32Array) => [g.x0 + i * g.step - cx, (A[j * NX + i] - zref) * ve + 0.02, -(g.y0 + j * g.step - cy)]
        const stp = Math.max(1, Math.round(g.nx / 28))
        for (let j = 0; j <= g.ny; j += stp) for (let i = 0; i < g.nx; i++) vv.push(...P(i, j, top), ...P(i + 1, j, top))
        for (let i = 0; i <= g.nx; i += stp) for (let j = 0; j < g.ny; j++) vv.push(...P(i, j, top), ...P(i, j + 1, top))
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(vv, 3))
        const gm = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: byParam ? 0.45 : 0.25 }); scene.add(new THREE.LineSegments(gg, gm)); dispose.push(gg, gm)
        // arêtes verticales et contour haut / bas
        const ev: number[] = [], cor: [number, number][] = [[0, 0], [g.nx, 0], [g.nx, g.ny], [0, g.ny]]
        cor.forEach(([i, j], k) => { const [n1, n2] = [cor[k], cor[(k + 1) % 4]]; ev.push(...P(i, j, top), ...P(i, j, bot)); for (const A of [top, bot]) { const di = Math.sign(n2[0] - n1[0]), dj = Math.sign(n2[1] - n1[1]); let a = n1[0], b = n1[1]; while (a !== n2[0] || b !== n2[1]) { ev.push(...P(a, b, A), ...P(a + di, b + dj, A)); a += di; b += dj } } })
        const eg2 = new THREE.BufferGeometry(); eg2.setAttribute('position', new THREE.Float32BufferAttribute(ev, 3))
        const em = new THREE.LineBasicMaterial({ color: 0x1f2937, transparent: true, opacity: 0.55 }); scene.add(new THREE.LineSegments(eg2, em)); dispose.push(eg2, em)
        // nord (y croissant = −z de la scène) et axe vertical gradué au coin avant gauche
        const mk = (txt: string, v: THREE.Vector3, css = '', dy = 0) => { const d = document.createElement('div'); d.textContent = txt; d.style.cssText = 'position:absolute;font:700 12px Inter,system-ui,sans-serif;color:#111827;text-shadow:0 0 3px #fff,0 0 3px #fff;transform:translate(-50%,-50%);white-space:nowrap;' + css; host.appendChild(d); labelEls.push({ el: d, v, dy }) }
        const topMax = Math.max(...Array.from(top)), botMin = Math.min(...Array.from(bot))
        mk('N ↑', new THREE.Vector3(0, (topMax - zref) * ve, -(g.y0 + g.ny * g.step - cy) - g.step * 3), '', 2)
        const ax = g.x0 - cx - g.step * 2, az = -(g.y0 - cy) + g.step * 2
        const al = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ax, (topMax - zref) * ve, az), new THREE.Vector3(ax, (botMin - zref) * ve, az)])
        const am = new THREE.LineBasicMaterial({ color: 0x374151 }); scene.add(new THREE.Line(al, am)); dispose.push(al, am)
        const span = topMax - botMin, tstep = span > 40 ? 10 : span > 15 ? 5 : 2
        for (let e = Math.ceil(botMin / tstep) * tstep; e <= topMax + 1e-6; e += tstep) mk(`${fmtNum(cfg.ngf ? e : Math.abs(e), 0)} —`, new THREE.Vector3(ax, (e - zref) * ve, az), 'font-weight:500;font-size:11px;color:#4b5563;transform:translate(-100%,-50%)')
        mk(cfg.ngf ? 'm NGF' : 'm/TN', new THREE.Vector3(ax, (topMax - zref) * ve, az), 'font-weight:600;font-size:10px;color:#6b7280', 4)
      }

      // nappe : surface piézométrique, volume d'eau, écoulement
      if (water && (cfg.wSurf || cfg.wVol || cfg.wFlow)) {
        if (cfg.wSurf && water.surf.length) { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(T3(water.surf), 3)); g2.computeVertexNormals(); const mt = new THREE.MeshPhongMaterial({ color: 0x2563eb, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, shininess: 80 }); const m = new THREE.Mesh(g2, mt); m.renderOrder = 3; scene.add(m); dispose.push(g2, mt) }
        if (cfg.wVol && water.body.length) { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(T3(water.body), 3)); const mt = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }); const m = new THREE.Mesh(g2, mt); m.renderOrder = 2; scene.add(m); dispose.push(g2, mt) }
        if (cfg.wFlow) {
          const g = vol.grid, sx = Math.max(1, Math.round(g.nx / 9)), sy = Math.max(1, Math.round(g.ny / 9))
          const gs: { x: number; y: number; gx: number; gy: number }[] = []
          for (let j = sy; j < g.ny; j += sy) for (let i = sx; i < g.nx; i += sx) { const x = g.x0 + i * g.step, y = g.y0 + j * g.step, [gx, gy] = water.grad(x, y); gs.push({ x, y, gx, gy }) }
          const gmax = Math.max(1e-9, ...gs.map((q) => Math.hypot(q.gx, q.gy)))
          gs.forEach((q) => {
            const m = Math.hypot(q.gx, q.gy); if (m < gmax * 0.02) return
            const dir = new THREE.Vector3(-q.gx, 0, q.gy).normalize() // écoulement = −grad h (z de la scène = −y)
            const len = g.step * Math.max(sx, sy) * (0.45 + 0.5 * (m / gmax))
            const o = new THREE.Vector3(q.x - cx, (water.head(q.x, q.y) - zref) * ve + 0.05, -(q.y - cy)).addScaledVector(dir, -len / 2)
            const ar = new THREE.ArrowHelper(dir, o, len, 0x1e3a8a, len * 0.35, len * 0.22); scene.add(ar)
            dispose.push(ar.line.geometry, ar.line.material as THREE.Material, ar.cone.geometry, ar.cone.material as THREE.Material)
          })
          if (cfg.wAnim) {
            // particules transportées le long de −grad h
            const NP = 260, ppos = new Float32Array(NP * 3), age = new Float32Array(NP), bb = vol.bbox
            const spawn = (k: number) => { const x = bb.x0 + Math.random() * (bb.x1 - bb.x0), y = bb.y0 + Math.random() * (bb.y1 - bb.y0); ppos[k * 3] = x; ppos[k * 3 + 2] = y; age[k] = Math.random() * 120 }
            for (let k = 0; k < NP; k++) spawn(k)
            const pg = new THREE.BufferGeometry(), arr = new Float32Array(NP * 3); pg.setAttribute('position', new THREE.BufferAttribute(arr, 3))
            const pm = new THREE.PointsMaterial({ color: 0x0ea5e9, size: Math.max(0.6, g.step * 0.35), transparent: true, opacity: 0.9, depthWrite: false })
            const pts = new THREE.Points(pg, pm); pts.renderOrder = 4; scene.add(pts); dispose.push(pg, pm)
            const spd = g.step * 0.12
            anim = () => {
              for (let k = 0; k < NP; k++) {
                const x = ppos[k * 3], y = ppos[k * 3 + 2], [gx, gy] = water.grad(x, y), m = Math.hypot(gx, gy)
                if (m < gmax * 0.01 || (age[k] += 1) > 160 || x < bb.x0 || x > bb.x1 || y < bb.y0 || y > bb.y1) { spawn(k); age[k] = 0; continue }
                ppos[k * 3] = x - (gx / m) * spd * (0.4 + m / gmax); ppos[k * 3 + 2] = y - (gy / m) * spd * (0.4 + m / gmax)
                arr[k * 3] = ppos[k * 3] - cx; arr[k * 3 + 1] = (water.head(ppos[k * 3], ppos[k * 3 + 2]) - zref) * ve + 0.12; arr[k * 3 + 2] = -(ppos[k * 3 + 2] - cy)
              }
              pg.attributes.position.needsUpdate = true
            }
          }
        }
      }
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
    if (!S0.placed) { S0.cam.position.set(d * 0.8, d * 0.6, d * 0.9); S0.ctl.target.set(0, -maxD * cfg.ve * 0.4, 0); S0.ctl.update(); S0.placed = true }
    S0.root = root
    root.scale.y = cfg.ve / veB; root.traverse((o) => { if (o.userData.unY) o.scale.y = veB / cfg.ve })
    S0.d = d; S0.maxD = maxD; S0.ve = cfg.ve; S0.labels = labelEls; S0.anim = anim; S0.dirty = true
    if (water) setInfo({ i: water.plane?.i ?? null, az: water.plane?.az ?? null, Vsat: water.Vsat, allZt: list.filter((s) => ok(s.nappe)).every((s) => ok(s.zt)) }); else setInfo(null)
    return () => {
      S0.anim = null; S0.labels = []
      S0.sc?.remove(root); dispose.forEach((x) => x.dispose())
      root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      if (host.parentNode === el) el.removeChild(host)
      S0.dirty = true
    }
  }, [project, list, opt, data, range, vol, water, sampler, pos, cfg.v3, veB, cfg.xray, cfg.cw, cfg.ngf, cfg.names, cfg.volHide, cfg.fop, cfg.fdist, cfg.fmode, cfg.nlev, cfg.sz, cfg.sh, cfg.layer, cfg.pal, cfg.palRev, cfg.vfield, volCols, cfg.wSurf, cfg.wVol, cfg.wFlow, cfg.wAnim]) // eslint-disable-line react-hooks/exhaustive-deps

  // exagération verticale : appliquée à l'échelle Y de la scène (sans reconstruction), sauf pour les flux d'eau, construits à l'échelle réelle
  React.useEffect(() => {
    const S0 = st.current
    if (!S0.root) return
    S0.root.scale.y = cfg.ve / veB; S0.ve = cfg.ve
    S0.root.traverse((o) => { if (o.userData.unY) o.scale.y = veB / cfg.ve })
    S0.dirty = true
  }, [cfg.ve, veB])

  // opacité des couches : réglée sur les matériaux existants, sans reconstruire la scène
  React.useEffect(() => {
    const S0 = st.current, op = cfg.vop
    S0.root?.traverse((o) => { if (!o.userData.vop) return; const m = (o as THREE.Mesh).material as THREE.Material; const tr = op < 1; if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true } m.opacity = op; o.renderOrder = op < 1 ? 1 : 0 })
    S0.dirty = true
  }, [cfg.vop])

  React.useEffect(() => {
    api.current = {
      view: (k) => {
        const s = st.current; if (!s.cam || !s.ctl) return
        const d = s.d ?? 100, ty = -(s.maxD ?? 10) * (s.ve ?? 1) * 0.4
        const p = { iso: [0.8, 0.6, 0.9], front: [0, 0.15, 1.4], side: [1.4, 0.15, 0], top: [0, 1.8, 0.01] }[k]
        s.cam.position.set(d * p[0], d * p[1], d * p[2]); s.ctl.target.set(0, ty, 0); s.ctl.update(); s.dirty = true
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
      {cfg.v3 === 'vol' && info && (cfg.wSurf || cfg.wVol || cfg.wFlow) && (
        <div className="absolute left-3 top-3 max-w-xs rounded-lg border bg-card/90 p-2.5 text-xs shadow-sm backdrop-blur">
          <div className="mb-1 font-semibold text-[#1d4ed8]">Nappe</div>
          {info.i !== null && info.az !== null ? <div>Gradient moyen i ≈ <b className="num">{fmtNum(info.i * 100, 2)} %</b> · écoulement vers <b>{dirOf(info.az)}</b> ({fmtNum(info.az, 0)}°)</div> : <div className="text-muted-foreground">Gradient : 3 sondages avec nappe au moins.</div>}
          <div>Volume saturé du modèle ≈ <b className="num">{fmtNum(info.Vsat, 0)} m³</b></div>
          <div>Volume d’eau ≈ <b className="num">{fmtNum(info.Vsat * cfg.npor, 0)} m³</b> <span className="text-muted-foreground">(porosité n = {fmtNum(cfg.npor, 2)})</span></div>
          {!info.allZt && <div className="mt-1 text-warning">Cotes de tête incomplètes : charges estimées d’après les profondeurs.</div>}
          <div className="mt-1 text-[11px] text-muted-foreground">Estimation sur le bloc interpolé, à confirmer par une étude hydrogéologique.</div>
        </div>
      )}
    </div>
  )
}
void rampCss
const dirOf = (az: number) => ['le nord', 'le nord-est', 'l’est', 'le sud-est', 'le sud', 'le sud-ouest', 'l’ouest', 'le nord-ouest'][Math.round(az / 45) % 8]
