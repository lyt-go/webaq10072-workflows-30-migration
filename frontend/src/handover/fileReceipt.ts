export type ReceiptDocument = {
  materialTitle: string
  body: string
  revision: number
  receivedAt: string
  // 内部回执顶层还带 materialId；新版回执的 receipt 内带排版标记。
  materialId?: string
  format?: 'literal' | 'bulletin'
  kind?: string
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export async function readReceipt(file: File): Promise<ReceiptDocument> {
  if (file.size > 1024 * 1024) throw new Error('回执文件不能超过 1 MiB')
  let value: unknown
  try { value = JSON.parse(await file.text()) }
  catch { throw new Error('回执文件内容无法读取为 JSON') }
  if (!record(value) || value.version !== 1 || !record(value.receipt)) throw new Error('未识别的回执格式')
  const receipt = value.receipt
  const { materialTitle, body, revision, receivedAt } = receipt
  if (typeof materialTitle !== 'string' || !materialTitle.trim() || materialTitle.length > 80
      || typeof body !== 'string' || !body.trim() || body.length > 60000
      || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1
      || typeof receivedAt !== 'string' || !Number.isFinite(Date.parse(receivedAt))) {
    throw new Error('回执缺少有效标题、正文、版本或领取时间')
  }
  return {
    materialTitle,
    body,
    revision,
    receivedAt,
    materialId: typeof value.materialId === 'string' ? value.materialId : undefined,
    format: receipt.format === 'bulletin' ? 'bulletin' : 'literal',
    kind: typeof receipt.kind === 'string' ? receipt.kind : undefined,
  }
}
