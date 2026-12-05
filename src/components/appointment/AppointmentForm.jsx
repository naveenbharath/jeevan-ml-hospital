import { useEffect, useState } from 'react'
import { User, Phone, Stethoscope, Calendar, Clock, ArrowRight, MessageCircle } from 'lucide-react'
import Button from '../common/Button.jsx'
import { departments } from '../../data/departments.js'
import { doctors } from '../../data/doctors.js'
import { topBarLinks } from '../../data/navLinks.js'
import { buildWhatsAppLink } from '../../lib/whatsapp.js'
import { getDoctorLeave, getHospitalLeave, useLeaveCalendar } from '../../lib/leave.js'
import TimeSlotPicker from './TimeSlotPicker.jsx'
import './AppointmentForm.css'

// Appointments can only be booked for the current day, in 30-minute windows.
// A window stays bookable until BOOKING_CUTOFF_MINUTES before it ends, so the last
// window of the day closes BOOKING_CUTOFF_MINUTES before the doctor's consultation ends.
const SLOT_MINUTES = 30
const BOOKING_CUTOFF_MINUTES = 15

const initialState = {
  name: '',
  phone: '',
  department: '',
  time: '',
}

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

const toHHMM = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

const formatTime = (minutes) => {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const period = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${period}`
}

// Local date (not UTC) so the "today" shown matches the patient's clock.
const toISODate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

// "2026-12-12" → the next day as a readable date, e.g. "Sun, 13 Dec 2026"
const formatDayAfter = (isoDate) => {
  const [y, m, d] = isoDate.split('-').map(Number)
  return formatDate(new Date(y, m - 1, d + 1))
}

const formatDate = (date) =>
  date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

const getDoctorForDepartment = (departmentId) => doctors.find((doc) => doc.specialityId === departmentId)

const formatSlot = (start) => `${formatTime(start)} – ${formatTime(start + SLOT_MINUTES)}`

// Start times (in minutes) of the windows still open today for this doctor.
function getAvailableSlots(doctor, now) {
  if (!doctor?.hours) return []
  const start = toMinutes(doctor.hours.start)
  const end = toMinutes(doctor.hours.end)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()

  const slots = []
  for (let t = start; t + SLOT_MINUTES <= end; t += SLOT_MINUTES) {
    if (nowMinutes <= t + SLOT_MINUTES - BOOKING_CUTOFF_MINUTES) slots.push(t)
  }
  return slots
}

function buildEnquiryMessage(form, doctor, today) {
  const departmentName = departments.find((dept) => dept.id === form.department)?.name ?? form.department
  return [
    'New appointment enquiry — Jeevan Multispeciality Hospital',
    `Name: ${form.name}`,
    `Phone: ${form.phone}`,
    `Department: ${departmentName}`,
    doctor ? `Doctor: ${doctor.name}` : null,
    `Date: ${formatDate(today)}`,
    `Time: ${form.time ? formatSlot(toMinutes(form.time)) : ''}`,
  ]
    .filter(Boolean)
    .join('\n')
}

function AppointmentForm({ layout = 'stacked' }) {
  const [form, setForm] = useState(initialState)
  const [submitted, setSubmitted] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [error, setError] = useState('')
  const showIcons = layout === 'stacked'

  // Keep the clock fresh so slots disappear as time passes while the page is open.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30 * 1000)
    return () => clearInterval(id)
  }, [])

  const leave = useLeaveCalendar()
  const today = toISODate(now)
  const hospitalLeave = getHospitalLeave(leave.entries, today)
  const doctor = getDoctorForDepartment(form.department)
  const doctorLeave = getDoctorLeave(leave.entries, doctor, today)
  const checkingLeave = leave.status === 'loading'

  const onLeave = Boolean(hospitalLeave || doctorLeave)
  const slots = onLeave || checkingLeave ? [] : getAvailableSlots(doctor, now)
  const bookingClosed = Boolean(doctor) && !onLeave && !checkingLeave && slots.length === 0
  const cannotBook = Boolean(hospitalLeave) || (Boolean(doctor) && (onLeave || checkingLeave || bookingClosed))

  // A selected slot that has since expired is treated as unselected.
  const selectedTime = form.time && slots.includes(toMinutes(form.time)) ? form.time : ''

  const handleChange = (event) => {
    const { name, value } = event.target
    setError('')
    setForm((prev) => ({ ...prev, [name]: value, ...(name === 'department' ? { time: '' } : {}) }))
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    // Re-check against the current time in case the slot expired while the form was open.
    if (cannotBook) return
    if (!form.time) {
      setError('Please select a time slot.')
      return
    }
    const current = new Date()
    setNow(current)
    if (!getAvailableSlots(doctor, current).includes(toMinutes(form.time))) {
      setForm((prev) => ({ ...prev, time: '' }))
      setError('That time slot is no longer available. Please choose another slot for today.')
      return
    }
    setSubmitted(true)
  }

  if (submitted) {
    const whatsappLink = buildWhatsAppLink(topBarLinks.whatsapp, buildEnquiryMessage(form, doctor, now))

    return (
      <div className={`appointment-form appointment-form--${layout} appointment-form--success`}>
        <h3>Thank you, {form.name.split(' ')[0] || 'there'}!</h3>
        <p>Your appointment request has been received. Our team will call you shortly to confirm.</p>
        <Button href={whatsappLink} target="_blank" rel="noreferrer" variant="accent" icon={<MessageCircle size={18} />}>
          Message us on WhatsApp
        </Button>
        <Button variant="primary" onClick={() => { setForm(initialState); setSubmitted(false) }}>
          Book Another Appointment
        </Button>
      </div>
    )
  }

  const dateField = (
    <div className="appointment-form__field">
      <label htmlFor="date">Date (today only)</label>
      <div className="appointment-form__input">
        {showIcons && <Calendar size={18} />}
        <input
          id="date"
          name="date"
          type="date"
          value={toISODate(now)}
          min={toISODate(now)}
          max={toISODate(now)}
          readOnly
          aria-readonly="true"
        />
      </div>
    </div>
  )

  const timeField = (
    <div className="appointment-form__field">
      <label htmlFor="time">Time Slot</label>
      <div className="appointment-form__input">
        {showIcons && <Clock size={18} />}
        <TimeSlotPicker
          id="time"
          value={selectedTime}
          options={slots.map((t) => ({ value: toHHMM(t), label: formatSlot(t) }))}
          onChange={(time) => {
            setError('')
            setForm((prev) => ({ ...prev, time }))
          }}
          disabled={!doctor || cannotBook}
          placeholder={
            hospitalLeave
              ? 'Hospital closed today'
              : !doctor
                ? 'Select department first'
                : checkingLeave
                  ? 'Checking availability…'
                  : doctorLeave
                    ? 'Doctor on leave today'
                    : bookingClosed
                      ? 'No slots left today'
                      : 'Select time'
          }
        />
      </div>
    </div>
  )

  return (
    <form className={`appointment-form appointment-form--${layout}`} onSubmit={handleSubmit}>
      <div className="appointment-form__field">
        <label htmlFor="name">Full Name</label>
        <div className="appointment-form__input">
          {showIcons && <User size={18} />}
          <input
            id="name"
            name="name"
            type="text"
            placeholder="Enter your name"
            value={form.name}
            onChange={handleChange}
            required
          />
        </div>
      </div>

      <div className="appointment-form__field">
        <label htmlFor="phone">Phone Number</label>
        <div className="appointment-form__input">
          {showIcons && <Phone size={18} />}
          <input
            id="phone"
            name="phone"
            type="tel"
            placeholder="Enter phone number"
            value={form.phone}
            onChange={handleChange}
            required
          />
        </div>
      </div>

      <div className="appointment-form__field">
        <label htmlFor="department">Department</label>
        <div className="appointment-form__input">
          {showIcons && <Stethoscope size={18} />}
          <select id="department" name="department" value={form.department} onChange={handleChange} required>
            <option value="" disabled>
              Select department
            </option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {layout === 'stacked' ? (
        <div className="appointment-form__row">
          {dateField}
          {timeField}
        </div>
      ) : (
        <>
          {dateField}
          {timeField}
        </>
      )}

      {hospitalLeave && (
        <p className="appointment-form__note appointment-form__note--leave" role="alert">
          The hospital is closed today{hospitalLeave.reason ? ` (${hospitalLeave.reason})` : ''}, so online booking
          is unavailable. Bookings reopen on {formatDayAfter(hospitalLeave.end)}. For emergencies, please call us.
        </p>
      )}

      {!hospitalLeave && doctorLeave && (
        <p className="appointment-form__note appointment-form__note--leave" role="alert">
          {doctor.name} is on leave today{doctorLeave.reason ? ` (${doctorLeave.reason})` : ''}. Online booking
          reopens on {formatDayAfter(doctorLeave.end)}. Please call us if you need help.
        </p>
      )}

      {!onLeave && !checkingLeave && doctor?.hours && (
        <p className="appointment-form__note" role={bookingClosed ? 'alert' : undefined}>
          {bookingClosed
            ? `Online booking for ${doctor.name} has closed for today (bookings close at ${formatTime(
                toMinutes(doctor.hours.end) - BOOKING_CUTOFF_MINUTES,
              )}). Please call us or try again tomorrow.`
            : `${doctor.name} is available today ${formatTime(toMinutes(doctor.hours.start))} – ${formatTime(
                toMinutes(doctor.hours.end),
              )}. Online booking closes at ${formatTime(toMinutes(doctor.hours.end) - BOOKING_CUTOFF_MINUTES)}.`}
        </p>
      )}

      {error && (
        <p className="appointment-form__note appointment-form__note--error" role="alert">
          {error}
        </p>
      )}

      <Button
        type="submit"
        disabled={cannotBook}
        variant={layout === 'inline' ? 'accent' : 'primary'}
        size="lg"
        icon={layout === 'inline' ? <ArrowRight size={16} /> : undefined}
        className="appointment-form__submit"
      >
        Book Appointment
      </Button>
    </form>
  )
}

export default AppointmentForm
