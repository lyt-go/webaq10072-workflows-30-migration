<script setup lang="ts">
import { computed, ref } from 'vue'
import { locateReceiptMaterial, publicCatalog, recordReceiptCheck, withdrawByReceipt, type ReceiptCheck } from '@/handover/ledger'
import { useLedger } from '@/handover/useLedger'
import type { ReceiptDocument } from '@/handover/fileReceipt'
import BulletinView from '@/handover/BulletinView.vue'

const { ledger, notice, error, run } = useLedger()
const receipt = ref<ReceiptDocument>()
const selection = ref(0)
const note = ref('')
const withdrawMessage = ref('')
const catalog = computed(() => publicCatalog(ledger.value))
const other = computed(() => catalog.value[selection.value])
const located = computed(() => receipt.value
  ? locateReceiptMaterial({ materialTitle: receipt.value.materialTitle, revision: receipt.value.revision, materialId: receipt.value.materialId })
  : null)
const history = computed(() => ledger.value.checks.slice().reverse())
let loadRequest = 0

async function openFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  const current = ++loadRequest
  error.value = ''
  notice.value = ''
  withdrawMessage.value = ''
  receipt.value = undefined
  if (!file) return
  try {
    const { readReceipt } = await import('@/handover/fileReceipt')
    const next = await readReceipt(file)
    if (current === loadRequest) {
      receipt.value = next
      const index = catalog.value.findIndex(item => item.title === next.materialTitle && item.version === next.revision)
      if (index >= 0) selection.value = index
    }
  } catch (cause) {
    if (current === loadRequest) error.value = cause instanceof Error ? cause.message : '回执文件无法打开'
  }
}

function complete(result: ReceiptCheck['result']) {
  const document = receipt.value
  if (!document) return
  if (run(() => recordReceiptCheck(document.materialTitle, document.revision, result, note.value), '核对结果已保存')) note.value = ''
}

function withdrawThisVersion() {
  const document = receipt.value
  if (!document) return
  withdrawMessage.value = ''
  const result = run(() => withdrawByReceipt({
    materialTitle: document.materialTitle,
    revision: document.revision,
    materialId: document.materialId,
  }), '已按回执撤回该版')
  if (result) {
    withdrawMessage.value = `已按回执撤回《${result.title}》第 ${result.revision} 版；只撤回这一个版次，其他版本仍可查阅。`
  }
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head"><div><h2>回执复核</h2><p class="page-desc">打开已领取的本地回执，与仍在发布目录里的材料交叉核对；可按回执定位并只撤回指定版次。</p></div></header>
    <label>打开内部回执 <input type="file" accept="application/json,.json" data-testid="receipt-file" @change="openFile" /></label>
    <section v-if="receipt" class="handover-card" aria-label="回执正文" data-testid="receipt-document">
      <h3>{{ receipt.materialTitle }} · 第 {{ receipt.revision }} 版</h3>
      <BulletinView v-if="receipt.format === 'bulletin'" :text="receipt.body" testid="receipt-review-reading" />
      <p v-else class="handover-body" data-testid="receipt-review-literal">{{ receipt.body }}</p>
      <details v-if="receipt.format === 'bulletin'" class="raw-details" open>
        <summary>回执保留的原始字样</summary>
        <pre class="raw-source" data-testid="receipt-review-raw">{{ receipt.body }}</pre>
      </details>
      <time :datetime="receipt.receivedAt">{{ new Date(receipt.receivedAt).toLocaleString() }}</time>

      <div class="receipt-locate" data-testid="receipt-locate">
        <p v-if="located" class="locate-line">
          按回执定位：{{ located.title }} · 第 {{ located.revision }} 版 · 台账状态「{{ located.state }}」
          <span class="badge" :class="located.inCatalog ? 'badge-proof' : 'badge-literal'">{{ located.inCatalog ? '发布目录可见' : '发布目录不可见' }}</span>
        </p>
        <p v-else class="locate-line error-text">台账中没有找到回执对应的材料或版次（可能已被清除）。</p>
        <button type="button" class="btn" data-testid="withdraw-by-receipt" @click="withdrawThisVersion">按回执找到它并只撤回该版</button>
        <p v-if="withdrawMessage" class="withdraw-result" role="status" data-testid="withdraw-result">{{ withdrawMessage }}</p>
      </div>

      <label v-if="catalog.length">选择参照材料 <select v-model.number="selection" data-testid="reference-select"><option v-for="(item, index) in catalog" :key="index" :value="index">{{ item.title }} · 第 {{ item.version }} 版</option></select></label>
      <p v-if="other" class="reference-label">目录参照正文：</p>
      <BulletinView v-if="other && other.format === 'bulletin'" :text="other.body" testid="reference-reading" />
      <p v-else-if="other" class="handover-body" data-testid="reference-literal">{{ other.body }}</p>
      <p v-else>当前没有可对照的已核发材料</p>
      <label>核对说明 <input v-model="note" maxlength="300" data-testid="check-note" /></label>
      <button class="btn primary" type="button" data-testid="check-match" @click="complete('相符')">记为相符</button>
      <button class="btn" type="button" data-testid="check-mismatch" @click="complete('有出入')">记录出入</button>
    </section>
    <section aria-label="复核历史">
      <h3>复核历史</h3>
      <ul class="handover-list"><li v-for="item in history" :key="item.id">{{ item.title }} · 第 {{ item.revision }} 版 · {{ item.result }} · {{ item.note }}</li></ul>
      <p v-if="!history.length">暂无回执核对结果</p>
    </section>
    <p v-if="notice" role="status">{{ notice }}</p><p v-if="error" role="alert" class="error-text">{{ error }}</p>
  </section>
</template>
