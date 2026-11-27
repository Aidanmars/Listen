import { allowedOrigin, appUrl, cors, db, json } from '../_shared/clients.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character)

type Booking = {
  id: string
  user_id: string
  listener_id: string
  starts_at: string
  ends_at: string
}

const sender = { name: 'Listen Mental Health', email: 'listenaustraliaofficial@gmail.com' }

async function notifyListenerReschedule(booking: Booking, previousStart: string): Promise<boolean> {
  const key = Deno.env.get('BREVO_API_KEY')
  if (!key) return false
  const client = db()
  const { data: account, error: accountError } = await client.from('listener_accounts')
    .select('user_id').eq('listener_id', booking.listener_id).maybeSingle()
  if (accountError || !account) return false
  const { data: auth, error: authError } = await client.auth.admin.getUserById(account.user_id)
  if (authError || !auth.user?.email) return false
  const { data: listener } = await client.from('listeners').select('name').eq('id', booking.listener_id).maybeSingle()
  const formatter = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', weekday: 'long', day: 'numeric', month: 'long',
    year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  })
  const oldWhen = formatter.format(new Date(previousStart))
  const newWhen = formatter.format(new Date(booking.starts_at))
  const minutes = Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000)
  const greeting = listener?.name ? `Hi ${listener.name},` : 'Hello,'
  const htmlContent = '<!doctype html><html><body style="margin:0;padding:28px;background:#f4f8fc;font-family:Arial,sans-serif;color:#243d64">' +
    '<div style="max-width:560px;margin:auto;padding:32px;background:#fff;border:1px solid #d7e5f1;border-radius:16px">' +
    '<p style="margin:0 0 20px;color:#31568f;font-size:13px;font-weight:bold;letter-spacing:1px">LISTEN MENTAL HEALTH</p>' +
    '<h1 style="margin:0 0 16px;color:#173d78;font-size:27px">Session rescheduled</h1>' +
    '<p>' + escapeHtml(greeting) + '</p><p>A customer has changed the time of a confirmed session with you.</p>' +
    '<div style="padding:16px;background:#edf5fb;border-radius:10px"><p style="margin:0 0 10px"><strong>Previous time:</strong><br>' + escapeHtml(oldWhen) + '</p>' +
    '<p style="margin:0"><strong>New time:</strong><br>' + escapeHtml(newWhen) + '</p></div>' +
    '<p><strong>Duration:</strong> ' + minutes + ' minutes</p>' +
    '<p><a href="' + escapeHtml(appUrl() + '/listener') + '" style="display:inline-block;padding:12px 18px;border-radius:9px;background:#173d78;color:#fff;text-decoration:none;font-weight:bold">View your listener dashboard</a></p>' +
    '</div></body></html>'
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender,
      to: [{ email: auth.user.email }],
      subject: 'A listening session has been rescheduled',
      htmlContent,
    }),
  })
  return response.ok
}

