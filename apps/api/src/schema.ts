import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  json,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'

// user, session, account, verification et rate_limit suivent le modèle de Better Auth.
// Les autres tables sont propres à Regissia.

const id = () => uuid('id').primaryKey().default(sql`uuidv7()`)
const date = (name: string) => timestamp(name, { withTimezone: true })
const bytes = customType<{ data: Buffer }>({ dataType: () => 'bytea' })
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

/** Composant installé par une organisation. Ceux que Regissia fournit sont dans src/providers. */
export const component = pgTable(
  'component',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    app: text('app').notNull(),
    company: text('company').notNull(),
    /** Image SVG non relue : à ne montrer que dans une balise img. */
    icon: text('icon'),
    keyUrl: text('key_url').notNull(),
    /** Seuls noms de domaine que son code peut joindre. */
    hosts: text('hosts').array().notNull(),
    notice: text('notice'),
    keepsAssistants: boolean('keeps_assistants').notNull(),
    /** Code non relu : il ne s'exécute que dans src/sandbox. */
    source: text('source').notNull(),
    installedAt: date('installed_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.slug] })],
)

/** Accès d'une organisation à une IA, avec une clé d'API et un modèle. */
export const connector = pgTable(
  'connector',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Identifiant d'un composant, qui peut avoir disparu depuis. Voir components.ts. */
    provider: text('provider').notNull(),
    /** Copié à la création : l'IA garde son nom à l'écran même sans son composant. */
    providerApp: text('provider_app').notNull(),
    /** Domaines acceptés à la saisie de la clé. Vide pour une IA fournie par Regissia. */
    acceptedHosts: text('accepted_hosts').array(),
    model: text('model').notNull(),
    modelLabel: text('model_label').notNull(),
    /** Chiffrée par secret-box.ts. Ne quitte jamais le serveur, sauf vers son fournisseur. */
    encryptedKey: bytes('encrypted_key').notNull(),
    /** Quatre derniers caractères, pour reconnaître la clé. */
    keyHint: text('key_hint').notNull(),
    status: text('status').$type<'connected' | 'to_check'>().notNull(),
    checkedAt: date('checked_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique().on(table.organizationId, table.id),
    uniqueIndex('connector_name_unique').on(table.organizationId, sql`lower(${table.name})`),
    check('connector_status', sql`${table.status} in ('connected', 'to_check')`),
  ],
)

/** Assistant d'un espace. Son contexte n'est pas ici : il est lu dans l'espace. */
export const assistant = pgTable(
  'assistant',
  {
    id: id(),
    organizationId: uuid('organization_id').notNull(),
    workspaceId: uuid('workspace_id').notNull(),
    connectorId: uuid('connector_id'),
    name: text('name').notNull(),
    description: text('description').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique().on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.workspaceId],
      foreignColumns: [workspace.organizationId, workspace.id],
      name: 'assistant_workspace_fk',
    }).onDelete('cascade'),
    // La migration ne vide que connector_id : Drizzle ne sait pas l'écrire.
    foreignKey({
      columns: [table.organizationId, table.connectorId],
      foreignColumns: [connector.organizationId, connector.id],
      name: 'assistant_connector_fk',
    }).onDelete('set null'),
    index().on(table.organizationId, table.connectorId),
    uniqueIndex('assistant_name_unique').on(table.workspaceId, sql`lower(${table.name})`),
  ],
)

/** Savoir-faire commun à l'organisation, que ses assistants se partagent. */
export const competence = pgTable(
  'competence',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Quand l'utiliser. */
    description: text('description').notNull(),
    activity: text('activity').notNull(),
    // Vides seulement pour une compétence issue d'une ancienne mission, jusqu'à sa première modification.
    audience: text('audience').notNull(),
    checks: text('checks').notNull(),
    limits: text('limits').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique().on(table.organizationId, table.id),
    uniqueIndex('competence_name_unique').on(table.organizationId, sql`lower(${table.name})`),
  ],
)

