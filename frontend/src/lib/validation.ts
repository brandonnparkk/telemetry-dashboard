import { MEASUREMENT_FIELDS, type MeasurementField, type Measurements } from '../api/types'

// Client-side rules, an extra layer of validation before data reaches the backend. The server is still the authority.

export type FormField = 'satelliteId' | 'timestamp' | MeasurementField

// What the inputs will hold: strings
export type FormValues = Record<FormField, string>
export type FormErrors = Partial<Record<FormField, string>>

const MINIMUM: Record<MeasurementField, 'positive' | 'nonNegative' | 'finite'> = {
  altitude: 'positive',
  velocity: 'positive',
  batteryTemperature: 'finite',
  solarPanelOutput: 'nonNegative',
  signalStrength: 'finite',
  contactWindow: 'nonNegative',
}

export type ValidationResult = {
  errors: FormErrors
  measurements: Measurements | null
}

// <input type="datetime-local" step="1"> gives "2026-12-05T12:00" or "2026-12-05T12:00:30".
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

/** The datetime-local value, read as UTC, as the API wants it (A4): "...Z". */
export function toUtcIso(local: string): string | null {
  if (!LOCAL_DATETIME.test(local)) return null
  const iso = `${local.length === 16 ? `${local}:00` : local}Z`
  const t = Date.parse(iso)
  if (Number.isNaN(t) || iso.startsWith('0000')) return null
  return new Date(t).toISOString().slice(0, 19) === iso.slice(0, 19) ? iso : null
}

/** Now, in UTC, in the shape a datetime-local input accepts. */
export function nowUtcLocal(): string {
  return new Date().toISOString().slice(0, 19)
}

export function validate(values: FormValues): ValidationResult {
  const errors: FormErrors = {}

  const satelliteId = values.satelliteId.trim()
  if (!satelliteId) errors.satelliteId = 'Enter a satellite ID.'

  const timestamp = toUtcIso(values.timestamp)
  if (!timestamp) errors.timestamp = 'Enter a valid date and time (UTC).'

  const numbers: Partial<Record<MeasurementField, number>> = {}
  for (const field of MEASUREMENT_FIELDS) {
    const raw = values[field].trim()
    const n = Number(raw)
    if (raw === '' || !Number.isFinite(n)) {
      errors[field] = 'Enter a number.'
    } else if (MINIMUM[field] === 'positive' && n <= 0) {
      errors[field] = 'Must be greater than 0.'
    } else if (MINIMUM[field] === 'nonNegative' && n < 0) {
      errors[field] = 'Must be 0 or more.'
    } else {
      numbers[field] = n
    }
  }

  if (Object.keys(errors).length > 0 || timestamp === null) {
    return { errors, measurements: null }
  }
  return {
    errors,
    measurements: {
      satelliteId,
      timestamp,
      ...(numbers as Record<MeasurementField, number>),
    },
  }
}
