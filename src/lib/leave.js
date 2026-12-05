import { useEffect, useState } from 'react'

/*
 * Leave calendar, maintained by hospital staff in a Google Sheet (no code changes needed).
 *
 * Sheet columns (row 1 is the header, exactly in this order):
 *   Who   | From       | To         | Reason
 *   Hospital          | 25/12/2026 | 25/12/2026 | Christmas
 *   Dr. Chandra       | 10/12/2026 | 12/12/2026 | Personal leave
 *   Dr. Dhanpal Singh | 15/12/2026 |            | Conference
 *
 * - Who:    "Hospital" (closes all bookings) or the doctor's name as shown on the website.
 * - From:   first day of leave, DD/MM/YYYY.
 * - To:     last day of leave (inclusive). Leave empty for a single day.
 * - Reason: optional; shown to patients.
 *
 * The sheet is published as CSV (File → Share → Publish to web → CSV) and its link
 * goes in the VITE_LEAVE_SHEET_URL environment variable.
 */

const SHEET_URL = import.meta.env.VITE_LEAVE_SHEET_URL
const REFRESH_MS = 5 * 60 * 1000

// Minimal CSV parser that handles quoted fields with commas, quotes and newlines.
function parseCSV(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

// Accepts DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, YYYY-MM-DD, or text like "25 Dec 2026".
// Returns a local "YYYY-MM-DD" string, or null if it can't be read.
function parseDate(value) {
  const v = value.trim()
  if (!v) return null
  let y
  let m
  let d
  let match = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (match) {
    ;[, y, m, d] = match.map(Number)
  } else if ((match = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) {
    ;[, d, m, y] = match.map(Number)
    if (y < 100) y += 2000
  } else {
    const parsed = new Date(v)
    if (Number.isNaN(parsed.getTime())) return null
    y = parsed.getFullYear()
    m = parsed.getMonth() + 1
    d = parsed.getDate()
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

// "Dr. Dhanpal Singh" → "dhanpalsingh"
const normaliseName = (name) =>
  name
    .toLowerCase()
    .replace(/^\s*dr\.?\s*/, '')
    .replace(/[^a-z0-9]/g, '')

export function parseLeaveSheet(text) {
  const [, ...rows] = parseCSV(text) // skip header row
  return rows
    .map(([who = '', from = '', to = '', reason = '']) => {
      const start = parseDate(from)
      if (!who.trim() || !start) return null
      const end = parseDate(to) ?? start
      return { who: normaliseName(who), start, end: end < start ? start : end, reason: reason.trim() }
    })
    .filter(Boolean)
}

const isHospitalEntry = (entry) => ['hospital', 'all', 'everyone'].includes(entry.who)

const coversDate = (entry, isoDate) => entry.start <= isoDate && isoDate <= entry.end

const matchesDoctor = (entry, doctor) =>
  entry.who === normaliseName(doctor.name) || entry.who === normaliseName(doctor.id)

export function getHospitalLeave(entries, isoDate) {
  return entries.find((entry) => isHospitalEntry(entry) && coversDate(entry, isoDate)) ?? null
}

export function getDoctorLeave(entries, doctor, isoDate) {
  if (!doctor) return null
  return entries.find((entry) => matchesDoctor(entry, doctor) && coversDate(entry, isoDate)) ?? null
}

/*
 * Loads the leave sheet and refreshes it every few minutes.
 * status: 'loading' | 'ready' | 'unavailable'
 * If the sheet is not configured or can't be reached, bookings are left open
 * (staff confirm every booking by phone anyway) rather than blocking everyone.
 */
export function useLeaveCalendar() {
  const [state, setState] = useState({ status: SHEET_URL ? 'loading' : 'unavailable', entries: [] })

  useEffect(() => {
    if (!SHEET_URL) return undefined
    let cancelled = false

    const load = async () => {
      try {
        const separator = SHEET_URL.includes('?') ? '&' : '?'
        const response = await fetch(`${SHEET_URL}${separator}t=${Date.now()}`, { cache: 'no-store' })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const entries = parseLeaveSheet(await response.text())
        if (!cancelled) setState({ status: 'ready', entries })
      } catch (err) {
        if (import.meta.env.DEV) console.warn('[leave] Could not load leave sheet:', err)
        if (!cancelled) setState((prev) => (prev.status === 'ready' ? prev : { status: 'unavailable', entries: [] }))
      }
    }

    load()
    const id = setInterval(load, REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  return state
}
