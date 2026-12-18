/**
 * Export texte « ComplexExport_GTE » de Jean Lutz (un forage par fichier, souvent en UTF-16) :
 *  1. [ENTETE] : chantier, contrat, sondage, date et heures, X / Y / cote NGF, profondeur, machine, informations (client, projet) ;
 *  2. [LITHOLOGIE] : triplets Prof1 / Prof2 / Texte="…" ;
 *  3. [COLONNE] Titre=Outil : outil de forage (texte libre, ex. « Tarière ∅ 63 mm »), suivi de la liste « Ajout tiges » ;
 *  4. [MESURES] : paramètres de forage enregistrés (Profondeur, Vitesse d'avancement, Pression de poussée, d'injection, Couple, Pression de retenue…) ;
 *  5. puis, dans la même section, le bilan pressiométrique (Profondeur, Em, Pf, Pl, Pf*, Pl*, sigma_hs, P0) en MPa.
 * Autres sondages du même logiciel : pénétromètre dynamique ([MESURES] Profondeur / Nombre de coups, par 10 cm), sondage carotté
 * (colonnes Tubage et Echantillons, [MESURES] Profondeur / Carottage en %, en paliers), tarière (lithologie et outil seuls).
 * Une valeur d'en-tête peut continuer sur les lignes suivantes (« Chantier=LOUVRES (95) » puis « 3 avenue de la Gare »).
 * Aucune dépendance au DOM.
 */

export interface GteRow { z: number; VIA: number | null; PO: number | null; PI: number | null; CR: number | null; PR: number | null }
export interface GteBilan { z: number; EM: number | null; Pf: number | null; Pl: number | null; Pfs: number | null; Pls: number | null }
/** pénétromètre dynamique : nombre de coups pour 10 cm, z = base de la tranche */
export interface GtePdg { z: number; nd: number }
export interface GteInterval { top: number; base: number; txt: string }
export interface GteFile {
  sondage: string; chantier: string; contrat: string; machine: string
  /** début et fin (AAAA-MM-JJTHH:MM:SS) ; la fin n'a que l'heure dans le fichier : le lendemain si elle précède l'heure de début */
  debut: string; fin: string
  /** X / Y dans le repère du projet ; lat / lon quand le fichier donne une position GPS (« N 49° 23,1234 ») ; position nulle (« E 0° 0,0000 », cote 0) : absente */
  x: number | null; y: number | null; zt: number | null; zfin: number | null; lat: number | null; lon: number | null
  /** Information0…5 non vides (client, projet…) */
  infos: string[]
  strata: { top: number; base: number; litho: string }[]
  /** texte de l'outil (colonne « Outil ») et profondeurs des ajouts de tiges (m, hors 0) */
  outil: string; tiges: number[]
  rows: GteRow[]; bilan: GteBilan[]
  /** pénétromètre dynamique (Nd10) ; taux de carottage (%) par passe ; colonnes Tubage et Echantillons */
  pdg: GtePdg[]; carot: { top: number; base: number; pct: number }[]; tubage: string; echant: GteInterval[]
}

/** Outil de forage reconnu dans un libellé libre (« Tarière ∅ 63 mm ») : clé d'OUTILS ou '' ; diamètre en mm (nombre seul) */
export function outilOf(txt: string): { k: string; d: string } {
  const t = txt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const k = /tari/.test(t) ? 'tariere' : /tricone/.test(t) ? 'tricone' : /carot/.test(t) ? 'carottier' : /fond de trou|\bmft\b|marteau/.test(t) ? 'mft'
    : /trepan|lame|pdc/.test(t) ? 'lames' : /battage|pointe/.test(t) ? 'battage' : /pelle|tranch/.test(t) ? 'pelle' : /manuel|pioche|beche/.test(t) ? 'manuel' : ''
  const d = /(\d+(?:[.,]\d+)?)\s*mm\b/.exec(t)?.[1] ?? /[∅øØ]\s*(\d+(?:[.,]\d+)?)/.exec(txt)?.[1] ?? ''
  return { k, d: d.replace('.', ',') }
}

export const isGte = (text: string) => /^\uFEFF?\s*ComplexExport_GTE/.test(text)

/** Octets → texte : UTF-16 (avec ou sans BOM), sinon UTF-8 */
export function decodeAuto(u8: Uint8Array): string {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2))
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8.subarray(2))
  if (u8.length > 3 && u8[1] === 0 && u8[3] === 0 && u8[0] !== 0) return new TextDecoder('utf-16le').decode(u8)
  return new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '')
}

