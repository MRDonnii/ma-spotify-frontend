<template>
  <div
    class="flex items-center gap-3 rounded-lg border p-3 text-sm"
    :class="{ 'border-primary/50 bg-primary/10': evening.on.value }"
  >
    <MoonStar
      class="size-5 shrink-0"
      :class="evening.on.value ? 'text-primary' : 'text-muted-foreground'"
    />
    <div class="min-w-0 flex-1">
      <p class="m-0 font-semibold">{{ $t("equalizer.evening.title") }}</p>
      <p class="m-0 text-xs text-muted-foreground">
        {{
          evening.switching.value
            ? $t("equalizer.evening.switching")
            : evening.on.value
              ? $t("equalizer.evening.room_on")
              : note
                ? $t(`equalizer.evening.group_${note}`)
                : $t("equalizer.evening.break")
        }}
        <RouterLink
          :to="{ name: 'equalizer', hash: '#evening' }"
          class="text-primary underline"
          >{{ $t("equalizer.evening.open_settings") }}</RouterLink
        >
      </p>
    </div>
    <Switch
      :model-value="evening.on.value"
      :disabled="blocked"
      :aria-label="$t('equalizer.evening.switch_of', [player.name])"
      @update:model-value="evening.toggle"
    />
  </div>
</template>

<script setup lang="ts">
// Evening mode on a room's page: the page shows and changes the normal sound, so it says when
// something else is heard. Claude AI, 2026-12-20.
import { Switch } from "@/components/ui/switch";
import type { Player } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { MoonStar } from "@lucide/vue";
import { computed } from "vue";
import { groupNote } from "../speakers";
import { useEvening } from "./useEvening";

const props = defineProps<{ player: Player; disabled?: boolean }>();
const evening = useEvening(computed(() => props.player.player_id));
const note = computed(() => groupNote(props.player));
const blocked = computed(
  () =>
    props.disabled ||
    !evening.known.value ||
    evening.switching.value ||
    (!!note.value && !evening.on.value),
);

/** For what is measured or compared with the normal sound: evening mode off first. */
async function leave() {
  if (evening.on.value) await evening.toggle();
}
defineExpose({ leave });
</script>
