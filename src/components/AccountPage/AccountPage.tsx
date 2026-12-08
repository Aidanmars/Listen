import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Download, HeartHandshake, HelpCircle, Home, ImagePlus, KeyRound, Layers3, ListChecks, MessageCircle, MoreHorizontal, Save, ShieldCheck, Trash2, UserRound, X, XCircle } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { availableRescheduleSlots, cancelCheckout, createCheckout, customerProfileImageUrl, errorMessage, getSupabase, money, reconcileBundleCheckout, rescheduleAppointment, verifyCurrentPassword, type Appointment, type CreditSummary, type Slot } from '../../lib/supabase'
import { useSession } from '../../lib/useSession'
import LoginPage from '../LoginPage/LoginPage'
import SupportWorkspace, { type SupportContact } from '../SupportWorkspace/SupportWorkspace'
import './AccountPage.css'

const fifteenMinutes = 15 * 60 * 1000
const secondsUntil = (expiresAt: string) => Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000))
const holdDeadline = (createdAt: string, checkoutExpiresAt: string) => new Date(Math.min(
  Date.parse(checkoutExpiresAt),
  Date.parse(createdAt) + fifteenMinutes,
)).toISOString()
const calendarTimestamp = (value: string | Date) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
const calendarText = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,')
const localDayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const slotDayKey = (value: string) => localDayKey(new Date(value))
type CustomerProfile = { first_name: string; last_name: string; preferred_name: string; date_of_birth: string; mobile: string; contact_email: string; gender: string; profile_image_path: string }
type CreditAnimation = { from: number; added: number; to: number; phase: 'add' | 'merge' }
type AccountView = 'home' | 'messages' | 'todos' | 'between' | 'history' | 'profile'
const accountViews: AccountView[] = ['home', 'messages', 'todos', 'between', 'history', 'profile']
const emptyProfile: CustomerProfile = { first_name: '', last_name: '', preferred_name: '', date_of_birth: '', mobile: '', contact_email: '', gender: '', profile_image_path: '' }

function ListenerMark() {
  return <img className="account-listener-mark" src="/favicon-transparent-512x512.png" alt="" aria-hidden="true" />
}

