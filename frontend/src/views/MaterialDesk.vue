<script setup lang="ts">
import { computed, ref } from 'vue'
import { changeRelease, confirmMigration, dispatchMaterial, listSourceRecords, materialKinds, receivingDesks, registerMaterial, reviseMaterial, type Desk, type MaterialKind, type Placement } from '@/handover/ledger'
import { readOldDeskDraft } from '@/handover/bulletin'
import { useLedger } from '@/handover/useLedger'
import BulletinView from '@/handover/BulletinView.vue'

const { ledger, notice, error, run } = useLedger()
const title = ref('')
const body = ref('')
const kind = ref<MaterialKind>('简报正文')
const source = ref('')
const selected = ref('')
const desk = ref<Desk>('早班')
const keyword = ref('')
const records = ref<ReturnType<typeof listSourceRecords>>([])
const targetId = ref('')
const placement = ref<Placement>('separate')
const importInfo = ref('')

const materials = computed(() => ledger.value.materials.filter(r => r.title.includes(keyword.value.trim())))
const current = computed(() => ledger.value.materials.find(r => r.id === selected.value))
const targetMaterials = computed(() => ledger.value.materials.filter(m => m.id !== selected.value))
const migrationRecords = computed(() => ledger.value.migrations.filter(m => m.draftMaterialId === selected.value || m.proofMaterialId === selected.value))
const latestLocation = computed(() => migrationRecords.value.slice(-1)[0])

function loadRecords() {
  run(() => { records.value = listSourceRecords() }, '已读取现有工作台记录')
}

function importDeskDraft() {
  const raw = readOldDeskDraft()
  if (raw === null) {
    error.value = '本浏览器还没有旧编辑台保存的简报（未找到 field-bulletin）'
    return
  }
  body.value = raw
  error.value = ''
  importInfo.value = `已读取原书签在本浏览器保存的简报原文（${raw.length} 字符），请核对后登记。`
}

function save() {
  const record = records.value.find(r => `${r.module}:${r.row}` === source.value)
  if (current.value) {
    if (run(() => { reviseMaterial(selected.value, body.value, record); return true }, '修订已登记')) body.value = ''
  } else {
    const key = run(() => registerMaterial(title.value, kind.value, body.value, record), '材料已登记')
    if (key) { selected.value = key; title.value = ''; body.value = ''; importInfo.value = '' }
  }
}

function openMaterial(key: string) {
  selected.value = key
  body.value = ''
  source.value = ''
  targetId.value = ''
  importInfo.value = ''
}

function edit(key: string) {
  openMaterial(key)
}

