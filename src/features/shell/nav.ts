import { BarChart3, BookMarked, BookOpen, Box, Printer, ChartSpline, Gauge, FlaskConical, Layers, LayoutDashboard, Map as MapIcon, Ruler, Table2 } from 'lucide-react'
import type { Page } from '@/store/ui'

export const NAV: { group: string; items: { page: Page; label: string; icon: typeof Layers; hint: string }[] }[] = [
  { group: 'Projet', items: [{ page: 'apercu', label: 'Aperçu', icon: LayoutDashboard, hint: 'État du projet et contrôles' }] },
  {
    group: 'Données',
    items: [
      { page: 'bruts', label: 'Essais bruts', icon: FlaskConical, hint: 'Dépouillement des courbes, étalonnages, PV de laboratoire' },
      { page: 'sondes', label: 'Sondes', icon: Gauge, hint: 'Étalonnage et calibrage des sondes pressiométriques' },
      { page: 'sondages', label: 'Sondages & strates', icon: Ruler, hint: 'Implantation, nappe, stratigraphie' },
      { page: 'mesures', label: 'Mesures', icon: Table2, hint: 'Valeurs des essais par sondage' },
    ],
  },
  {
    group: 'Analyse',
    items: [
      { page: 'coupe', label: 'Coupe', icon: Layers, hint: 'Coupe lithologique interactive' },
      { page: 'synthese', label: 'Synthèse', icon: BarChart3, hint: 'Statistiques par couche' },
      { page: 'plan', label: 'Plan', icon: MapIcon, hint: 'Implantation des sondages' },
      { page: 'profils', label: 'Profils', icon: ChartSpline, hint: 'Un paramètre en profondeur, sondages superposés' },
      { page: 'print', label: 'Coupes imprimables', icon: Printer, hint: 'Mise en page, PDF et SVG des coupes de sondage' },
      { page: 'iso', label: 'Iso-valeurs & 3D', icon: Box, hint: 'Champ interpolé sur la coupe, vue 3D' },
      { page: 'guide', label: 'Guide ISO 22476', icon: BookMarked, hint: 'Classement des essais, grilles, corrélations' },
    ],
  },
  { group: 'Référentiel', items: [{ page: 'referentiel', label: 'Couches & paramètres', icon: BookOpen, hint: 'Lithologies, γ, K0, constantes de calcul' }] },
]
export const PAGE_TITLE: Record<Page, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.page, i.label]))) as Record<Page, string>