/** Compétences d'un assistant. Les deux liens portent la même organisation. */
export const assistantCompetence = pgTable(
  'assistant_competence',
  {
    organizationId: uuid('organization_id').notNull(),
    assistantId: uuid('assistant_id').notNull(),
    competenceId: uuid('competence_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.assistantId, table.competenceId] }),
    foreignKey({
      columns: [table.organizationId, table.assistantId],
      foreignColumns: [assistant.organizationId, assistant.id],
      name: 'assistant_competence_assistant_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.organizationId, table.competenceId],
      foreignColumns: [competence.organizationId, competence.id],
      name: 'assistant_competence_competence_fk',
    }).onDelete('cascade'),
    index().on(table.organizationId, table.competenceId),
  ],
)

/** Copie d'un assistant chez un fournisseur. */
export const assistantUpload = pgTable(
  'assistant_upload',
  {
    organizationId: uuid('organization_id').notNull(),
    assistantId: uuid('assistant_id').notNull(),
    connectorId: uuid('connector_id').notNull(),
    remoteId: text('remote_id').notNull(),
    remoteVersion: text('remote_version').notNull(),
    /** Fixé au premier envoi : une nouvelle version doit garder le même nom. */
    skillName: text('skill_name').notNull(),
    /** Empreinte du contenu envoyé. Si elle diffère du contenu actuel, l'assistant est à renvoyer. */
    fingerprint: text('fingerprint').notNull(),
    uploadedAt: date('uploaded_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.assistantId, table.connectorId] }),
    foreignKey({
      columns: [table.organizationId, table.assistantId],
      foreignColumns: [assistant.organizationId, assistant.id],
      name: 'assistant_upload_assistant_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.organizationId, table.connectorId],
      foreignColumns: [connector.organizationId, connector.id],
      name: 'assistant_upload_connector_fk',
    }).onDelete('cascade'),
    index().on(table.organizationId, table.connectorId),
  ],
)

/** Travail confié à une IA, avec son résultat. */
export const run = pgTable(
  'run',
  {
    id: id(),
    organizationId: uuid('organization_id').notNull(),
    assistantId: uuid('assistant_id').notNull(),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
    // Copiés au lancement : le résultat reste lisible si le connecteur change ou disparaît.
    connectorName: text('connector_name').notNull(),
    provider: text('provider').notNull(),
    providerApp: text('provider_app').notNull(),
    providerCompany: text('provider_company').notNull(),
    modelLabel: text('model_label').notNull(),
    request: text('request').notNull(),
    status: text('status').$type<'running' | 'done' | 'failed'>().notNull().default('running'),
    failure: text('failure'),
    answer: text('answer'),
    /** Fichiers produits, mais trop gros ou trop nombreux pour être gardés. */
    filesSkipped: integer('files_skipped').notNull().default(0),
    createdAt: createdAt(),
    finishedAt: date('finished_at'),
  },
  (table) => [
    unique().on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.assistantId],
      foreignColumns: [assistant.organizationId, assistant.id],
      name: 'run_assistant_fk',
    }).onDelete('cascade'),
    index().on(table.assistantId, table.createdAt),
    index().on(table.userId),
    index('run_running_index').on(table.organizationId).where(sql`${table.status} = 'running'`),
    check('run_status', sql`${table.status} in ('running', 'done', 'failed')`),
    check('run_failure', sql`(${table.status} = 'failed') = (${table.failure} is not null)`),
    check('run_finished', sql`(${table.status} = 'running') = (${table.finishedAt} is null)`),
  ],
)

export const runFile = pgTable(
  'run_file',
  {
    id: id(),
    organizationId: uuid('organization_id').notNull(),
    runId: uuid('run_id').notNull(),
    kind: text('kind').$type<'input' | 'output'>().notNull(),
    name: text('name').notNull(),
    size: integer('size').notNull(),
    content: bytes('content').notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.runId],
      foreignColumns: [run.organizationId, run.id],
      name: 'run_file_run_fk',
    }).onDelete('cascade'),
    index().on(table.runId),
    check('run_file_kind', sql`${table.kind} in ('input', 'output')`),
  ],
)

/** Outil activé par un ADMIN. `tool` est partout l'identifiant d'un outil de src/tools. */
export const organizationTool = pgTable(
  'organization_tool',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    tool: text('tool').notNull(),
    activatedAt: date('activated_at').notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.tool] })],
)

// Désactiver un outil efface les comptes reliés et les liaisons commencées.
const activeTool = (table: { organizationId: AnyPgColumn; tool: AnyPgColumn }, name: string) =>
  foreignKey({
    columns: [table.organizationId, table.tool],
    foreignColumns: [organizationTool.organizationId, organizationTool.tool],
    name,
  }).onDelete('cascade')