function doConfirmMigration() {
  if (!current.value) return
  if (!targetId.value) {
    error.value = '请先选择这份旧稿对应的原通告材料'
    return
  }
  const message = placement.value === 'original'
    ? '迁入已确认：校样已归在原通告名下，落到新增版次'
    : '迁入已确认：校样留在另册材料，并已标注对应原通告'
  const record = run(() => confirmMigration({
    draftMaterialId: current.value!.id,
    targetMaterialId: targetId.value,
    placement: placement.value,
  }), message)
  if (record) targetId.value = ''
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head">
      <div><h2>交接材料</h2><p class="page-desc">登记版本、确认旧稿与原通告的对应关系、核发出校样并送交接班席。</p></div>
      <RouterLink class="btn" to="/handover/desk">接班办理</RouterLink>
    </header>
    <label>筛选材料标题 <input v-model="keyword" type="search" data-testid="material-search" /></label>
    <ul class="handover-list">
      <li v-for="item in materials" :key="item.id" :data-testid="`material-item-${item.id}`">
        <button class="btn" type="button" data-testid="material-open" @click="edit(item.id)">{{ item.title }}</button>
        <span>{{ item.kind }} · {{ item.revisions.length }} 版</span>
        <span v-if="ledger.migrations.some(m => m.proofMaterialId === item.id)" class="badge badge-proof">迁移校样</span>
        <span v-if="item.correspondence" class="badge badge-link">对应《{{ item.correspondence.title }}》第 {{ item.correspondence.revision }} 版</span>
      </li>
      <li v-if="!materials.length">暂无匹配的交接材料</li>
    </ul>
    <button type="button" class="btn" data-testid="new-material" @click="edit('')">新建材料</button>
    <form class="handover-form" @submit.prevent="save">
      <h3>{{ current ? `修订 ${current.title}` : '登记材料' }}</h3>
      <template v-if="!current">
        <label>材料标题 <input v-model="title" required maxlength="80" data-testid="material-title" /></label>
        <label>材料类别 <select v-model="kind" data-testid="material-kind"><option v-for="name in materialKinds" :key="name">{{ name }}</option></select></label>
      </template>
      <label>材料正文（粘贴旧稿原始字样，含标签时请原样保留）
        <textarea v-model="body" required rows="8" maxlength="60000" data-testid="material-body" placeholder="例如：&lt;p&gt;今日&lt;strong&gt;九点开门&lt;/strong&gt;……" />
      </label>
      <button type="button" class="btn" data-testid="import-desk-draft" @click="importDeskDraft">从旧书签读取本浏览器已存简报</button>
      <p v-if="importInfo" class="import-info" role="status">{{ importInfo }}</p>
      <details @toggle="($event.target as HTMLDetailsElement).open && loadRecords()">
        <summary>关联工作台原记录</summary>
        <label>来源记录 <select v-model="source" data-testid="source-record"><option value="">无关联</option><option v-for="record in records" :key="`${record.module}:${record.row}`" :value="`${record.module}:${record.row}`">{{ record.title }} · {{ record.state }}</option></select></label>
      </details>
      <button type="submit" class="btn primary" data-testid="submit-material">{{ current ? '登记修订' : '登记材料' }}</button>
    </form>

    <section v-if="current" class="handover-card migration-panel" aria-label="迁入确认" data-testid="migration-panel">
      <h3>迁入确认 · 对应原通告</h3>
      <p class="page-desc">值守打开旧稿核对后，在此确认这份旧稿与工作台已登记的原通告是同一段原文。确认后，校样落在哪件材料、哪个版次会记录并显示在下方。</p>
      <fieldset class="target-pick" data-testid="correspondence-target">
        <legend>这份旧稿对应哪件原通告</legend>
        <label v-for="m in targetMaterials" :key="m.id" class="target-option">
          <input v-model="targetId" type="radio" name="correspondence-target" :value="m.id" :data-testid="`target-radio-${m.id}`" />
          <span>《{{ m.title }}》 · {{ m.kind }} · {{ m.revisions.length }} 版 · 最新第 {{ m.revisions.length }} 版（{{ m.revisions.at(-1)?.state }}）</span>
        </label>
        <p v-if="!targetMaterials.length" class="empty-inline">暂无其他材料；若原通告尚未登记，请先用上方表单登记并核发第 1 版。</p>
      </fieldset>
      <fieldset class="target-pick" data-testid="placement-mode">
        <legend>校样落版方式</legend>
        <label class="target-option">
          <input v-model="placement" type="radio" name="placement" value="separate" data-testid="placement-separate" />
          <span><strong>另册保存</strong>：校样留在当前手工登记的材料（本条目），并标注它对应的原通告。</span>
        </label>
        <label class="target-option">
          <input v-model="placement" type="radio" name="placement" value="original" data-testid="placement-original" />
          <span><strong>归在原通告</strong>：在所选原通告下新增一个校样版次，从原通告条目即可查到。</span>
        </label>
      </fieldset>
      <button type="button" class="btn primary" data-testid="confirm-migration" @click="doConfirmMigration">确认迁入</button>
      <div v-if="latestLocation" class="proof-location" data-testid="proof-location" aria-live="polite">
        <p class="proof-location-title">校样位置（第一次确认迁入后登记）</p>
        <template v-if="latestLocation.placement === 'original'">
          <p>校样归在原通告《{{ latestLocation.proofTitle }}》<strong>第 {{ latestLocation.proofRevision }} 版</strong>；另册来源为《{{ latestLocation.draftTitle }}》第 {{ latestLocation.draftRevision }} 版。</p>
        </template>
        <template v-else>
          <p>校样落在另册材料《{{ latestLocation.proofTitle }}》<strong>第 {{ latestLocation.proofRevision }} 版</strong>；对应原通告《{{ latestLocation.targetTitle }}》第 {{ latestLocation.targetRevision }} 版。</p>
        </template>
        <div class="proof-location-actions">
          <button type="button" class="btn link" data-testid="open-proof-material" @click="openMaterial(latestLocation.proofMaterialId)">打开校样所在材料</button>
          <button type="button" class="btn link" data-testid="open-target-material" @click="openMaterial(latestLocation.targetMaterialId)">打开对应原通告</button>
        </div>
      </div>
    </section>

    <section v-if="current" aria-label="材料版本" data-testid="version-section">
      <h3>版本与送交</h3>
      <label>接班席 <select v-model="desk" data-testid="dispatch-desk"><option v-for="name in receivingDesks" :key="name">{{ name }}</option></select></label>
      <article v-for="revision in current.revisions" :key="revision.number" class="handover-card revision-card"
        :data-testid="`revision-card-${revision.number}`" :data-state="revision.state" :data-format="revision.format ?? 'literal'">
        <h4>
          第 {{ revision.number }} 版 · {{ revision.state }}
          <span v-if="revision.proof" class="badge badge-proof" data-testid="proof-badge">校样</span>
          <span v-if="revision.format === 'bulletin'" class="badge badge-read">读阅排版</span>
          <span v-else class="badge badge-literal">字面标签</span>
        </h4>
        <div v-if="revision.format === 'bulletin'" class="revision-bulletin">
          <BulletinView :text="revision.body" :testid="`revision-reading-${revision.number}`" />
          <details class="raw-details" open>
            <summary>原始字样（供校样核对，原样保留标签）</summary>
            <pre class="raw-source" :data-testid="`revision-raw-${revision.number}`">{{ revision.body }}</pre>
          </details>
        </div>
        <p v-else class="handover-body" :data-testid="`revision-literal-${revision.number}`">{{ revision.body }}</p>
        <p v-if="revision.source" class="meta-line">来源 {{ revision.source.title }} · {{ revision.source.state }}</p>
        <p v-if="revision.migration?.correspondsTo" class="meta-line correspondence-line" data-testid="correspondence-line">
          对应原通告：《{{ revision.migration.correspondsTo.title }}》第 {{ revision.migration.correspondsTo.revision }} 版
          <button type="button" class="btn link" :data-testid="`open-correspondence-${revision.number}`" @click="openMaterial(revision.migration!.correspondsTo!.materialId)">打开原通告</button>
        </p>
        <p v-if="revision.migration?.migratedInto" class="meta-line">
          校样已归入：《{{ revision.migration.migratedInto.title }}》第 {{ revision.migration.migratedInto.revision }} 版
          <button type="button" class="btn link" @click="openMaterial(revision.migration!.migratedInto!.materialId)">打开该校样版次</button>
        </p>
        <p v-if="revision.migration?.migratedFrom" class="meta-line">
          另册来源：《{{ revision.migration.migratedFrom.title }}》第 {{ revision.migration.migratedFrom.revision }} 版
          <button type="button" class="btn link" @click="openMaterial(revision.migration!.migratedFrom!.materialId)">打开另册条目</button>
        </p>
        <button v-if="revision.state === '草稿'" type="button" class="btn" :data-testid="`release-${current.id}-${revision.number}`" @click="run(() => changeRelease(current!.id, revision.number, '已核发'), '版本已核发')">核发材料</button>
        <template v-if="revision.state === '已核发'">
          <button type="button" class="btn" :data-testid="`dispatch-${current.id}-${revision.number}`" @click="run(() => dispatchMaterial(current!.id, revision.number, desk), '已送交接班席')">送交接班席</button>
          <button type="button" class="btn" :data-testid="`withdraw-${current.id}-${revision.number}`" @click="run(() => changeRelease(current!.id, revision.number, '已撤回'), '已撤回核发')">撤回核发</button>
        </template>
      </article>
    </section>
    <p v-if="notice" role="status" data-testid="action-notice">{{ notice }}</p>
    <p v-if="error" role="alert" class="error-text" data-testid="action-error">{{ error }}</p>
  </section>
</template>
