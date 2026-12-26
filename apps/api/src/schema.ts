import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

// user, session, account, verification et rate_limit suivent le modèle de Better Auth.
// Les autres tables sont propres à Regissia.

const id = () => uuid('id').primaryKey().default(sql`uuidv7()`)
const date = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => date('created_at').notNull().defaultNow()
const updatedAt = () =>
  date('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

/** Organisation : son id sert de tenant et cloisonne les comptes. */
export const organization = pgTable(
  'organization',
  { id: id(), name: text('name').notNull() },
  // Deux clients peuvent porter le même nom, mais « Regissia » est à nous.
  (table) => [
    uniqueIndex('organization_regissia_unique')
      .on(sql`lower(${table.name})`)
      .where(sql`lower(${table.name}) = 'regissia'`),
  ],
)

export const user = pgTable(
  'user',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id),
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
  (table) => [
    check('user_email_lowercase', sql`${table.email} = lower(${table.email})`),
    index().on(table.organizationId),
  ],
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
    /** Personne à l'origine de l'action, si ce n'est pas le titulaire du compte. */
    actorId: uuid('actor_id').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.userId),
    index().on(table.actorId),
    index().on(table.createdAt),
  ],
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

/** Droit d'effectuer un type d'action : READ, WRITE, CREATE, DELETE, EXPORT ou IMPORT. */
export const claim = pgTable('claim', { name: text('name').primaryKey() })

/** Ensemble de claims sur une fonctionnalité de l'application. */
export const role = pgTable('role', {
  name: text('name').primaryKey(),
  /** Nom affiché dans l'application. */
  label: text('label').notNull(),
  /** Vide pour ADMIN et SUPER_ADMIN, qui couvrent toutes les fonctionnalités. */
  feature: text('feature'),
  /** Donné à un compte qui s'inscrit et crée son organisation, pas à un compte ajouté par e-mail. */
  isDefault: boolean('is_default').notNull().default(false),
})

/** Claims que l'on peut choisir pour un rôle. */
export const roleClaim = pgTable(
  'role_claim',
  {
    role: text('role')
      .notNull()
      .references(() => role.name, { onDelete: 'cascade', onUpdate: 'cascade' }),
    claim: text('claim')
      .notNull()
      .references(() => claim.name, { onDelete: 'cascade', onUpdate: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.role, table.claim] })],
)

export const userRole = pgTable(
  'user_role',
  {
    userId: ownerId(),
    role: text('role')
      .notNull()
      .references(() => role.name, { onDelete: 'cascade', onUpdate: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.role] }), index().on(table.role)],
)

/** Claims accordés à un compte pour chacun de ses rôles. ADMIN et SUPER_ADMIN n'en ont pas besoin. */
export const userRoleClaim = pgTable(
  'user_role_claim',
  {
    userId: uuid('user_id').notNull(),
    role: text('role').notNull(),
    claim: text('claim').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role, table.claim] }),
    foreignKey({ columns: [table.userId, table.role], foreignColumns: [userRole.userId, userRole.role] })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({ columns: [table.role, table.claim], foreignColumns: [roleClaim.role, roleClaim.claim] })
      .onDelete('cascade')
      .onUpdate('cascade'),
    index().on(table.role, table.claim),
  ],
)

/** Dossier de l'arborescence d'une organisation. Sans parent, il est à la racine. */
export const workspace = pgTable(
  'workspace',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id'),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    icon: text('icon').notNull().default('folder'),
    color: text('color').notNull().default('plum'),
    // Réponses propres à cet espace. Celles des espaces parents s'y ajoutent à la lecture.
    answerIdentity: text('answer_identity').notNull().default(''),
    answerAudience: text('answer_audience').notNull().default(''),
    answerPriority: text('answer_priority').notNull().default(''),
    /** Texte corrigé à la main. Sans correction, le texte est composé à partir des réponses. */
    instructions: text('instructions'),
    /** Texte composé au moment de la correction : s'il a changé depuis, elle est à revoir. */
    instructionsBase: text('instructions_base'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique().on(table.organizationId, table.id),
    // La clé porte aussi sur l'organisation : un parent ne peut pas venir d'un autre tenant.
    foreignKey({
      columns: [table.organizationId, table.parentId],
      foreignColumns: [table.organizationId, table.id],
      name: 'workspace_parent_fk',
    }).onDelete('cascade'),
    index().on(table.organizationId, table.parentId),
    check(
      'workspace_instructions_base',
      sql`(${table.instructions} is null) = (${table.instructionsBase} is null)`,
    ),
    // Pas deux fois le même nom au même endroit. À la racine, l'organisation tient lieu de parent.
    uniqueIndex('workspace_sibling_name_unique').on(
      sql`coalesce(${table.parentId}, ${table.organizationId})`,
      sql`lower(${table.name})`,
    ),
  ],
)

/** Compte en attente : il n'est créé que lorsque la personne ouvre son lien. */
export const invitation = pgTable(
  'invitation',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    /** Empreinte du jeton. Le jeton lui-même n'est que dans l'e-mail. */
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: date('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.organizationId, table.email),
    index().on(table.expiresAt),
    check('invitation_email_lowercase', sql`${table.email} = lower(${table.email})`),
  ],
)
