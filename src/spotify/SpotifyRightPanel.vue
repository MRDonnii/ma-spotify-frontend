<template>
  <aside
    v-if="sidePanelTab"
    class="sp-right-panel"
    :aria-label="title"
    data-testid="spotify-right-panel"
  >
    <header class="sp-right-panel__head">
      <h2 class="sp-right-panel__title">{{ title }}</h2>
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="$t('spotify.close_panel')"
        @click="closeSidePanel"
      >
        <X class="size-5" />
      </Button>
    </header>
    <div class="sp-right-panel__tabs" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        role="tab"
        class="sp-chip"
        :class="{ active: sidePanelTab === tab.id }"
        :aria-selected="sidePanelTab === tab.id"
        @click="openSidePanel(tab.id)"
      >
        <component :is="tab.icon" class="size-4" />
        {{ tab.label }}
      </button>
    </div>
    <SpotifyQueuePanel v-if="sidePanelTab === 'queue'" />
    <!-- PlayerSelect teleports its player list in here while docked -->
    <div
      v-else
      id="sp-players-panel"
      class="flex min-h-0 flex-1 flex-col"
    ></div>
  </aside>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { $t } from "@/plugins/i18n";
import { ListMusic, Speaker, X } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted } from "vue";
import {
  closeSidePanel,
  openSidePanel,
  sidePanelTab,
  sidePanel,
  type SidePanelTab,
} from "./panel";
import SpotifyQueuePanel from "./SpotifyQueuePanel.vue";

const tabs = computed<{ id: SidePanelTab; label: string; icon: unknown }[]>(
  () => [
    { id: "queue", label: $t("queue"), icon: ListMusic },
    { id: "players", label: $t("spotify.speakers"), icon: Speaker },
  ],
);

// the queue and speakers only dock while this panel is there to hold them
onMounted(() => sidePanel.hosts++);
onBeforeUnmount(() => sidePanel.hosts--);

const title = computed(() =>
  sidePanelTab.value === "queue" ? $t("queue") : $t("spotify.speakers"),
);
</script>

<style scoped>
.sp-right-panel {
  position: relative;
  display: flex;
  flex: 0 0 var(--sp-right-panel-width);
  flex-direction: column;
  width: var(--sp-right-panel-width);
  min-height: 0;
  margin-bottom: 0;
  border-radius: var(--sp-radius);
  background: var(--background);
  overflow: hidden;
}
/* on narrower screens the panel floats over the page instead of squeezing it */
@media (max-width: 1299px) {
  .sp-right-panel {
    position: absolute;
    top: calc(var(--device-inset-top) + var(--sp-gap));
    right: var(--sp-gap);
    bottom: 0;
    z-index: 20;
    box-shadow: -12px 0 32px rgba(0, 0, 0, 0.55);
  }
}
.sp-right-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 12px 8px 20px;
}
.sp-right-panel__title {
  font-size: 1.1rem;
  font-weight: 700;
}
.sp-right-panel__tabs {
  display: flex;
  gap: 8px;
  padding: 0 16px 8px;
}
</style>
