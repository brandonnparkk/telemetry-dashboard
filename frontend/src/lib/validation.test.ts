import { describe, expect, it } from 'vitest'
import { toUtcIso, validate, type FormValues } from './validation'

const VALID: FormValues = {
  satelliteId: 'SAT-100',
  timestamp: '2026-12-05T12:00:00',
  altitude: '550',
  velocity: '7.6',
  batteryTemperature: '18',
  solarPanelOutput: '1200',
  signalStrength: '-95',
  contactWindow: '10',
}

describe('validate (R4, R19)', () => {
  it('turns valid input into the API body', () => {
    expect(validate(VALID)).toEqual({
      errors: {},
      measurements: {
        satelliteId: 'SAT-100',
        timestamp: '2026-12-05T12:00:00Z',
        altitude: 550,
        velocity: 7.6,
        batteryTemperature: 18,
        solarPanelOutput: 1200,
        signalStrength: -95,
        contactWindow: 10,
      },
    })
  })

  it.each([
    ['satelliteId', '   ', 'Enter a satellite ID.'],
    ['timestamp', '', 'Enter a valid date and time (UTC).'],
    ['timestamp', '2026-13-45T99:00', 'Enter a valid date and time (UTC).'],
    ['altitude', '', 'Enter a number.'],
    ['altitude', 'abc', 'Enter a number.'],
    ['altitude', '0', 'Must be greater than 0.'],
    ['velocity', '-1', 'Must be greater than 0.'],
    ['solarPanelOutput', '-0.1', 'Must be 0 or more.'],
    ['contactWindow', '-5', 'Must be 0 or more.'],
    ['batteryTemperature', 'Infinity', 'Enter a number.'],
  ] as const)('rejects %s = %j', (field, value, message) => {
    const { errors, measurements } = validate({ ...VALID, [field]: value })
    expect(errors).toEqual({ [field]: message })
    expect(measurements).toBeNull()
  })

  it('allows zero and negatives where the API does', () => {
    const { errors } = validate({
      ...VALID,
      solarPanelOutput: '0',
      contactWindow: '0',
      batteryTemperature: '-20',
      signalStrength: '-130',
    })
    expect(errors).toEqual({})
  })

  it('accepts padded input and trims the satellite ID', () => {
    const { errors, measurements } = validate({
      ...VALID,
      satelliteId: ' SAT-1 ',
      altitude: ' 550 ',
    })
    expect(errors).toEqual({})
    expect(measurements?.satelliteId).toBe('SAT-1')
    expect(measurements?.altitude).toBe(550)
  })
})

describe('toUtcIso (A4)', () => {
  it('adds seconds when the input has none, and always ends in Z', () => {
    expect(toUtcIso('2026-12-05T12:00')).toBe('2026-12-05T12:00:00Z')
    expect(toUtcIso('2026-12-05T12:00:30')).toBe('2026-12-05T12:00:30Z')
  })

  it.each([
    '2026-02-30T12:00',
    '2026-12-05T24:00',
    '0000-01-01T00:00',
  ])('returns null for the impossible date %j', (value) => {
    expect(toUtcIso(value)).toBeNull()
  })
})
