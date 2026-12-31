export interface Tote {
  id: string
  number: number
  name: string
  location: string
  color: string
  createdAt: number
  updatedAt: number
}

export interface Item {
  id: string
  toteId: string
  name: string
  quantity: number
  notes: string
  takenOut: boolean
  createdAt: number
  updatedAt: number
}

export interface BinColor {
  id: string
  label: string
  body: string
  lid: string
}

export const BIN_COLORS: BinColor[] = [
  { id: 'black-yellow', label: 'Black with yellow lid', body: '#33363b', lid: '#f7c600' },
  { id: 'clear', label: 'Clear', body: '#cfdde4', lid: '#a3b8c2' },
  { id: 'gray', label: 'Gray', body: '#8a9097', lid: '#6d737a' },
  { id: 'black', label: 'Black', body: '#3a3d42', lid: '#24262a' },
  { id: 'blue', label: 'Blue', body: '#2f6fd0', lid: '#2458a8' },
  { id: 'teal', label: 'Teal', body: '#1f9a97', lid: '#177976' },
  { id: 'green', label: 'Green', body: '#3b9550', lid: '#2c743d' },
  { id: 'red', label: 'Red', body: '#d43d35', lid: '#ab2d27' },
  { id: 'orange', label: 'Orange', body: '#ee7d22', lid: '#c96312' },
  { id: 'pink', label: 'Pink', body: '#e0669a', lid: '#bd4a7c' },
  { id: 'purple', label: 'Purple', body: '#7d57b8', lid: '#624197' },
  { id: 'brown', label: 'Brown', body: '#94694a', lid: '#745036' },
]

export const binColor = (id: string) => BIN_COLORS.find((c) => c.id === id) ?? BIN_COLORS[0]

/** "Garage, top shelf" belongs to the area "Garage". */
export const areaOf = (location: string) => location.split(',')[0].trim()

/** Picture details. The pictures themselves are stored separately, so lists stay fast. */
export interface Photo {
  id: string
  /** The id of the tote or item this photo belongs to. */
  ownerId: string
  createdAt: number
}

export interface NewPhoto {
  photo: Photo
  full: ArrayBuffer
  thumb: ArrayBuffer
}
