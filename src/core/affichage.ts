import { nomCouche, type Layer, type NomMode, type Project } from './types'

/** Clé de formation d'une couche : sa formation, à défaut son nom (minuscules) */
export const cleFormation = (l: Pick<Layer, 'name' | 'form'>) => (l.form?.trim() || l.name).trim().toLowerCase()

/** Couleur d'une formation : celle choisie pour la formation (page Couches), à défaut celle de sa première couche dans la liste */
export function couleurFormation(p: Pick<Project, 'layers' | 'formations'>, cle: string): string | undefined {
  const k = cle.trim().toLowerCase()
  const fi = (p.formations ?? []).find((f) => f.name.trim().toLowerCase() === k)
  return fi?.color ?? p.layers.find((l) => cleFormation(l) === k)?.color
}

/**
 * Couches telles qu'affichées : en mode « Stratigraphie », chaque couche prend le nom de sa formation et la couleur unique
 * de cette formation ; en mode « Lithologie », sa lithologie et sa propre couleur. Les identifiants et les paramètres
 * (γ, K₀…) ne changent pas : à utiliser pour le rendu seulement, jamais pour modifier le projet.
 */
export function couchesAffichees(p: Project, mode: NomMode): Layer[] {
  return p.layers.map((l) => {
    const name = nomCouche(l, mode)
    const color = mode === 'strat' ? couleurFormation(p, cleFormation(l)) ?? l.color : l.color
    return name === l.name && color === l.color ? l : { ...l, name, color }
  })
}

/** Projet pour le rendu des coupes et vues : couches affichées (voir couchesAffichees) */
export const projetAffiche = (p: Project, mode: NomMode): Project => ({ ...p, layers: couchesAffichees(p, mode) })
