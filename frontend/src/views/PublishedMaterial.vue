<script setup lang="ts">
import { computed, ref } from 'vue'
import { bulletinReadingHtml } from '@/handover/bulletin'
import { materialKinds, publicCatalog } from '@/handover/ledger'
import { useLedger } from '@/handover/useLedger'
import BulletinView from '@/handover/BulletinView.vue'

const { ledger, notice, error, run } = useLedger()
const kind = ref('全部')
const available = computed(() => publicCatalog(ledger.value).filter(r => kind.value === '全部' || r.kind === kind.value))
async function exportCatalog() {
  const { downloadJson } = await import('@/handover/download')
  const materials = available.value.map(item => ({
    ...item,
    // 迁移校样额外携带白名单净化后的读阅 HTML，便于离线清单核对排版。
    readingHtml: item.format === 'bulletin' ? bulletinReadingHtml(item.body) : undefined,
  }))
  run(() => downloadJson('released-materials.json', { version: 1, materials }), '已生成公开清单')
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head">
      <div><h2>发布目录</h2><p class="page-desc">只浏览已核发版本：纸面字样样稿按字面标签阅读；旧简报迁移校样按原排版读阅。</p></div>
      <button class="btn" type="button" data-testid="export-catalog" @click="exportCatalog">下载公开清单</button>
    </header>
    <label>材料类别 <select v-model="kind" data-testid="catalog-kind"><option>全部</option><option v-for="name in materialKinds" :key="name">{{ name }}</option></select></label>
    <article v-for="item in available" :key="`${item.materialId}-${item.version}`" class="handover-card published-card"
      data-testid="published-card" :data-material-id="item.materialId" :data-revision="item.version" :data-format="item.format">
      <h3 data-testid="published-heading">{{ item.title }} · 第 {{ item.version }} 版</h3>
      <p class="kind-line">
        {{ item.kind }}
        <span v-if="item.proof" class="badge badge-proof">迁移校样</span>
        <span v-else-if="item.format === 'literal'" class="badge badge-literal">字面标签样稿</span>
      </p>
      <BulletinView v-if="item.format === 'bulletin'" :text="item.body" testid="published-reading" />
      <div v-else class="handover-body literal-body" data-testid="published-literal">{{ item.body }}</div>
      <p v-if="item.correspondence" class="meta-line">对应原通告：《{{ item.correspondence.title }}》第 {{ item.correspondence.revision }} 版</p>
      <p v-if="item.migratedFrom" class="meta-line">另册来源：《{{ item.migratedFrom.title }}》第 {{ item.migratedFrom.revision }} 版</p>
    </article>
    <p v-if="!available.length" data-testid="catalog-empty">暂无已核发材料</p>
    <p v-if="notice" role="status">{{ notice }}</p><p v-if="error" role="alert" class="error-text">{{ error }}</p>
  </section>
</template>
