import { lookup as resolve, type LookupAddress } from 'node:dns'
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIPv4, type LookupFunction } from 'node:net'
import { MAX_OUTPUT_BYTES, type InputFile } from '../providers/provider.ts'

/** Ce que le composant écrit à la place de la clé, dans un en-tête. */
export const KEY_MARK = '{{cle}}'
const MAX_TEXT = 10 * 1_024 * 1_024
const MAX_REDIRECTS = 5
const SILENCE = 5 * 60_000

/** Appel refusé par Regissia avant ou pendant l'envoi. Le code va au journal. */
export class OutboundError extends Error {
  override name = 'OutboundError'
}

// Tout ce qui n'est pas une adresse publique : réseau interne, machine elle-même, usages réservés.
const reserved = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) reserved.addSubnet(network, prefix, 'ipv4')
// En IPv6, seul 2000::/3 est public, moins les passerelles qui mènent à une adresse IPv4.
const publicV6 = new BlockList()
publicV6.addSubnet('2000::', 3, 'ipv6')
for (const [network, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  reserved.addSubnet(network, prefix, 'ipv6')
}

export function isPublic(address: string): boolean {
  if (isIPv4(address)) return !reserved.check(address, 'ipv4')
  return publicV6.check(address, 'ipv6') && !reserved.check(address, 'ipv6')
}

/** Résout le nom et ne rend que des adresses vérifiées : la connexion se fait à celles-ci. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  resolve(hostname, { ...options, all: true }, (error, found) => {
    const addresses = found as LookupAddress[]
    if (error) return callback(error, '')
    if (addresses.length === 0 || !addresses.every(({ address }) => isPublic(address))) {
      return callback(new OutboundError('private_address'), '')
    }
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0]!.address, addresses[0]!.family)
  })
}

export type OutboundRequest = {
  method: string
  url: string
  headers: Record<string, string>
  body?: string | Buffer
  contentType?: string
  /** Garder la réponse comme un fichier, au lieu de la lire comme un texte. */
  asFile: boolean
}
export type OutboundResponse = { status: number; headers: Record<string, string>; content: Buffer; tooLarge: boolean }

export type OutboundOptions = { hosts: string[]; key: string; testUrl: string | undefined; signal: AbortSignal }

/** Seul moyen pour un composant installé de joindre l'extérieur. */
export async function sendOutbound(request: OutboundRequest, options: OutboundOptions): Promise<OutboundResponse> {
  let { method, body } = request
  let url = request.url
  for (let redirects = 0; ; redirects++) {
    const reply = await exchange(checkUrl(url, options.hosts), { ...request, method, body }, options)
    const { statusCode: status = 0, headers } = reply
    if (status >= 400) {
      // Seul le statut d'un refus sert. Son texte peut citer la clé.
      reply.destroy()
      return { status, headers: {}, content: Buffer.alloc(0), tooLarge: false }
    }
    if (![301, 302, 303, 307, 308].includes(status) || !headers.location) {
      return { status, headers: readable(headers, options.key), ...(await read(reply, request.asFile, options.key)) }
    }
    reply.destroy()
    if (redirects === MAX_REDIRECTS) throw new OutboundError('too_many_redirects')
    url = URL.parse(headers.location, url)?.href ?? ''
    if (status < 307 && method !== 'GET') {
      method = 'GET'
      body = undefined
    }
  }
}

function checkUrl(address: string, hosts: string[]): URL {
  const url = URL.parse(address)
  if (!url || url.protocol !== 'https:' || url.port !== '' || url.username || url.password) {
    throw new OutboundError('invalid_url')
  }
  if (!hosts.includes(url.hostname)) throw new OutboundError('undeclared_host')
  return url
}

function exchange(
  url: URL,
  { method, headers, body, contentType }: OutboundRequest,
  { key, testUrl, signal }: OutboundOptions,
): Promise<IncomingMessage> {
  const sent: Record<string, string | number> = {}
  for (const [name, value] of Object.entries(headers)) sent[name.toLowerCase()] = value.replaceAll(KEY_MARK, key)
  // La taille et la destination sont fixées ici, jamais par le composant.
  for (const name of ['host', 'connection', 'content-length', 'transfer-encoding', 'expect', 'upgrade', 'accept-encoding']) {
    delete sent[name]
  }
  if (body !== undefined) {
    if (contentType) sent['content-type'] = contentType
    sent['content-length'] = Buffer.byteLength(body)
  }
  // Les noms en .test n'existent pas sur Internet : pendant les tests, la fausse IA y répond.
  const test = testUrl && url.hostname.endsWith('.test')
  const options = { method, headers: sent, signal, timeout: SILENCE }
  return new Promise((done, refuse) => {
    const outgoing = test
      ? httpRequest(`${testUrl}/${url.hostname}${url.pathname}${url.search}`, options)
      : httpsRequest(url, { ...options, lookup: publicLookup, agent: false })
    outgoing.on('response', done)
    outgoing.on('timeout', () => outgoing.destroy(new OutboundError('silent_host')))
    outgoing.on('error', refuse)
    outgoing.end(body)
  })
}

async function read(reply: IncomingMessage, asFile: boolean, key: string) {
  const limit = asFile ? MAX_OUTPUT_BYTES : MAX_TEXT
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of reply as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > limit) {
      reply.destroy()
      // Un fichier trop gros n'est pas gardé, mais le résultat reste valable.
      if (asFile) return { content: Buffer.alloc(0), tooLarge: true }
      throw new OutboundError('response_too_large')
    }
    chunks.push(chunk)
  }
  const content = Buffer.concat(chunks)
  // Un serveur qui répète la clé la donnerait au composant.
  if (key && content.includes(key)) throw new OutboundError('key_in_response')
  return { content, tooLarge: false }
}

function readable(headers: IncomingMessage['headers'], key: string) {
  const kept: Record<string, string> = {}
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === 'string' && !(key && value.includes(key))) kept[name] = value
  }
  return kept
}

/** Formulaire avec fichiers, construit ici pour que leur contenu ne passe pas par le composant. */
export async function encodeForm(fields: [string, string | InputFile][]) {
  const form = new FormData()
  for (const [name, value] of fields) {
    if (typeof value === 'string') form.append(name, value)
    else form.append(name, new Blob([new Uint8Array(value.content)]), value.name)
  }
  const encoded = new Response(form)
  return { body: Buffer.from(await encoded.arrayBuffer()), contentType: encoded.headers.get('content-type')! }
}
