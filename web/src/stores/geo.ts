import { create } from "zustand"

export type GeoPosition = { lat: number; lng: number }

type GeoState = {
  position: GeoPosition | null
  setPosition: (position: GeoPosition) => void
  clear: () => void
}

/** User position, set by the map locate control. Not persisted. */
export const useGeo = create<GeoState>()((set) => ({
  position: null,
  setPosition: (position) => set({ position }),
  clear: () => set({ position: null }),
}))
