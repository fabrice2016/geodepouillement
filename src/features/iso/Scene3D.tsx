import * as React from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Card } from '@/components/ui/card'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Field } from '@/components/common'
import { depthMax } from '@/core/calc'
import { ok } from '@/core/geocore'
import { posOf } from '@/features/pages/Plan'
import { pointsOf, ramp, rampCss, type ParamOpt } from './field'
import type { Project, Sondage } from '@/core/types'
import { fmtNum } from '@/lib/utils'

export default function Scene3D({ project, list, opt }: { project: Project; list: Sondage[]; opt?: ParamOpt }) {
  const mount = React.useRef<HTMLDivElement>(null)
  const [ve, setVe] = React.useState(1)
  const [color, setColor] = React.useState<'lith' | 'param'>('lith')
  const [labels, setLabels] = React.useState(true)
  const [ngf, setNgf] = React.useState(false)
  const [tip, setTip] = React.useState<string>('')
  const stateRef = React.useRef<{ cam?: THREE.PerspectiveCamera; ctl?: OrbitControls }>({})

  const range = React.useMemo(() => {
    if (!opt) return null
    let mn = Infinity, mx = -Infinity
    list.forEach((s) => pointsOf(project, s, opt).forEach((p) => { mn = Math.min(mn, p.v); mx = Math.max(mx, p.v) }))
    return isFinite(mn) ? { mn, mx } : null
  }, [project, list, opt])

  React.useEffect(() => {
    const el = mount.current!
    const w = el.clientWidth, h = el.clientHeight
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    renderer.setSize(w, h)
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(40, w / h, 0.1, 5000)
    scene.add(new THREE.AmbientLight(0xffffff, 0.75))
    const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(60, 120, 80); scene.add(sun)

    const pos = list.map((s) => ({ s, ...posOf(project, s) }))
    const cx = pos.reduce((a, p) => a + p.x, 0) / (pos.length || 1), cy = pos.reduce((a, p) => a + p.y, 0) / (pos.length || 1)
    const extent = Math.max(30, ...pos.map((p) => Math.hypot(p.x - cx, p.y - cy)))
    const maxD = Math.max(5, ...list.map(depthMax))
    const ztop = (s: Sondage) => (ngf && ok(s.zt) ? s.zt : 0)
    const zref = ngf ? Math.max(0, ...list.map((s) => (ok(s.zt) ? s.zt : 0))) : 0
    const Y = (s: Sondage, d: number) => (ztop(s) - d - zref) * ve // vers le bas = négatif
    const rad = Math.max(0.8, extent / 28)

    const grid = new THREE.GridHelper(extent * 3, 12, 0x888888, 0xcccccc)
    grid.position.y = 0.01; (grid.material as THREE.Material).opacity = 0.35; (grid.material as THREE.Material).transparent = true
    scene.add(grid)
    const labelEls: { el: HTMLDivElement; v: THREE.Vector3 }[] = []
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'; el.appendChild(host)

    pos.forEach(({ s, x, y }) => {
      const g = new THREE.Group()
      g.position.set(x - cx, 0, -(y - cy))
      s.strata.forEach((t) => {
        const hgt = Math.max(0.05, (t.base - t.top) * ve)
        const l = project.layers.find((q) => q.id === t.layerId)
        const geo = new THREE.CylinderGeometry(rad, rad, hgt, 20)
        const mat = new THREE.MeshLambertMaterial({ color: l?.color ?? '#ccc', transparent: color === 'param', opacity: color === 'param' ? 0.35 : 1 })
        const m = new THREE.Mesh(geo, mat)
        m.position.y = (Y(s, t.top) + Y(s, t.base)) / 2
        g.add(m)
      })
      if (color === 'param' && opt && range) {
        pointsOf(project, s, opt, 0.5).forEach((p) => {
          const [r, gg, b] = ramp((p.v - range.mn) / (range.mx - range.mn || 1))
          const m = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.75, 12, 10), new THREE.MeshLambertMaterial({ color: new THREE.Color(`rgb(${r},${gg},${b})`) }))
          m.position.set(rad * 1.1, Y(s, p.z), 0)
          g.add(m)
        })
      }
      if (ok(s.nappe)) {
        const d = new THREE.Mesh(new THREE.CylinderGeometry(rad * 2.6, rad * 2.6, 0.12, 28), new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.55 }))
        d.position.y = Y(s, s.nappe)
        g.add(d)
      }
      scene.add(g)
      const lab = document.createElement('div')
      lab.textContent = s.name
      lab.style.cssText = 'position:absolute;font:600 11px Inter,system-ui,sans-serif;color:hsl(var(--foreground));text-shadow:0 0 3px hsl(var(--background)),0 0 3px hsl(var(--background));transform:translate(-50%,-100%)'
      host.appendChild(lab)
      labelEls.push({ el: lab, v: new THREE.Vector3(x - cx, ztop(s) * ve - zref * ve + 1.5, -(y - cy)) })
    })

    const d = extent * 2.6 + maxD
    cam.position.set(d * 0.8, d * 0.6, d * 0.9)
    const ctl = new OrbitControls(cam, renderer.domElement)
    ctl.target.set(0, -maxD * ve * 0.4, 0)
    ctl.enableDamping = true
    ctl.update()
    stateRef.current = { cam, ctl }
    let raf = 0
    const tmp = new THREE.Vector3()
    const loop = () => {
      raf = requestAnimationFrame(loop)
      ctl.update()
      renderer.render(scene, cam)
      const W = renderer.domElement.clientWidth, H = renderer.domElement.clientHeight
      labelEls.forEach(({ el: e, v }) => { tmp.copy(v).project(cam); const vis = labels && tmp.z < 1; e.style.display = vis ? 'block' : 'none'; e.style.left = `${(tmp.x * 0.5 + 0.5) * W}px`; e.style.top = `${(-tmp.y * 0.5 + 0.5) * H}px` })
    }
    loop()
    const ro = new ResizeObserver(() => { const W = el.clientWidth, H = el.clientHeight; renderer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix() })
    ro.observe(el)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); renderer.dispose()
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mt = m.material as THREE.Material | undefined; mt?.dispose?.() })
      el.removeChild(renderer.domElement); el.removeChild(host)
    }
  }, [project, list, ve, color, ngf, opt, range, labels])
  React.useEffect(() => setTip('Glisser : tourner · molette : zoom · clic droit : déplacer'), [])

  return (
    <div className="space-y-3">
      <Card className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Couleur des tubes"><ToggleGroup type="single" value={color} onValueChange={(v) => v && setColor(v as any)}><ToggleGroupItem value="lith">Lithologie</ToggleGroupItem><ToggleGroupItem value="param" disabled={!opt}>Paramètre</ToggleGroupItem></ToggleGroup></Field>
        <Field label={`Exagération verticale : × ${ve}`}><Slider min={0.5} max={4} step={0.5} value={[ve]} onValueChange={(v) => setVe(v[0])} /></Field>
        <label className="flex items-center gap-2 self-end text-sm"><Switch checked={labels} onCheckedChange={setLabels} /> Noms des sondages</label>
        <label className="flex items-center gap-2 self-end text-sm"><Switch checked={ngf} onCheckedChange={setNgf} /> Altitudes NGF (si têtes renseignées)</label>
      </Card>
      <Card className="relative overflow-hidden">
        <div ref={mount} className="relative h-[560px] w-full bg-gradient-to-b from-muted/40 to-background" />
        {color === 'param' && opt && range && (
          <div className="absolute bottom-3 right-3 rounded-lg border bg-card/90 p-2 text-xs shadow-sm backdrop-blur">
            <div className="mb-1 font-medium">{opt.param.l} ({opt.unit})</div>
            <div className="h-2.5 w-40 rounded" style={{ background: `linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map(rampCss).join(',')})` }} />
            <div className="mt-0.5 flex justify-between text-muted-foreground"><span>{fmtNum(range.mn, 2)}</span><span>{fmtNum(range.mx, 2)}</span></div>
          </div>
        )}
        <div className="absolute bottom-3 left-3 rounded bg-card/80 px-2 py-1 text-[11px] text-muted-foreground backdrop-blur">{tip}</div>
      </Card>
    </div>
  )
}
