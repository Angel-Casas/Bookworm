<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { useI18n } from '@/i18n'
import IconMedallion from '@/components/icons/IconMedallion.vue'
import InstallHint from '@/components/InstallHint.vue'
import NavActions from '@/components/NavActions.vue'

const { t } = useI18n()
</script>

<template>
  <header class="app-nav" data-testid="app-nav">
    <!-- Two links that read as one mark. The medallion is the way back to the
         landing page: the app opens on the shelf, and this is where the
         introduction lives after the first time. The name is the way home to
         the library — the place a reader means when they press "Bookworm". -->
    <div class="brand-row">
      <RouterLink to="/" class="brand" :aria-label="t('nav.home')">
        <IconMedallion class="brand-mark" />
      </RouterLink>
      <RouterLink :to="{ name: 'library' }" class="brand-name" :aria-label="t('nav.library')">
        Bookworm
      </RouterLink>
    </div>

    <!-- Hangs from the bar, centred. It is here rather than in the page so it
         can be measured against the bar's own height. -->
    <InstallHint />

    <NavActions />
  </header>
</template>

<style scoped>
.app-nav {
  /* In the page's flow, not pinned (Angel, 2026-12-03): it scrolls away with
     the page. Above the overlays (z 60), so the morphing X stays clickable. */
  position: relative;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.55rem clamp(0.9rem, 3vw, 2rem);
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--hair-soft);
  transition:
    background 0.35s ease,
    border-color 0.35s ease;
}
.brand-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}
.brand {
  display: flex;
  text-decoration: none;
}
.brand-mark {
  width: 30px;
  height: 30px;
  color: var(--gold);
  transition: transform 0.5s var(--ease-wipe);
}
.brand:hover .brand-mark {
  transform: rotate(90deg);
}
.brand-name {
  text-decoration: none;
  transition: color 0.25s ease;
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 1.02rem;
  letter-spacing: 0.3em;
  text-indent: 0.05em;
  text-transform: uppercase;
  color: var(--text);
}
.brand-name:hover,
.brand-name:focus-visible {
  color: var(--gold);
}
@media (max-width: 560px) {
  .brand-name {
    font-size: 0.88rem;
    letter-spacing: 0.22em;
  }
}
</style>
