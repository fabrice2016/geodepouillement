import { ok } from '@/core/geocore'
import type { Project, Sondage } from '@/core/types'
import { SvgCard } from '@/features/raw/LabExtra'
import { fmtNum } from '@/lib/utils'

/** Diagramme de Casagrande du projet : tous les essais d'Atterberg, zones de plasticité et classes d'argilosité */
export function CasagrandeCard({ project, list }: { project: Project; list: Sondage[] }) {
  const pts = list.flatMap((sd) => (sd.data.atterberg ?? []).map((r) => {
    const wL = ok(r.wL) ? (r.wL as number) : null, IP = ok(r.IP) ? (r.IP as number) : ok(r.wL) && ok(r.wP) ? (r.wL as number) - (r.wP as number) : null
    return wL !== null && IP !== null ? { sd: sd.name, z: r.z, wL, IP } : null
  })).filter(Boolean) as { sd: string; z: number; wL: number; IP: number }[]
  if (!pts.length) return null
  void project
  const W = 1000, H = 560, L = 70, R = 20, T = 40, B = 60
  const X = (v: number) => L + (v / 120) * (W - L - R), Y = (v: number) => H - B - (v / 100) * (H - T - B)
  const blue = '#1aa3e8', red = '#ef1b1b', green = '#6b8e23'
  const lineA = [[16, 7.3], [30, 7.3], ...Array.from({ length: 10 }, (_, i) => { const w = 30 + i * 10; return [w, 0.73 * (w - 20)] }), [120, 73]] as [number, number][]
  const many = new Map<string, number>(); pts.forEach((p) => many.set(p.sd, (many.get(p.sd) ?? 0) + 1))
  return (
    <SvgCard title="Diagramme de Casagrande" sub={`${pts.length} essai(s) d’Atterberg · zones de plasticité (wL) et classes d’argilosité (IP)`} w={W} h={H} name="diagramme_casagrande.svg">
      <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="#fff" stroke="#111" />
      {Array.from({ length: 13 }, (_, i) => i * 10).map((v) => <g key={'x' + v}><line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke="#888" strokeDasharray="3 4" opacity={0.5} /><text x={X(v)} y={H - B + 18} textAnchor="middle" fontSize={11} fill="#111">{v} %</text></g>)}
      {Array.from({ length: 11 }, (_, i) => i * 10).map((v) => <g key={'y' + v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#888" strokeDasharray="3 4" opacity={0.5} /><text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="#111">{v} %</text></g>)}
      <text x={(L + W - R) / 2} y={H - 14} textAnchor="middle" fontSize={12.5} fontWeight={700} fill="#111">Limite de liquidité wL (%)</text>
      <text transform={`translate(20 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12.5} fontWeight={700} fill="#111">Indice de plasticité Ip</text>
      {/* zones de plasticité (wL) */}
      {[20, 35].map((v) => <line key={v} x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke={blue} strokeWidth={1.6} strokeDasharray="7 5" />)}
      <line x1={X(50)} x2={X(50)} y1={T} y2={H - B} stroke={blue} strokeWidth={2.5} />
      {[['Non plastique', 10], ['Peu plastique', 27.5], ['Plastique', 42.5], ['Très plastique', 85]].map(([l, v]) => <text key={l as string} x={X(v as number)} y={T + 18} textAnchor="middle" fontSize={12} fill={blue}>{l}</text>)}
      {/* argilosité (IP) */}
      {[13, 25, 40].map((v) => <line key={v} x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={green} strokeWidth={1.4} strokeDasharray="7 5" />)}
      {[['Faiblement argileux', 6], ['Moyennement argileux', 19], ['Argileux', 32], ['Très argileux', 50]].map(([l, v]) => <text key={l as string} x={X(112)} y={Y(v as number) + 4} textAnchor="middle" fontSize={11.5} fill={green}>{l}</text>)}
      {/* ligne A et familles */}
      <polyline points={lineA.map(([a, b]) => `${X(a)},${Y(b)}`).join(' ')} fill="none" stroke={red} strokeWidth={3} />
      <text x={X(95)} y={Y(0.73 * 75) - 8} fontSize={12} fill={red} transform={`rotate(${(-Math.atan((0.73 * (H - T - B) / 100) / ((W - L - R) / 120)) * 180) / Math.PI} ${X(95)} ${Y(0.73 * 75) - 8})`}>Ligne A : Ip = 0,73 (wL − 20)</text>
      {[['Argiles peu plastiques (Ap)', 27, 64], ['Argiles très plastiques (At)', 80, 74], ['Limons peu plastiques (Lp)', 27, 2.5], ['Limons très plastiques (Lt)', 80, 2.5]].map(([l, a, b]) => <text key={l as string} x={X(a as number)} y={Y(b as number)} textAnchor="middle" fontSize={11.5} fill={red}>{l}</text>)}
      {/* essais : étiquettes placées sans chevauchement (au-dessus, à droite, en dessous, à gauche), sinon infobulle seule */}
      {(() => {
        const occ: { a: number; b: number; c: number; d: number }[] = pts.map((p) => ({ a: X(p.wL) - 7, b: Y(p.IP) - 7, c: X(p.wL) + 7, d: Y(p.IP) + 7 }))
        return pts.map((p, i) => {
          const txt = many.get(p.sd)! > 1 ? `${p.sd} ${fmtNum(p.z, 1)}` : p.sd, w = txt.length * 6.6 + 8, x = X(p.wL), y = Y(p.IP)
          const cands = [[x - w / 2, y - 30], [x + 10, y - 8], [x - w / 2, y + 12], [x - w - 10, y - 8], [x + 10, y - 26], [x - w - 10, y + 10]]
          const at = cands.find(([a, b]) => a > L && a + w < W - R && b > T && !occ.some((o) => a < o.c && a + w > o.a && b < o.d && b + 16 > o.b))
          if (at) occ.push({ a: at[0], b: at[1], c: at[0] + w, d: at[1] + 16 })
          return (
            <g key={i}>
              <path d={`M${x} ${y - 7} l7 7 l-7 7 l-7 -7 z`} fill="#ffeb3b" stroke="#c2410c" strokeWidth={1.4} />
              {at && <><rect x={at[0]} y={at[1]} width={w} height={16} fill="#ffff00" /><text x={at[0] + 4} y={at[1] + 12} fontSize={10.5} fontWeight={700} fill="#111">{txt}</text></>}
              <title>{`${p.sd} · ${fmtNum(p.z, 2)} m · wL = ${fmtNum(p.wL, 1)} % · Ip = ${fmtNum(p.IP, 1)} %`}</title>
            </g>
          )
        })
      })()}
    </SvgCard>
  )
}
