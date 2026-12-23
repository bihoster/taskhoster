import type { Access } from './api.ts'

export const NO_ACCESS: Access = { system: [], areas: {} }

/** Vale no sistema todo ou naquela area. */
export function can(access: Access, key: string, areaId?: number) {
  return access.system.includes(key) || (areaId !== undefined && !!access.areas[areaId]?.includes(key))
}

export function canSomewhere(access: Access, key: string) {
  return access.system.includes(key) || Object.values(access.areas).some((keys) => keys.includes(key))
}
