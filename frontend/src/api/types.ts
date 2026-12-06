// Mirrors backend/app/schemas.py and repository.py. The API speaks camelCase.

export const HEALTH_VALUES = ['healthy', 'warning', 'critical'] as const
export type Health = (typeof HEALTH_VALUES)[number]

// The six data points (A2), in table order. Same keys as health.THRESHOLDS.
export const MEASUREMENT_FIELDS = [
  'altitude',
  'velocity',
  'batteryTemperature',
  'solarPanelOutput',
  'signalStrength',
  'contactWindow',
] as const
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number]

// repository.SortField: timestamp plus every measurement (A7, R15).
export type SortField = 'timestamp' | MeasurementField
export type SortOrder = 'asc' | 'desc'

export type PointHealth = Record<MeasurementField, Health>

/** Body of POST /telemetry/evaluate (schemas.Measurements). */
export type Measurements = {
  satelliteId: string
  timestamp: string // ISO 8601 UTC ending in "Z" (A4)
} & Record<MeasurementField, number>

/** Body of POST /telemetry (schemas.TelemetryCreate). */
export type TelemetryCreate = Measurements & { status: Health }

/** schemas.TelemetryRead: the stored reading. */
export type Reading = TelemetryCreate & {
  id: string
  pointHealth: PointHealth
}

/** schemas.Evaluation: response of POST /telemetry/evaluate. */
export type Evaluation = {
  status: Health
  pointHealth: PointHealth
}

/** schemas.TelemetryPage: response of GET /telemetry (A10). */
export type TelemetryPage = {
  items: Reading[]
  total: number
  limit: number
  offset: number
}

/** Query parameters of GET /telemetry. Undefined filters are left out. */
export type ListQuery = {
  satelliteId?: string
  status?: Health
  sort: SortField
  order: SortOrder
  limit: number // 1-500, default 50
  offset: number // >= 0
}
