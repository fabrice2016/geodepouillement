import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)) }
export const fmtNum = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined || !isFinite(v) ? '–' : v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })
export const r2 = (v: number) => Math.round(v * 100) / 100
