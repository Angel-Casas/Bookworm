<script setup lang="ts">
/**
 * /privacy, for a link from anywhere (LAUNCH-03): the privacy overlay, over
 * the landing page — where someone deciding whether to trust Bookworm is.
 */
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUiStore } from '@/stores/ui'

const router = useRouter()
const ui = useUiStore()

onMounted(() => {
  ui.overlay = 'privacy'
  void router.replace({ name: 'landing' })
})
</script>

<template>
  <div aria-hidden="true"></div>
</template>
