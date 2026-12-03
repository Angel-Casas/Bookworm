<script setup lang="ts">
/**
 * Where your things live (LAUNCH-03): the README's table, in the app and in
 * the reader's language, reachable from the landing page, Support and
 * /privacy. Bookworm has no server; what it keeps stays in this browser, and
 * what leaves goes to NanoGPT only, only when the reader asks.
 */
import OverlayShell from './OverlayShell.vue'
import LinkedText from '@/components/ui/LinkedText.vue'
import { useI18n, type MessageKey } from '@/i18n'

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

const NOTICES_URL = `${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`

const ROWS: { what: MessageKey; where: MessageKey; leaves: MessageKey; stays?: boolean }[] = [
  { what: 'privacy.rowBooks', where: 'privacy.inBrowser', leaves: 'privacy.no', stays: true },
  { what: 'privacy.rowMarks', where: 'privacy.inBrowser', leaves: 'privacy.no', stays: true },
  { what: 'privacy.rowChats', where: 'privacy.inBrowser', leaves: 'privacy.no', stays: true },
  { what: 'privacy.rowKey', where: 'privacy.inThisBrowser', leaves: 'privacy.keyLeaves' },
  { what: 'privacy.rowPassages', where: 'privacy.notKept', leaves: 'privacy.passagesLeave' },
  { what: 'privacy.rowCovers', where: 'privacy.notKept', leaves: 'privacy.coversLeave' },
]
</script>

<template>
  <OverlayShell :title="t('privacy.title')" wide @close="emit('close')">
    <div class="privacy" data-testid="privacy">
      <p class="lead">{{ t('privacy.lead') }}</p>
      <table class="where">
        <thead>
          <tr>
            <th scope="col">{{ t('privacy.colWhat') }}</th>
            <th scope="col">{{ t('privacy.colWhere') }}</th>
            <th scope="col">{{ t('privacy.colLeaves') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in ROWS" :key="row.what">
            <th scope="row">{{ t(row.what) }}</th>
            <td :data-label="t('privacy.colWhere')">{{ t(row.where) }}</td>
            <td :class="{ stays: row.stays }" :data-label="t('privacy.colLeaves')">
              {{ t(row.leaves) }}
            </td>
          </tr>
        </tbody>
      </table>
      <p>{{ t('privacy.none') }}</p>
      <p>{{ t('privacy.clear') }}</p>
      <p>{{ t('privacy.report') }}</p>
      <p class="fine">
        <LinkedText
          :text="t('privacy.licences')"
          :href="NOTICES_URL"
          label="THIRD_PARTY_NOTICES.txt"
        />
      </p>
      <div class="actions">
        <button type="button" class="btn-gold" data-testid="privacy-close" @click="emit('close')">
          {{ t('privacy.close') }}
        </button>
      </div>
    </div>
  </OverlayShell>
</template>

<style scoped>
.privacy {
  display: grid;
  gap: 0.8rem;
  color: var(--text-dim);
  font-size: 0.9rem;
  line-height: 1.55;
}
.privacy p {
  margin: 0;
}
.lead {
  color: var(--text);
  text-align: center;
}
.where {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}
.where th,
.where td {
  padding: 0.45rem 0.6rem;
  border-bottom: 1px solid var(--hair-soft);
  text-align: start;
  vertical-align: top;
}
.where thead th {
  font-family: var(--font-mono);
  font-size: 0.58rem;
  font-weight: 400;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.where tbody th {
  font-weight: 500;
  color: var(--text);
}
.where td.stays {
  color: var(--gold);
}
.fine {
  font-size: 0.8rem;
  color: var(--text-faint);
}
.actions {
  display: flex;
  justify-content: center;
}
/* A phone: each row's three cells stack, the question first. */
@media (max-width: 560px) {
  .where thead {
    display: none;
  }
  .where tr {
    display: grid;
    padding: 0.4rem 0;
    border-bottom: 1px solid var(--hair-soft);
  }
  .where th,
  .where td {
    border: 0;
    padding: 0.1rem 0;
  }
  /* The column's name goes in front of each answer, since the heads are gone. */
  .where td::before {
    content: attr(data-label) ' · ';
    font-family: var(--font-mono);
    font-size: 0.55rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text-faint);
  }
}
</style>
