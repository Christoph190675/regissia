import type { FastifyRequest, FastifyServerOptions } from 'fastify'

export type LogStream = { write: (line: string) => void }

const EMAIL = /[^\s"'<>(),:;=\\]+@[^\s"'<>(),:;=\\]+/g

/** Retire les valeurs d'une requête SQL, que Drizzle ajoute à ses messages d'erreur. */
export function withoutQueryValues(message: string): string {
  return message.replace(/\nparams:[\s\S]*$/, '')
}

// Les erreurs de PostgreSQL citent la ligne refusée dans « detail ». Seuls les
// champs listés ici sont donc écrits, jamais l'erreur entière.
function describeError(error: Error & { code?: unknown }): object {
  const frames = error.stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? []
  return {
    type: error.name,
    message: withoutQueryValues(error.message),
    ...(typeof error.code === 'string' ? { code: error.code } : {}),
    stack: frames.join('\n'),
    ...(error.cause instanceof Error ? { cause: describeError(error.cause) } : {}),
  }
}

/** Journal du serveur, sans mot de passe, jeton ni adresse e-mail. */
export function loggerOptions(stream?: LogStream): FastifyServerOptions['logger'] {
  return {
    serializers: {
      // Sans ce qui suit « ? » : une recherche contient un nom ou un e-mail.
      req: (request: FastifyRequest) => ({
        method: request.method,
        url: request.url.split('?')[0],
        remoteAddress: request.ip,
      }),
      err: (error: unknown) =>
        error instanceof Error ? describeError(error) : { message: 'erreur inconnue' },
    },
    hooks: { streamWrite: (line: string) => line.replace(EMAIL, '[e-mail]') },
    ...(stream ? { stream } : {}),
  } as FastifyServerOptions['logger']
}
