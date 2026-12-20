<template>
  <div class="flex flex-col gap-2">
    <div
      v-if="modelValue && !searching"
      class="flex items-center gap-3 rounded-md border px-3 py-2"
    >
      <ListMusic class="size-4 shrink-0 text-muted-foreground" />
      <span class="min-w-0 flex-1 truncate text-sm font-medium">{{
        modelValue.name
      }}</span>
      <Button variant="ghost" class="min-h-11" @click="searching = true">
        {{ $t("equalizer.house.wake.change_music") }}
      </Button>
    </div>
    <template v-else>
      <Input
        v-model="query"
        type="search"
        class="h-11 text-sm"
        :placeholder="$t('equalizer.house.wake.search_music')"
        :aria-label="$t('equalizer.house.wake.search_music')"
      />
      <div
        class="max-h-64 overflow-y-auto rounded-md border"
        role="listbox"
        :aria-label="$t('equalizer.house.wake.music')"
        :aria-busy="loading"
      >
        <p
          v-if="!loading && !found.length"
          class="m-0 p-3 text-sm text-muted-foreground"
        >
          {{ $t("equalizer.house.wake.no_music") }}
        </p>
        <button
          v-for="p in found"
          :key="p.uri"
          type="button"
          role="option"
          :aria-selected="p.uri === modelValue?.uri"
          class="flex min-h-11 w-full items-center gap-3 border-b px-3 text-left text-sm last:border-b-0 hover:bg-muted/50 aria-selected:bg-primary/10 aria-selected:text-primary"
          @click="pick(p)"
        >
          <ListMusic class="size-4 shrink-0 text-muted-foreground" />
          <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>
          <span
            v-if="p.owner"
            class="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground"
            >{{ p.owner }}</span
          >
        </button>
        <div v-if="loading" class="flex justify-center p-3">
          <Spinner class="size-4" />
        </div>
      </div>
      <Button
        v-if="modelValue"
        variant="ghost"
        class="min-h-11 self-start"
        @click="searching = false"
      >
        {{ $t("equalizer.house.wake.keep_music", [modelValue.name]) }}
      </Button>
    </template>
  </div>
</template>

<script setup lang="ts">
// Picks the music of a wake-up: a playlist in the library, found by its name.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import type { Playlist } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { ListMusic } from "@lucide/vue";
import { watchDebounced } from "@vueuse/core";
import { ref, watch } from "vue";
import { toast } from "vue-sonner";
import type { WakeMedia } from "./wake";

const modelValue = defineModel<WakeMedia | null>({ required: true });
const LIMIT = 30;
const SEARCH_DELAY_MS = 300;

const searching = ref(!modelValue.value);
const query = ref("");
const found = ref<Playlist[]>([]);
const loading = ref(false);

let asked = 0;
async function load() {
  const turn = ++asked;
  loading.value = true;
  try {
    const list = await api.getLibraryPlaylists(
      undefined,
      query.value.trim() || undefined,
      LIMIT,
    );
    if (turn === asked) found.value = list;
  } catch (err) {
    if (turn === asked) found.value = [];
    toast.error(
      $t("equalizer.house.wake.music_failed", [
        (err as Error)?.message ?? String(err),
      ]),
    );
  } finally {
    if (turn === asked) loading.value = false;
  }
}
watchDebounced(query, load, { debounce: SEARCH_DELAY_MS });
watch(
  searching,
  (open) => {
    if (open && !found.value.length) void load();
  },
  { immediate: true },
);

function pick(p: Playlist) {
  modelValue.value = { uri: p.uri, name: p.name, mediaType: "playlist" };
  searching.value = false;
}
</script>
