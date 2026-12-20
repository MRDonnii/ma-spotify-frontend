<template>
  <li class="flex min-w-0 flex-col gap-2 rounded-md border p-3">
    <div class="flex items-start gap-3">
      <AlarmClock class="mt-1 size-5 shrink-0 text-primary" />
      <div class="min-w-0 flex-1">
        <p class="m-0 text-2xl font-bold tabular-nums leading-tight">
          {{ alarm.time }}
        </p>
        <p class="m-0 truncate text-sm font-medium">{{ title }}</p>
        <p class="m-0 text-xs text-muted-foreground">
          {{ daysText(alarm.days) }} · {{ speakerName }}
        </p>
      </div>
      <Button
        variant="ghost"
        class="size-11 shrink-0"
        :disabled="busy"
        :aria-label="$t('equalizer.house.wake.edit_of', [title])"
        @click="emit('edit')"
      >
        <Pencil class="size-4" />
      </Button>
      <Button
        variant="ghost"
        class="size-11 shrink-0"
        :disabled="busy"
        :aria-label="$t('equalizer.house.wake.remove', [title])"
        @click="emit('remove')"
      >
        <Trash2 class="size-4" />
      </Button>
    </div>
    <p class="m-0 flex items-center gap-2 text-sm">
      <ListMusic class="size-4 shrink-0 text-muted-foreground" />
      <span class="min-w-0 truncate">{{ alarm.media.name }}</span>
      <Shuffle
        v-if="alarm.shuffle"
        class="size-4 shrink-0 text-muted-foreground"
        :aria-label="$t('equalizer.house.wake.shuffle')"
      />
    </p>
    <p class="m-0 text-xs text-muted-foreground">
      {{
        $t("equalizer.house.wake.fade_text", [
          alarm.startVolume,
          alarm.targetVolume,
          alarm.fadeMinutes,
        ])
      }}
    </p>
    <p v-if="!speaker" class="m-0 text-xs text-amber-600 dark:text-amber-400">
      {{ $t("equalizer.house.wake.speaker_gone") }}
    </p>
    <Button variant="secondary" class="min-h-11 self-start" @click="copyYaml">
      <Copy class="size-4" />{{ $t("equalizer.house.wake.copy") }}
    </Button>
    <button
      type="button"
      class="min-h-11 self-start text-left text-sm text-primary underline"
      :aria-expanded="showYaml"
      @click="showYaml = !showYaml"
    >
      {{
        $t(
          showYaml
            ? "equalizer.house.wake.hide_yaml"
            : "equalizer.house.wake.show_yaml",
        )
      }}
    </button>
    <pre
      v-if="showYaml"
      class="m-0 max-w-full overflow-x-auto rounded-md bg-muted/50 p-3 text-xs"
    ><code>{{ yaml }}</code></pre>
  </li>
</template>

<script setup lang="ts">
// One wake-up: what it does, and the automation to paste into Home Assistant.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/helpers/utils";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import {
  AlarmClock,
  Copy,
  ListMusic,
  Pencil,
  Shuffle,
  Trash2,
} from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { daysText } from "./days";
import { wakeYaml, type Alarm } from "./wake";

const props = defineProps<{ alarm: Alarm; busy: boolean }>();
const emit = defineEmits<{ edit: []; remove: [] }>();

const speaker = computed(() => api.players[props.alarm.playerId]);
const speakerName = computed(() => speaker.value?.name ?? props.alarm.playerId);
const title = computed(
  () =>
    props.alarm.name ||
    $t("equalizer.house.wake.default_name", [speakerName.value]),
);
const yaml = computed(() =>
  wakeYaml(
    props.alarm,
    props.alarm.name
      ? $t("equalizer.house.wake.automation_name", [
          props.alarm.name,
          speakerName.value,
        ])
      : title.value,
    speakerName.value,
  ),
);
const showYaml = ref(false);

async function copyYaml() {
  if (await copyToClipboard(yaml.value))
    toast.success($t("equalizer.house.wake.copied"));
  else toast.error($t("equalizer.house.wake.copy_failed"));
}
</script>
