import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { eq } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { Config } from './config.ts'
import type { Database } from './database.ts'
import { withoutQueryValues } from './logger.ts'
import {
  existingAccountEmail,
  passwordChangedEmail,
  resetPasswordEmail,
  verificationEmail,
  type Email,
  type SendEmail,
} from './mailer.ts'
import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, verifyPassword } from './password.ts'
import { createOrganization } from './organizations.ts'
import { giveDefaultRoles } from './roles.ts'
import * as schema from './schema.ts'
import { recordEvent } from './security-event.ts'
import { clearAttempts, hashEmail } from './sign-in-limit.ts'

export const TERMS_VERSION = '1'

/** En-tête interne, toujours réécrit par notre serveur avant d'appeler Better Auth. */
export const CLIENT_IP_HEADER = 'x-client-ip'

type AuthOptions = {
  db: Database
  config: Pick<Config, 'appUrl' | 'authSecret'>
  sendEmail: SendEmail
  log: FastifyBaseLogger
}

export type Auth = ReturnType<typeof createAuth>

export function createAuth({ db, config, sendEmail, log }: AuthOptions) {
  // L'envoi se fait après la réponse : sa durée ne révèle pas si un compte existe.
  function sendLater(email: Email) {
    sendEmail(email).catch((error: unknown) => log.error(error, 'e-mail non envoyé'))
  }

  const visitor = (headers: Headers | undefined) => ({
    ipAddress: headers?.get(CLIENT_IP_HEADER) ?? null,
    userAgent: headers?.get('user-agent') ?? null,
  })

  return betterAuth({
    baseURL: config.appUrl,
    secret: config.authSecret,
    database: drizzleAdapter(db, { provider: 'pg', schema, transaction: true }),
    telemetry: { enabled: false },
    logger: {
      level: 'error',
      log: (_level, message) => log.error(withoutQueryValues(message)),
    },
    advanced: {
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      disableOriginCheck: false,
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      customRules: {
        // Lue à chaque page : elle ne permet de rien deviner.
        '/get-session': false,
        '/sign-up/email': { window: 600, max: 10 },
        '/send-verification-email': { window: 600, max: 10 },
        '/verify-email': { window: 60, max: 20 },
        '/sign-in/email': { window: 60, max: 20 },
        '/request-password-reset': { window: 600, max: 10 },
        '/reset-password': { window: 60, max: 10 },
        '/change-password': { window: 60, max: 10 },
        '/delete-user': { window: 60, max: 10 },
      },
    },
    session: {
      expiresIn: 7 * 24 * 3_600,
      // Prolongée au plus une fois par jour, quand l'application est utilisée.
      updateAge: 24 * 3_600,
    },
    verification: { storeIdentifier: 'hashed' },
    user: {
      deleteUser: { enabled: true },
      additionalFields: {
        // Remplis par le serveur ci-dessous, donc facultatifs pour Better Auth.
        organizationId: { type: 'string', required: false, input: false, returned: false },
        termsVersion: { type: 'string', required: false, input: false, returned: false },
        termsAcceptedAt: { type: 'date', required: false, input: false, returned: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Chaque inscription crée sa propre organisation, même si le nom existe déjà :
          // connaître le nom d'une organisation ne permet pas d'y entrer.
          before: async (user, context) => ({
            data: {
              ...user,
              organizationId: await createOrganization(db, context?.body?.organizationName),
              termsVersion: TERMS_VERSION,
              termsAcceptedAt: new Date(),
            },
          }),
          after: async (user, context) => {
            await giveDefaultRoles(db, user.id)
            await recordEvent(db, user.id, 'sign_up', visitor(context?.headers))
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      password: {
        hash: hashPassword,
        verify: ({ password, hash }) => verifyPassword(password, hash),
      },
      resetPasswordTokenExpiresIn: 3_600,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        sendLater(resetPasswordEmail(user.email, config.appUrl, token))
      },
      onPasswordReset: async ({ user }, request) => {
        // Le lien reçu prouve que l'adresse appartient bien à cette personne.
        await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, user.id))
        // Les autres liens demandés entre-temps ne doivent plus servir.
        await db.delete(schema.verification).where(eq(schema.verification.value, user.id))
        await clearAttempts(db, hashEmail(user.email, config.authSecret))
        await recordEvent(db, user.id, 'password_reset', visitor(request?.headers))
        sendLater(passwordChangedEmail(user.email, config.appUrl))
      },
      onExistingUserSignUp: async ({ user }) => {
        sendLater(existingAccountEmail(user.email, config.appUrl))
      },
    },
    emailVerification: {
      expiresIn: 3_600,
      sendOnSignUp: true,
      sendVerificationEmail: async ({ user, token }) => {
        sendLater(verificationEmail(user.email, config.appUrl, token))
      },
      afterEmailVerification: async (user, request) =>
        recordEvent(db, user.id, 'email_verified', visitor(request?.headers)),
    },
  })
}
