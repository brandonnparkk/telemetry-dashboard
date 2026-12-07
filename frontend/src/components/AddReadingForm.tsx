import { useState, type SubmitEvent } from 'react'
import { ApiError, createReading } from '../api/client'
import { useStatusPreview } from '../hooks/useStatusPreview'
import { nowUtcLocal, validate, type FormErrors, type FormField, type FormValues } from '../lib/validation'
import { StatusBadge } from './StatusBadge'

type FieldData = {
  name: FormField
  label: string
  type: 'text' | 'datetime-local' | 'number'
  placeholder?: string // datetime-local ignores placeholder, so the timestamp has none
}

const FIELDS: FieldData[] = [
  { name: 'satelliteId', label: 'Satellite ID', type: 'text', placeholder: 'e.g. SAT-001' },
  { name: 'timestamp', label: 'Timestamp (UTC)', type: 'datetime-local' },
  { name: 'altitude', label: 'Altitude (km)', type: 'number', placeholder: 'e.g. 550' },
  { name: 'velocity', label: 'Velocity (km/s)', type: 'number', placeholder: 'e.g. 7.6' },
  { name: 'batteryTemperature', label: 'Battery temp (°C)', type: 'number', placeholder: 'e.g. 20' },
  { name: 'solarPanelOutput', label: 'Solar output (W)', type: 'number', placeholder: 'e.g. 1200' },
  { name: 'signalStrength', label: 'Signal (dBm)', type: 'number', placeholder: 'e.g. -95' },
  { name: 'contactWindow', label: 'Contact window (min)', type: 'number', placeholder: 'e.g. 10' },
]

// The browser's step check: 'any' allows decimals (validate() has the real rules); 1 shows seconds
const STEP = {
  text: undefined,
  'datetime-local': 1,
  number: 'any',
} as const

function emptyForm(): FormValues {
  return {
    satelliteId: '',
    timestamp: nowUtcLocal(),
    altitude: '',
    velocity: '',
    batteryTemperature: '',
    solarPanelOutput: '',
    signalStrength: '',
    contactWindow: '',
  }
}

type AddReadingFormProps = { onCreated: () => void }

// R19: inline validation, server-calculated status preview, submit.
export function AddReadingForm({ onCreated }: AddReadingFormProps) {
  const [values, setValues] = useState<FormValues>(emptyForm)
  const [touched, setTouched] = useState<Partial<Record<FormField, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState<FormErrors>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  const { errors, measurements } = validate(values)
  const preview = useStatusPreview(measurements)

  function change(name: FormField, value: string) {
    setValues((v) => ({ ...v, [name]: value }))
    setServerErrors((e) => ({ ...e, [name]: undefined })) // editing a field clears its server error
    setNotice(null)
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)

    // Invalid input or no calculated status yet will send nothing
    if (!measurements || !preview.evaluation) return

    setSending(true)
    setNotice(null)

    try {
      await createReading({ ...measurements, status: preview.evaluation.status })
      setValues(emptyForm())
      setTouched({})
      setServerErrors({})
      setSubmitted(false)
      onCreated() // refetch: the server decides where the new row sorts.
    } catch (err) {
      if (!(err instanceof ApiError)) {
        setNotice('Could not save the reading.')
      } else if (err.status === 422 && err.fieldErrors.status) {
        // R8: When another reading for the same satellite landed after the preview
        preview.recheck()
        setNotice('The calculated status changed. Check it and submit again.')
      } else if (err.status === 422) {
        const onAField = FIELDS.some((f) => err.fieldErrors[f.name])
        setServerErrors(err.fieldErrors)
        setNotice(onAField ? null : err.message)
      } else {
        setNotice(err.message) // 409: "A reading for this satellite at this timestamp already exists"
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Add reading" className="space-y-4">
      <h2 className="text-lg font-semibold">Add reading</h2>

      {/* R21: one column on phones, two from the sm breakpoint and up to be responsive */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FIELDS.map(({ name, label, type, placeholder }) => {
          const showClientError = touched[name] || submitted
          const clientError = showClientError ? errors[name] : undefined
          const message = serverErrors[name] ?? clientError
          const id = `field-${name}`

          return (
            <div key={name} className="flex flex-col gap-1 text-sm">
              <label htmlFor={id}>{label}</label>
              <input
                id={id}
                name={name}
                type={type}
                step={STEP[type]}
                placeholder={placeholder}
                value={values[name]}
                onChange={(e) => change(name, e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, [name]: true }))}
                aria-invalid={message ? true : undefined}
                aria-describedby={message ? `${id}-error` : undefined}
                className="rounded-md border border-slate-300 px-3 py-2 aria-[invalid=true]:border-red-500"
              />
              {message && (
                <p id={`${id}-error`} className="text-xs text-red-700">{message}</p>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm" aria-live="polite">
        <span>Calculated status:</span>
        {preview.evaluation ? (
          <StatusBadge status={preview.evaluation.status} />
        ) : (
          <span className="text-slate-500">
            {preview.pending ? 'Calculating…' : preview.error ?? 'Fill in every field'}
          </span>
        )}
      </div>

      {notice && (
        <p role="alert" className="text-sm text-red-700">
          {notice}
        </p>
      )}

      <button
        type="submit"
        disabled={sending || (measurements !== null && !preview.evaluation)}
        className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 sm:w-auto"
      >
        {sending ? 'Saving…' : 'Submit'}
      </button>
    </form>
  )
}
