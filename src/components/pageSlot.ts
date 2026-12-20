import { create } from 'zustand'

/** Emplacement de la barre du haut où chaque page place son aide (ⓘ), son sous-titre et ses boutons (voir PageHeader) */
export const usePageSlot = create<{ el: HTMLElement | null }>(() => ({ el: null }))
export const setPageSlot = (el: HTMLElement | null) => { if (usePageSlot.getState().el !== el) usePageSlot.setState({ el }) }
