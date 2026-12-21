<template>
  <section class="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4">
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <h3 class="m-0 flex items-center gap-2 text-base font-semibold">
          <Sparkles class="size-4 text-primary" />
          {{ $t("equalizer.house.bedtime.start_title") }}
        </h3>
        <p class="m-0 max-w-prose text-sm text-muted-foreground">
          {{ $t("equalizer.house.bedtime.start_intro") }}
        </p>
      </div>
      <Button
        v-if="closable"
        variant="ghost"
        size="icon"
        class="size-11 shrink-0"
        :aria-label="$t('equalizer.house.bedtime.start_close')"
        @click="emit('close')"
      >
        <X class="size-4" />
      </Button>
    </div>

    <p v-if="loading" class="m-0 flex items-center gap-2 text-sm">
      <Spinner class="size-4" />{{
        $t("equalizer.house.bedtime.start_reading")
      }}
    </p>
    <p
      v-else-if="!proposals.length"
      class="m-0 rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground"
    >
      {{
        closable
          ? $t("equalizer.house.bedtime.start_none_left")
          : $t("equalizer.house.bedtime.empty")
      }}
    </p>
    <template v-else>
      <div
        v-for="p in proposals"
        :key="p.room.id"
        class="flex flex-col gap-2 rounded-md border p-3"
      >
        <label class="flex items-center justify-between gap-3 text-sm">
          <span class="min-w-0">
            <span class="block truncate font-medium">{{
              $t("equalizer.house.bedtime.go", [userName(p.user)])
            }}</span>
            <span class="block truncate text-xs text-muted-foreground">{{
              $t("equalizer.house.bedtime.start_room", [
                p.room.name,
                userName(p.user),
              ])
            }}</span>
          </span>
          <Switch
            :model-value="included.includes(p.room.id)"
            :disabled="!p.picked.length"
            @update:model-value="(v) => include(p.room.id, v)"
          />
        </label>
        <p v-if="!p.ranked.length" class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.house.bedtime.start_nothing") }}
        </p>
        <ul v-else class="m-0 flex list-none flex-col gap-1 p-0">
          <li v-for="r in p.ranked" :key="r.candidate.uri">
            <button
              type="button"
              class="flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
              :disabled="r.access === 'no'"
              :aria-pressed="p.picked.includes(r.candidate.uri)"
              @click="toggle(p, r.candidate.uri, MAX_CHOICES)"
            >
              <Check
                v-if="p.picked.includes(r.candidate.uri)"
                class="size-4 shrink-0 text-primary"
              />
              <span v-else class="size-4 shrink-0"></span>
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate">{{ r.candidate.name }}</span>
                <span
                  v-if="r.access === 'no'"
                  class="truncate text-xs text-muted-foreground"
                  >{{
                    $t("equalizer.house.bedtime.cannot_play", [
                      userName(p.user),
                    ])
                  }}</span
                >
              </span>
              <span class="shrink-0 text-xs text-muted-foreground">
                {{
                  $t(`equalizer.house.bedtime.type_${r.candidate.mediaType}`)
                }}
              </span>
            </button>
          </li>
        </ul>
      </div>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t("equalizer.house.bedtime.start_after") }}
      </p>
      <Button
        class="min-h-11 self-start max-sm:w-full"
        :disabled="!ready || saving"
        @click="make"
      >
        <Spinner v-if="saving" class="size-4" />
        <Plus v-else class="size-4" />
        {{ $t("equalizer.house.bedtime.start_make", [ready]) }}
      </Button>
    </template>
  </section>
</template>

<script setup lang="ts">
// "Get started": a bedtime button proposed for each child's room from the family's own lists,
// made with one tap and changed afterwards in the editor. Claude AI, 2026-12-21.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { $t } from "@/plugins/i18n";
import { Check, Plus, Sparkles, X } from "@lucide/vue";
import { computed, onMounted } from "vue";
import { MAX_CHOICES } from "./data";
import { useBedtimeStart } from "./useBedtimeStart";
import { usePlayAsUsers } from "./usePlayAs";

defineProps<{ closable: boolean }>();
const emit = defineEmits<{ close: [] }>();

const { loading, saving, proposals, included, load, toggle, create } =
  useBedtimeStart();
const { nameOf } = usePlayAsUsers();
const userName = (id: string) =>
  nameOf(id) ?? $t("equalizer.house.bedtime.play_as_other");

/** how many buttons a tap makes */
const ready = computed(
  () =>
    proposals.value.filter(
      (p) => included.value.includes(p.room.id) && p.picked.length,
    ).length,
);

function include(room: string, on: boolean) {
  included.value = on
    ? [...new Set([...included.value, room])]
    : included.value.filter((r) => r !== room);
}

async function make() {
  if (await create()) emit("close");
}

onMounted(load);
</script>
