/** Lecture d'une archive zip dans le navigateur (sans dépendance) : répertoire central + DecompressionStream('deflate-raw') */
export async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const v = new DataView(buf), u8 = new Uint8Array(buf), out = new Map<string, Uint8Array>()
  let e = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break }
  if (e < 0) throw new Error('Archive zip illisible')
  const n = v.getUint16(e + 10, true)
  let p = v.getUint32(e + 16, true)
  const dec = new TextDecoder()
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Archive zip illisible')
    const meth = v.getUint16(p + 10, true), csz = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true)
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl))
    p += 46 + nl + xl + cl
    if (!want(name)) continue
    const d0 = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = u8.subarray(d0, d0 + csz)
    if (meth === 0) out.set(name, raw.slice())
    else if (meth === 8) out.set(name, new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()))
    else throw new Error(`Compression non prise en charge (${meth})`)
  }
  return out
}