const num = (t: string | undefined) => { const s = (t ?? '').replace(/[^\d,.\-]/g, '').replace(',', '.'); const n = Number(s); return s && Number.isFinite(n) ? n : null }

export function parseGte(text: string): GteFile {
  const T = text.replace(/^\uFEFF/, '')
  const sec = (name: string) => [...T.matchAll(new RegExp('^\\[' + name + '\\][^\\n]*\\n([\\s\\S]*?)(?=^\\[[A-Z_]+\\]|$(?![\\s\\S]))', 'gm'))].map((m) => m[1])
  const head = sec('ENTETE')[0] ?? '', HD: Record<string, string> = {}
  { let last = '' // une ligne sans « = » prolonge la valeur précédente ; une ligne vide ou « Ajout tiges » (étalonnages) l'arrête
    for (const line of head.split(/\r?\n/)) {
      const m = /^([A-Za-z_]\w*)=(.*)$/.exec(line), t = line.trim()
      if (m) { last = m[1]; HD[last] = m[2].trim() } else if (!t || /^Ajout tiges/i.test(t)) last = ''; else if (last) HD[last] = HD[last] ? HD[last] + ', ' + t : t
    } }
  const val = (k: string) => HD[k] ?? ''
  /* 1. en-tête */
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(val('Date_debut')), hm = (t: string) => /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t)
  const hd = hm(val('Heure_debut')), hf = hm(val('Heure_fin'))
  const at = (j: number, h: RegExpExecArray) => { const dt = new Date(Date.UTC(+d![3], +d![2] - 1, +d![1] + j)); return `${dt.toISOString().slice(0, 10)}T${h[1].padStart(2, '0')}:${h[2]}:${h[3] ?? '00'}` }
  const debut = d ? (hd ? at(0, hd) : `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`) : ''
  const fin = d && hf ? at(hd && +hf[1] * 60 + +hf[2] < +hd[1] * 60 + +hd[2] ? 1 : 0, hf) : ''
  /* position : X / Y du projet, ou GPS en degrés et minutes décimales (« E 0° 0,0000 » : non relevée) */
  const gps = (t: string) => { const m = /^([NSEWO])?\s*(-?\d+)\s*°\s*([\d.,]+)?/i.exec(t.trim()); if (!m) return undefined; const v = Math.abs(+m[2]) + (num(m[3]) ?? 0) / 60, s = /[SWO]/i.test(m[1] ?? '') || m[2].startsWith('-') ? -1 : 1; return v ? +(s * v).toFixed(7) : null }
  const gx = gps(val('X')), gy = gps(val('Y'))
  const x = gx === undefined ? num(val('X')) : null, y = gy === undefined ? num(val('Y')) : null, lon = gx ?? null, lat = gy ?? null
  const z0 = num(val('Cote_NGF')), sansPos = (x === null || x === 0) && (y === null || y === 0) && lat === null && lon === null
  const pos = { x: sansPos ? null : x, y: sansPos ? null : y, zt: sansPos && z0 === 0 ? null : z0, lat, lon }
  /* 2. lithologie */
  const strata: GteFile['strata'] = []
  { let top: number | null = null, base: number | null = null
    for (const line of (sec('LITHOLOGIE')[0] ?? '').split(/\r?\n/)) {
      const m = /^(Prof1|Prof2|Texte)=(.*)$/.exec(line.trim()); if (!m) continue
      if (m[1] === 'Prof1') top = num(m[2]); else if (m[1] === 'Prof2') base = num(m[2])
      else if (top !== null && base !== null && base > top) { strata.push({ top, base, litho: m[2].trim().replace(/^"|"$/g, '').trim() || 'Non défini' }); top = base = null }
    } }
  /* 3. outil et ajouts de tiges ; colonnes Tubage et Echantillons */
  let outil = '', tubage = ''
  const tiges: number[] = [], echant: GteInterval[] = []
  const unq = (t: string) => t.trim().replace(/^"|"$/g, '').trim()
  for (const c of sec('COLONNE')) {
    const titre = /^Titre=(.*)$/m.exec(c)?.[1].trim() ?? ''
    if (/tubage/i.test(titre)) { if (!tubage) tubage = unq(/^Texte=(.*)$/m.exec(c)?.[1] ?? ''); continue }
    if (/chantillon/i.test(titre)) {
      let top: number | null = null, base: number | null = null
      for (const line of c.split(/\r?\n/)) { const m = /^(Prof1|Prof2|Texte)=(.*)$/.exec(line.trim()); if (!m) continue; if (m[1] === 'Prof1') top = num(m[2]); else if (m[1] === 'Prof2') base = num(m[2]); else if (top !== null && base !== null) { echant.push({ top, base, txt: unq(m[2]) }); top = base = null } }
      continue
    }
    if (!/outil/i.test(titre)) continue
    if (!outil) outil = /^Texte=(.*)$/m.exec(c)?.[1].trim().replace(/^"|"$/g, '').trim() ?? ''
    const i = c.search(/^Ajout tiges/m)
    if (i >= 0) for (const line of c.slice(i).split(/\r?\n/).slice(1)) { const m = /^\s*(\d+(?:[.,]\d+)?)\s*m\b/.exec(line); if (!m) { if (line.trim()) break; continue } const z = num(m[1]); if (z !== null && z > 0) tiges.push(z) }
  }
  /* 4. et 5. tableaux de la section MESURES : repérés par leur ligne d'en-tête */
  const rows: GteRow[] = [], bilan: GteBilan[] = [], pdg: GtePdg[] = [], cp: { z: number; v: number }[] = []
  const lines = (sec('MESURES')[0] ?? '').split(/\r?\n/)
  let mode: '' | 'f' | 'b' | 'p' | 'k' = '', ix: Record<string, number> = {}
  for (const raw of lines) {
    const c = raw.split('\t').map((s) => s.trim())
    const H = c.map((h) => h.toLowerCase())
    if (H[0] === 'profondeur' && H.some((h) => /^vitesse d.avancement/.test(h))) {
      const f = (re: RegExp) => H.findIndex((h) => re.test(h))
      mode = 'f'; ix = { VIA: f(/^vitesse d.avancement/), PO: f(/pouss[ée]e|outil/), PI: f(/injection/), CR: f(/^couple/), PR: f(/retenue/) }; continue
    }
    if (H[0] === 'profondeur' && H.includes('em')) {
      const f = (k: string) => H.indexOf(k)
      mode = 'b'; ix = { EM: f('em'), Pf: f('pf'), Pl: f('pl'), Pfs: f('pf*'), Pls: f('pl*') }; continue
    }
    if (H[0] === 'profondeur' && H.some((h) => /nombre de coups/.test(h))) { mode = 'p'; ix = { nd: H.findIndex((h) => /nombre de coups/.test(h)) }; continue }
    if (H[0] === 'profondeur' && H.some((h) => /^carottage/.test(h))) { mode = 'k'; ix = { v: H.findIndex((h) => /^carottage/.test(h)) }; continue }
    if (!mode || !/^-?\d/.test(c[0] ?? '')) continue
    const z = num(c[0]); if (z === null) continue
    const g = (k: string) => (ix[k] >= 0 ? num(c[ix[k]]) : null)
    if (mode === 'p') { const n = g('nd'); if (n !== null) pdg.push({ z, nd: n }); continue }
    if (mode === 'k') { const v = g('v'); if (v !== null) cp.push({ z, v }); continue }
    if (mode === 'f') rows.push({ z, VIA: g('VIA'), PO: g('PO'), PI: g('PI'), CR: g('CR'), PR: g('PR') })
    else bilan.push({ z, EM: g('EM'), Pf: g('Pf'), Pl: g('Pl'), Pfs: g('Pfs'), Pls: g('Pls') })
  }
  return {
    sondage: val('Sondage'), chantier: val('Chantier'), contrat: val('Contrat'), machine: val('Machine'), debut, fin,
    ...pos, zfin: num(val('Profondeur_fin')),
    infos: [0, 1, 2, 3, 4, 5].map((i) => val('Information' + i)).filter(Boolean),
    strata, outil, tiges, rows, bilan, pdg, tubage, echant,
    /* taux de carottage tracé en paliers (0 → 1,5 m à 83 %, 1,5 → 3 m à 89 %…) : une passe = deux points successifs de même valeur */
    carot: cp.slice(1).flatMap((b, i) => (b.v === cp[i].v && b.z > cp[i].z ? [{ top: cp[i].z, base: b.z, pct: b.v }] : [])),
  }
}