function PendingCountdown({ expiresAt, onExpired }: { expiresAt: string; onExpired: () => void }) {
  const [seconds, setSeconds] = useState(() => secondsUntil(expiresAt))
  const expirationHandled = useRef(false)
  useEffect(() => {
    const tick = () => {
      const next = secondsUntil(expiresAt)
      setSeconds(next)
      if (next === 0 && !expirationHandled.current) {
        expirationHandled.current = true
        onExpired()
      }
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt, onExpired])
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  return <span className="account-countdown" aria-label={`Time remaining ${time}`}>{time}</span>
}

function CustomerRescheduleSchedule({ slots, selectedDay, selectedMonth, selectedSlotId, onDayChange, onMonthChange, onSlotChange }: {
  slots: Slot[]
  selectedDay: string
  selectedMonth: string
  selectedSlotId: string
  onDayChange: (day: string) => void
  onMonthChange: (month: string) => void
  onSlotChange: (slotId: string) => void
}) {
  const availableDays = [...new Set(slots.map(slot => slotDayKey(slot.starts_at)))].sort()
  const day = availableDays.includes(selectedDay) ? selectedDay : availableDays[0] || ''
  const monthKey = selectedMonth || day.slice(0, 7)
  const [year, month] = monthKey.split('-').map(Number)
  const monthDate = new Date(year, month - 1, 1)
  const firstWeekday = (monthDate.getDay() + 6) % 7
  const daysInMonth = new Date(year, month, 0).getDate()
  const availableDaySet = new Set(availableDays)
  const firstMonth = availableDays[0]?.slice(0, 7)
  const lastMonth = availableDays[availableDays.length - 1]?.slice(0, 7)
  const daySlots = slots.filter(slot => slotDayKey(slot.starts_at) === day).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  const shiftMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1)
    const nextMonth = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
    onMonthChange(nextMonth)
    const firstAvailable = availableDays.find(value => value.startsWith(nextMonth))
    if (firstAvailable) onDayChange(firstAvailable)
  }

  return <div className="account-reschedule-schedule">
    <div className="account-reschedule-calendar">
      <div className="account-reschedule-calendar-toolbar"><strong>{monthDate.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })}</strong><div><button type="button" aria-label="Previous month" disabled={monthKey <= firstMonth} onClick={() => shiftMonth(-1)}><ChevronLeft /></button><button type="button" aria-label="Next month" disabled={monthKey >= lastMonth} onClick={() => shiftMonth(1)}><ChevronRight /></button></div></div>
      <div className="account-reschedule-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(value => <span key={value}>{value}</span>)}</div>
      <div className="account-reschedule-calendar-grid">{Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: daysInMonth }, (_, index) => { const date = new Date(year, month - 1, index + 1); const key = localDayKey(date); return <button type="button" key={key} disabled={!availableDaySet.has(key)} className={day === key ? 'selected' : ''} aria-label={date.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} aria-pressed={day === key} onClick={() => { onDayChange(key); onSlotChange('') }}>{index + 1}</button> })}</div>
    </div>
    <div className="account-reschedule-time-panel"><strong><Clock3 />Available times</strong><span>{day ? new Date(`${day}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Choose a date'}</span><div>{daySlots.map(slot => <button type="button" className={selectedSlotId === slot.id ? 'selected' : ''} aria-pressed={selectedSlotId === slot.id} key={slot.id} onClick={() => onSlotChange(slot.id)}>{new Date(slot.starts_at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</button>)}</div></div>
  </div>
}

function AccountPage() {
  const { session, loading } = useSession()
  const bundleResult = new URLSearchParams(location.search).get('bundle')
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [admin, setAdmin] = useState('')
  const [listenerAccount, setListenerAccount] = useState(false)
  const [message, setMessage] = useState(() => bundleResult === 'cancelled' ? 'Bundle checkout was cancelled. No credits were added and you were not charged.' : '')
  const [busy, setBusy] = useState(false)
  const [cancellingId, setCancellingId] = useState('')
  const [credits, setCredits] = useState<CreditSummary>({ standard_credits: 0, eligible_for_bundles: false })
  const [creditAnimation, setCreditAnimation] = useState<CreditAnimation | null>(null)
  const [profile, setProfile] = useState<CustomerProfile>(emptyProfile)
  const [savingProfile, setSavingProfile] = useState(false)
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null)
  const [profilePhotoPreview, setProfilePhotoPreview] = useState('')
  const [removeProfilePhoto, setRemoveProfilePhoto] = useState(false)
  const [profilePhotoError, setProfilePhotoError] = useState('')
  const profilePhotoInput = useRef<HTMLInputElement>(null)
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteMessage, setDeleteMessage] = useState('')
  const [rescheduleBooking, setRescheduleBooking] = useState<Appointment | null>(null)
  const [rescheduleSlots, setRescheduleSlots] = useState<Slot[]>([])
  const [rescheduleSlotId, setRescheduleSlotId] = useState('')
  const [rescheduleDay, setRescheduleDay] = useState('')
  const [rescheduleMonth, setRescheduleMonth] = useState('')
  const [rescheduleLoading, setRescheduleLoading] = useState(false)
  const [rescheduleError, setRescheduleError] = useState('')
  const [unreadSupport, setUnreadSupport] = useState({ messages: 0, todos: 0 })
  const [supportNotificationRefresh, setSupportNotificationRefresh] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const bundleReconciliationStarted = useRef(false)
  const [openedAt] = useState(() => Date.now())
  const [activeView, setActiveView] = useState<AccountView>(() => {
    const requestedView = new URLSearchParams(location.search).get('view')
    if (requestedView === 'bookings') return 'history'
    return requestedView && accountViews.includes(requestedView as AccountView) ? requestedView as AccountView : 'home'
  })
  const [mobileAccountMenuOpen, setMobileAccountMenuOpen] = useState(false)
  const [sessionsTab, setSessionsTab] = useState<'upcoming' | 'past'>(() => new URLSearchParams(location.search).get('tab') === 'past' ? 'past' : 'upcoming')
  const userId = session?.user.id
  const userEmail = session?.user.email || ''
  useEffect(() => {
    if (!userId) return
    let active = true
    const client = getSupabase()
    void Promise.all([client.from('appointments').select('*').eq('user_id', userId).order('starts_at', { ascending: false }), client.from('listeners').select('id,name'), client.rpc('is_admin'), client.from('profiles').select('first_name,last_name,preferred_name,date_of_birth,mobile,contact_email,gender,profile_image_path').eq('id', userId).maybeSingle(), client.from('listener_accounts').select('listener_id').eq('user_id', userId).maybeSingle()])
      .then(([bookings, people, role, profileResult, listenerResult]) => {
        if (!active) return
        if (bookings.error || people.error || role.error || profileResult.error || listenerResult.error) throw bookings.error || people.error || role.error || profileResult.error || listenerResult.error
        setAppointments(bookings.data as Appointment[])
        setNames(Object.fromEntries(people.data.map(person => [person.id, person.name])))
        if (profileResult.data) setProfile({ ...emptyProfile, ...profileResult.data, contact_email: profileResult.data.contact_email || userEmail, gender: profileResult.data.gender || '' })
        setAdmin(role.data === true ? userId : ''); setListenerAccount(Boolean(listenerResult.data)); setMessage(current => bundleResult ? current : '')
      }).catch(error => {
        if (!active) return
        const detail = errorMessage(error)
        if (/jwt issued at future/i.test(detail)) console.error('Account session timing error', error)
        else setMessage(detail)
      })
    void client.rpc('credit_summary').then(creditResult => {
      if (!active) return
      if (!creditResult.error) setCredits(creditResult.data as CreditSummary)
    })
    return () => { active = false }
  }, [userId, userEmail, refresh, bundleResult])
  useEffect(() => () => { if (profilePhotoPreview) URL.revokeObjectURL(profilePhotoPreview) }, [profilePhotoPreview])
  useEffect(() => {
    if (!userId) return
    let active = true
    const client = getSupabase()
    const refreshUnread = async () => {
      if (!active) return
      const [messageResult, threadReceiptResult, todoResult] = await Promise.all([
        client.from('support_messages').select('listener_id,user_id,sender_user_id,created_at').eq('user_id', userId),
        client.from('support_thread_read_receipts').select('listener_id,user_id,messages_read_at').eq('reader_user_id', userId).eq('user_id', userId),
        client.from('support_todos').select('id', { count: 'exact', head: true }).eq('user_id', userId).neq('created_by', userId).neq('status', 'cancelled').is('customer_read_at', null),
      ])
      if (!active) return
      if (messageResult.error) console.error('Could not refresh unread messages', messageResult.error)
      if (threadReceiptResult.error) console.error('Could not refresh conversation read state', threadReceiptResult.error)
      if (todoResult.error) console.error('Could not refresh unread to-dos', todoResult.error)
      const threadReadAt = new Map((threadReceiptResult.data || []).map(item => [`${item.listener_id}:${item.user_id}`, Date.parse(item.messages_read_at)]))
      const unreadMessages = messageResult.error || threadReceiptResult.error ? null : (messageResult.data || []).filter(item => item.sender_user_id !== userId && Date.parse(item.created_at) > (threadReadAt.get(`${item.listener_id}:${item.user_id}`) || 0)).length
      setUnreadSupport(current => ({
        messages: unreadMessages === null ? current.messages : unreadMessages,
        todos: todoResult.error ? current.todos : todoResult.count || 0,
      }))
    }
    void refreshUnread()
    const channel = client.channel(`account-support-notifications-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages', filter: `user_id=eq.${userId}` }, () => void refreshUnread())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_todos', filter: `user_id=eq.${userId}` }, () => void refreshUnread())
      .subscribe()
    const timer = window.setInterval(() => void refreshUnread(), 5000)
    window.addEventListener('focus', refreshUnread)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshUnread)
      void client.removeChannel(channel)
    }
  }, [userId, activeView, supportNotificationRefresh])
  useEffect(() => {
    if (!userId || bundleResult !== 'success' || bundleReconciliationStarted.current) return
    bundleReconciliationStarted.current = true
    let active = true
    let timer: number | undefined
    const check = async (attempt: number) => {
      try {
        const sessionId = new URLSearchParams(window.location.search).get('bundle_session_id') || undefined
        const result = await reconcileBundleCheckout(sessionId)
        if (!active) return
        if (result.status === 'paid') {
          setCredits({ standard_credits: result.standard_credits, eligible_for_bundles: true })
          setMessage('')
          const animationKey = result.order_id ? `listen-bundle-animation-${result.order_id}` : ''
          if (result.added_credits > 0 && (!animationKey || !sessionStorage.getItem(animationKey))) {
            if (animationKey) sessionStorage.setItem(animationKey, '1')
            setCreditAnimation({ from: Math.max(0, result.standard_credits - result.added_credits), added: result.added_credits, to: result.standard_credits, phase: 'add' })
            timer = window.setTimeout(() => {
              if (!active) return
              setCreditAnimation(current => current ? { ...current, phase: 'merge' } : null)
              timer = window.setTimeout(() => { if (active) setCreditAnimation(null) }, 650)
            }, 1400)
          }
          setRefresh(value => value + 1)
          return
        }
        if (result.status === 'expired') {
          setMessage('This bundle checkout expired without a completed payment. No session credits were added.')
          return
        }
        if (attempt < 3) timer = window.setTimeout(() => void check(attempt + 1), 2500)
        else setMessage('Your payment is still being confirmed. Refresh this page shortly, or contact us if your receipt shows the payment completed.')
      } catch (error) {
        if (!active) return
        if (attempt < 3) timer = window.setTimeout(() => void check(attempt + 1), 2500)
        else setMessage(errorMessage(error))
      }
    }
    void check(0)
    return () => { active = false; if (timer) window.clearTimeout(timer) }
  }, [userId, bundleResult])
  useEffect(() => {
    if (!passwordModalOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !changingPassword) {
        setPasswordModalOpen(false)
        setPasswordMessage('')
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [passwordModalOpen, changingPassword])
  useEffect(() => {
    if (!deleteModalOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deletingAccount) {
        setDeleteModalOpen(false)
        setDeleteMessage('')
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [deleteModalOpen, deletingAccount])
  if (loading) return <p role="status">Checking your account…</p>
  if (!session) return <LoginPage />
  const resume = async (slotId: string) => {
    setBusy(true)
    try {
      const checkoutUrl = await createCheckout(slotId)
      sessionStorage.setItem('listen-checkout-return', '1')
      window.location.assign(checkoutUrl)
    }
    catch (error) { setMessage(errorMessage(error)); setBusy(false) }
  }
  const removeExpired = (bookingId: string) => setAppointments(current => current.filter(booking => booking.id !== bookingId))
  const cancelBooking = async (bookingId: string, askForConfirmation = true) => {
    if (askForConfirmation && !window.confirm('Cancel this booking and release the appointment time?')) return
    setCancellingId(bookingId)
    setMessage('')
    try {
      await cancelCheckout(bookingId)
      removeExpired(bookingId)
      sessionStorage.removeItem('listen-booking-draft')
      sessionStorage.removeItem('listen-checkout-return')
      setMessage(askForConfirmation ? 'Your pending booking has been cancelled and the appointment time is available again.' : 'Your 15-minute booking hold expired and the appointment time is available again.')
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setCancellingId('')
    }
  }
  const openReschedule = async (booking: Appointment) => {
    setRescheduleBooking(booking)
    setRescheduleSlots([])
    setRescheduleSlotId('')
    setRescheduleDay('')
    setRescheduleMonth('')
    setRescheduleError('')
    setRescheduleLoading(true)
    try {
      const options = await availableRescheduleSlots(booking)
      setRescheduleSlots(options)
      if (options[0]) {
        const firstDay = slotDayKey(options[0].starts_at)
        setRescheduleDay(firstDay)
        setRescheduleMonth(firstDay.slice(0, 7))
      }
    } catch (error) {
      setRescheduleError(errorMessage(error))
    } finally {
      setRescheduleLoading(false)
    }
  }
  const submitReschedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!rescheduleBooking || !rescheduleSlotId) return
    setRescheduleLoading(true)
    setRescheduleError('')
    try {
      const slot = rescheduleSlots.find(option => option.id === rescheduleSlotId)
      if (!slot) throw new Error('Please choose another available time.')
      const result = await rescheduleAppointment(rescheduleBooking.id, slot)
      setAppointments(current => current.map(booking => booking.id === result.booking.id ? result.booking : booking))
      setRescheduleBooking(null)
      setMessage(result.email_sent ? 'Your appointment was rescheduled and your listener was notified by email.' : 'Your appointment was rescheduled, but the listener email could not be sent. Please contact support so we can follow up.')
    } catch (error) {
      setRescheduleError(errorMessage(error))
    } finally {
      setRescheduleLoading(false)
    }
  }
  const customerBookings = appointments.filter(booking => booking.user_id === userId)
  const pendingBookings = customerBookings.filter(booking => booking.status === 'pending')
  const upcomingBookings = customerBookings.filter(booking => booking.status === 'confirmed' && !booking.completed_at && Date.parse(booking.starts_at) >= openedAt).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  const historyBookings = customerBookings.filter(booking => booking.status === 'expired' || Boolean(booking.completed_at) || (booking.status === 'confirmed' && Date.parse(booking.starts_at) < openedAt))
  const primaryListener = upcomingBookings[0] || customerBookings.find(booking => booking.status === 'confirmed')
  const repeatMatchHref = primaryListener ? `/get-matched?repeat=previous&listener=${encodeURIComponent(primaryListener.listener_id)}` : '/get-matched?fresh=1'
  const supportContacts = Array.from(new Set(customerBookings.filter(booking => booking.status === 'confirmed').map(booking => booking.listener_id))).map(listenerId => ({ listenerId, userId: session.user.id, name: names[listenerId] || 'Your listener' } satisfies SupportContact))
  const sessionNameFor = (booking: Appointment) => booking.rate_code === 'intro' ? 'Introductory chat' : booking.rate_code === 'extended' ? 'Extended support session' : 'Support session'
  const downloadUpcomingCalendar = () => {
    const host = window.location.hostname || 'listen-mental-health'
    const events = upcomingBookings.flatMap(booking => {
      const listenerName = names[booking.listener_id] || 'Your listener'
      const sessionName = sessionNameFor(booking)
      return [
        'BEGIN:VEVENT',
        `UID:appointment-${booking.id}@${host}`,
        `DTSTAMP:${calendarTimestamp(new Date())}`,
        `DTSTART:${calendarTimestamp(booking.starts_at)}`,
        `DTEND:${calendarTimestamp(booking.ends_at)}`,
        `SUMMARY:${calendarText(`Listen Mental Health — ${sessionName}`)}`,
        `DESCRIPTION:${calendarText(`${sessionName} with ${listenerName}.`)}`,
        'STATUS:CONFIRMED',
        'TRANSP:OPAQUE',
        `URL:${window.location.origin}/account?view=history`,
        'END:VEVENT',
      ]
    })
    const calendar = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Listen Mental Health//Appointment Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      ...events,
      'END:VCALENDAR',
      '',
    ].join('\r\n')
    const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'listen-upcoming-appointments.ics'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const bookingCard = (booking: Appointment, featured = false, showPayment = true) => {
    const startsAt = new Date(booking.starts_at)
    const duration = Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000)
    const canReschedule = booking.status === 'confirmed' && Date.parse(booking.starts_at) > openedAt
    return <article key={booking.id} className={`account-card ${featured ? 'featured' : ''} ${booking.status}`}>
      <div className="account-card-top"><span className={`account-status ${booking.status}`}>{booking.status === 'confirmed' ? <CheckCircle2 /> : booking.status === 'pending' ? <Clock3 /> : <XCircle />}{booking.status}</span>{booking.status === 'pending' && <PendingCountdown expiresAt={holdDeadline(booking.created_at, booking.checkout_expires_at)} onExpired={() => void cancelBooking(booking.id, false)} />}</div>
      <div className="account-card-date"><strong>{startsAt.toLocaleDateString('en-AU', { day: 'numeric' })}</strong><span>{startsAt.toLocaleDateString('en-AU', { month: 'short' })}</span></div>
      <div className="account-card-content"><span className="account-card-label">{featured ? 'Your next session' : booking.status === 'pending' ? 'Time held for you' : 'Previous booking'}</span><h3>{names[booking.listener_id] || 'Your listener'}</h3>
        <div className="account-card-meta"><span><CalendarDays />{startsAt.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><span><Clock3 />{startsAt.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })} · {duration === 120 ? '2 hours' : `${duration} minutes`}</span><span><HeartHandshake />{booking.rate_code === 'intro' ? 'Introductory chat' : booking.rate_code === 'extended' ? 'Extended support session' : 'Support session'}</span></div>
        {(showPayment || booking.status === 'pending' || canReschedule) && <div className="account-card-footer">{showPayment && <strong>{booking.paid_with_credit ? 'Session credit used' : `${money(booking.amount_cents)} AUD`}</strong>}<div className="account-card-actions">{booking.status === 'pending' && <><button disabled={busy || Boolean(cancellingId)} onClick={() => resume(booking.slot_id)}>{busy ? 'Opening Stripe…' : <>Continue payment <ArrowRight size={16} /></>}</button><button type="button" className="account-cancel" disabled={busy || Boolean(cancellingId)} onClick={() => cancelBooking(booking.id)}>{cancellingId === booking.id ? 'Cancelling…' : 'Cancel booking'}</button></>}{canReschedule && <button type="button" className="account-reschedule" onClick={() => void openReschedule(booking)}><CalendarDays />Reschedule</button>}</div></div>}
      </div>
    </article>
  }
  const featuredBookingCard = (booking: Appointment) => {
    const startsAt = new Date(booking.starts_at)
    const duration = Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000)
    const canReschedule = booking.status === 'confirmed' && Date.parse(booking.starts_at) > openedAt
    return <article key={booking.id} className="account-featured-booking">
      <time dateTime={booking.starts_at}><strong>{startsAt.toLocaleDateString('en-AU', { day: 'numeric' })}</strong><span>{startsAt.toLocaleDateString('en-AU', { month: 'short' })}</span><small>{startsAt.getFullYear()}</small></time>
      <div className="account-featured-booking-main"><span>Your next session</span><h3>{names[booking.listener_id] || 'Your listener'}</h3><div><span><CalendarDays />{startsAt.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}</span><span><Clock3 />{startsAt.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</span><span><HeartHandshake />{booking.rate_code === 'intro' ? 'Introductory chat' : booking.rate_code === 'extended' ? 'Extended support session' : 'Support session'}</span></div></div>
      <div className="account-featured-booking-actions"><span className={`account-status ${booking.status}`}><CheckCircle2 />{booking.status}</span><strong>{duration === 120 ? '2 hours' : `${duration} minutes`}</strong>{canReschedule && <button type="button" onClick={() => void openReschedule(booking)}><CalendarDays />Reschedule</button>}</div>
    </article>
  }
  const compactAppointmentRow = (booking: Appointment, upcoming = false) => {
    const startsAt = new Date(booking.starts_at)
    const duration = Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000)
    const sessionName = booking.rate_code === 'intro' ? 'Introductory chat' : booking.rate_code === 'extended' ? 'Extended support session' : 'Support session'
    const displayStatus = upcoming ? 'confirmed' : booking.completed_at ? 'completed' : booking.status === 'expired' ? 'expired' : 'missed'
    const displayStatusLabel = displayStatus === 'confirmed' ? 'Confirmed' : displayStatus === 'completed' ? 'Completed' : displayStatus === 'expired' ? 'Expired' : 'Not completed'
    return <article className={`account-history-row${upcoming ? ' upcoming' : ''}`} key={booking.id}>
      <time dateTime={booking.starts_at}><strong>{startsAt.toLocaleDateString('en-AU', { day: 'numeric' })}</strong><span>{startsAt.toLocaleDateString('en-AU', { month: 'short' })}</span><small>{startsAt.getFullYear()}</small></time>
      <div className="account-history-main"><span>{sessionName}</span><h3>{names[booking.listener_id] || 'Your listener'}</h3><p>{startsAt.toLocaleDateString('en-AU', { weekday: 'long' })} at {startsAt.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</p></div>
      <div className={`account-history-payment${upcoming ? ' upcoming' : ''}`}><span className={`account-status ${displayStatus}`}>{displayStatus === 'confirmed' || displayStatus === 'completed' ? <CheckCircle2 /> : <XCircle />}{displayStatusLabel}</span><strong>{duration === 120 ? '2 hours' : `${duration} minutes`}</strong>{upcoming && <button type="button" className="account-history-reschedule" onClick={() => void openReschedule(booking)}><CalendarDays />Reschedule</button>}</div>
    </article>
  }
  const updateProfile = (field: keyof CustomerProfile, value: string) => setProfile(current => ({ ...current, [field]: value }))
  const chooseProfilePhoto = (file?: File) => {
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) { setProfilePhotoError('Choose a JPG, PNG or WebP image.'); return }
    if (file.size > 5 * 1024 * 1024) { setProfilePhotoError('The photo must be 5 MB or smaller.'); return }
    if (profilePhotoPreview) URL.revokeObjectURL(profilePhotoPreview)
    setProfilePhoto(file)
    setProfilePhotoPreview(URL.createObjectURL(file))
    setRemoveProfilePhoto(false)
    setProfilePhotoError('')
  }
  const clearProfilePhoto = () => {
    if (profilePhotoPreview) URL.revokeObjectURL(profilePhotoPreview)
    setProfilePhoto(null)
    setProfilePhotoPreview('')
    setRemoveProfilePhoto(true)
    setProfilePhotoError('')
    if (profilePhotoInput.current) profilePhotoInput.current.value = ''
  }
  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSavingProfile(true); setMessage('')
    const currentImagePath = profile.profile_image_path
    let nextImagePath = removeProfilePhoto ? '' : currentImagePath
    let uploadedPath = ''
    try {
      const client = getSupabase()
      if (profilePhoto && userId) {
        const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
        uploadedPath = `${userId}/${crypto.randomUUID()}.${extensions[profilePhoto.type]}`
        const upload = await client.storage.from('customer-profile-images').upload(uploadedPath, profilePhoto, { contentType: profilePhoto.type, cacheControl: '31536000' })
        if (upload.error) throw upload.error
        nextImagePath = uploadedPath
      }
      const { error } = await client.from('profiles').update({ first_name: profile.first_name.trim(), last_name: profile.last_name.trim(), preferred_name: profile.preferred_name.trim(), date_of_birth: profile.date_of_birth, mobile: profile.mobile.trim(), gender: profile.gender || null, profile_image_path: nextImagePath || null }).eq('id', userId)
      if (error) throw error
      if (currentImagePath && currentImagePath !== nextImagePath) await client.storage.from('customer-profile-images').remove([currentImagePath])
      setProfile(current => ({ ...current, first_name: current.first_name.trim(), last_name: current.last_name.trim(), preferred_name: current.preferred_name.trim(), profile_image_path: nextImagePath }))
      setProfilePhoto(null); setProfilePhotoPreview(''); setRemoveProfilePhoto(false); setProfilePhotoError('')
      window.dispatchEvent(new CustomEvent('profile-image-updated', { detail: nextImagePath }))
      setMessage('Your profile details have been updated.')
    } catch (error) {
      if (uploadedPath) await getSupabase().storage.from('customer-profile-images').remove([uploadedPath])
      setProfilePhotoError(errorMessage(error)); setMessage(errorMessage(error))
    } finally { setSavingProfile(false) }
  }
  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const currentPassword = String(values.get('current_password') || '')
    const newPassword = String(values.get('new_password') || '')
    const confirmPassword = String(values.get('confirm_password') || '')
    if (newPassword !== confirmPassword) {
      setPasswordMessage('The new passwords do not match.')
      return
    }
    if (currentPassword === newPassword) {
      setPasswordMessage('Choose a new password that is different from your current password.')
      return
    }
    if (!session.user.email) {
      setPasswordMessage('This account does not have an email address available for password verification.')
      return
    }
    setChangingPassword(true)
    setPasswordMessage('')
    try {
      const client = getSupabase()
      await verifyCurrentPassword(session.user.email, currentPassword)
      const update = await client.auth.updateUser({ password: newPassword })
      if (update.error) throw update.error
      setPasswordModalOpen(false)
      setMessage('')
      setPasswordSuccess('Your password has been changed.')
    } catch (error) {
      setPasswordMessage(errorMessage(error))
    } finally {
      setChangingPassword(false)
    }
  }
  const deleteAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const confirmation = String(new FormData(event.currentTarget).get('delete_confirmation') || '').trim()
    if (confirmation !== 'DELETE') {
      setDeleteMessage('Type DELETE exactly to confirm account deletion.')
      return
    }
    setDeletingAccount(true)
    setDeleteMessage('')
    try {
      const client = getSupabase()
      const { error } = await client.functions.invoke('delete-account', { body: { confirmation } })
      if (error) {
        let detail = error.message
        if ('context' in error && error.context instanceof Response) {
          const body = await error.context.json().catch(() => null)
          detail = body?.error || detail
        }
        throw new Error(detail)
      }
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined)
      window.location.assign('/')
    } catch (error) {
      setDeleteMessage(errorMessage(error))
      setDeletingAccount(false)
    }
  }
  const changeView = (nextView: AccountView) => {
    setActiveView(nextView)
    setMobileAccountMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const navItems = [
    { id: 'home' as const, label: 'Home', icon: Home },
    { id: 'history' as const, label: 'Appointments', icon: CalendarDays },
    { id: 'messages' as const, label: 'Messages', icon: MessageCircle },
    { id: 'todos' as const, label: 'To-dos', icon: ListChecks },
    { id: 'between' as const, label: 'Between sessions', icon: BookOpen },
    { id: 'profile' as const, label: 'Profile', icon: UserRound },
  ]
  const visibleProfilePhoto = profilePhotoPreview || (!removeProfilePhoto ? customerProfileImageUrl(profile.profile_image_path) : '')
  const profileForm = () => <form className="account-settings-form account-profile-form" onSubmit={saveProfile}>
    <section className="account-profile-photo"><div className="account-profile-photo-preview">{visibleProfilePhoto ? <img src={visibleProfilePhoto} alt="Profile preview" /> : <UserRound />}</div><div><span>Profile picture <small>Optional</small></span><small>JPG, PNG or WebP · Maximum 5 MB</small><div><button type="button" onClick={() => profilePhotoInput.current?.click()}><ImagePlus />{visibleProfilePhoto ? 'Replace picture' : 'Choose picture'}</button>{visibleProfilePhoto && <button type="button" className="remove" onClick={clearProfilePhoto}>Remove</button>}</div></div><input ref={profilePhotoInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => chooseProfilePhoto(event.target.files?.[0])} /></section>
    {profilePhotoError && <p className="account-password-message" role="alert">{profilePhotoError}</p>}
    <div className="account-settings-row"><label><span>First name</span><input value={profile.first_name} onChange={event => updateProfile('first_name', event.target.value)} maxLength={100} autoComplete="given-name" required /></label><label><span>Last name</span><input value={profile.last_name} onChange={event => updateProfile('last_name', event.target.value)} maxLength={100} autoComplete="family-name" required /></label></div>
    <div className="account-settings-row"><label><span>Preferred name <small>Optional</small></span><input value={profile.preferred_name} onChange={event => updateProfile('preferred_name', event.target.value)} maxLength={100} autoComplete="nickname" /></label><label><span>Account email</span><input type="email" value={profile.contact_email || session.user.email || ''} readOnly /></label></div>
    <div className="account-settings-row"><label><span>Mobile number</span><input type="tel" inputMode="numeric" value={profile.mobile} onChange={event => updateProfile('mobile', event.target.value.replace(/\D/g, '').slice(0, 10))} pattern="04[0-9]{8}" title="Enter 10 digits starting with 04" autoComplete="tel" required /></label><label><span>Date of birth</span><input type="date" value={profile.date_of_birth} onChange={event => updateProfile('date_of_birth', event.target.value)} max={new Date().toISOString().slice(0, 10)} autoComplete="bday" required /></label></div>
    <label><span>Gender <small>Optional</small></span><select value={profile.gender} onChange={event => updateProfile('gender', event.target.value)}><option value="">Prefer not to say</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></label>
    <div className="account-settings-actions"><button type="button" className="account-delete-link" onClick={() => { setDeleteMessage(''); setDeleteModalOpen(true) }}><Trash2 />Delete account</button><div className="account-profile-actions"><div className="account-password-action">{passwordSuccess && <span className="account-password-success" role="status">{passwordSuccess}</span>}<button type="button" className="account-change-password" onClick={() => { setMessage(''); setPasswordMessage(''); setPasswordSuccess(''); setPasswordModalOpen(true) }}><KeyRound />Change password</button></div><button type="submit" className="account-save-profile" disabled={savingProfile}><Save />{savingProfile ? 'Saving…' : 'Save changes'}</button></div></div>
  </form>
  const noBookings = <section className="account-empty"><div><HeartHandshake /></div><h2>No upcoming bookings</h2><p>You do not have any sessions scheduled. When you’re ready, complete a new check-in and choose a listener and time that works for you.</p><a href="/get-matched?fresh=1">Start a new check-in <ArrowRight /></a></section>
  const creditCard = (className = '') => <div className={`account-rail-credit ${className}`.trim()}><div className="account-rail-credit-label"><Layers3 /><span>Standard-session credits</span></div><strong className={creditAnimation ? `account-credit-value ${creditAnimation.phase}` : 'account-credit-value'} aria-label={`${credits.standard_credits} session credits`}><b>{creditAnimation?.phase === 'add' ? creditAnimation.from : credits.standard_credits}</b>{creditAnimation && <em aria-hidden="true">+{creditAnimation.added}</em>}</strong><p>50-minute standard sessions</p><div className="account-credit-actions"><a href={repeatMatchHref}>Book a session <ArrowRight /></a><a className="account-credit-topup" href="/pricing">Top up credits</a></div></div>
  return <main className="account-page">
    <div className={`account-dashboard-grid ${activeView === 'home' ? '' : 'account-dashboard-grid-wide'}`}>
      <div className="account-sidebar-column"><aside className="account-sidebar" aria-label="Account navigation"><nav>{navItems.map(item => { const Icon = item.icon; const count = item.id === 'messages' ? unreadSupport.messages : item.id === 'todos' ? unreadSupport.todos : 0; return <button key={item.id} type="button" className={activeView === item.id ? 'active' : ''} onClick={() => changeView(item.id)}><Icon /><span>{item.label}</span>{count > 0 && <span className="account-nav-badge" aria-label={`${count} unread ${item.label.toLowerCase()}`}>{count > 99 ? '99+' : count}</span>}</button> })}</nav>{listenerAccount && admin !== userId && <a href="/listener"><ListenerMark />Listener dashboard</a>}{admin === userId && <a href="/admin"><ShieldCheck />Admin dashboard</a>}</aside></div>
      <div className="account-dashboard-main">
        {new URLSearchParams(location.search).has('checkout') && <div className="account-checkout-return" role="status"><Clock3 /><div><h2>Your payment wasn’t completed</h2><p>Your details are saved and the selected time remains held until the countdown ends.</p></div></div>}
        {message && <p className="account-message" role="status">{message}</p>}
        {activeView === 'home' && <>
          <section className="account-listener-overview"><div><span className="account-card-label">My listener</span><h2>{primaryListener ? names[primaryListener.listener_id] || 'Your listener' : 'Find someone who feels right for you'}</h2><p>{primaryListener ? 'Your chosen listener will support your upcoming conversation.' : 'Complete the matching questions to receive a listener recommendation based on what you want to talk about.'}</p></div><a className="account-listener-book" href={repeatMatchHref}>Book a session <ArrowRight /></a>{creditCard('account-listener-credit')}</section>
          {pendingBookings.length > 0 && <section className="account-section"><div className="account-section-heading"><div><span>Action needed</span><h2>Complete your booking</h2></div><p>Your appointment is held for 15 minutes while you finish payment.</p></div><div className="account-list">{pendingBookings.map(booking => bookingCard(booking))}</div></section>}
          <section className="account-section account-home-upcoming"><div className="account-section-heading"><div><h2>Upcoming booking</h2></div></div>{upcomingBookings.length ? <div className="account-list">{upcomingBookings.slice(0, 1).map(featuredBookingCard)}</div> : noBookings}</section>
        </>}
        {activeView === 'messages' && <SupportWorkspace role="customer" mode="messages" currentUserId={session.user.id} contacts={supportContacts} onUnreadChange={() => setSupportNotificationRefresh(value => value + 1)} />}
        {activeView === 'todos' && <SupportWorkspace role="customer" mode="todos" currentUserId={session.user.id} contacts={supportContacts} onUnreadChange={() => setSupportNotificationRefresh(value => value + 1)} />}
        {activeView === 'between' && <section className="account-simple-panel account-between-page"><header><div className="account-feature-icon"><BookOpen /></div><div><span className="account-card-label">Continued support</span><h2>Between sessions</h2><p>Keep helpful resources from your listener together in one place.</p></div></header><div className="account-between-empty"><div className="account-between-empty-icon"><BookOpen /></div><div><strong>No resources have been shared yet</strong><span>Reflections, worksheets and useful links will appear here when your listener sends them.</span></div><button type="button" onClick={() => changeView('messages')}>View messages <ArrowRight /></button></div></section>}
        {activeView === 'history' && <section className="account-section account-section-first account-sessions"><div className="account-section-heading"><div><span>Your schedule</span><h2>Appointments</h2></div><div className="account-section-heading-actions"><button type="button" className="account-calendar-all" disabled={upcomingBookings.length === 0} title={upcomingBookings.length === 0 ? 'No upcoming appointments to add' : 'Download all upcoming appointments'} onClick={downloadUpcomingCalendar}><Download />Add to calendar</button><a className="account-book-session" href={repeatMatchHref}>Book a session <ArrowRight /></a></div></div><div className="account-session-tabs" role="tablist" aria-label="Appointment records"><button type="button" role="tab" aria-selected={sessionsTab === 'upcoming'} className={sessionsTab === 'upcoming' ? 'active' : ''} onClick={() => setSessionsTab('upcoming')}>Upcoming <span>{pendingBookings.length + upcomingBookings.length}</span></button><button type="button" role="tab" aria-selected={sessionsTab === 'past'} className={sessionsTab === 'past' ? 'active' : ''} onClick={() => setSessionsTab('past')}>Past <span>{historyBookings.length}</span></button></div>{sessionsTab === 'upcoming' ? pendingBookings.length || upcomingBookings.length ? <>{pendingBookings.length > 0 && <div className="account-list account-pending-list">{pendingBookings.map(booking => bookingCard(booking))}</div>}{upcomingBookings.length > 0 && <div className="account-history-list">{upcomingBookings.map(booking => compactAppointmentRow(booking, true))}</div>}</> : noBookings : historyBookings.length ? <div className="account-history-list">{historyBookings.map(booking => compactAppointmentRow(booking))}</div> : <section className="account-empty account-history-empty"><div><CalendarDays /></div><h2>No past sessions yet</h2><p>Your completed and expired sessions will appear here.</p></section>}</section>}
        {activeView === 'profile' && <section className="account-simple-panel"><span className="account-card-label">Your details</span><h2>My information</h2>{profileForm()}</section>}
      </div>
      {activeView === 'home' && <aside className="account-dashboard-rail">{creditCard()}<section className="account-assistance"><div className="account-help-icon"><HelpCircle /></div><h2>Need assistance?</h2><p>Have a question about choosing a listener, your booking, or payment? We’re here to help.</p><a href="/contact">Contact us <ArrowRight /></a><hr /><span>Listen offers peer support</span><small>For immediate danger or a crisis, call 000 or Lifeline on 13 11 14.</small></section></aside>}
    </div>
    <nav className="account-mobile-nav" aria-label="Mobile account navigation">
      {navItems.slice(0, 3).map(item => { const Icon = item.icon; const count = item.id === 'messages' ? unreadSupport.messages : 0; return <button key={item.id} type="button" className={activeView === item.id ? 'active' : ''} aria-current={activeView === item.id ? 'page' : undefined} onClick={() => changeView(item.id)}><span><Icon />{count > 0 && <b aria-label={`${count} unread messages`}>{count > 99 ? '99+' : count}</b>}</span><small>{item.label}</small></button> })}
      <button type="button" className={['todos', 'between', 'profile'].includes(activeView) || mobileAccountMenuOpen ? 'active' : ''} aria-expanded={mobileAccountMenuOpen} aria-controls="account-mobile-more" onClick={() => setMobileAccountMenuOpen(open => !open)}><span><MoreHorizontal />{unreadSupport.todos > 0 && <b aria-label={`${unreadSupport.todos} unread to-dos`}>{unreadSupport.todos > 99 ? '99+' : unreadSupport.todos}</b>}</span><small>More</small></button>
    </nav>
    {mobileAccountMenuOpen && <><button type="button" className="account-mobile-more-backdrop" aria-label="Close account menu" onClick={() => setMobileAccountMenuOpen(false)} /><section id="account-mobile-more" className="account-mobile-more" aria-label="More account sections"><header><strong>More</strong><button type="button" aria-label="Close account menu" onClick={() => setMobileAccountMenuOpen(false)}><X /></button></header>{navItems.slice(3).map(item => { const Icon = item.icon; const count = item.id === 'todos' ? unreadSupport.todos : 0; return <button key={item.id} type="button" className={activeView === item.id ? 'active' : ''} onClick={() => changeView(item.id)}><Icon /><span>{item.label}</span>{count > 0 && <b>{count > 99 ? '99+' : count}</b>}</button> })}</section></>}
    {passwordModalOpen && <div className="account-password-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !changingPassword) { setPasswordModalOpen(false); setPasswordMessage('') } }}><section className="account-password-modal" role="dialog" aria-modal="true" aria-labelledby="account-password-title"><header><div><span className="account-card-label">Account security</span><h2 id="account-password-title">Change password</h2></div><button type="button" aria-label="Close password dialog" disabled={changingPassword} onClick={() => { setPasswordModalOpen(false); setPasswordMessage('') }}><X /></button></header><form onSubmit={changePassword}><label><span>Current password</span><input type="password" name="current_password" autoComplete="current-password" required autoFocus /></label><label><span>New password</span><input type="password" name="new_password" autoComplete="new-password" minLength={8} required /></label><label><span>Confirm new password</span><input type="password" name="confirm_password" autoComplete="new-password" minLength={8} required /></label><small>Use at least 8 characters.</small>{passwordMessage && <p className="account-password-message" role="alert">{passwordMessage}</p>}<div><button type="button" className="account-password-cancel" disabled={changingPassword} onClick={() => { setPasswordModalOpen(false); setPasswordMessage('') }}>Cancel</button><button type="submit" className="account-password-submit" disabled={changingPassword}>{changingPassword ? 'Changing…' : 'Change password'}</button></div></form></section></div>}
    {deleteModalOpen && <div className="account-password-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !deletingAccount) { setDeleteModalOpen(false); setDeleteMessage('') } }}><section className="account-password-modal account-delete-modal" role="dialog" aria-modal="true" aria-labelledby="account-delete-title"><header><div><span className="account-card-label">Permanent action</span><h2 id="account-delete-title">Delete your account?</h2></div><button type="button" aria-label="Close delete account dialog" disabled={deletingAccount} onClick={() => { setDeleteModalOpen(false); setDeleteMessage('') }}><X /></button></header><form onSubmit={deleteAccount}><p>This permanently removes your profile, appointments, messages, to-dos and unused credits. This action cannot be undone.</p><label><span>Type DELETE to confirm</span><input name="delete_confirmation" autoComplete="off" spellCheck={false} required autoFocus /></label>{deleteMessage && <p className="account-password-message" role="alert">{deleteMessage}</p>}<div><button type="button" className="account-password-cancel" disabled={deletingAccount} onClick={() => { setDeleteModalOpen(false); setDeleteMessage('') }}>Cancel</button><button type="submit" className="account-delete-confirm" disabled={deletingAccount}>{deletingAccount ? 'Deleting…' : 'Delete account'}</button></div></form></section></div>}
    {rescheduleBooking && <div className="account-password-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !rescheduleLoading) setRescheduleBooking(null) }}>
      <section className="account-password-modal account-reschedule-modal" role="dialog" aria-modal="true" aria-labelledby="account-reschedule-title">
        <header><div><span className="account-card-label">Change appointment</span><h2 id="account-reschedule-title">Choose a new time</h2></div><button type="button" aria-label="Close reschedule dialog" disabled={rescheduleLoading} onClick={() => setRescheduleBooking(null)}><X /></button></header>
        <form onSubmit={submitReschedule}>
          <div className="account-reschedule-current"><span>Current appointment</span><strong>{new Date(rescheduleBooking.starts_at).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })} at {new Date(rescheduleBooking.starts_at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</strong></div>
          {rescheduleLoading && !rescheduleSlots.length ? <p role="status">Loading available times…</p> : rescheduleSlots.length ? <CustomerRescheduleSchedule slots={rescheduleSlots} selectedDay={rescheduleDay} selectedMonth={rescheduleMonth} selectedSlotId={rescheduleSlotId} onDayChange={setRescheduleDay} onMonthChange={setRescheduleMonth} onSlotChange={setRescheduleSlotId} /> : !rescheduleLoading && <p>No alternative times are currently available with this listener.</p>}
          {rescheduleError && <p className="account-password-message" role="alert">{rescheduleError}</p>}
          <div><button type="button" className="account-password-cancel" disabled={rescheduleLoading} onClick={() => setRescheduleBooking(null)}>Keep current time</button><button type="submit" className="account-password-submit" disabled={rescheduleLoading || !rescheduleSlotId}>{rescheduleLoading ? 'Updating…' : 'Confirm new time'}</button></div>
        </form>
      </section>
    </div>}
  </main>
}
export default AccountPage
