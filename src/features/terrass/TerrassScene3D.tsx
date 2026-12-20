import * as React from 'react'
import { exportImage } from '@/features/iso/shared'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Box, Download, LocateFixed } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { groupColor } from '@/core/calc'
import { fmtNum } from '@/lib/utils'
import type { Project } from '@/core/types'
import { bordDe, decoupe, distPoly, echantillon, echantillonCote, surfaces, type Modele } from './modele'
import { dansPolygone } from '@/core/emprise'
import { etatElev, usePhase, usePhasage, usePhases } from './phasage'
import { H_ACRO, hToit, libelleElev } from '@/core/elevation'
import { figMask, useFigKey, type FigMask } from '@/lib/figures'
import { fbm, vn } from '@/features/iso/texPaint'

/** Texture de terre végétale vue de dessus (herbe et plages de terre nue), même dessin que la 3D réaliste des iso-valeurs ; calculée une fois */
let texHerbe: THREE.CanvasTexture | null = null
function herbe(): THREE.CanvasTexture {
  if (texHerbe) return texHerbe
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S
  const g = cv.getContext('2d')!, im = g.createImageData(S, S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const big = fbm(x * 0.006, y * 0.006, 3), mid = fbm(x * 0.03, y * 0.03, 3), fine = vn(x * 0.8, y * 0.8), bare = fbm(x * 0.012 + 40, y * 0.012, 3)
    const t = Math.max(0, Math.min(1, 0.35 + big * 0.8 + (mid - 0.5) * 0.5))
    let r = 52 + 62 * t, gg = 100 + 74 * t, b = 30 + 24 * t
    const kk = 0.78 + 0.5 * fine; r *= kk; gg *= kk; b *= kk
    if (bare > 0.64) { const u = Math.min(1, (bare - 0.64) * 7), q = 0.85 + 0.3 * mid; r = r * (1 - u) + 150 * u * q; gg = gg * (1 - u) + 120 * u * q; b = b * (1 - u) + 78 * u * q }
    im.data.set([r, gg, b, 255], (y * S + x) * 4)
  }
  g.putImageData(im, 0, 0)
  texHerbe = new THREE.CanvasTexture(cv); texHerbe.colorSpace = THREE.SRGBColorSpace; texHerbe.anisotropy = 4
  return texHerbe
}
import { useUI } from '@/store/ui'
import { useProjetAffiche } from '@/lib/useAffiche'

/**
 * Matériau d'une couche avec son figuré géologique : texture répétée (couleur de la couche, encre plus sombre),
 * projetée en coordonnées du monde selon la face (dessus : plan horizontal ; parois : plan vertical), sans coordonnées de texture.
 * `tile` : taille d'un motif dans la scène (m).
 */
/** grain du béton (bruit de valeur multi-échelles + bullage), partagé par toutes les scènes */
let grainTex: THREE.CanvasTexture | null = null
function grainBeton(): THREE.CanvasTexture {
  if (grainTex) return grainTex
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N
  const g = cv.getContext('2d')!, im = g.createImageData(N, N)
  let sd = 12345; const rnd = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  // bruit de valeur périodique : quelques octaves lissées
  const oct = (c: number) => { const v = Array.from({ length: c * c }, rnd); return (x: number, y: number) => {
    const fx = (x / N) * c, fy = (y / N) * c, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j, s2 = (t: number) => t * t * (3 - 2 * t)
    const at = (a: number, b: number) => v[((b + c) % c) * c + ((a + c) % c)]
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * s2(u), bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s2(u)
    return top + (bot - top) * s2(w) } }
  const o1 = oct(4), o2 = oct(16), o3 = oct(64)
  const h = new Float32Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = 0.5 * o1(x, y) + 0.3 * o2(x, y) + 0.2 * o3(x, y) + (rnd() - 0.5) * 0.18
  // bullage : petites cavités sombres
  for (let k = 0; k < 520; k++) { const cx = rnd() * N, cy = rnd() * N, r = 0.6 + rnd() * rnd() * 2.2
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) { const q = ((y + N) % N) * N + ((x + N) % N); h[q] -= 0.55 * (1 - d / r) } } }
  for (let i = 0; i < N * N; i++) { const v = Math.max(0, Math.min(255, Math.round(255 * (0.8 + 0.22 * (h[i] - 0.5))))); im.data.set([v, v, v, 255], i * 4) }
  g.putImageData(im, 0, 0)
  grainTex = new THREE.CanvasTexture(cv); grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping; grainTex.colorSpace = THREE.NoColorSpace; grainTex.anisotropy = 4
  return grainTex
}

/**
 * Béton : matériau physique mat (rugosité), grain procédural projeté en coordonnées du monde selon la face
 * (pas de coordonnées de texture), relief léger par perturbation de la normale.
 */
function matBeton(color: string, clip: THREE.Plane[], ve: number): THREE.MeshStandardMaterial {
  const ma = new THREE.MeshStandardMaterial({ color, map: grainBeton(), roughness: 0.92, metalness: 0, side: THREE.DoubleSide, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  ma.onBeforeCompile = (sh) => {
    sh.uniforms.uGr = { value: new THREE.Vector2(1 / 1.6, 1 / ve) } // un motif tous les 1,6 m ; la cote est ramenée à l'échelle réelle
    sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWNorm;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * objectNormal);')
    sh.fragmentShader = 'uniform vec2 uGr;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
      vec3 an = abs(vWNorm);
      vec3 wp = vec3(vWPos.x, vWPos.y * uGr.y, vWPos.z);
      vec2 pf = an.y > 0.6 ? wp.xz : (an.x > an.z ? vec2(wp.z, -wp.y) : vec2(wp.x, -wp.y));
      float gH = texture2D(map, pf * uGr.x).r;
      diffuseColor.rgb *= gH * 1.12;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * (1.18 - 0.35 * gH), 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec2 dH = vec2(dFdx(gH), dFdy(gH)) * 0.9;
        vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
        vec3 R1 = cross(sY, normal), R2 = cross(normal, sX);
        float det = dot(sX, R1);
        normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2));
      }`)
  }
  ma.customProgramCacheKey = () => 'beton-terrass'
  return ma
}

function matFigure(color: string, fig: FigMask, tile: number, clip: THREE.Plane[]): THREE.MeshLambertMaterial {
  const cv = document.createElement('canvas'); cv.width = fig.w; cv.height = fig.h
  const g = cv.getContext('2d')!, im = g.createImageData(fig.w, fig.h)
  const c = new THREE.Color(color), r = c.r * 255, gg = c.g * 255, b = c.b * 255, k = 0.42 // encre : la couleur assombrie
  for (let i = 0; i < fig.w * fig.h; i++) { const t = fig.a[i] / 255; im.data.set([r * (1 - t * (1 - k)), gg * (1 - t * (1 - k)), b * (1 - t * (1 - k)), 255], i * 4) }
  g.putImageData(im, 0, 0)
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
  const ma = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  const sx = 1 / tile, sy = fig.w / fig.h / tile
  ma.onBeforeCompile = (sh) => {
    sh.uniforms.uFig = { value: new THREE.Vector2(sx, sy) }
    sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWNorm;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * objectNormal);')
    sh.fragmentShader = 'uniform vec2 uFig;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 an = abs(vWNorm);
      vec2 pf = an.y > 0.6 ? vWPos.xz : (an.x > an.z ? vec2(vWPos.z, -vWPos.y) : vec2(vWPos.x, -vWPos.y));
      diffuseColor *= texture2D(map, pf * uFig);`)
  }
  ma.customProgramCacheKey = () => 'figure-terrass'
  ma.userData.col = color // couleur de la couche, pour l'export glTF (la texture ne suit pas : pas de coordonnées UV)
  return ma
}

/** Garde la partie x ≤ c d'une soupe de triangles (coordonnées du monde), triangles coupés net sur le plan */
type Pt = [number, number]
/** point dans un polygone (règle pair-impair) */
const dansPoly = (P: Pt[], x: number, y: number) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
/** coupe un polygone convexe par la droite (a, b) : morceaux de part et d'autre */
const scinde = (G: Pt[], a: Pt, b: Pt): Pt[][] => {
  const sd = (p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
  const L: Pt[] = [], R: Pt[] = []
  for (let i = 0; i < G.length; i++) {
    const p = G[i], q = G[(i + 1) % G.length], sp = sd(p), sq = sd(q)
    if (sp >= 0) L.push(p); if (sp <= 0) R.push(p)
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq), x: Pt = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; L.push(x); R.push(x) }
  }
  return [L, R].filter((P) => P.length >= 3 && Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) > 1e-10)
}
/**
 * Herbe : dans les mailles traversées par le contour d'un soutènement, la maille est découpée par les côtés du contour
 * (morceaux convexes entièrement dedans ou dehors) et seuls les morceaux hors des emprises sont gardés. Ailleurs, découpe usuelle.
 */
function herbeExacte(m: { x0: number; y0: number; step: number; nx: number; ny: number }, f: ArrayLike<number>, polys: Pt[][], murs: Pt[][]): Pt[][] {
  if (!murs.length) return polys
  const { x0, y0, step, nx, ny } = m, W = nx + 1, eps = 1e-9
  const cellule = (P: Pt[]) => { let cx = 0, cy = 0; for (const p of P) { cx += p[0]; cy += p[1] } cx /= P.length; cy /= P.length; return [Math.min(nx - 1, Math.max(0, Math.floor((cx - x0) / step))), Math.min(ny - 1, Math.max(0, Math.floor((cy - y0) / step)))] }
  // côtés des contours qui touchent chaque maille
  const cotes = new Map<number, [Pt, Pt][]>()
  for (const P of murs) for (let r = 0; r < P.length; r++) {
    const a = P[r], b = P[(r + 1) % P.length]
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - x0) / step - eps)), i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0]) - x0) / step + eps))
    const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - y0) / step - eps)), j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1]) - y0) / step + eps))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const sq: Pt[] = [[x0 + i * step, y0 + j * step], [x0 + (i + 1) * step, y0 + j * step], [x0 + (i + 1) * step, y0 + (j + 1) * step], [x0 + i * step, y0 + (j + 1) * step]]
      if (scinde(sq, a, b).length < 2) continue // la droite ne traverse pas la maille
      const k = j * nx + i; (cotes.get(k) ?? cotes.set(k, []).get(k)!).push([a, b])
    }
  }
  if (!cotes.size) return polys
  const out = polys.filter((P) => { const [i, j] = cellule(P); return !cotes.has(j * nx + i) })
  const dehors = (x: number, y: number) => murs.every((P) => !dansPoly(P, x, y))
  for (const [k, cs] of cotes) {
    const i = k % nx, j = (k - i) / nx, id = [j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i]
    const sq: Pt[] = [[x0 + i * step, y0 + j * step], [x0 + (i + 1) * step, y0 + j * step], [x0 + (i + 1) * step, y0 + (j + 1) * step], [x0 + i * step, y0 + (j + 1) * step]]
    // herbe prévue dans cette maille côté terrain (au moins un nœud hors emprise avec herbe), sinon rien
    if (!id.some((n, q) => f[n] >= 0 && dehors(sq[q][0], sq[q][1]))) continue
    let morceaux: Pt[][] = [sq]
    for (const [a, b] of cs) morceaux = morceaux.flatMap((G) => { const S = scinde(G, a, b); return S.length ? S : [G] })
    for (const G of morceaux) { const c = G.reduce((s, p) => [s[0] + p[0] / G.length, s[1] + p[1] / G.length], [0, 0]); if (dehors(c[0], c[1])) out.push(G) }
  }
  return out
}

