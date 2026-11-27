import { createClient } from 'npm:@supabase/supabase-js@2'
import Stripe from 'npm:stripe@18'

export const db = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
export const stripe = () => new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { httpClient: Stripe.createFetchHttpClient() })

const stripeProductVariables = {
  intro: 'STRIPE_PRODUCT_INTRO_ID',
  standard: 'STRIPE_PRODUCT_STANDARD_ID',
  extended: 'STRIPE_PRODUCT_EXTENDED_ID',
  standard_3: 'STRIPE_PRODUCT_BUNDLE_3_ID',
  standard_5: 'STRIPE_PRODUCT_BUNDLE_5_ID',
} as const

export type StripeProductCode = keyof typeof stripeProductVariables

export function stripeProductId(code: StripeProductCode) {
  const variable = stripeProductVariables[code]
  const productId = Deno.env.get(variable)
  if (!productId || !/^prod_[A-Za-z0-9]+$/.test(productId)) throw new Error(variable + ' must contain a valid Stripe Product ID')
  return productId
}

export function stripePriceData(code: StripeProductCode, name: string, amountCents: number) {
  const base = { currency: 'aud' as const, unit_amount: amountCents }
  if (Deno.env.get('STRIPE_SECRET_KEY')?.startsWith('sk_test_')) return { ...base, product_data: { name } }
  return { ...base, product: stripeProductId(code) }
}
export const appUrl = () => {
  const url = Deno.env.get('APP_URL')
  if (!url) throw new Error('APP_URL must be configured')
  return new URL(url).origin
}
export function allowedOrigin(origin: string | null) {
  if (!origin) return true
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean)
  return [appUrl(), ...configured].includes(origin)
}
export function cors(origin?: string | null) {
  const responseOrigin = origin && allowedOrigin(origin) ? origin : appUrl()
  return { 'Access-Control-Allow-Origin': responseOrigin, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' }
}
export function json(body: unknown, status = 200, origin?: string | null) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })
}
export async function settle(session: Stripe.Checkout.Session, client = db()) {
  const bundleOrder = session.metadata?.bundle_order_id
  if (bundleOrder) {
    const paid = session.payment_status === 'paid'
    if (!paid && session.status !== 'expired') return
    const { error } = await client.rpc('settle_bundle_checkout', {
      p_order: bundleOrder, p_session: session.id, p_paid: paid,
      p_amount: session.amount_total, p_currency: session.currency,
    })
    if (error) throw error
    return
  }
  const booking = session.metadata?.booking_id
  if (!booking) throw new Error('Missing booking metadata')
  const paid = session.payment_status === 'paid'
  if (!paid && session.status !== 'expired') return
  const { error } = await client.rpc('settle_checkout', {
    p_booking: booking, p_session: session.id, p_paid: paid,
    p_amount: session.amount_total, p_currency: session.currency,
  })
  if (error) throw error
}
