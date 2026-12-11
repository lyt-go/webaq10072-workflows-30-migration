import { listRows } from '@/data/local-store'
import { MODULE_BY_KEY } from '@/data/modules'

export const materialKinds = ['简报正文', '离线摘录', '发布清单'] as const
export const receivingDesks = ['早班', '晚班', '发布值守'] as const
export type MaterialKind = typeof materialKinds[number]
export type Desk = typeof receivingDesks[number]
export type ReleaseState = '草稿' | '已核发' | '已撤回'
// literal：登记的是纸面字样原文，发布目录按字面标签转义显示（如南库晨间通告第 1 版）。
// bulletin：旧简报迁移校样，发布目录按白名单排版渲染读阅版，原始串另留作校样核对。
export type BulletinFormat = 'literal' | 'bulletin'
// separate：旧稿另册登记，校样留在本材料并标注对应原通告。
// original：校样归在原通告名下，作为原通告的新增版次。
export type Placement = 'separate' | 'original'

type Source = { module: string; row: number; title: string; state: string }
export type CorrespondenceRef = { materialId: string; title: string; revision: number }
type MigrationInfo = {
  origin?: 'old-desk' | 'manual'
  rawKey?: string
  // 本条目对应的原通告（另册路径下挂在旧稿修订上）。
  correspondsTo?: CorrespondenceRef
  placement?: Placement
  confirmedAt?: string
  // 归入原通告时，原通告新版次指回另册来源。
  migratedFrom?: CorrespondenceRef
  // 另册旧稿确认后，校样落到原通告的哪个版次。
  migratedInto?: CorrespondenceRef
}
type Revision = {
  number: number
  body: string
  createdAt: string
  state: ReleaseState
  source?: Source
  format?: BulletinFormat
  proof?: boolean
  migration?: MigrationInfo
}
type Material = { id: string; title: string; kind: MaterialKind; revisions: Revision[]; correspondence?: CorrespondenceRef }
type Handover = { id: string; materialId: string; revision: number; desk: Desk; state: '待领取' | '已领取' | '已办结' | '已退回'; createdAt: string; receipt?: Receipt }
type Receipt = { materialTitle: string; body: string; kind: MaterialKind; revision: number; source?: Source; receivedAt: string; resolution?: string; format?: BulletinFormat; proof?: boolean; correspondence?: CorrespondenceRef }
type Event = { id: string; at: string; action: string; target: string; desk?: Desk }
export type ReceiptCheck = { id: string; title: string; revision: number; result: '相符' | '有出入'; note: string; checkedAt: string }
export type MigrationRecord = {
  id: string
  at: string
  draftMaterialId: string
  draftTitle: string
  draftRevision: number
  targetMaterialId: string
  targetTitle: string
  targetRevision: number
  placement: Placement
  proofMaterialId: string
  proofTitle: string
  proofRevision: number
}
type Ledger = { version: 1; materials: Material[]; handovers: Handover[]; events: Event[]; checks: ReceiptCheck[]; migrations: MigrationRecord[] }

