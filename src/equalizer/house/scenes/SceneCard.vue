<template>
  <li class="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4">
    <div class="flex items-start gap-3">
      <Button
        class="size-12 shrink-0 rounded-full"
        :disabled="busy || disabled"
        :aria-label="$t('equalizer.house.scenes.play', [title])"
        @click="emit('play')"
      >
        <Spinner v-if="busy" class="size-5" />
        <Play v-else class="size-5" />
      </Button>
      <button
        type="button"
        class="min-w-0 flex-1 text-left disabled:opacity-60"
        :disabled="busy || disabled"
        @click="emit('play')"
      >
        <span class="block truncate text-base font-semibold">{{ title }}</span>
        <span class="block text-sm text-muted-foreground">{{ summary }}</span>
        <span
          v-if="scene.source"
          class="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground"
        >
          <Music class="size-3.5 shrink-0" />
          <span class="truncate">{{ scene.source.name }}</span>
        </span>
      </button>
      <Button
        variant="ghost"
        class="-mr-2 -mt-1 size-11 shrink-0"
        :aria-label="$t('equalizer.house.scenes.remove', [title])"
        @click="emit('remove')"
      >
        <Trash2 class="size-4" />
      </Button>
    </div>
    <ul
      v-if="rows.length"
      class="m-0 flex list-none flex-col gap-1 rounded-md bg-muted/50 p-2 text-sm"
      :aria-label="$t('equalizer.house.scenes.progress')"
    >
      <li v-for="row in rows" :key="row.id" class="flex gap-2">
        <Spinner
          v-if="row.state === 'working'"
          class="mt-0.5 size-4 shrink-0"
        />
        <CircleCheck
          v-else-if="row.state === 'done'"
          class="mt-0.5 size-4 shrink-0 text-primary"
        />
        <CircleX
          v-else-if="row.state === 'failed'"
          class="mt-0.5 size-4 shrink-0 text-destructive"
        />
        <Circle v-else class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span class="min-w-0 [overflow-wrap:anywhere]">
          <span class="font-medium">{{ row.name }}</span>
          <span v-if="row.text" class="text-muted-foreground">
            · {{ row.text }}</span
          >
        </span>
      </li>
    </ul>
    <div class="flex flex-wrap gap-1">
      <Button variant="ghost" class="min-h-11" @click="emit('edit')">
        <Pencil class="size-4" />{{ $t("equalizer.house.scenes.edit") }}
      </Button>
      <Button variant="ghost" class="min-h-11" @click="emit('homeAssistant')">
        <House class="size-4" />{{ $t("equalizer.house.scenes.use_in_ha") }}
      </Button>
    </div>
  </li>
</template>

<script setup lang="ts">
// One scene: a big play button, what it does, and how the last run went per room.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import {
  Circle,
  CircleCheck,
  CircleX,
  House,
  Music,
  Pencil,
  Play,
  Trash2,
} from "@lucide/vue";
import { computed } from "vue";
import type { Scene } from "./data";
import type { SceneRun } from "./run";

const props = defineProps<{
  scene: Scene;
  run?: SceneRun;
  busy: boolean;
  /** another scene runs */
  disabled: boolean;
  nameOf: (playerId: string) => string;
}>();
const emit = defineEmits<{
  play: [];
  edit: [];
  remove: [];
  homeAssistant: [];
}>();

const title = computed(
  () => props.scene.name || $t("equalizer.house.scenes.unnamed"),
);
const summary = computed(() => {
  const rooms = props.scene.rooms.map((r) =>
    r.volume === null
      ? props.nameOf(r.playerId)
      : `${props.nameOf(r.playerId)} ${r.volume} %`,
  );
  if (!rooms.length) return $t("equalizer.house.scenes.no_rooms");
  return props.scene.together
    ? $t("equalizer.house.scenes.summary_together", [rooms.join(", ")])
    : rooms.join(", ");
});
const rows = computed(() =>
  Object.entries(props.run ?? {}).map(([id, r]) => ({
    id,
    name: props.nameOf(id),
    state: r.state,
    text: [
      ...r.notes.map((n) =>
        $t(`equalizer.house.scenes.${n.key}`, n.args ?? []),
      ),
      ...(r.error ? [r.error] : []),
    ].join(" · "),
  })),
);
</script>
