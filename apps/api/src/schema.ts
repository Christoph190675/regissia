import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

// user, session, account, verification et rate_limit suivent le modèle de Better Auth.
// security_event, sign_in_attempt et email_quota sont propres à Regissia.

const id = () => uuid('id').primaryKey().default(sql`uuidv7()`)
const date = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => date('created_at').notNull().defaultNow()
const updatedAt = () =>
  date('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const user = pgTable(
  'user',
  {
    id: id(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    termsVersion: text('terms_version').notNull(),
    termsAcceptedAt: date('terms_accepted_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Empêche deux comptes qui ne diffèrent que par une majuscule.
  (table) => [check('user_email_lowercase', sql`${table.email} = lower(${table.email})`)],
)

const ownerId = () =>
  uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' })

export const session = pgTable(
  'session',
  {
    id: id(),
    userId: ownerId(),
    token: text('token').notNull().unique(),
    expiresAt: date('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.userId), index().on(table.expiresAt)],
)

export const account = pgTable(
  'account',
  {
    id: id(),
    userId: ownerId(),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    /** Toujours haché. */
    password: text('password'),
    // Colonnes exigées par Better Auth, vides tant qu'il n'y a pas de connexion Google.
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: date('access_token_expires_at'),
    refreshTokenExpiresAt: date('refresh_token_expires_at'),
    scope: text('scope'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.userId), unique().on(table.providerId, table.accountId)],
)

export const verification = pgTable(
  'verification',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: date('expires_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index().on(table.identifier), index().on(table.expiresAt)],
)

export const rateLimit = pgTable('rate_limit', {
  id: id(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
})

/** Journal de sécurité. Un déclencheur l'anonymise quand le compte est supprimé. */
export const securityEvent = pgTable(
  'security_event',
  {
    id: id(),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    type: text('type').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId), index().on(table.createdAt)],
)

/** Échecs de connexion par compte. L'e-mail n'y figure que sous forme d'empreinte. */
export const signInAttempt = pgTable('sign_in_attempt', {
  emailHash: text('email_hash').primaryKey(),
  failures: integer('failures').notNull().default(0),
  windowStart: date('window_start').notNull().defaultNow(),
  blockedUntil: date('blocked_until'),
})

/** Nombre d'e-mails envoyés à une même adresse, pour éviter d'inonder quelqu'un. */
export const emailQuota = pgTable('email_quota', {
  emailHash: text('email_hash').primaryKey(),
  sent: integer('sent').notNull(),
  windowStart: date('window_start').notNull(),
})
