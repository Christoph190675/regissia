/** Dossier en mémoire pour les tests, avec le même comportement que celui du navigateur. */
type Tree = { [name: string]: Tree | string }

const fail = (name: string) => new DOMException('refusé', name)

export class FakeFile {
  readonly kind = 'file'
  name: string
  content: string
  constructor(name: string, content = '') {
    this.name = name
    this.content = content
  }
  gone = false
  /** Erreur à la prochaine écriture. */
  static writeError: string | undefined
  async getFile() {
    if (this.gone) throw fail('NotFoundError')
    return new File([this.content], this.name)
  }
  async createWritable() {
    let text = ''
    return {
      write: async (content: Blob) => {
        if (FakeFile.writeError) throw fail(FakeFile.writeError)
        text = await new Response(await content.arrayBuffer()).text()
      },
      close: async () => void (this.content = text),
      abort: async () => {},
    }
  }
}

export class FakeDirectory {
  readonly kind = 'directory'
  name: string
  entries = new Map<string, FakeDirectory | FakeFile>()
  permission: PermissionState = 'granted'
  /** Réponse de la personne à la demande d'accord. */
  answer: PermissionState = 'granted'
  gone = false

  constructor(name: string, tree: Tree = {}) {
    this.name = name
    for (const [child, value] of Object.entries(tree)) {
      this.entries.set(child, typeof value === 'string' ? new FakeFile(child, value) : new FakeDirectory(child, value))
    }
  }
  async queryPermission() {
    return this.permission
  }
  async requestPermission() {
    return (this.permission = this.answer)
  }
  private check() {
    if (this.gone) throw fail('NotFoundError')
  }
  async *keys() {
    this.check()
    yield* this.entries.keys()
  }
  async *values() {
    this.check()
    yield* this.entries.values()
  }
  private find(name: string) {
    return [...this.entries].find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]
  }
  async getDirectoryHandle(name: string, { create = false } = {}) {
    this.check()
    const found = this.find(name)
    if (found?.kind === 'file') throw fail('TypeMismatchError')
    if (found) return found
    if (!create) throw fail('NotFoundError')
    const made = new FakeDirectory(name)
    this.entries.set(name, made)
    return made
  }
  async getFileHandle(name: string, { create = false } = {}) {
    this.check()
    const found = this.find(name)
    if (found?.kind === 'directory') throw fail('TypeMismatchError')
    if (found) return found
    if (!create) throw fail('NotFoundError')
    const made = new FakeFile(name)
    this.entries.set(name, made)
    return made
  }
  /** Contenu, pour le comparer. */
  tree(): Tree {
    return Object.fromEntries(
      [...this.entries].map(([name, entry]) => [name, entry.kind === 'file' ? entry.content : entry.tree()]),
    )
  }
}
