import { Droplets, TestTubes, BarChart3, BookMarked, BookOpen, Box, Printer, ChartSpline, Gauge, FlaskConical, Layers, LayoutDashboard, Map as MapIcon, Mountain, Ruler, Table2 } from 'lucide-react'
import type { Page } from '@/store/ui'

/**
 * Navigation ordonnée selon la démarche du dépouillement :
 * projet → terrain (sondages, implantation) → essais → analyse → livrables.
 * L'ordre sert aussi aux raccourcis Alt+1…9 et Alt+PgPréc / PgSuiv.
 */
export const NAV: { group: string; items: { page: Page; label: string; icon: typeof Layers; hint: string }[] }[] = [
  {
    group: 'Projet',
    items: [
      { page: 'apercu', label: 'Aperçu', icon: LayoutDashboard, hint: 'Avancement, complétude et contrôles' },
      { page: 'referentiel', label: 'Formations & faciès', icon: BookOpen, hint: 'Lithologies, γ, K0, constantes de calcul' },
    ],
  },
  {
    group: 'Terrain',
    items: [
      { page: 'sondages', label: 'Sondages & strates', icon: Ruler, hint: 'Identification, nappe, stratigraphie' },
      { page: 'plan', label: 'Plan d’implantation', icon: MapIcon, hint: 'Position des sondages' },
    ],
  },
  {
    group: 'Essais',
    items: [
      { page: 'bruts', label: 'Essais bruts', icon: FlaskConical, hint: 'Dépouillement des courbes, PV de laboratoire' },
      { page: 'mesures', label: 'Mesures', icon: Table2, hint: 'Valeurs retenues par sondage' },
      { page: 'agress', label: 'Essais au laboratoire', icon: TestTubes, hint: 'Synthèse des essais de laboratoire, agressivité des sols et eaux vis-à-vis du béton (NF EN 206), import des rapports PDF' },
      { page: 'eau', label: 'Essais d’eau', icon: Droplets, hint: 'Dépouillement des essais de perméabilité : Porchet, Matsuo, charge constante, Lefranc à débit constant (NF EN ISO 22282-2), Lugeon, suivi piézométrique' },
      { page: 'sondes', label: 'Étalonnage & calibrage', icon: Gauge, hint: 'Sondes pressiométriques (calibrage, étalonnage) et foreuses des paramètres de forage (étalonnage à vide)' },
    ],
  },
  {
    group: 'Analyse',
    items: [
      { page: 'coupe', label: 'Coupe', icon: Layers, hint: 'Coupe lithologique interactive' },
      { page: 'profils', label: 'Profils', icon: ChartSpline, hint: 'Un paramètre en profondeur, sondages superposés' },
      { page: 'iso', label: 'Iso-valeurs & 3D', icon: Box, hint: 'Champ interpolé sur la coupe, en plan et en 3D' },
      { page: 'synthese', label: 'Synthèse', icon: BarChart3, hint: 'Statistiques par faciès ou par formation' },
      { page: 'terrass', label: 'Terrassements', icon: Mountain, hint: 'Déblais et remblais de rattrapage des niveaux projetés (RDC, sous-sol) au droit des sondages' },
      { page: 'guide', label: 'Guide ISO 22476', icon: BookMarked, hint: 'Classement des essais, grilles, corrélations' },
    ],
  },
  {
    group: 'Livrables',
    items: [{ page: 'print', label: 'Coupes imprimables', icon: Printer, hint: 'Mise en page, PDF et SVG des coupes de sondage' }],
  },
]
export const FLOW: Page[] = NAV.flatMap((g) => g.items.map((i) => i.page))
export const PAGE_TITLE: Record<Page, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.page, i.label]))) as Record<Page, string>
export const PAGE_GROUP: Record<Page, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.page, g.group]))) as Record<Page, string>
/** Raccourci clavier d'une page (Alt+1…9 pour les 9 premières de la démarche) */
export const pageKey = (p: Page) => { const i = FLOW.indexOf(p); return i >= 0 && i < 9 ? `Alt ${i + 1}` : '' }