function coupeX(g: THREE.BufferGeometry, c: number): THREE.BufferGeometry {
  const p = g.attributes.position.array, out: number[] = []
  const P = (i: number) => [p[i], p[i + 1], p[i + 2]]
  const lerp = (a: number[], b: number[]) => { const t = (c - a[0]) / (b[0] - a[0]); return [c, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }
  for (let i = 0; i < p.length; i += 9) {
    const T = [P(i), P(i + 3), P(i + 6)], poly: number[][] = []
    for (let k = 0; k < 3; k++) {
      const a = T[k], b = T[(k + 1) % 3], ia = a[0] <= c, ib = b[0] <= c
      if (ia) poly.push(a)
      if (ia !== ib) poly.push(lerp(a, b))
    }
    for (let k = 1; k + 1 < poly.length; k++) out.push(...poly[0], ...poly[k], ...poly[k + 1])
  }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.dispose(); return r
}

const DAL_EP = 0.15 // épaisseur figurée du dallage / plancher (m)
/** retrait de la semelle filante depuis le contour quand le bord est un soutènement (voile de 20 cm + jeu) */
const FIL_SOUT = 0.25
/** épaisseur du soutènement (m) */
const EP_PAROI = 0.2
const C = { deb: '#fb923c', rem: '#4ade80', sub: '#d6d3d1', cf: '#e7d8b5', dal: '#dcd8d0', sem: '#97938b', gb: '#d8cfbd', fou: '#fed7aa', nappe: '#3b82f6', sd: '#1e293b', sol: '#d6c7a1', mur: '#cbd5e1', paroi: '#b4b0a8', contre: '#a08261', beton: '#d4d0c8', poteau: '#bfbab0', poutre: '#aaa59b', plancher: '#94a3b8', toit: '#b45309' }

/** Bloc 3D des terrassements : couches de sol, déblais retirés, purges, remblais, fouilles, fondations et dallage selon la phase */
export default function TerrassScene3D({ project: projetBrut, m, hSem }: { project: Project; m: Modele; hSem: number }) {
  const project = useProjetAffiche(projetBrut) // nom et couleur de la formation en mode Stratigraphie
  const phase = usePhase(), { vides, vs } = usePhasage(), ph = phase === 0 ? 8 : phase, phases = usePhases(), EL = etatElev(phase, phases) // EL : niveaux montés (phases d'élévation)
  const host = React.useRef<HTMLDivElement>(null), labHost = React.useRef<HTMLDivElement>(null)
  const [sans3d, setSans3d] = React.useState('')
  const st = React.useRef<{ gl?: THREE.WebGLRenderer; sun?: THREE.DirectionalLight; sc?: THREE.Scene; cam?: THREE.PerspectiveCamera; ctl?: OrbitControls; root?: THREE.Group; dirty?: boolean; labels: { el: HTMLDivElement; v: THREE.Vector3 }[]; plane: THREE.Plane; placed?: boolean }>({ labels: [], plane: new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6) })
  const [ve, setVe] = React.useState(() => Number(localStorage.getItem('gd.terrass.ve')) || 2)
  // découpe du bloc (% de la largeur, d'ouest en est), mémorisée dans le navigateur
  const [cut, setCutE] = React.useState(() => { const v = Number(localStorage.getItem('gd.terrass.cut')); return v >= 5 && v <= 100 ? v : 100 })
  const setCut = (v: number) => { setCutE(v); try { localStorage.setItem('gd.terrass.cut', String(v)) } catch { /* stockage indisponible */ } }
  // interrupteurs d'affichage, mémorisés dans le navigateur (poteaux de l'ossature masqués par défaut)
  const [voir, setVoirE] = React.useState(() => {
    const d = { sd: true, nappe: true, lab: true, fig: true, herbe: true, pot: false }
    try { return { ...d, ...JSON.parse(localStorage.getItem('gd.terrass.voir') ?? '{}') } as typeof d } catch { return d }
  })
  const setVoir = (v: typeof voir) => { setVoirE(v); try { localStorage.setItem('gd.terrass.voir', JSON.stringify(v)) } catch { /* stockage indisponible */ } }
  // figurés géologiques des couches (ceux des coupes imprimables, sinon déduits du nom), chargés à part
  const figKey = useFigKey() // figuré de la couche (une formation = un figuré en mode Stratigraphie)
  // cadrage mémorisé par ouvrage (choix « Maison T3 », « Maison T4 »… ou tous les ouvrages)
  const ouvrage = useUI((s) => s.groupFilter)
  const cleCam = React.useRef('')
  cleCam.current = 'gd.terrass.cam.' + (ouvrage || 'tous')
  React.useEffect(() => { st.current.placed = false; st.current.dirty = true }, [ouvrage]) // nouvel ouvrage : reprendre son propre cadrage
  const [figs, setFigs] = React.useState<Record<string, FigMask | null>>({})
  React.useEffect(() => {
    let live = true
    void Promise.all(project.layers.map(async (l) => { const k = figKey(l.id); return [l.id, k ? await figMask(k) : null] as const }))
      .then((r) => { if (live) setFigs(Object.fromEntries(r)) })
    return () => { live = false }
  }, [project.layers, figKey])
  const garde = (v: number) => { setVe(v); try { localStorage.setItem('gd.terrass.ve', String(v)) } catch { /* stockage indisponible */ } }

  // moteur : créé une fois
  React.useEffect(() => {
    const el = host.current!
    const w = el.clientWidth, h = el.clientHeight
    // WebGL indisponible (carte graphique saturée ou désactivée) : message dans la vue au lieu d'une erreur sur toute la page
    let gl: THREE.WebGLRenderer
    try { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }) } catch { setSans3d('La 3D ne peut pas s’afficher : le navigateur refuse WebGL (carte graphique occupée ou désactivée). Fermez d’autres onglets 3D puis rechargez la page.'); return }
    gl.setPixelRatio(Math.min(1.5, window.devicePixelRatio)); gl.setSize(w, h); gl.localClippingEnabled = true
    // ombres portées douces : les ouvrages se posent sur le terrain (mise au point dans Blender)
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap
    el.appendChild(gl.domElement)
    const perdu = (e: Event) => { e.preventDefault(); setSans3d('La 3D s’est interrompue (contexte graphique perdu). Rechargez la page pour la retrouver.') }
    gl.domElement.addEventListener('webglcontextlost', perdu)
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, w / h, 0.1, 10000)
    sc.add(new THREE.HemisphereLight(0xf2f6ff, 0xd8cdb8, 0.5)) // ciel légèrement bleuté, rebond chaud du sol
    const sun = new THREE.DirectionalLight(0xffffff, 1.12); sun.position.set(-60, 140, 90); sc.add(sun, sun.target)
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3
    const fill = new THREE.DirectionalLight(0xffffff, 0.3); fill.position.set(80, 60, -70); sc.add(fill) // contre-jour : les faces à l'ombre restent lisibles
    const ctl = new OrbitControls(cam, gl.domElement); ctl.enableDamping = true
    // cadrage mémorisé dans le navigateur (position de la caméra et point visé), enregistré quand la vue s'arrête de bouger
    let tCam = 0
    ctl.addEventListener('change', () => {
      st.current.dirty = true
      clearTimeout(tCam)
      tCam = window.setTimeout(() => { try { localStorage.setItem(cleCam.current, JSON.stringify([...cam.position.toArray(), ...ctl.target.toArray()])) } catch { /* stockage indisponible */ } }, 400)
    })
    Object.assign(st.current, { gl, sun, sc, cam, ctl, dirty: true })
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
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); gl.domElement.removeEventListener('webglcontextlost', perdu); gl.dispose(); gl.forceContextLoss(); el.removeChild(gl.domElement) } // contexte libéré tout de suite : pas d'accumulation en changeant d'onglet
  }, [])

  // découpe
  // le bloc est construit jusqu'à la colonne de découpe (face coupée fermée, aux couleurs des couches) ; le plan coupe le reste
  const icut = cut >= 100 ? m.nx : Math.max(1, Math.round((m.nx * cut) / 100))
  /** découpe aimantée : position (en % de la largeur) de l'axe de chaque fondation de sondage */
  const aimants = React.useMemo(() => m.plots.map((p) => ({ nom: p.nom, v: (100 * Math.round((p.x - m.x0) / m.step)) / m.nx })).filter((a) => a.v >= 5 && a.v < 100), [m])
  const surSemelle = cut < 100 ? aimants.find((a) => Math.abs(a.v - cut) < 1e-6) : undefined
  const clavier = React.useRef(false)
  /**
   * Aimant : à moins d'un demi-pas de l'axe d'une fondation, la découpe s'y arrête. En glissant, elle y reste tant que le curseur
   * n'en est pas écarté de plus de 1,5 % ; au clavier, un pas suffit pour repartir.
   */
  const regleCut = (v: number) => {
    if (surSemelle && (clavier.current || Math.abs(v - surSemelle.v) <= 1.5)) { if (clavier.current) setCut(v); return }
    const a = aimants.reduce<(typeof aimants)[number] | null>((b, x) => (x !== surSemelle && Math.abs(x.v - v) <= 0.6 && (!b || Math.abs(x.v - v) < Math.abs(b.v - v)) ? x : b), null)
    setCut(a ? a.v : v)
  }
  React.useEffect(() => { st.current.plane.constant = icut >= m.nx ? 1e6 : -(m.nx * m.step) / 2 + icut * m.step + 1e-3; st.current.dirty = true }, [icut, m])

  // contenu : reconstruit à chaque changement de phase ou de réglage
  React.useEffect(() => {
    const S0 = st.current, labs = labHost.current!
    if (!S0.sc) return
    const sc = S0.sc
    if (S0.root) { sc.remove(S0.root); S0.root.traverse((o) => { const q = o as THREE.Mesh; q.geometry?.dispose(); (q.material as THREE.Material | undefined)?.dispose?.() }) }
    labs.innerHTML = ''; S0.labels = []
    const root = new THREE.Group(); sc.add(root); S0.root = root
    const { x0, y0, step, nx, ny } = m, W1 = nx + 1
    const cx = x0 + (nx * step) / 2, cy = y0 + (ny * step) / 2, zref = m.zMax
    const X = (x: number) => x - cx, Z = (y: number) => -(y - cy), Y = (z: number) => (z - zref) * ve
    const clip = [S0.plane]
    const mat = (c: string, op = 1, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...extra })
    const BETON = new Set([C.sem, C.gb, C.poteau, C.poutre, C.beton, C.paroi, C.dal])
    /** matériau d'un élément : béton réaliste pour les ouvrages coulés, couleur unie sinon */
    const matO = (c: string, extra: THREE.MeshLambertMaterialParameters = {}) => BETON.has(c) ? Object.assign(matBeton(c, clip, ve), extra.clippingPlanes ? { clippingPlanes: extra.clippingPlanes } : {}) : mat(c, 1, extra)
    const add = (pos: number[], ma: THREE.Material, order = 0, edges?: string) => {
      if (!pos.length) return
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
      const me = new THREE.Mesh(g, ma); me.renderOrder = order; root.add(me)
      if (edges) { const eg = new THREE.EdgesGeometry(g, 40); root.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: edges, transparent: true, opacity: 0.5, clippingPlanes: clip }))) }
    }
    /**
     * Volume entre deux surfaces de la grille, fermé par des parois là où il s'arrête.
     * Les cellules traversées par une ligne de rupture sont découpées exactement sur cette ligne (carrés marchants)
     * au lieu d'être pliées en diagonale : pas de marches d'escalier. Sur la ligne, les cotes sont recalculées (at) :
     *  · « bord » : pied ou tête du talus sur le fond de forme plein → fond de forme de l'emprise ;
     *  · « dedans » : contour de l'emprise → terrain naturel intact (crête du déblai, pied du remblai).
     * keep : ne garder que l'intérieur (côté ≥ 0).
     */
    type Env = { tn: number; des: number; purge: number; S: number[]; k: number; /** fond de la fouille de fondation la plus proche (phases 5–6) */ zp: number }
    type Cut = { f: ArrayLike<number>; kind: 'bord' | 'dedans' | 'epais' | 'fosse'; keep?: boolean; /** coupe nette : paroi verticale tracée sur le contour exact, pas sur la grille */ net?: boolean }
    type V = { gx: number; gy: number; t: number; b: number; f: number[]; e: Env; /** point du contour d'un soutènement (paroi verticale) */ fal?: 'bord' | 'dedans' }
    let zF: Float32Array | null = null // fond de fouille au nœud (fouille la plus proche), défini plus bas
    const envAt = (n: number): Env => ({ tn: m.tn[n], des: m.des[n], purge: m.purge[n], S: m.S.map((q) => q[n]), k: m.emp[n], zp: zF ? zF[n] : 1e9 })
    /** angles des contours (coordonnées de grille) : le contour exact passe par eux, pas en diagonale dans la maille */
    const coins = m.emps.map((e) => e.pts.map(([x, y]) => [(x - x0) / step, (y - y0) / step] as [number, number]))
    /** intersection du segment (a → b) avec le contour : paramètre u le plus proche de u0, ou null */
    const passeContour = (ax: number, ay: number, bx: number, by: number, P0: [number, number][], u0: number): number | null => {
      let best: number | null = null
      for (let r = 0; r < P0.length; r++) {
        const [cx, cy] = P0[r], [dx, dy] = P0[(r + 1) % P0.length], ex = bx - ax, ey = by - ay, fx = dx - cx, fy = dy - cy
        const den = ex * fy - ey * fx
        if (Math.abs(den) < 1e-12) continue
        const u = ((cx - ax) * fy - (cy - ay) * fx) / den, w = ((cx - ax) * ey - (cy - ay) * ex) / den
        if (u < -1e-6 || u > 1 + 1e-6 || w < -1e-6 || w > 1 + 1e-6) continue
        if (best === null || Math.abs(u - u0) < Math.abs(best - u0)) best = Math.min(1, Math.max(0, u))
      }
      return best
    }
    /** contour vertical : soutènement (talus quasi nul) */
    const falaise = (kind: Cut['kind'], k: number) => (kind === 'bord' || kind === 'dedans') && k >= 0 && m.emps[k].pen <= 0.01
    const prism = (T: ArrayLike<number>, B: ArrayLike<number>, inc: (n: number) => boolean = () => true, min = 0.01, cuts0: Cut[] = [], at?: (e: Env) => [number, number]) => {
      const out: number[] = []
      // biseau : là où le volume s'amincit jusqu'à disparaître, les cellules sont découpées sur l'épaisseur nulle (bord lisse)
      const EPS = 0.003
      const cuts: Cut[] = min >= 0 ? [{ f: Array.from({ length: T.length }, (_, n) => (Number.isNaN(T[n] - B[n]) ? -1 : T[n] - B[n] - EPS)), kind: 'epais', keep: true }, ...cuts0] : cuts0
      const th = (n: number) => T[n] - B[n]
      const ids = (i: number, j: number) => { const a = j * W1 + i; return [a, a + 1, a + W1 + 1, a + W1] }
      const bad = (n: number) => !inc(n) || Number.isNaN(T[n]) || Number.isNaN(B[n])
      const keepOut = (c: number[]) => cuts.some((k) => k.keep && c.every((n) => k.f[n] < 0))
      const mixed = (c: number[]) => cuts.some((k) => { const sg = c.map((n) => k.f[n] >= 0); return sg.some(Boolean) && !sg.every(Boolean) })
      const present = (i: number, j: number, sansNet = false) => {
        if (i < 0 || j < 0 || i >= icut || i >= nx || j >= ny) return false
        const c = ids(i, j)
        if (c.some(bad) || (sansNet ? cuts.some((k) => k.keep && !k.net && c.every((n) => k.f[n] < 0)) : keepOut(c))) return false
        return mixed(c) || Math.max(...c.map(th)) > (min >= 0 ? EPS : min)
      }
      const P = (i: number, j: number, top: boolean) => { const n = j * W1 + i; out.push(X(x0 + i * step), Y(top ? T[n] : Math.min(B[n], T[n])), Z(y0 + j * step)) }
      const wall = (a: [number, number], b: [number, number]) => { P(a[0], a[1], true); P(b[0], b[1], true); P(b[0], b[1], false); P(a[0], a[1], true); P(b[0], b[1], false); P(a[0], a[1], false) }
      const pt = (v: V, top: boolean) => out.push(X(x0 + v.gx * step), Y(top ? v.t : Math.min(v.b, v.t)), Z(y0 + v.gy * step))
      const lerp = (p: number, q: number, u: number) => p + (q - p) * u
      /** coupe un polygone selon le signe du champ de rupture q : [côté ≥ 0, côté < 0] */
      const split = (poly: V[], q: number, kind: Cut['kind'], garde = false): [V[], V[]] => {
        const pos: V[] = [], neg: V[] = [], xs: [V, V][] = []
        for (let r = 0; r < poly.length; r++) {
          const A = poly[r], Bv = poly[(r + 1) % poly.length], fa = A.f[q], fb = Bv.f[q]
          ;(fa >= 0 ? pos : neg).push(A)
          if ((fa >= 0) !== (fb >= 0)) {
            const dIn = fa >= 0 ? A : Bv, k = dIn.e.k >= 0 ? dIn.e.k : A.e.k >= 0 ? A.e.k : Bv.e.k
            let u = fa / (fa - fb)
            // contour exact : point de passage calculé sur le polygone de l'emprise (l'interpolation du champ se trompe près d'un angle)
            if (k >= 0 && (kind === 'dedans' || (kind === 'bord' && m.emps[k].pen <= 0.01))) { const ue = passeContour(A.gx, A.gy, Bv.gx, Bv.gy, coins[k], u); if (ue !== null) u = ue }
            const tn = lerp(A.e.tn, Bv.e.tn, u)
            const des = kind === 'bord' && k >= 0 ? m.emps[k].zFF : kind === 'dedans' ? (k >= 0 && m.emps[k].pen <= 0.01 ? m.emps[k].zFF : tn) : lerp(A.e.des, Bv.e.des, u) // contre un soutènement, le contour est vertical : plateforme à pleine hauteur
            const e: Env = { tn, des, purge: lerp(A.e.purge, Bv.e.purge, u), S: A.e.S.map((v, r2) => lerp(v, Bv.e.S[r2], u)), k, zp: lerp(A.e.zp, Bv.e.zp, u) }
            let [t, b] = kind !== 'epais' && kind !== 'fosse' && at ? at(e) : [lerp(A.t, Bv.t, u), lerp(A.b, Bv.b, u)]
            if (kind === 'epais') { e.des = lerp(A.e.des, Bv.e.des, u); t = b = Math.min(t, b) } // épaisseur nulle sur le biseau
            const X0: V = { gx: lerp(A.gx, Bv.gx, u), gy: lerp(A.gy, Bv.gy, u), t, b, f: A.f.map((v, r2) => lerp(v, Bv.f[r2], u)), e }
            // contre un soutènement, le contour est une paroi verticale : côté fouille le fond, côté terrain le sol intact
            // (sinon le sol descend en rampe sur une maille jusqu'au fond : couches en V sur la face coupée)
            if (!garde && at && falaise(kind, k)) {
              const eo: Env = { ...e, des: e.tn }, [to, bo] = at(eo)
              const Xo: V = { ...X0, t: to, b: bo, e: eo, fal: kind as 'bord' | 'dedans' }
              X0.fal = kind as 'bord' | 'dedans'; pos.push(X0); neg.push(Xo); xs.push([X0, Xo])
            } else { pos.push(X0); neg.push(X0); xs.push([X0, X0]) }
          }
        }
        // angle du contour dans la maille : la coupe passe par le sommet exact (sinon le coin est chanfreiné et un pan de sol
        // dépasse devant le voile). Contour exact : « dedans » toujours, « bord » seulement contre un soutènement (talus quasi nul)
        const X = xs.map((x) => x[0])
        if (X.length === 2 && (kind === 'dedans' || kind === 'bord')) {
          const k = X[0].e.k >= 0 ? X[0].e.k : X[1].e.k
          if (k >= 0 && (kind === 'dedans' || m.emps[k].pen <= 0.01)) {
            const conv = (P0: V[], gx: number, gy: number) => { let sg = 0; for (let r = 0; r < P0.length; r++) { const A = P0[r], Bv = P0[(r + 1) % P0.length], cr = (Bv.gx - A.gx) * (gy - A.gy) - (Bv.gy - A.gy) * (gx - A.gx); if (Math.abs(cr) < 1e-9) continue; if (sg === 0) sg = Math.sign(cr); else if (Math.sign(cr) !== sg) return false } return true }
            const [A, Bv] = X, cg = coins[k].find(([gx, gy]) => Math.abs((Bv.gx - A.gx) * (gy - A.gy) - (Bv.gy - A.gy) * (gx - A.gx)) > 1e-4 && conv(poly, gx, gy))
            if (cg) {
              const mid = (p0: number, q0: number) => (p0 + q0) / 2
              const e: Env = { ...A.e, tn: mid(A.e.tn, Bv.e.tn), S: A.e.S.map((v, r2) => mid(v, Bv.e.S[r2])), purge: mid(A.e.purge, Bv.e.purge), zp: mid(A.e.zp, Bv.e.zp) }
              const [t, b] = at ? at(e) : [mid(A.t, Bv.t), mid(A.b, Bv.b)]
              const C: V = { gx: cg[0], gy: cg[1], t, b, f: A.f.map((v, r2) => mid(v, Bv.f[r2])), e, fal: A.fal }
              let Co = C
              if (A.fal && at) { const eo: Env = { ...e, des: e.tn }, [to, bo] = at(eo); Co = { ...C, t: to, b: bo, e: eo } }
              // insertion entre les deux points de coupe (voisins dans chaque moitié), puis éventail depuis le sommet : moitié non convexe bien triangulée
              const ins = (L: V[], P1: V, P2: V, S: V) => { const i = L.indexOf(P1), j = L.indexOf(P2), n = L.length; const at0 = (i + 1) % n === j ? j : (j + 1) % n === i ? i : -1; if (at0 < 0) return L; const R = [...L.slice(0, at0), S, ...L.slice(at0)]; const c0 = R.indexOf(S); return [...R.slice(c0), ...R.slice(0, c0)] }
              return [ins(pos, A, Bv, C), ins(neg, xs[0][1], xs[1][1], Co)]
            }
          }
        }
        return [pos, neg]
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < Math.min(nx, icut); i++) {
        if (!present(i, j)) continue
        const c = ids(i, j)
        let finals: V[][] = []
        if (!mixed(c)) {
          P(i, j, true); P(i + 1, j, true); P(i + 1, j + 1, true); P(i, j, true); P(i + 1, j + 1, true); P(i, j + 1, true)
          P(i, j, false); P(i + 1, j + 1, false); P(i + 1, j, false); P(i, j, false); P(i, j + 1, false); P(i + 1, j + 1, false)
        } else {
          const G: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]
          let polys: V[][] = [c.map((n, q) => ({ gx: G[q][0], gy: G[q][1], t: T[n], b: B[n], f: cuts.map((k) => k.f[n]), e: envAt(n) }))]
          cuts.forEach((k, q) => {
            const nxt: V[][] = []
            for (const pl of polys) { const [ps, ng] = split(pl, q, k.kind, !!k.keep || !!k.net); if (ps.length >= 3) nxt.push(ps); if (!k.keep && ng.length >= 3) nxt.push(ng) }
            polys = nxt
          })
          finals = polys.filter((pl) => Math.max(...pl.map((v) => v.t - v.b)) > 1e-4)
          for (const pl of finals) {
            for (let q = 1; q + 1 < pl.length; q++) { pt(pl[0], true); pt(pl[q], true); pt(pl[q + 1], true); pt(pl[0], false); pt(pl[q + 1], false); pt(pl[q], false) }
            // paroi verticale du terrain contre un soutènement, sur le contour exact
            for (let r = 0; r < pl.length; r++) {
              const A = pl[r], Bv = pl[(r + 1) % pl.length]
              if (A.fal !== 'dedans' || Bv.fal !== 'dedans' || Math.max(A.t - A.b, Bv.t - Bv.b) <= 1e-4) continue
              pt(A, true); pt(Bv, true); pt(Bv, false); pt(A, true); pt(Bv, false); pt(A, false)
            }
            // paroi verticale sur le contour exact d'une coupe nette
            cuts.forEach((k, q) => {
              if (!k.net) return
              for (let r = 0; r < pl.length; r++) {
                const A = pl[r], Bv = pl[(r + 1) % pl.length]
                if (Math.abs(A.f[q]) > 1e-5 || Math.abs(Bv.f[q]) > 1e-5) continue
                pt(A, true); pt(Bv, true); pt(Bv, false); pt(A, true); pt(Bv, false); pt(A, false)
              }
            })
          }
        }
        // parois là où le volume s'arrête (bord du bloc, découpe, fin d'une couche). Maille traversée par un contour :
        // la paroi suit les morceaux découpés (contour exact), au lieu d'aller d'un nœud à l'autre (couches en V sur la face coupée)
        const paroi = (a: [number, number], b: [number, number], cle: 'gx' | 'gy', val: number) => {
          if (!finals.length) { wall(a, b); return }
          for (const pl of finals) for (let r = 0; r < pl.length; r++) {
            const A = pl[r], Bv = pl[(r + 1) % pl.length]
            if (Math.abs(A[cle] - val) > 1e-6 || Math.abs(Bv[cle] - val) > 1e-6) continue
            pt(A, true); pt(Bv, true); pt(Bv, false); pt(A, true); pt(Bv, false); pt(A, false)
          }
        }
        if (!present(i, j - 1) && !(mixed(c) && present(i, j - 1, true))) paroi([i, j], [i + 1, j], 'gy', j)
        if (!present(i + 1, j) && !(mixed(c) && present(i + 1, j, true))) paroi([i + 1, j], [i + 1, j + 1], 'gx', i + 1)
        if (!present(i, j + 1) && !(mixed(c) && present(i, j + 1, true))) paroi([i + 1, j + 1], [i, j + 1], 'gy', j + 1)
        if (!present(i - 1, j) && !(mixed(c) && present(i - 1, j, true))) paroi([i, j + 1], [i, j], 'gx', i)
      }
      return out
    }
    const RUPT: Cut[] = [{ f: m.bord, kind: 'bord' }, { f: m.dedans, kind: 'dedans' }]
    const DANS: Cut[] = [{ f: m.dedans, kind: 'dedans', keep: true }, { f: m.bord, kind: 'bord' }]
    /** toit du sol en place en un point quelconque (même règle que surfaces(), hors fouilles) */
    const solAt = (e: Env) => { let v = ph >= 2 ? Math.min(e.tn, e.des) : e.tn; if (ph >= 3 && e.purge > 0.01) v = Math.min(v, Math.min(e.tn, e.des) - e.purge); return v }
    const box = (x: number, y: number, b: number, zt: number, zb: number, c: string, op = 1, edge = '#334155') => {
      const g = new THREE.BoxGeometry(b, Math.max(0.01, (zt - zb) * ve), b), me = new THREE.Mesh(g, op >= 1 ? matO(c) : mat(c, op))
      me.position.set(X(x), (Y(zt) + Y(zb)) / 2, Z(y)); me.renderOrder = op < 1 ? 2 : 0; root.add(me)
      const eg = new THREE.EdgesGeometry(g), li = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: edge, clippingPlanes: clip })); li.position.copy(me.position); root.add(li)
    }
    const label = (txt: string, x: number, y: number, z: number, color = '#0f172a', bold = false, fs = 11) => {
      if (x > x0 + icut * step + 0.01) return
      const el = document.createElement('div')
      el.textContent = txt
      el.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;font-size:${fs}px;${bold ? 'font-weight:700;' : 'font-weight:600;'}color:${color};text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 2px #fff;pointer-events:none`
      labs.appendChild(el); S0.labels.push({ el, v: new THREE.Vector3(X(x), Y(z), Z(y)) })
    }

    // trame de l'ossature de chaque bâtiment (poteaux, semelles) : calculée avant les surfaces, qui creusent les fouilles des semelles
    /** rectangle orienté englobant (axes principaux) d'un nuage de points du plan */
    const repere = (P: number[][]) => {
      const mx = P.reduce((q, v) => q + v[0], 0) / P.length, my = P.reduce((q, v) => q + v[1], 0) / P.length
      let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of P) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my) }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = [Math.cos(th), Math.sin(th)], uy = [-Math.sin(th), Math.cos(th)]
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity
      for (const [x, y] of P) { const pa = (x - mx) * ux[0] + (y - my) * ux[1], pb = (x - mx) * uy[0] + (y - my) * uy[1]; a0 = Math.min(a0, pa); a1 = Math.max(a1, pa); b0 = Math.min(b0, pb); b1 = Math.max(b1, pb) }
      const pt = (pa: number, pb: number): [number, number] => [mx + pa * ux[0] + pb * uy[0], my + pa * ux[1] + pb * uy[1]]
      const carre = (c: number[], r: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sa, sb]) => [c[0] + r * (sa * ux[0] + sb * uy[0]), c[1] + r * (sa * ux[1] + sb * uy[1])])
      return { mx, my, a0, a1, b0, b1, pt, carre, ux, uy }
    }
    /**
     * Contour d'une emprise pour les ouvrages linéaires (soutènement, semelle filante, voile) : polygone exact,
     * normales intérieures par pan et vecteurs d'onglet aux sommets (décalage d'une unité vers l'intérieur).
     */
    const contourEmp = (pts: [number, number][]) => {
      const P0 = pts.filter((p, i, A) => i === 0 || Math.hypot(p[0] - A[i - 1][0], p[1] - A[i - 1][1]) > 1e-3)
      if (P0.length > 2 && Math.hypot(P0[0][0] - P0[P0.length - 1][0], P0[0][1] - P0[P0.length - 1][1]) < 1e-3) P0.pop()
      if (P0.length < 3) return null
      let ar = 0; P0.forEach((p, i) => { const q = P0[(i + 1) % P0.length]; ar += p[0] * q[1] - q[0] * p[1] })
      const sg = ar > 0 ? 1 : -1, nP = P0.length
      const nIn = (i: number) => { const p = P0[i], q = P0[(i + 1) % nP], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / L * sg, (q[0] - p[0]) / L * sg] }
      const onglet = (i: number) => { const a1 = nIn((i - 1 + nP) % nP), a2 = nIn(i); let mx = a1[0] + a2[0], my = a1[1] + a2[1]; const L = Math.hypot(mx, my) || 1; mx /= L; my /= L; const c = Math.max(0.35, mx * a2[0] + my * a2[1]); return [mx / c, my / c] }
      return { P0, nIn, onglet }
    }
    /**
     * Contour droit du fond de forme d'une emprise : chaque pan du polygone est décalé vers l'intérieur, parallèlement
     * à lui-même, de la plus grande largeur de talus le long du pan (|TN − fond de forme| × pente) ; les sommets sont
     * les intersections des pans décalés. Soutènement (pente ≈ 0) : le polygone lui-même.
     */
    const fondDroit = (e: (typeof m.emps)[number]): [number, number][] | null => {
      const K = contourEmp(e.pts); if (!K) return null
      const { P0, nIn } = K, nP = P0.length
      if (e.pen <= 0.01) return P0
      const off = P0.map((p, i) => { const q = P0[(i + 1) % nP]; let w = 0; for (let j = 0; j <= 12; j++) { const u = j / 12, x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u; w = Math.max(w, Math.abs(echantillon(m, m.tn, x, y) - e.zFF) * e.pen) } return w + 0.05 })
      const L = P0.map((p, i) => { const n = nIn(i), q = P0[(i + 1) % nP]; return { a: [p[0] + n[0] * off[i], p[1] + n[1] * off[i]], d: [q[0] - p[0], q[1] - p[1]] } })
      const out: [number, number][] = []
      for (let i = 0; i < nP; i++) {
        const l1 = L[(i - 1 + nP) % nP], l2 = L[i], den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0]
        if (Math.abs(den) < 1e-9) { out.push([l2.a[0], l2.a[1]]); continue }
        const t = ((l2.a[0] - l1.a[0]) * l2.d[1] - (l2.a[1] - l1.a[1]) * l2.d[0]) / den
        out.push([l1.a[0] + l1.d[0] * t, l1.a[1] + l1.d[1] * t])
      }
      // garde-fou : un pan inversé (emprise trop étroite pour ses talus) → on garde le contour de la grille
      let ar0 = 0, ar1 = 0; P0.forEach((p, i) => { const q = P0[(i + 1) % nP]; ar0 += p[0] * q[1] - q[0] * p[1] }); out.forEach((p, i) => { const q = out[(i + 1) % nP]; ar1 += p[0] * q[1] - q[0] * p[1] })
      return ar1 * ar0 > 0 && Math.abs(ar1) > 0.2 * Math.abs(ar0) ? out : null
    }
    const ossa = new Map<number, { fb: Float32Array; polys: [number, number][][]; bords: [[number, number], [number, number]][]; R: ReturnType<typeof repere>; cols: number[][]; zAss: (x: number, y: number) => number }>()
    m.emps.forEach((e, k) => {
      if (e.zFini === null || !e.elev) return
      const fb = bordDe(m, k), { polys, bords } = decoupe(m, fb)
      if (!polys.length) return
      const R = repere(polys.flat()), r = 0.2, ins = 0.35, cols: number[][] = []
      // trame des poteaux (~6 m) dans le rectangle orienté, gardés s'ils tombent dans l'emprise
      const na = Math.max(1, Math.ceil((R.a1 - R.a0 - 2 * ins) / 6)), nb = Math.max(1, Math.ceil((R.b1 - R.b0 - 2 * ins) / 6))
      for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
        const c = R.pt(R.a0 + ins + (i * (R.a1 - R.a0 - 2 * ins)) / na, R.b0 + ins + (j * (R.b1 - R.b0 - 2 * ins)) / nb)
        if (voir.pot && dansPolygone(c[0], c[1], e.pts) && distPoly(c[0], c[1], e.pts) >= r && echantillon(m, fb, c[0], c[1]) > 0) cols.push(c)
      }
      // assise interpolée entre les sondages de l'ouvrage ; sans assise calculée, semelle de hauteur courante sous le fond de forme
      const pl = m.plots.filter((p) => dansPolygone(p.x, p.y, e.pts))
      const zAss = (x: number, y: number) => {
        if (!pl.length) return e.zFF - Math.max(0.5, hSem)
        let sw = 0, sz = 0
        for (const p of pl) { const w = 1 / ((x - p.x) ** 2 + (y - p.y) ** 2 + 1); sw += w; sz += w * p.z }
        return Math.min(sz / sw, e.zFF - 0.3)
      }
      ossa.set(k, { fb, polys, bords, R, cols, zAss })
    })
    // fouilles : une par semelle isolée, et une tranchée le long du contour pour la semelle filante
    const fosses = [...ossa.values()].flatMap((o) => [
      ...o.cols.map((c) => ({ x: c[0], y: c[1], b: 1.2, z: o.zAss(c[0], c[1]) })),
      ...o.bords.map(([a, b]) => { const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; return { x, y, b: 0.8, z: o.zAss(x, y) } }),
    ])
    const { sol, sub, rem } = surfaces(m, phase)
    const N = sol.length
    // fouilles des fondations, ouvertes en phases 5 et 6 : découpées exactement dans les volumes de sol (parois verticales),
    // et non en abaissant les nœuds de la grille (qui donnait des entonnoirs et étirait les couches)
    const ouvertes = ph === 5 || ph === 6
    let fF: Float32Array | null = null, negF: Float32Array | null = null
    let pitAt: (x: number, y: number) => [number, number] = () => [1e9, 1e9]
    if (ouvertes && (m.plots.length || ossa.size)) {
      const fos = [
        ...m.plots.map((p) => ({ cx: p.x, cy: p.y, ux: [1, 0], uy: [0, 1], h: p.b / 2 + 0.3, z: p.z })),
        ...[...ossa.values()].flatMap((o) => o.cols.map((c) => ({ cx: c[0], cy: c[1], ux: o.R.ux, uy: o.R.uy, h: 0.9, z: o.zAss(c[0], c[1]) }))),
      ]
      fF = new Float32Array(N).fill(1e9); zF = new Float32Array(N).fill(1e9)
      const os = [...ossa.entries()].map(([k, o]) => ({ ...o, pts: fondDroit(m.emps[k]), c: m.emps[k].pen <= 0.01 ? FIL_SOUT + 0.45 : 0.45 })) // axe de la tranchée
      /** fouille la plus proche d'un point : [distance signée au bord, cote du fond] */
      pitAt = (x, y) => {
        let dm = 1e9, zm = 1e9
        for (const q of fos) {
          const dx = x - q.cx, dy = y - q.cy
          if (Math.abs(dx) > q.h + 4 || Math.abs(dy) > q.h + 4) continue
          const d = Math.max(Math.abs(dx * q.ux[0] + dy * q.ux[1]), Math.abs(dx * q.uy[0] + dy * q.uy[1])) - q.h
          if (d < dm) { dm = d; zm = q.z }
        }
        // tranchée de la semelle filante, le long du contour (semelle de 0 à 0,6 m à l'intérieur, tranchée de 0 à 0,9 m)
        for (const o of os) { const dd = o.pts ? distPoly(x, y, o.pts) : 0; if (dd > 6) continue; const fb = o.pts ? (dansPolygone(x, y, o.pts) ? dd : -dd) : echantillon(m, o.fb, x, y) // distance exacte au contour droit du fond de forme (tranchée rectiligne)
          ; const d = Math.abs(fb - o.c) - 0.45; if (d < dm && Math.abs(fb) < 6) { dm = d; zm = o.zAss(x, y) } }
        return [dm, zm]
      }
      // fouilles limitées au fond de forme plein (bord ≥ 0) : une fouille de poteau contre le contour ne traverse plus le voile
      // ni la paroi de la fouille générale (sinon la découpe la recoupe à mi-hauteur : pointes de couches dans la fouille)
      for (let n = 0; n < N; n++) { const [d, z] = pitAt(x0 + (n % W1) * step, y0 + Math.floor(n / W1) * step); fF[n] = Math.max(d, -m.bord[n]); zF[n] = z }
      negF = Float32Array.from(fF, (v) => -v)
    }
    /** volume de sol : hors des fouilles tel quel, dans les fouilles arasé au fond de fouille ; même matériau */
    const sol2 = (T: Float32Array, B: Float32Array, inc: ((n: number) => boolean) | undefined, min: number, cuts: Cut[], at: ((e: Env) => [number, number]) | undefined, ma: THREE.Material, order = 0, edges?: string, garde?: (x: number, y: number) => boolean) => {
      if (!fF || !zF || !negF) { add(prism(T, B, inc, min, cuts, at), ma, order, edges); return }
      const zf = zF
      const out = prism(T, B, inc, min, [...cuts, { f: fF, kind: 'fosse', keep: true }], at) // un seul maillage : pas d'arêtes parasites le long des fouilles
      const Ti = T.map((v, n) => Math.min(v, zf[n])), Bi = B.map((v, n) => Math.min(v, zf[n]))
      out.push(...prism(Ti, Bi, inc, min, [...cuts, { f: negF, kind: 'fosse', keep: true }], at && ((e) => { const [t, b] = at(e); return [Math.min(t, e.zp), Math.min(b, e.zp)] })))
      // parois verticales de la fouille, de la couche en place jusqu'au fond de fouille
      const xl = x0 + Math.min(icut, nx) * step
      for (const [a, b] of segF) {
        if (Math.min(a[0], b[0]) >= xl - 1e-6) continue
        if (garde && !garde((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue // paroi hors du volume (remblai arrêté au voile)
        const zp = pitAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)[1] // fond de la fouille bordée par ce segment (pas d'interpolation entre deux fouilles)
        const v = [a, b].map((q) => { const t = echantillonCote(m, T, q[0], q[1]); return [t, Math.min(t, Math.max(zp, echantillonCote(m, B, q[0], q[1])))] })
        if (v[0][0] - v[0][1] < 1e-3 && v[1][0] - v[1][1] < 1e-3) continue
        out.push(X(a[0]), Y(v[0][0]), Z(a[1]), X(b[0]), Y(v[1][0]), Z(b[1]), X(b[0]), Y(v[1][1]), Z(b[1]), X(a[0]), Y(v[0][0]), Z(a[1]), X(b[0]), Y(v[1][1]), Z(b[1]), X(a[0]), Y(v[0][1]), Z(a[1]))
      }
      add(out, ma, order)
      // arêtes des couches tracées sur le volume sans fouilles : les contours des trous ne dessinent pas de traits parasites
      if (edges) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(prism(T, B, inc, min, cuts, at), 3)); root.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 40), new THREE.LineBasicMaterial({ color: edges, transparent: true, opacity: 0.5, clippingPlanes: clip }))); g.dispose() }
    }
    const segF = negF ? decoupe(m, negF).bords : []
    // fond du bloc : 2 m sous le point le plus bas des travaux
    let zLow = Infinity
    for (let n = 0; n < N; n++) zLow = Math.min(zLow, sol[n], m.des[n] - m.purge[n])
    for (const p of m.plots) zLow = Math.min(zLow, p.z)
    for (const q of fosses) zLow = Math.min(zLow, q.z)
    const zBot = zLow - 2
    const K = m.order.length
    if (K) for (let k = 0; k < K; k++) {
      const T = new Float32Array(N), B = new Float32Array(N)
      const last = k === K - 1 // la dernière couche reconnue est prolongée jusqu'au fond du bloc
      for (let n = 0; n < N; n++) { T[n] = Math.max(zBot, Math.min(m.S[k][n], sol[n])); B[n] = last ? zBot : Math.max(zBot, Math.min(m.S[k + 1][n], sol[n])) }
      const L = project.layers.find((l) => l.id === m.order[k])
      sol2(T, B, undefined, 0.01, RUPT, (e) => { const v = solAt(e); return [Math.max(zBot, Math.min(e.S[k], v)), last ? zBot : Math.max(zBot, Math.min(e.S[k + 1], v))] }, (voir.fig && L && figs[L.id] ? matFigure(L.color, figs[L.id]!, Math.max(m.nx, m.ny) * m.step / 150 * (figs[L.id]!.w / figs[L.id]!.R), clip) : mat(L?.color ?? C.sol)), 0, new THREE.Color(L?.color ?? C.sol).multiplyScalar(0.55).getStyle())
    }
    // sans couche saisie : le bloc est du sol uniforme jusqu'au fond
    if (!K) {
      const T0 = new Float32Array(N), B0 = new Float32Array(N).fill(zBot)
      for (let n = 0; n < N; n++) T0[n] = Math.max(zBot, sol[n])
      sol2(T0, B0, undefined, 0.01, RUPT, (e) => [Math.max(zBot, solAt(e)), zBot], mat(C.sol), 0, '#9ca3af')
    }

    // déblais retirés (fantôme)
    if (ph >= 2 && vides) {
      const T = new Float32Array(N), B = new Float32Array(N)
      for (let n = 0; n < N; n++) { T[n] = m.tn[n]; const k = m.emp[n], zf = k >= 0 && m.plein[n] ? m.emps[k].zFini : null; B[n] = Math.min(m.tn[n], ph >= 7 && zf !== null ? Math.max(zf, m.des[n]) : m.des[n]) } // dès le dallage, le fantôme s'arrête dessus
      add(prism(T, B, (n) => m.tn[n] - m.des[n] > -0.01, 0.03, DANS, (e) => [e.tn, Math.min(e.tn, e.des)]), mat(C.deb, 0.18), 3)
    }
    // purges : matériau de substitution
    if (ph >= 3) {
      // substitution : sous le fond de forme plein, amincie jusqu'au pied du talus
      const Ts = new Float32Array(N), B = new Float32Array(N)
      for (let n = 0; n < N; n++) { Ts[n] = Number.isNaN(sub[n]) ? Math.min(m.tn[n], m.des[n]) : sub[n]; B[n] = Number.isNaN(sub[n]) ? Ts[n] : sub[n] - m.purge[n] }
      sol2(Ts, B, undefined, 0.01, DANS, (e) => { const top = Math.min(e.tn, e.des); return e.purge > 0.01 ? [top, top - e.purge] : [top, top] }, mat(C.sub), 0, '#78716c')
    }
    // plateforme en remblai : le remblai s'arrête net au droit du voile (contour droit du fond de forme), sans talus derrière la paroi.
    // limR : distance signée à ce contour (> 0 dedans) dans les emprises en talus, 1 dans un soutènement, -1 hors emprise
    const limR = new Float32Array(N).fill(-1)
    {
      const fd = m.emps.map((e) => (e.pen > 0.01 ? fondDroit(e) : null))
      for (let n = 0; n < N; n++) {
        const k = m.emp[n], P = k >= 0 ? fd[k] : null
        if (!P) { if (k >= 0) limR[n] = 1; continue }
        const x = x0 + (n % W1) * step, y = y0 + Math.floor(n / W1) * step, d = Math.min(distPoly(x, y, P), 0.999)
        limR[n] = dansPolygone(x, y, P) ? d : -d
      }
    }
    // remblais
    if (ph >= 4) {
      const T = new Float32Array(N), B = new Float32Array(N)
      for (let n = 0; n < N; n++) { T[n] = Number.isNaN(rem[n]) ? m.tn[n] : rem[n]; B[n] = m.tn[n] }
      // plateforme pleine jusqu'au voile : dessus du remblai au niveau du fond de forme jusqu'au contour droit
      for (let n = 0; n < N; n++) { const k = m.emp[n]; if (k >= 0 && limR[n] >= 0 && limR[n] < 1 && !Number.isNaN(rem[n])) T[n] = Math.max(T[n], m.emps[k].zFF) }
      sol2(T, B, () => true, 0.03, [DANS[0], { f: limR, kind: 'bord', keep: true, net: true }], (e) => [e.des > e.tn + 0.01 ? e.des : e.tn, e.tn], mat(C.rem), 0, '#15803d', (x, y) => echantillon(m, limR, x, y) > 0.02)
    }
    // fouilles, puis fondations (semelle + gros béton au-delà de l'épaisseur maximale)
    if (ph === 5) for (const p of m.plots) box(p.x, p.y, p.b, p.zFF, p.z, vides ? C.fou : '#ffffff', vides ? 0.35 : 0.12, '#ea580c')
    // élévation : remblai contre le bâtiment, entre le talus de la fouille et le voile (ou la façade), jusqu'au terrain naturel
    if (ph >= 8 && EL.nivMax >= 0 && m.emps.some((e) => e.elev)) {
      const T = new Float32Array(N), B = new Float32Array(N), f = new Float32Array(N)
      for (let n = 0; n < N; n++) {
        const k = m.emp[n], ok = k >= 0 && !!m.emps[k].elev && m.tn[n] > m.des[n]
        T[n] = m.tn[n]; B[n] = ok ? m.des[n] : m.tn[n]; f[n] = k >= 0 && m.emps[k].elev ? -m.bord[n] : -1
      }
      add(prism(T, B, () => true, 0.01, [{ f: m.dedans, kind: 'dedans', keep: true }, { f, kind: 'bord', keep: true }], (e) => [e.tn, Math.min(e.tn, e.des)]), mat(C.contre), 0, '#78716c')
    }
    // terre végétale : herbe sur le terrain naturel intact (tout le dessus en phase 1, hors emprises ensuite : déblais, talus et remblais y restent)
    if (voir.herbe) {
      const f = new Float32Array(m.dedans.length)
      for (let n = 0; n < f.length; n++) f[n] = ph >= 2 ? Math.max(-m.dedans[n], m.des[n] >= m.tn[n] - 0.01 ? -limR[n] : -1) : 1 // herbe conservée derrière le voile d'une plateforme en remblai
      const { polys: polys0 } = decoupe(m, f), W = m.nx * m.step, H = m.ny * m.step, pos: number[] = [], uv: number[] = [], lift = 0.02
      // contre un soutènement, l'herbe s'arrête sur le contour exact de l'emprise (et non sur l'isoligne interpolée du champ,
      // qui ondule sur un pan en biais : dents d'herbe au-dessus de la tête du voile, ou terre à nu devant)
      const murs = ph >= 2 ? m.emps.filter((e) => e.pen <= 0.01).map((e) => contourEmp(e.pts)?.P0).filter((P): P is [number, number][] => !!P) : []
      const polys = herbeExacte(m, f, polys0, murs)
      const v = (q: [number, number]) => { pos.push(X(q[0]), Y(echantillon(m, m.tn, q[0], q[1])) + lift, Z(q[1])); uv.push((q[0] - m.x0) / W, (q[1] - m.y0) / H) }
      for (const P of polys) for (let q = 1; q + 1 < P.length; q++) { v(P[0]); v(P[q]); v(P[q + 1]) }
      if (pos.length) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals()
        const me = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: herbe(), side: THREE.DoubleSide, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
        me.renderOrder = 1; root.add(me)
      }
    }
    // soutènement : paroi verticale en béton sur le bord exact de la fouille (même découpe que le sol et le dallage),
    // voile de 20 cm, de la tête (TN + 0,30 m) au fond de forme, dès les déblais, côté fouille du contour
    if (ph >= 2) m.emps.forEach((e, k) => {
      if (e.pen > 0.01) return
      // tracé sur le polygone exact de l'emprise (et non sur le contour de la grille) : pans droits, angles nets (onglets)
      const K0 = contourEmp(e.pts); if (!K0) return
      const { P0, nIn, onglet } = K0, nP = P0.length, pos: number[] = [], li: number[] = []
      const E1 = 0.03, E2 = 0.03 + EP_PAROI // faces du voile, depuis le contour
      const z = e.zFF
      const haut = (x: number, y: number) => { const t = echantillon(m, m.tn, x, y); return [Math.max(t + 0.3, z), Math.min(z, t - 0.5)] } // déblai : TN + 0,30 → fond de forme ; remblai : plateforme → TN − 0,50
      const quad = (A: number[], B: number[], C2: number[], D: number[]) => pos.push(...A, ...B, ...C2, ...A, ...C2, ...D)
      for (let i = 0; i < nP; i++) {
        const p = P0[i], q = P0[(i + 1) % nP], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(L / step))
        const op = onglet(i), oq = onglet((i + 1) % nP), nn = nIn(i)
        // points du pan : extrémités en onglet, intermédiaires décalés selon la normale du pan (le pan reste rectiligne)
        const pts = Array.from({ length: n + 1 }, (_, j) => { const u = j / n, x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u, o = j === 0 ? op : j === n ? oq : nn; const [zt, zb] = haut(x, y); return { x, y, o, zt, zb } })
        for (let j = 0; j < n; j++) {
          const A = pts[j], B = pts[j + 1]
          const v = (P: typeof A, e2: number, top: boolean) => [X(P.x + P.o[0] * e2), Y(top ? P.zt : P.zb), Z(P.y + P.o[1] * e2)]
          quad(v(A, E1, true), v(B, E1, true), v(B, E1, false), v(A, E1, false)) // parement côté terrain
          quad(v(A, E2, true), v(A, E2, false), v(B, E2, false), v(B, E2, true)) // parement côté fouille
          quad(v(A, E1, true), v(A, E2, true), v(B, E2, true), v(B, E1, true)) // tête
          quad(v(A, E1, false), v(B, E1, false), v(B, E2, false), v(A, E2, false)) // pied
          li.push(...v(A, E2, true), ...v(B, E2, true), ...v(A, E1, true), ...v(B, E1, true))
        }
        const A = pts[0]; li.push(X(A.x + A.o[0] * E2), Y(A.zt), Z(A.y + A.o[1] * E2), X(A.x + A.o[0] * E2), Y(A.zb), Z(A.y + A.o[1] * E2)) // arête verticale de l'angle
      }
      add(pos, matO(C.paroi), 2)
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(li, 3))
      root.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#57534e', clippingPlanes: clip })))
    })
    // dallage sur couche de forme, ou plancher porté sur vide sanitaire : sur le fond de forme plein de l'emprise (talus exclus)
    // ─── Ouvrage en béton (dallage, fondations, ossature) ───
    // Chaque élément est un volume fermé, découpé ici par le calcul au droit de la découpe (face de coupe pleine),
    // et non par le plan de découpe du moteur : pas de coque vide, pas de gabarit.
    const xc = icut < nx ? x0 + icut * step + 0.03 : Infinity // 3 cm devant la face coupée du sol : la section du béton passe devant
    const matB = (c: string) => matO(c, { clippingPlanes: [] })
    /** polygone du plan coupé par x ≤ xc (Sutherland-Hodgman) */
    const coupeX = (P: number[][]): number[][] => {
      if (xc === Infinity) return P
      const out: number[][] = []
      for (let i = 0; i < P.length; i++) {
        const A = P[i], B = P[(i + 1) % P.length], ia = A[0] <= xc, ib = B[0] <= xc
        if (ia) out.push(A)
        if (ia !== ib) { const u = (xc - A[0]) / (B[0] - A[0]); out.push([xc, A[1] + (B[1] - A[1]) * u]) }
      }
      return out
    }
    /** volume extrudé d'un polygone du plan entre zb et zt ; murs : tous les côtés, ou seulement ceux de la coupe */
    const extrude = (out: number[], P0: number[][], zt: number, zb: number, murs: 'tous' | 'coupe' = 'tous') => {
      const P = coupeX(P0)
      if (P.length < 3 || zt - zb < 1e-4) return
      const yt = Y(zt), yb = Y(zb), v = (q: number[], y: number) => [X(q[0]), y, Z(q[1])]
      for (let q = 1; q + 1 < P.length; q++) { out.push(...v(P[0], yt), ...v(P[q], yt), ...v(P[q + 1], yt), ...v(P[0], yb), ...v(P[q + 1], yb), ...v(P[q], yb)) }
      for (let i = 0; i < P.length; i++) {
        const A = P[i], B = P[(i + 1) % P.length]
        if (murs === 'coupe' && !(Math.abs(A[0] - xc) < 1e-6 && Math.abs(B[0] - xc) < 1e-6)) continue
        out.push(...v(A, yt), ...v(B, yt), ...v(B, yb), ...v(A, yt), ...v(B, yb), ...v(A, yb))
      }
    }
    /** segment du plan coupé par x ≤ xc */
    const coupeSeg = (a: number[], b: number[]): [number[], number[]] | null => {
      if (a[0] <= xc && b[0] <= xc) return [a, b]
      if (a[0] > xc && b[0] > xc) return null
      const u = (xc - a[0]) / (b[0] - a[0]), p = [xc, a[1] + (b[1] - a[1]) * u]
      return a[0] <= xc ? [a, p] : [p, b]
    }
    const traits = (li: number[], c: string) => {
      if (!li.length) return
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(li, 3))
      root.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: c })))
    }
    // fondations au droit des sondages : volumes fermés découpés par le calcul (section pleine à la découpe), arêtes non coupées
    if (ph >= 6 && m.plots.length) {
      const se: number[] = [], gb: number[] = []
      for (const p of m.plots) {
        const r = p.b / 2, P = [[p.x - r, p.y - r], [p.x + r, p.y - r], [p.x + r, p.y + r], [p.x - r, p.y + r]]
        if (p.zFF - p.z > hSem + 0.01) { extrude(se, P, p.zFF, p.zFF - hSem); extrude(gb, P, p.zFF - hSem, p.z) } else extrude(se, P, p.zFF, p.z)
      }
      const plein = (pos: number[], c: string, ar: string) => {
        if (!pos.length) return
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
        root.add(new THREE.Mesh(g, matB(c))); root.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 40), new THREE.LineBasicMaterial({ color: ar })))
      }
      plein(se, C.sem, '#292524'); plein(gb, C.gb, '#57534e')
    }
    if (ph >= 6) m.emps.forEach((e, k) => {
      const zf = e.zFini
      if (zf === null) return
      const o = ossa.get(k), fb = o?.fb ?? bordDe(m, k), { polys, bords } = o ?? decoupe(m, fb) // contour exact (interpolé), sans marches
      if (!polys.length) return
      const slab = (zt: number, zb: number, c: string) => {
        if (zt - zb < 0.005) return
        const out: number[] = [], li: number[] = [], yt = Y(zt), yb = Y(zb)
        if (KE) { // soutènement : dalle sur le polygone exact (bords droits), triangulée (emprise éventuellement concave)
          const P = coupeX(KE.P0); if (P.length < 3) return
          const v = (q: number[], y: number) => [X(q[0]), y, Z(q[1])]
          for (const [a, b, c2] of THREE.ShapeUtils.triangulateShape(P.map((q) => new THREE.Vector2(q[0], q[1])), [])) out.push(...v(P[a], yt), ...v(P[b], yt), ...v(P[c2], yt), ...v(P[a], yb), ...v(P[c2], yb), ...v(P[b], yb))
          for (let i = 0; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length]; out.push(...v(A, yt), ...v(B, yt), ...v(B, yb), ...v(A, yt), ...v(B, yb), ...v(A, yb)); if (!(Math.abs(A[0] - xc) < 1e-6 && Math.abs(B[0] - xc) < 1e-6)) li.push(...v(A, yt), ...v(B, yt), ...v(A, yb), ...v(B, yb)) }
          add(out, matB(c)); traits(li, '#64748b'); return
        }
        for (const P of polys) extrude(out, P, zt, zb, 'coupe')
        for (const [a0, b0] of bords) {
          const sg = coupeSeg(a0, b0); if (!sg) continue
          const [a, b] = sg
          out.push(X(a[0]), yt, Z(a[1]), X(b[0]), yt, Z(b[1]), X(b[0]), yb, Z(b[1]), X(a[0]), yt, Z(a[1]), X(b[0]), yb, Z(b[1]), X(a[0]), yb, Z(a[1]))
          li.push(X(a[0]), yt, Z(a[1]), X(b[0]), yt, Z(b[1]), X(a[0]), yb, Z(a[1]), X(b[0]), yb, Z(b[1]))
        }
        add(out, matB(c)); traits(li, '#64748b')
      }
      /** bande sur le contour, de o à o + t vers l'intérieur (poutres de rive, voiles, acrotère, semelle filante) ; zb peut dépendre du point */
      /** ouvrage linéaire le long du contour de l'emprise, de o à o + t vers l'intérieur : pans droits, angles en onglet */
      const FD = fondDroit(e), KE = FD ? contourEmp(FD) : null // contour droit du fond de forme (pans parallèles à l'emprise)
      const bande = (out: number[], li: number[], zt: number, zb: number | ((x: number, y: number) => number), t: number, o = 0) => {
        if (!KE) {
          for (const [a, b] of bords) {
            const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue
            let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L
            const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2
            if (echantillon(m, fb, mx + nx * 0.3, my + ny * 0.3) < echantillon(m, fb, mx - nx * 0.3, my - ny * 0.3)) { nx = -nx; ny = -ny }
            const zbs = typeof zb === 'number' ? zb : zb(mx, my)
            extrude(out, [[a[0] + nx * o, a[1] + ny * o], [b[0] + nx * o, b[1] + ny * o], [b[0] + nx * (o + t), b[1] + ny * (o + t)], [a[0] + nx * (o + t), a[1] + ny * (o + t)]], zt, zbs)
            const sg = coupeSeg(a, b); if (sg) li.push(X(sg[0][0]), Y(zbs), Z(sg[0][1]), X(sg[1][0]), Y(zbs), Z(sg[1][1]), X(sg[0][0]), Y(zt), Z(sg[0][1]), X(sg[1][0]), Y(zt), Z(sg[1][1]))
          }
          return
        }
        const { P0, nIn, onglet } = KE, nP = P0.length
        for (let i = 0; i < nP; i++) {
          const p = P0[i], q = P0[(i + 1) % nP], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1e-6) continue
          const n = typeof zb === 'number' ? 1 : Math.max(1, Math.ceil(L / 2)), nn = nIn(i), op = onglet(i), oq = onglet((i + 1) % nP)
          for (let j = 0; j < n; j++) {
            const u0 = j / n, u1 = (j + 1) / n, a = [p[0] + (q[0] - p[0]) * u0, p[1] + (q[1] - p[1]) * u0], b = [p[0] + (q[0] - p[0]) * u1, p[1] + (q[1] - p[1]) * u1]
            const da = j === 0 ? op : nn, db = j === n - 1 ? oq : nn
            const zbs = typeof zb === 'number' ? zb : zb((a[0] + b[0]) / 2 + nn[0] * (o + t / 2), (a[1] + b[1]) / 2 + nn[1] * (o + t / 2))
            extrude(out, [[a[0] + da[0] * o, a[1] + da[1] * o], [b[0] + db[0] * o, b[1] + db[1] * o], [b[0] + db[0] * (o + t), b[1] + db[1] * (o + t)], [a[0] + da[0] * (o + t), a[1] + da[1] * (o + t)]], zt, zbs)
            const sg = coupeSeg(a as [number, number], b as [number, number]); if (sg) li.push(X(sg[0][0]), Y(zbs), Z(sg[0][1]), X(sg[1][0]), Y(zbs), Z(sg[1][1]), X(sg[0][0]), Y(zt), Z(sg[0][1]), X(sg[1][0]), Y(zt), Z(sg[1][1]))
          }
        }
      }
      if (ph >= 7) {
        if (vs) {
          slab(zf, zf - DAL_EP, C.dal)
          m.plots.filter((p) => Math.abs(p.zFF - e.zFF) < 0.01).forEach((p) => box(p.x, p.y, 0.3, zf - DAL_EP, p.zFF, C.sem))
        } else { slab(zf - DAL_EP, e.zFF, C.cf); slab(zf, zf - DAL_EP, C.dal) }
      }
      const el = e.elev
      if (!el || !o) return
      const { R, cols, zAss } = o, EP = 0.25, RET = 0.45, zh = el.zHaut, zRdc = el.niveaux[el.nSS].z, r = 0.2
      const zPied = e.zFF // les poteaux partent de la semelle
      {
        const se: number[] = [], gb: number[] = [], li: number[] = []
        const pose = (P: number[][], za: number) => { const h = e.zFF - za; if (h > hSem + 0.01) { extrude(se, P, e.zFF, e.zFF - hSem); extrude(gb, P, e.zFF - hSem, za) } else extrude(se, P, e.zFF, za) } // semelle en tête, gros béton dessous
        for (const c of cols) pose(R.carre(c, 0.6), zAss(c[0], c[1]))
        // semelle filante de 60 cm sous le contour (sous le voile ou la façade)
        const fil: number[] = []
        bande(fil, li, e.zFF, (x, y) => zAss(x, y), 0.6, e.pen <= 0.01 ? FIL_SOUT : -0.02) // contre un soutènement, la semelle reste à l'intérieur de la paroi ; sinon son parement extérieur affleure le bord du remblai (2 cm devant, sans scintillement)
        // dessus des semelles au niveau du fond de fouille : la semelle passe devant le sol (sinon scintillement, lamelles grises le long du voile)
        const devant = (ma: THREE.Material) => Object.assign(ma, { polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
        add(se, devant(matB(C.sem)), 0, '#475569'); add(gb, matB(C.gb), 0, '#64748b'); add(fil, devant(matB(C.sem))); traits(li, '#475569')
      }
      // niveaux montés à cette phase : indices dans el.niveaux (le RDC est à el.nSS)
      const iMax = Math.min(el.niveaux.length - 1, EL.nivMax + el.nSS)
      if (ph < 8 || iMax < 0) {
        // amorces des poteaux : de la semelle à 80 cm au-dessus du niveau fini
        const am: number[] = []
        for (const c of cols) extrude(am, R.carre(c, r), zf + 0.8, zPied)
        add(am, matB(C.poteau)); return
      }
      // élévation : ossature béton — dalles, poutres de rive, poteaux par étage, voile de soutènement des sous-sols, acrotère
      // un niveau monté = ses poteaux et son plancher haut (dalle du niveau suivant, ou dalle de couverture au dernier)
      const zs = [zPied, ...el.niveaux.slice(1).map((nv) => nv.z), zh] // zs[i] → zs[i + 1] : niveau i
      for (let i = 0; i <= iMax; i++) slab(zs[i + 1], zs[i + 1] - EP, C.beton)
      const rv: number[] = [], rl: number[] = []
      for (let i = el.nSS; i <= iMax; i++) bande(rv, rl, zs[i + 1] - EP, zs[i + 1] - EP - RET, 0.12) // poutres de rive (hors sous-sols)
      const fini = iMax === el.niveaux.length - 1 && EL.toit
      if (fini && el.toit !== 'pans') bande(rv, rl, zh + H_ACRO, zh, 0.15) // acrotère
      add(rv, matB(C.poutre))
      if (el.nSS) { const vv: number[] = []; bande(vv, rl, Math.min(zRdc, zs[iMax + 1]) - EP, zPied, 0.25); add(vv, matB(C.paroi)) } // voile : de la semelle filante au plancher haut du dernier sous-sol monté
      traits(rl, '#57534e')
      const pp: number[] = []
      for (const c of cols) { const q = R.carre(c, r); for (let i = 0; i <= iMax; i++) extrude(pp, q, zs[i + 1] - EP, zs[i]) } // un poteau par niveau, entre deux dalles
      if (iMax < el.niveaux.length - 1) for (const c of cols) extrude(pp, R.carre(c, r), zs[iMax + 1] + 0.8, zs[iMax + 1]) // attentes du niveau suivant
      add(pp, matB(C.poteau))
      const { a0, a1, b0, b1, pt, mx, my } = R
      if (fini && el.toit === 'pans') {
        const ht = hToit(el, b1 - b0), bm = (b0 + b1) / 2, o = 0.4 // débord de toiture (m)
        const A = pt(a0 - o, b0 - o), B = pt(a1 + o, b0 - o), Cc = pt(a1 + o, b1 + o), D = pt(a0 - o, b1 + o), F0 = pt(a0 - o, bm), F1 = pt(a1 + o, bm)
        const zt = Y(zh), zf2 = Y(zh + ht), v = (q: [number, number], y: number) => [X(q[0]), y, Z(q[1])]
        const tri: number[] = [
          ...v(A, zt), ...v(B, zt), ...v(F1, zf2), ...v(A, zt), ...v(F1, zf2), ...v(F0, zf2), // pan 1
          ...v(D, zt), ...v(F0, zf2), ...v(F1, zf2), ...v(D, zt), ...v(F1, zf2), ...v(Cc, zt), // pan 2
        ]
        add(tri, mat(C.toit), 3, '#7c2d12')
        const pg: number[] = [...v(pt(a0, b0), zt), ...v(pt(a0, b1), zt), ...v(pt(a0, bm), zf2), ...v(pt(a1, b0), zt), ...v(pt(a1, bm), zf2), ...v(pt(a1, b1), zt)] // pignons
        add(pg, matO(C.beton), 0, '#6b6760')
      }
      if (voir.lab) label(`${e.grp ? e.grp + ' · ' : ''}${libelleElev(el)} · ${fmtNum(zh, 2)} NGF`, mx, my, zs[iMax + 1] + (fini ? hToit(el, b1 - b0) : 0) + 0.8 / ve, '#334155', true)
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
      // l'eau dans le sol seulement, pas dans le vide de la fouille : la nappe est découpée exactement là où elle
      // affleure (15 cm sous le toit du sol, pour qu'elle ne perce jamais la surface entre deux nœuds)
      const fN = new Float32Array(N); for (let n = 0; n < N; n++) fN[n] = Math.min(sol[n], zF ? zF[n] : 1e9) - 0.15 - T[n]
      add(prism(T, B, (n) => T[n] > zBot, -1, [{ f: fN, kind: 'fosse', keep: true }]), mat(C.nappe, 0.28), 4)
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

    // ombres : tout projette et reçoit, sauf les transparents (nappe) ; la découpe coupe aussi les ombres ; caméra d'ombre ajustée au bloc
    root.traverse((o) => {
      const me = o as THREE.Mesh
      if (!me.isMesh) return
      const ma = me.material as THREE.Material
      me.castShadow = !ma.transparent; me.receiveShadow = true; ma.clipShadows = true
    })
    if (S0.sun) {
      const R = Math.hypot(nx * step, ny * step, (m.zMax - m.zMin) * ve + 30) / 2 + 2, sh = S0.sun.shadow.camera
      S0.sun.position.set(-60, 140, 90).setLength(R * 2.5); S0.sun.target.position.set(0, (Y(zBot) + Y(zref)) / 2, 0)
      sh.left = sh.bottom = -R; sh.right = sh.top = R; sh.near = 0.5; sh.far = R * 5; sh.updateProjectionMatrix()
    }

    // cadrage initial
    if (!S0.placed) {
      const ext = Math.max(nx, ny) * step
      let mem: number[] | null = null
      try { const v = JSON.parse(localStorage.getItem(cleCam.current) ?? 'null'); if (Array.isArray(v) && v.length === 6 && v.every(Number.isFinite)) mem = v } catch { /* absent */ }
      if (mem) { S0.cam!.position.set(mem[0], mem[1], mem[2]); S0.ctl!.target.set(mem[3], mem[4], mem[5]) }
      else { S0.cam!.position.set(ext * 0.55, ext * 0.7, ext * 0.95); S0.ctl!.target.set(0, (Y(zBot) + Y(zref)) / 2, 0) }
      S0.ctl!.update(); S0.placed = true
    }
    S0.dirty = true
  }, [project, m, phase, ph, vides, vs, ve, hSem, voir, icut, figs])

  const recadrer = () => { if (!st.current.cam) return; try { localStorage.removeItem(cleCam.current) } catch { /* stockage indisponible */ } st.current.placed = false; const ext = Math.max(m.nx, m.ny) * m.step; st.current.cam!.position.set(ext * 0.55, ext * 0.7, ext * 0.95); st.current.ctl!.target.set(0, -((m.zMax - m.zMin) * ve) / 2, 0); st.current.ctl!.update(); st.current.dirty = true }
  /** Export glTF (.glb) pour Blender : un objet par élément de la légende, à l'échelle réelle (sans exagération verticale), étiquettes en repères vides */
  const glb = async () => {
    const S0 = st.current
    if (!S0.root) return
    try {
      const [{ GLTFExporter }, { mergeGeometries, mergeVertices, toCreasedNormals }] = await Promise.all([import('three/examples/jsm/exporters/GLTFExporter.js'), import('three/examples/jsm/utils/BufferGeometryUtils.js')])
      const hex = (c: string) => new THREE.Color(c).getHexString()
      const NOMS: Record<string, string> = { deb: 'Déblais retirés', rem: 'Remblai', sub: 'Purge · substitution', cf: 'Couche de forme', dal: 'Dallage', sem: 'Semelle', gb: 'Gros béton', fou: 'Fouilles ouvertes', nappe: 'Nappe', sd: 'Sondages', sol: 'Sol', mur: 'Mur', paroi: 'Soutènement', contre: 'Remblai contre le bâtiment', beton: 'Ossature béton', poteau: 'Poteaux', poutre: 'Poutres', plancher: 'Plancher', toit: 'Toiture' }
      const nom = new Map<string, string>(Object.entries(NOMS).map(([k, t]) => [hex(C[k as keyof typeof C]), t]))
      for (const [c, t] of leg) nom.set(hex(c), t)
      // couches de sol préfixées : la couche « Remblai » ne se confond pas avec le remblai des travaux
      for (const L of project.layers) nom.set(hex(L.color), 'Couche · ' + L.name)
      // retour aux cotes réelles : Y divisé par l'exagération verticale
      const reel = new THREE.Matrix4().makeScale(1, 1 / ve, 1)
      S0.root.updateMatrixWorld(true)
      const lots = new Map<string, { geos: THREE.BufferGeometry[]; col: string; op: number }>()
      S0.root.traverse((o) => {
        const me = o as THREE.Mesh
        if (!me.isMesh || !me.visible) return
        const ma = me.material as THREE.MeshLambertMaterial
        const col = ma.userData.col ?? (ma.map && !ma.color.equals(new THREE.Color(0xffffff)) ? '#' + ma.color.getHexString() : ma.map ? '#6b8f4e' : '#' + ma.color.getHexString())
        const t = ma.map && !ma.userData.col && ma.color.equals(new THREE.Color(0xffffff)) ? 'Terre végétale' : nom.get(hex(col)) ?? 'Divers ' + hex(col)
        let g = me.geometry.index ? me.geometry.toNonIndexed() : me.geometry.clone()
        for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k)
        // découpe : ce qui est caché par le plan de coupe à l'écran est retiré de l'export
        if (ma.clippingPlanes?.includes(S0.plane) && S0.plane.constant < 1e5) { g.applyMatrix4(me.matrixWorld); g = coupeX(g, S0.plane.constant); g.applyMatrix4(reel) }
        else g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(reel, me.matrixWorld))
        if (!g.attributes.position.count) return
        g = toCreasedNormals(g, Math.PI / 4.5) // surfaces lissées, arêtes vives au-delà de 40°
        const cle = t + '|' + hex(col) + '|' + (ma.opacity < 1 ? ma.opacity : 1)
        if (!lots.has(cle)) lots.set(cle, { geos: [], col, op: ma.opacity })
        lots.get(cle)!.geos.push(g)
      })
      const out = new THREE.Scene(); out.name = 'Terrassements'
      for (const [cle, { geos, col, op }] of lots) {
        const g0 = mergeGeometries(geos); geos.forEach((x) => x.dispose())
        if (!g0) continue
        const g = mergeVertices(g0, 1e-4); g0.dispose() // triangles soudés : maillage continu, fichier bien plus léger
        const t = cle.split('|')[0]
        const ma = new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, transparent: op < 1, opacity: op }); ma.name = t
        const me = new THREE.Mesh(g, ma); me.name = t; out.add(me)
      }
      const reperes = new THREE.Group(); reperes.name = 'Étiquettes'; out.add(reperes)
      for (const q of S0.labels) { const e = new THREE.Object3D(); e.name = (q.el.textContent ?? '').trim() || 'Repère'; e.position.copy(q.v).applyMatrix4(reel); reperes.add(e) }
      // origine locale : X = x − x0, Y = cote − zref, Z = −(y − y0) ; reprise dans Blender en propriétés personnalisées
      const { x0, y0, step, nx, ny } = m
      out.userData = { decoupe_pct: cut, origine_x: x0 + (nx * step) / 2, origine_y: y0 + (ny * step) / 2, origine_z_NGF: m.zMax, unite: 'm', phase, ouvrage: ouvrage || 'tous' }
      const bin = await new GLTFExporter().parseAsync(out, { binary: true }) as ArrayBuffer
      out.traverse((o) => { const me = o as THREE.Mesh; me.geometry?.dispose(); (me.material as THREE.Material | undefined)?.dispose?.() })
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bin], { type: 'model/gltf-binary' }))
      a.download = `terrassements-3d${ouvrage ? '-' + ouvrage.replace(/[^\w-]+/g, '_') : ''}${phase ? '-phase' + phase : ''}.glb`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      toast.success(`Modèle exporté : ${lots.size} objets, à l'échelle réelle`)
    } catch (e) { toast.error("Export glTF impossible : " + (e as Error).message) }
  }
  const legRef = React.useRef<HTMLDivElement>(null)
  /** PNG de la vue 3D, avec la légende et la note dessous comme les autres exports */
  const png = () => {
    const gl = st.current.gl; if (!gl) return; gl.render(st.current.sc!, st.current.cam!)
    const el = legRef.current, note = el?.querySelector(':scope > span.ml-auto')?.textContent ?? undefined
    exportImage(gl.domElement.toDataURL('image/png'), gl.domElement.clientWidth, gl.domElement.clientHeight, 'terrassements-3d', project, { titre: `Terrassements en 3D · ${project.name}${phase ? ` · phase ${phase}` : ''}`, legendes: [el], note })
  }
  const leg = [
    ...m.order.map((id) => { const L = project.layers.find((l) => l.id === id); return [L?.color ?? C.sol, L?.name ?? '?'] as [string, string] }),
    ...(ph >= 2 && vides ? [[C.deb, 'Déblais retirés']] : []), ...(ph >= 2 && m.emps.some((e) => e.pen <= 0.01) ? [[C.paroi, 'Soutènement']] : []), ...(ph >= 3 && m.vol.purge > 0.5 ? [[C.sub, 'Purge · substitution']] : []), ...(ph >= 4 && m.vol.rem > 0.5 ? [[C.rem, 'Remblai']] : []),
    ...(ph === 5 && m.plots.length ? [[C.fou, 'Fouilles ouvertes']] : []), ...(ph >= 6 && m.plots.length ? [[C.sem, 'Semelle'], ...(m.plots.some((p) => p.zFF - p.z > hSem + 0.01) ? [[C.gb, 'Gros béton']] : [])] : []),
    ...(ph >= 7 ? (vs ? [[C.dal, 'Plancher porté · vide sanitaire']] : [[C.cf, 'Couche de forme'], [C.dal, 'Dallage']]) : []), ...(ph >= 8 && m.emps.some((e) => e.elev) ? [[C.beton, 'Ossature béton (dalles, poteaux, poutres)'], [C.contre, 'Remblai contre le bâtiment'], ...(m.emps.some((e) => e.elev?.nSS) ? [[C.paroi, 'Voile de soutènement (sous-sol)']] : []), ...(m.emps.some((e) => e.elev?.toit === 'pans') ? [[C.toit, 'Toiture']] : [])] : []), ...(voir.nappe && m.nappe ? [[C.nappe, 'Nappe']] : []),
  ] as [string, string][]

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 text-xs">
        <span className="flex items-center gap-2">Exagération verticale<span className="w-24"><Slider min={1} max={5} step={0.5} value={[ve]} onValueChange={([v]) => garde(v)} aria-label="Exagération verticale" /></span><b className="num w-7">×{fmtNum(ve, 1)}</b></span>
        <span className="flex items-center gap-2" title="Couper le bloc d'ouest en est pour voir l'intérieur">Découpe<span className="w-28" onKeyDownCapture={() => { clavier.current = true }} onPointerDownCapture={() => { clavier.current = false }}><Slider min={5} max={100} step={1} value={[cut]} onValueChange={([v]) => regleCut(v)} aria-label="Découpe du bloc" /></span>{surSemelle && <span className="text-xs font-medium text-muted-foreground" title="La découpe passe par l'axe de la fondation de ce sondage">{surSemelle.nom}</span>}</span>
        <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={voir.sd} onCheckedChange={(v) => setVoir({ ...voir, sd: v })} />Sondages</label>
        {m.nappe && <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={voir.nappe} onCheckedChange={(v) => setVoir({ ...voir, nappe: v })} />Nappe</label>}
        <label className="flex cursor-pointer items-center gap-1.5"><Switch checked={voir.lab} onCheckedChange={(v) => setVoir({ ...voir, lab: v })} />Étiquettes</label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Poteaux de l'ossature, avec leurs semelles isolées et leurs fouilles. Les fondations au droit des sondages et la semelle filante restent affichées."><Switch checked={voir.pot} onCheckedChange={(v) => setVoir({ ...voir, pot: v })} />Poteaux</label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Herbe sur le terrain naturel resté en place"><Switch checked={voir.herbe} onCheckedChange={(v) => setVoir({ ...voir, herbe: v })} />Terre végétale</label>
        <label className="flex cursor-pointer items-center gap-1.5" title="Figurés géologiques des couches, ceux des coupes imprimables"><Switch checked={voir.fig} onCheckedChange={(v) => setVoir({ ...voir, fig: v })} />Figurés</label>
        <span className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" className="h-8" onClick={recadrer}><LocateFixed /> Recadrer</Button>
          <Button variant="outline" size="sm" className="h-8" onClick={png}><Download /> PNG</Button>
          <Button variant="outline" size="sm" className="h-8" onClick={() => void glb()} title="Modèle 3D au format glTF (.glb), à l'échelle réelle, pour Blender ou un autre logiciel 3D"><Box /> glTF</Button>
        </span>
      </div>
      <div className="relative h-[560px] overflow-hidden bg-gradient-to-b from-slate-50 to-white dark:from-slate-900 dark:to-slate-950">
        <div ref={host} className="absolute inset-0" />
        {sans3d && <p role="alert" className="absolute inset-x-6 top-6 rounded-md border bg-background/90 px-4 py-3 text-sm text-muted-foreground">{sans3d}</p>}
        <div ref={labHost} className="pointer-events-none absolute inset-0" />
        <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-muted-foreground">Glisser : tourner · clic droit : déplacer · molette : zoom</p>
      </div>
      <div ref={legRef} className="flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2 text-xs">
        {leg.map(([c, t]) => <span key={t} className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border" style={{ background: c }} />{t}</span>)}
        <span className="ml-auto text-muted-foreground">Couches et terrain interpolés entre sondages ; fondations au droit de chaque sondage (1,2 m de côté) : semelle en tête, gros béton dessous jusqu’à l’assise, comme dans la coupe.</span>
      </div>
    </>
  )
}
