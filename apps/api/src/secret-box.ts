import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'

const IV = 12
const TAG = 16

/**
 * Chiffre les clés d'API en AES-256-GCM. `owner`, l'identifiant du connecteur, est lié au
 * résultat : une clé chiffrée recopiée sur un autre connecteur ne s'ouvre pas. Les accès aux
 * outils ont leur propre `use` : ils ne s'ouvrent pas à la place d'une clé, ni l'inverse.
 */
export function createSecretBox(secret: string, use: 'connector' | 'tool' = 'connector') {
  const key = Buffer.from(hkdfSync('sha256', secret, '', `regissia-${use}-key`, 32))
  return {
    seal(text: string, owner: string): Buffer {
      const iv = randomBytes(IV)
      const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(owner))
      const sealed = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), sealed])
    },
    open(box: Buffer, owner: string): string {
      const decipher = createDecipheriv('aes-256-gcm', key, box.subarray(0, IV), { authTagLength: TAG })
        .setAAD(Buffer.from(owner))
        .setAuthTag(box.subarray(IV, IV + TAG))
      return Buffer.concat([decipher.update(box.subarray(IV + TAG)), decipher.final()]).toString('utf8')
    },
  }
}

export type SecretBox = ReturnType<typeof createSecretBox>