async function notifyCustomerReschedule(booking: Booking, previousStart: string): Promise<boolean> {
  const key = Deno.env.get('BREVO_API_KEY')
  if (!key) return false
  const client = db()
  const { data: auth, error: authError } = await client.auth.admin.getUserById(booking.user_id)
  if (authError || !auth.user?.email) return false
  const [{ data: profile }, { data: listener }] = await Promise.all([
    client.from('profiles').select('first_name,preferred_name').eq('id', booking.user_id).maybeSingle(),
    client.from('listeners').select('name').eq('id', booking.listener_id).maybeSingle(),
  ])
  const formatter = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', weekday: 'long', day: 'numeric', month: 'long',
    year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  })
  const oldWhen = formatter.format(new Date(previousStart))
  const newWhen = formatter.format(new Date(booking.starts_at))
  const minutes = Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000)
  const name = profile?.preferred_name || profile?.first_name
  const greeting = name ? `Hi ${name},` : 'Hello,'
  const listenerName = listener?.name || 'your listener'
  const htmlContent = '<!doctype html><html><body style="margin:0;padding:28px;background:#f4f8fc;font-family:Arial,sans-serif;color:#243d64">' +
    '<div style="max-width:560px;margin:auto;padding:32px;background:#fff;border:1px solid #d7e5f1;border-radius:16px">' +
    '<p style="margin:0 0 20px;color:#31568f;font-size:13px;font-weight:bold;letter-spacing:1px">LISTEN MENTAL HEALTH</p>' +
    '<h1 style="margin:0 0 16px;color:#173d78;font-size:27px">Your session has been rescheduled</h1>' +
    '<p>' + escapeHtml(greeting) + '</p><p>' + escapeHtml(listenerName) + ' has changed the time of your upcoming session.</p>' +
    '<div style="padding:16px;background:#edf5fb;border-radius:10px"><p style="margin:0 0 10px"><strong>Previous time:</strong><br>' + escapeHtml(oldWhen) + '</p>' +
    '<p style="margin:0"><strong>New time:</strong><br>' + escapeHtml(newWhen) + '</p></div>' +
    '<p><strong>Duration:</strong> ' + minutes + ' minutes</p>' +
    '<p><a href="' + escapeHtml(appUrl() + '/account?view=history') + '" style="display:inline-block;padding:12px 18px;border-radius:9px;background:#173d78;color:#fff;text-decoration:none;font-weight:bold">View your appointment</a></p>' +
    '<p style="color:#5d7088;font-size:13px">If this new time does not work for you, sign in to reschedule again or contact us.</p>' +
    '</div></body></html>'
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender,
      to: [{ email: auth.user.email }],
      subject: 'Your listening session has been rescheduled',
      htmlContent,
    }),
  })
  return response.ok
}

Deno.serve(async request => {
  const origin = request.headers.get('origin')
  const respond = (body: unknown, status = 200) => json(body, status, origin)
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors(origin) })
  if (request.method !== 'POST') return respond({ error: 'Method not allowed' }, 405)

  try {
    if (!allowedOrigin(origin)) return respond({ error: 'Origin not allowed' }, 403)
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
    if (!token) return respond({ error: 'Please sign in first' }, 401)
    const client = db()
    const { data: { user }, error: authError } = await client.auth.getUser(token)
    if (authError || !user) return respond({ error: 'Please sign in first' }, 401)
    const body = await request.json().catch(() => null)
    if (!body || typeof body.booking_id !== 'string' || !uuid.test(body.booking_id) ||
      typeof body.slot_id !== 'string' || !uuid.test(body.slot_id)) {
      return respond({ error: 'Choose a valid appointment and time' }, 400)
    }
    const { data: previous, error: previousError } = await client.from('appointments')
      .select('id,user_id,listener_id,starts_at,ends_at').eq('id', body.booking_id).maybeSingle()
    if (previousError) throw previousError
    if (!previous) return respond({ error: 'Appointment not found' }, 404)
    const customerRequest = previous.user_id === user.id
    if (!customerRequest) {
      const { data: listenerAccount, error: listenerError } = await client.from('listener_accounts')
        .select('listener_id').eq('user_id', user.id).eq('listener_id', previous.listener_id).maybeSingle()
      if (listenerError) throw listenerError
      if (!listenerAccount) return respond({ error: 'Appointment not found' }, 404)
    }
    const { data: booking, error: rescheduleError } = await client.rpc('reschedule_appointment', {
      p_user: previous.user_id, p_booking: body.booking_id, p_slot: body.slot_id,
    })
    if (rescheduleError) return respond({ error: rescheduleError.message }, 409)
    const emailSent = await (customerRequest
      ? notifyListenerReschedule(booking as Booking, previous.starts_at)
      : notifyCustomerReschedule(booking as Booking, previous.starts_at)).catch(error => {
      console.error('Reschedule email failed', error)
      return false
    })
    return respond({ booking, email_sent: emailSent })
  } catch (error) {
    console.error('reschedule-appointment failed', error)
    return respond({ error: 'The appointment could not be rescheduled. Please try again or contact support.' }, 500)
  }
})