const storageKey = 'inject-filter-desk:handover:v1'
const now = () => new Date().toISOString()
const id = () => globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}-${Math.random().toString(36).slice(2)}`

function normalizeLedger(loaded: Partial<Ledger>): Ledger {
  return {
    version: 1,
    materials: Array.isArray(loaded.materials) ? loaded.materials : [],
    handovers: Array.isArray(loaded.handovers) ? loaded.handovers : [],
    events: Array.isArray(loaded.events) ? loaded.events : [],
    checks: Array.isArray(loaded.checks) ? loaded.checks : [],
    migrations: Array.isArray(loaded.migrations) ? loaded.migrations : [],
  }
}

export function readLedger(): Ledger {
  const data = localStorage.getItem(storageKey)
  if (!data) return { version: 1, materials: [], handovers: [], events: [], checks: [], migrations: [] }
  const loaded = JSON.parse(data) as Partial<Ledger>
  if (loaded.version !== 1 || !Array.isArray(loaded.materials) || !Array.isArray(loaded.handovers) || !Array.isArray(loaded.events)) {
    throw new Error('交接台账格式无法读取')
  }
  return normalizeLedger(loaded)
}

function update<T>(operation: (ledger: Ledger) => T): T {
  const ledger = readLedger()
  const result = operation(ledger)
  localStorage.setItem(storageKey, JSON.stringify(ledger))
  return result
}

function append(ledger: Ledger, action: string, target: string, desk?: Desk) {
  ledger.events.push({ id: id(), at: now(), action, target, desk })
}

function materialAt(ledger: Ledger, key: string) {
  const item = ledger.materials.find(r => r.id === key)
  if (!item) throw new Error('没有找到此材料')
  return item
}

function revisionAt(item: Material, number: number) {
  const revision = item.revisions.find(r => r.number === number)
  if (!revision) throw new Error('没有找到此材料版本')
  return revision
}

function handoverAt(ledger: Ledger, key: string) {
  const item = ledger.handovers.find(r => r.id === key)
  if (!item) throw new Error('没有找到此交接')
  return item
}

export function listSourceRecords() {
  return ['filter', 'whitelist', 'sanitize', 'batch'].flatMap(module => {
    const info = MODULE_BY_KEY.get(module)
    return info ? listRows(module).map(row => ({ module, row: row.id, title: `${info.name} · ${row[info.fields[0]]}`, state: row.status })) : []
  })
}

function makeRevision(number: number, body: string, source?: Source): Revision {
  const text = body.trim()
  if (!text || text.length > 60000) throw new Error('正文须为 1 至 60000 字符')
  return { number, body: text, createdAt: now(), state: '草稿' }
}

export function registerMaterial(title: string, kind: MaterialKind, body: string, source?: Source) {
  const label = title.trim()
  if (!label || label.length > 80) throw new Error('标题须为 1 至 80 字符')
  if (!materialKinds.includes(kind)) throw new Error('材料类别无效')
  return update(ledger => {
    const item: Material = { id: id(), title: label, kind, revisions: [makeRevision(1, body, source)] }
    ledger.materials.push(item)
    append(ledger, '登记材料', item.id)
    return item.id
  })
}

export function reviseMaterial(key: string, body: string, source?: Source) {
  return update(ledger => {
    const item = materialAt(ledger, key)
    const number = item.revisions[item.revisions.length - 1].number + 1
    item.revisions.push(makeRevision(number, body, source))
    append(ledger, '登记修订', item.id)
  })
}

export function changeRelease(key: string, number: number, next: '已核发' | '已撤回') {
  return update(ledger => {
    const revision = revisionAt(materialAt(ledger, key), number)
    if (next === '已核发' && revision.state !== '草稿') throw new Error('只能核发草稿版本')
    if (next === '已撤回' && revision.state !== '已核发') throw new Error('只能撤回已核发版本')
    revision.state = next
    append(ledger, next === '已核发' ? '核发材料' : '撤回核发', key)
  })
}

export function dispatchMaterial(key: string, number: number, desk: Desk) {
  if (!receivingDesks.includes(desk)) throw new Error('接班席无效')
  return update(ledger => {
    const item = materialAt(ledger, key)
    const revision = revisionAt(item, number)
    if (revision.state !== '已核发') throw new Error('该版本当前未核发')
    const transfer: Handover = { id: id(), materialId: key, revision: number, desk, state: '待领取', createdAt: now() }
    ledger.handovers.push(transfer)
    append(ledger, '送交接班席', transfer.id, desk)
    return transfer.id
  })
}

export function receiveHandover(key: string) {
  return update(ledger => {
    const handover = handoverAt(ledger, key)
    if (handover.state !== '待领取') throw new Error('此交接已经受理')
    const material = materialAt(ledger, handover.materialId)
    const revision = revisionAt(material, handover.revision)
    if (revision.state !== '已核发') throw new Error('材料已失去领取资格')
    handover.receipt = {
      materialTitle: material.title,
      body: revision.body,
      revision: revision.number,
      kind: material.kind,
      source: revision.source,
      receivedAt: now(),
      format: revision.format ?? 'literal',
      proof: revision.proof ?? false,
      correspondence: revision.migration?.correspondsTo ?? material.correspondence,
    }
    handover.state = '已领取'
    append(ledger, '领取材料', key, handover.desk)
  })
}

export function resolveHandover(key: string, next: '已办结' | '已退回', explanation: string) {
  const reason = explanation.trim()
  if (!reason || reason.length > 300) throw new Error('办理说明须为 1 至 300 字符')
  return update(ledger => {
    const handover = handoverAt(ledger, key)
    if (handover.state !== '已领取' || !handover.receipt) throw new Error('只有已领取的交接可以办结或退回')
    handover.state = next
    handover.receipt.resolution = reason
    append(ledger, next === '已办结' ? '办结交接' : '退回交接', key, handover.desk)
  })
}

export type CatalogEntry = {
  materialId: string
  title: string
  kind: MaterialKind
  version: number
  body: string
  format: BulletinFormat
  proof: boolean
  correspondence?: CorrespondenceRef
  migratedFrom?: CorrespondenceRef
}

export function publicCatalog(ledger: Ledger): CatalogEntry[] {
  return ledger.materials.flatMap(material => material.revisions
    .filter(r => r.state === '已核发')
    .map(revision => ({
      materialId: material.id,
      title: material.title,
      kind: material.kind,
      version: revision.number,
      body: revision.body,
      format: revision.format ?? 'literal',
      proof: revision.proof ?? false,
      correspondence: revision.migration?.correspondsTo ?? material.correspondence,
      migratedFrom: revision.migration?.migratedFrom,
    })))
}

export function internalReceipt(ledger: Ledger, key: string) {
  const handover = handoverAt(ledger, key)
  if (!handover.receipt) throw new Error('尚无领取凭据')
  return { version: 1, ...handover }
}

export function recordReceiptCheck(title: string, revision: number, result: ReceiptCheck['result'], note: string) {
  const explanation = note.trim()
  if (!explanation || explanation.length > 300) throw new Error('核对说明须为 1 至 300 字符')
  return update(ledger => {
    const item = { id: id(), title, revision, result, note: explanation, checkedAt: now() }
    ledger.checks.push(item)
    append(ledger, `回执核对${result}`, item.id)
    return item.id
  })
}

// ===== 旧简报迁入与原通告对应 =====

export type MigrationInput = {
  draftMaterialId: string
  revision?: number
  targetMaterialId: string
  placement: Placement
}

/**
 * 值守打开旧稿、在交接材料确认它对应哪件原通告后调用。
 *
 * - separate（另册）：校样就是手工登记的旧稿修订，标记为 bulletin 读阅版与校样，
 *   并在条目上记录对应的原通告；
 * - original（归在原通告）：在原通告上新增一个草稿校样版次（携带同一段原文与排版标记），
 *   另册条目回指该版次；经办人之后核发的是原通告的新版次。
 *
 * 无论哪种方式，都返回校样实际落位的材料与版次，供界面明确展示。
 */
export function confirmMigration(input: MigrationInput): MigrationRecord {
  if (input.placement !== 'separate' && input.placement !== 'original') throw new Error('落版方式无效')
  return update(ledger => {
    const draft = materialAt(ledger, input.draftMaterialId)
    const target = materialAt(ledger, input.targetMaterialId)
    const draftRevision = input.revision
      ? revisionAt(draft, input.revision)
      : draft.revisions[draft.revisions.length - 1]
    if (input.placement === 'original' && target.id === draft.id) {
      throw new Error('归入原通告时，请选择另一件已登记的原通告材料')
    }

    const confirmedAt = now()
    const targetLatest = target.revisions[target.revisions.length - 1]
    const targetRef: CorrespondenceRef = { materialId: target.id, title: target.title, revision: targetLatest.number }

    // 手工登记的旧稿修订一律按旧简报排版处理：原始串保留，读阅版走白名单。
    draftRevision.format = 'bulletin'
    draftRevision.proof = true
    draftRevision.migration = {
      ...(draftRevision.migration ?? {}),
      origin: draftRevision.migration?.origin ?? 'old-desk',
      rawKey: 'field-bulletin',
      correspondsTo: targetRef,
      placement: input.placement,
      confirmedAt,
    }
    draft.correspondence = targetRef

    let proofMaterial = draft
    let proofRevision = draftRevision

    if (input.placement === 'original') {
      const nextNumber = targetLatest.number + 1
      const proofRevisionOnTarget: Revision = {
        number: nextNumber,
        body: draftRevision.body,
        createdAt: confirmedAt,
        state: '草稿',
        format: 'bulletin',
        proof: true,
        migration: {
          origin: 'old-desk',
          rawKey: 'field-bulletin',
          placement: 'original',
          confirmedAt,
          migratedFrom: { materialId: draft.id, title: draft.title, revision: draftRevision.number },
        },
      }
      target.revisions.push(proofRevisionOnTarget)
      draftRevision.migration.migratedInto = { materialId: target.id, title: target.title, revision: nextNumber }
      proofMaterial = target
      proofRevision = proofRevisionOnTarget
    }

    const record: MigrationRecord = {
      id: id(),
      at: confirmedAt,
      draftMaterialId: draft.id,
      draftTitle: draft.title,
      draftRevision: draftRevision.number,
      targetMaterialId: target.id,
      targetTitle: target.title,
      targetRevision: targetRef.revision,
      placement: input.placement,
      proofMaterialId: proofMaterial.id,
      proofTitle: proofMaterial.title,
      proofRevision: proofRevision.number,
    }
    ledger.migrations.push(record)
    append(ledger, input.placement === 'original' ? '确认迁入（校样归入原通告）' : '确认迁入（另册对应原通告）', proofMaterial.id)
    return record
  })
}

export type ReceiptLocator = {
  materialId: string
  title: string
  revision: number
  state: ReleaseState
  format: BulletinFormat
  inCatalog: boolean
}

/** 按回执上的材料名称与版次定位台账中的具体版本（只定位，不改状态）。 */
export function locateReceiptMaterial(query: { materialTitle: string; revision: number; materialId?: string }): ReceiptLocator | null {
  const ledger = readLedger()
  const wantedTitle = query.materialTitle.trim()
  let material = query.materialId ? ledger.materials.find(m => m.id === query.materialId) : undefined
  if (!material) material = ledger.materials.find(m => m.title.trim() === wantedTitle)
  if (!material) return null
  const revision = material.revisions.find(r => r.number === query.revision)
  if (!revision) return null
  return {
    materialId: material.id,
    title: material.title,
    revision: revision.number,
    state: revision.state,
    format: revision.format ?? 'literal',
    inCatalog: revision.state === '已核发',
  }
}

/** 值守按回执找到校样后，只撤回回执指定的那一个版次，其他版本（含原第 1 版）不动。 */
export function withdrawByReceipt(query: { materialTitle: string; revision: number; materialId?: string }): ReceiptLocator {
  const located = locateReceiptMaterial(query)
  if (!located) throw new Error('按回执没有找到对应材料或版次')
  return update(ledger => {
    const material = ledger.materials.find(m => m.id === located.materialId)
    if (!material) throw new Error('回执对应的材料已不存在')
    const revision = revisionAt(material, located.revision)
    if (revision.state !== '已核发') throw new Error(`《${material.title}》第 ${revision.number} 版当前为「${revision.state}」，无需撤回`)
    revision.state = '已撤回'
    append(ledger, '按回执撤回该版', material.id)
    return { materialId: material.id, title: material.title, revision: revision.number, state: '已撤回', format: revision.format ?? 'literal', inCatalog: false }
  })
}
