<template>
  <li class="flex min-w-0 items-center gap-3 py-2">
    <img
      v-if="cover"
      :src="cover"
      alt=""
      class="size-12 shrink-0 rounded object-cover"
      loading="lazy"
    />
    <span
      v-else
      class="flex size-12 shrink-0 items-center justify-center rounded bg-muted"
    >
      <BookOpen class="size-5 text-muted-foreground" />
    </span>
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm font-medium">{{ item.name }}</span>
      <span class="truncate text-xs text-muted-foreground">
        {{ details }}
      </span>
    </span>
    <Button
      variant="ghost"
      size="icon"
      class="size-11 shrink-0"
      :aria-label="$t('equalizer.house.bedtime.suggest_listen', [item.name])"
      @click="emit('listen')"
    >
      <Play class="size-4" />
    </Button>
    <Button
      variant="secondary"
      class="min-h-11 shrink-0 max-sm:px-3"
      :disabled="!canAdd || busy"
      :aria-label="$t('equalizer.house.bedtime.suggest_add_to', [item.name])"
      @click="emit('add')"
    >
      <Spinner v-if="busy" class="size-4" />
      <Plus v-else class="size-4" />
      <span class="max-sm:hidden">{{
        $t("equalizer.house.bedtime.suggest_add")
      }}</span>
    </Button>
    <Button
      variant="ghost"
      size="icon"
      class="size-11 shrink-0"
      :aria-label="$t('equalizer.house.bedtime.suggest_decline', [item.name])"
      @click="emit('decline')"
    >
      <X class="size-4" />
    </Button>
  </li>
</template>

<script setup lang="ts">
// One story suggestion: cover, title, reader and length, listen, add to the list or decline.
// Claude AI, 2026-12-21.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { getMediaItemImageUrl } from "@/helpers/utils";
import { $t } from "@/plugins/i18n";
import { BookOpen, Play, Plus, X } from "@lucide/vue";
import { computed } from "vue";
import type { Suggestion } from "./data";

const COVER_SIZE = 96;
const props = defineProps<{
  item: Suggestion;
  canAdd: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ listen: []; add: []; decline: [] }>();

const cover = computed(() =>
  props.item.image ? getMediaItemImageUrl(props.item.image, COVER_SIZE) : "",
);
const details = computed(() => {
  const minutes = $t("equalizer.house.bedtime.suggest_minutes", [
    Math.max(1, Math.round(props.item.seconds / 60)),
  ]);
  return props.item.by ? `${props.item.by} · ${minutes}` : minutes;
});
</script>
