import { paintTopPx, paintWallPx, type TopIn, type WallIn } from './texPaint'

// Worker : dessine les textures du bloc réaliste hors du fil principal
type Msg = { id: number; type: 'wall'; input: WallIn } | { id: number; type: 'top'; input: TopIn }
const ctx = self as unknown as { onmessage: ((e: { data: Msg }) => void) | null; postMessage: (m: unknown, t: Transferable[]) => void }
ctx.onmessage = ({ data }) => {
  const out = data.type === 'wall' ? paintWallPx(data.input) : paintTopPx(data.input)
  ctx.postMessage({ id: data.id, out }, [out.rgba.buffer, out.bump.buffer])
}
