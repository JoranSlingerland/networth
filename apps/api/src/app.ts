import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { auth } from './auth/auth'
import { Conflict, Invalid, NotFound } from './data/household'
import { SheetRejected } from './import/write'
import { mailConfigured } from './mail'
import { financeRoutes } from './routes/finances'
import { householdRoutes } from './routes/household'
import { importRoutes } from './routes/import'
import { inviteRoutes } from './routes/invites'

export const app = new Hono().basePath('/api')

app.use(secureHeaders())
app.use(async (c, next) => {
  await next()
  // Responses carry personal data; never let a cache keep them.
  c.header('Cache-Control', 'no-store')
})

app.get('/health', (c) => c.json({ status: 'ok', version: process.env.APP_VERSION ?? 'dev' }))

/** What the sign-in page may offer before anyone is signed in. */
app.get('/auth-options', (c) => c.json({ emailLinks: mailConfigured() }))

app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))

app.route('/', inviteRoutes)
app.route('/', householdRoutes)
app.route('/', financeRoutes)
app.route('/', importRoutes)

app.notFound((c) => c.json({ error: 'Not found.' }, 404))

app.onError((error, c) => {
  if (error instanceof NotFound) return c.json({ error: error.message }, 404)
  if (error instanceof Conflict) return c.json({ error: error.message }, 409)
  if (error instanceof Invalid) return c.json({ error: error.message }, 400)
  if (error instanceof SheetRejected) return c.json({ error: error.message, ...error.details }, 422)
  if (error instanceof HTTPException) return error.getResponse()
  // Log the error, not the request: bodies hold amounts and names.
  console.error(error)
  return c.json({ error: 'Something went wrong on the server.' }, 500)
})

export type AppType = typeof app