/** Compte d'une personne dans une application. Il ne sert qu'à elle, et dans cette organisation. */
export const toolAccount = pgTable(
  'tool_account',
  {
    /** Lié au chiffrement des accès. */
    id: uuid('id').notNull().unique(),
    organizationId: uuid('organization_id').notNull(),
    userId: ownerId(),
    tool: text('tool').notNull(),
    /** Nom du compte, si l'application l'indique. */
    label: text('label'),
    /** Chiffrés par secret-box.ts. Ne quittent le serveur que vers l'application. */
    encryptedTokens: bytes('encrypted_tokens').notNull(),
    status: text('status').$type<'linked' | 'to_relink'>().notNull(),
    linkedAt: date('linked_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId, table.tool] }),
    activeTool(table, 'tool_account_tool_fk'),
    index().on(table.userId),
    index().on(table.organizationId, table.tool),
    check('tool_account_status', sql`${table.status} in ('linked', 'to_relink')`),
    check('tool_account_label', sql`length(${table.label}) <= 200`),
  ],
)

/** Liaison commencée, jusqu'au retour de la page de l'application. */
export const toolLink = pgTable(
  'tool_link',
  {
    /** Empreinte de la valeur confiée à l'application, qui ne sert qu'une fois. */
    stateHash: text('state_hash').primaryKey(),
    organizationId: uuid('organization_id').notNull(),
    userId: ownerId(),
    tool: text('tool').notNull(),
    encryptedVerifier: bytes('encrypted_verifier').notNull(),
    expiresAt: date('expires_at').notNull(),
  },
  (table) => [
    activeTool(table, 'tool_link_tool_fk'),
    index().on(table.userId),
    index().on(table.organizationId, table.tool),
    index().on(table.expiresAt),
  ],
)

/** Inscription de Regissia chez un éditeur qui la fait à la demande. Commune à toutes les organisations. */
export const toolClient = pgTable('tool_client', {
  tool: text('tool').primaryKey(),
  encryptedClient: bytes('encrypted_client').notNull(),
  createdAt: createdAt(),
})

/** Outil donné à un assistant. La ligne reste si l'outil est désactivé, pour le signaler. */
export const assistantTool = pgTable(
  'assistant_tool',
  {
    organizationId: uuid('organization_id').notNull(),
    assistantId: uuid('assistant_id').notNull(),
    tool: text('tool').notNull(),
    /** `read` : consulter seulement. `approve` : modifier aussi, avec l'accord de la personne. */
    mode: text('mode').$type<'read' | 'approve'>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.assistantId, table.tool] }),
    foreignKey({
      columns: [table.organizationId, table.assistantId],
      foreignColumns: [assistant.organizationId, assistant.id],
      name: 'assistant_tool_assistant_fk',
    }).onDelete('cascade'),
    index().on(table.organizationId, table.tool),
    check('assistant_tool_mode', sql`${table.mode} in ('read', 'approve')`),
  ],
)

export type ActionStatus =
  | 'waiting'
  | 'running'
  | 'done'
  | 'failed'
  | 'uncertain'
  | 'refused'
  | 'expired'
  | 'cancelled'

/** Action demandée par une IA pendant un travail. Ce que l'application a répondu n'est pas gardé. */
export const runAction = pgTable(
  'run_action',
  {
    id: id(),
    organizationId: uuid('organization_id').notNull(),
    runId: uuid('run_id').notNull(),
    tool: text('tool').notNull(),
    /** Copié : la liste reste lisible si l'outil quitte le catalogue. */
    toolName: text('tool_name').notNull(),
    action: text('action').notNull(),
    /** Nom de l'action donné par l'application, pour l'écran. */
    actionTitle: text('action_title').notNull(),
    /** Modification, et non simple consultation. */
    changes: boolean('changes').notNull(),
    /** Contenu proposé d'une modification, tel qu'il sera envoyé. « json » le garde au caractère près. */
    content: json('content').$type<Record<string, unknown>>(),
    status: text('status').$type<ActionStatus>().notNull(),
    createdAt: createdAt(),
    answeredAt: date('answered_at'),
    finishedAt: date('finished_at'),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.runId],
      foreignColumns: [run.organizationId, run.id],
      name: 'run_action_run_fk',
    }).onDelete('cascade'),
    index().on(table.runId, table.id),
    index('run_action_open_index').on(table.status).where(sql`${table.status} in ('waiting', 'running')`),
    check(
      'run_action_status',
      sql`${table.status} in ('waiting', 'running', 'done', 'failed', 'uncertain', 'refused', 'expired', 'cancelled')`,
    ),
    check('run_action_content', sql`${table.changes} = (${table.content} is not null)`),
  ],
)
