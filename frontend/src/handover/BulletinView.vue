<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { renderBulletinInto } from './bulletin'

// 旧简报读阅版：按白名单重建 DOM（段落 / 加粗 / 强调 / 换行），
// span、title 等标签与属性不进入成品正文。绝不使用 v-html 注入原始串。
const props = withDefaults(defineProps<{ text: string; testid?: string }>(), {
  testid: 'bulletin-reading',
})

const root = ref<HTMLDivElement | null>(null)

function paint() {
  if (root.value) renderBulletinInto(root.value, props.text ?? '')
}

onMounted(paint)
watch(() => props.text, paint)
onBeforeUnmount(() => {
  root.value?.replaceChildren()
})
</script>

<template>
  <div ref="root" class="bulletin-read" :data-testid="testid" />
</template>
