import * as React from 'react'
import { cn } from '@/lib/utils'
/** Zone défilante légère (défilement natif, barre fine) */
const ScrollArea = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, children, ...props }, ref) => (
  <div ref={ref} className={cn('overflow-auto scroll-thin', className)} {...props}>{children}</div>
))
ScrollArea.displayName = 'ScrollArea'
export { ScrollArea }
