import * as React from 'react'
import { EQ_COL, EQ_MAT, EQ_TUB, eqSubscribe, eqVersion } from '@/core/equip'
import type { Equip } from '@/core/types'
import { fmtNum } from '@/lib/utils'

/** Dessin de l'équipement d'un forage. `u` : unités de dessin par « mm » (1 pour une coupe en mm, ≈ 3,5 en pixels) */
export function EquipDraw({ equip, x, w, Y, z0, z1, u = 1, id, labels = true, trim }: { equip: Equip; x: number; w: number; Y: (z: number) => number; z0: number; z1: number; u?: number; id: string; labels?: boolean; trim?: boolean }) {
  React.useSyncExternalStore(eqSubscribe, eqVersion)
  const cx = x + w / 2, wo = w * 0.8, wt = w * 0.46
  const colT = (t: string) => (t === 'crepine' ? EQ_COL.crepine : EQ_COL.plein)
  const cl = (a: number, b: number): [number, number] => [Math.max(a, z0), Math.min(b, z1)]
  const pat = `eqcr-${id}`
  let zb: number | null = null
  equip.tubes.forEach((t) => { zb = zb === null ? t.z1 : Math.max(zb, t.z1) })
  return (
    <g>
      <defs><pattern id={pat} width={1.2 * u} height={1.2 * u} patternUnits="userSpaceOnUse"><rect width={1.2 * u} height={1.2 * u} fill={EQ_COL.crepine} /><circle cx={0.6 * u} cy={0.6 * u} r={0.3 * u} fill="#d7f5d9" /></pattern></defs>
      {equip.fills.map((f, i) => {
        const [a, b] = cl(f.z0, f.z1)
        if (!(b > a)) return null
        const m = EQ_MAT[f.m] ?? EQ_MAT.ciment
        return <rect key={'f' + i} x={cx - wo / 2} y={Y(a)} width={wo} height={Y(b) - Y(a)} fill={m.c} stroke="#666" strokeWidth={0.12 * u}><title>{`${m.l} · ${fmtNum(f.z0)}–${fmtNum(f.z1)} m`}</title></rect>
      })}
      {equip.tubes.map((t, i) => {
        const [a, b] = cl(t.z0, t.z1)
        if (!(b > a)) return null
        const h = Y(b) - Y(a)
        const nm = EQ_TUB[t.t] + (t.d ? ' ø' + t.d : '')
        const full = `${nm} · ${fmtNum(t.z0, 1)}–${fmtNum(t.z1, 1)} m`
        const tx = full.length * 1.25 * u < h - 3 * u ? full : nm.length * 1.25 * u < h - 3 * u ? nm : ''
        const ym = (Y(a) + Y(b)) / 2
        return (
          <g key={'t' + i}>
            <rect x={cx - wt / 2} y={Y(a)} width={wt} height={h} fill={t.t === 'crepine' ? `url(#${pat})` : colT(t.t)} stroke="#14331a" strokeWidth={0.25 * u}><title>{`${EQ_TUB[t.t]}${t.d ? ', ø ' + t.d : ''} · ${fmtNum(t.z0)}–${fmtNum(t.z1)} m`}</title></rect>
            {labels && tx && <text x={cx + 0.85 * u} y={ym} fontSize={2.3 * u} fontWeight={700} textAnchor="middle" transform={`rotate(-90 ${cx + 0.85 * u} ${ym})`} fill="#fff" stroke="#0f3d1a" strokeWidth={0.55 * u} paintOrder="stroke" strokeLinejoin="round">{tx}</text>}
          </g>
        )
      })}
      {equip.fond && zb !== null && zb >= z0 && zb <= z1 && <path d={`M${cx - wt / 2} ${Y(zb)}h${wt}l${-0.8 * u} ${1.6 * u}h${-(wt - 1.6 * u)}z`} fill="#9a9a9a" stroke="#444" strokeWidth={0.2 * u} />}
      {equip.capot === 'bouche' && <ellipse cx={cx} cy={Y(Math.max(0, z0))} rx={wt / 2} ry={1 * u} fill="#6b4a1e" stroke="#333" strokeWidth={0.2 * u} />}
      {equip.capot === 'affleurant' && <rect x={cx - wo / 2 - 1 * u} y={Y(Math.max(0, z0)) - 1.4 * u} width={wo + 2 * u} height={1.4 * u} fill="#555" />}
      {equip.eau.filter((v) => v.z >= z0 && v.z <= z1).map((v, i) => {
        const y = Y(v.z)
        const d1 = fmtNum(v.z) + ' m'
        const d2 = v.date ? v.date.split('-').reverse().join('/').slice(0, 5) + '/' + v.date.slice(2, 4) : ''
        const wl = Math.max(d1.length * 1.15, d2.length) * u + 1.6 * u, hl = (d2 ? 6.4 : 3.6) * u
        return (
          <g key={'e' + i}>
            <line x1={x} x2={x + w} y1={y} y2={y} stroke="#1d4ed8" strokeWidth={0.25 * u} strokeDasharray={`${1.2 * u} ${0.8 * u}`} />
            <path d={`M${x + 0.6 * u} ${y}l${1.6 * u} ${-1.2 * u}v${2.4 * u}z`} fill="#1d4ed8" />
            {labels && <><rect x={x + w - wl - 0.3 * u} y={y - hl / 2} width={wl} height={hl} rx={0.8 * u} fill="#fff" fillOpacity={0.94} stroke="#1d4ed8" strokeWidth={0.18 * u} />
              <text x={x + w - 0.3 * u - wl / 2} y={d2 ? y - 0.5 * u : y + 0.8 * u} fontSize={2.1 * u} fontWeight={700} textAnchor="middle" fill="#1d4ed8">{d1}</text>
              {d2 && <text x={x + w - 0.3 * u - wl / 2} y={y + 2.4 * u} fontSize={1.9 * u} textAnchor="middle" fill="#1d4ed8">{d2}</text>}</>}
          </g>
        )
      })}
      {trim && null}
    </g>
  )
}
