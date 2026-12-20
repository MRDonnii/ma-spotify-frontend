<template>
  <li class="border-b border-border">
    <label
      class="flex min-h-12 cursor-pointer items-center gap-3 py-1.5 text-sm"
      :class="{ 'cursor-default': blocked }"
    >
      <span class="min-w-0 flex-1">
        <span class="block truncate font-medium">{{ player.name }}</span>
        <span class="block text-xs text-muted-foreground" aria-live="polite">{{
          text
        }}</span>
      </span>
      <Spinner v-if="evening.switching.value" class="size-4 shrink-0" />
      <Switch
        :model-value="evening.on.value"
        :disabled="blocked"
        :aria-label="$t('equalizer.evening.switch_of', [player.name])"
        @update:model-value="evening.toggle"
      />
    </label>
  </li>
</template>

<script setup lang="ts">
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { computed } from "vue";
import { groupNote } from "../speakers";
import { useEvening } from "./useEvening";

const props = defineProps<{ player: Player }>();
const evening = useEvening(computed(() => props.player.player_id));
const note = computed(() => groupNote(props.player));
const blocked = computed(
  () =>
    !props.player.available ||
    !evening.known.value ||
    evening.switching.value ||
    (!!note.value && !evening.on.value),
);
const text = computed(() => {
  if (!props.player.available) return $t("equalizer.offline");
  if (evening.switching.value) return $t("equalizer.evening.switching");
  if (evening.on.value) return $t("equalizer.evening.state_on");
  if (note.value) return $t(`equalizer.evening.group_${note.value}`);
  return $t("equalizer.evening.state_off");
});
</script>
