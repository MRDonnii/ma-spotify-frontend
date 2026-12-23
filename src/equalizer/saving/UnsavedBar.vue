<template>
  <div
    v-if="unsaved"
    role="status"
    data-testid="eq-unsaved"
    class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-primary bg-card p-2 pl-3"
    :class="{ 'eq-sticky shadow-lg': !inline }"
  >
    <span class="min-w-0 flex-1 text-sm font-semibold">{{ text }}</span>
    <div class="ml-auto flex items-center gap-2">
      <Button variant="ghost" size="sm" :disabled="busy" @click="discard">
        {{ $t("equalizer.discard") }}
      </Button>
      <Button size="sm" :disabled="busy || disabled" @click="saveIt">
        <Spinner v-if="busy" class="size-4" />
        <Check v-else class="size-4" />
        {{ $t("equalizer.save") }}
      </Button>
    </div>
  </div>
  <LeaveGuard :unsaved="unsaved" :text="text" :save="save" :discard="discard" />
</template>

<script setup lang="ts">
// Nothing in the EQ is saved or sent to a speaker by itself: what was changed waits here for
// Save or Undo. Claude AI, 2026-12-23.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Check } from "@lucide/vue";
import { ref } from "vue";
import "../equalizer.css";
import LeaveGuard from "./LeaveGuard.vue";

const props = defineProps<{
  unsaved: boolean;
  text: string;
  /** part of a card, rather than along the bottom of the page */
  inline?: boolean;
  disabled?: boolean;
  /** says whether it was saved */
  save: () => Promise<boolean>;
  discard: () => void;
}>();

const busy = ref(false);
async function saveIt() {
  busy.value = true;
  try {
    await props.save();
  } finally {
    busy.value = false;
  }
}
</script>
