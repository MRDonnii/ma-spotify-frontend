<template>
  <div class="flex min-w-0 flex-col gap-2">
    <div class="flex items-center gap-2 rounded-md bg-muted/50 p-2 text-sm">
      <Music class="size-4 shrink-0 text-muted-foreground" />
      <span class="min-w-0 flex-1 truncate">
        {{ source ? source.name : $t("equalizer.house.scenes.source_keep") }}
      </span>
      <Button
        v-if="source"
        variant="ghost"
        class="min-h-11"
        @click="emit('update', null)"
      >
        {{ $t("equalizer.house.scenes.source_clear") }}
      </Button>
    </div>
    <div class="relative">
      <Search
        class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        v-model="query"
        class="h-11 pl-8"
        type="search"
        :placeholder="$t('equalizer.house.scenes.source_search')"
        :aria-label="$t('equalizer.house.scenes.source_search')"
      />
    </div>
    <p v-if="loading" class="m-0 flex items-center gap-2 text-sm">
      <Spinner class="size-4" />{{ $t("equalizer.house.scenes.searching") }}
    </p>
    <p v-else-if="!items.length" class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.house.scenes.source_none") }}
    </p>
    <ul
      v-else
      class="m-0 flex max-h-64 list-none flex-col divide-y divide-border overflow-y-auto rounded-md border p-0"
    >
      <li v-for="item in items" :key="item.uri">
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
          :aria-pressed="item.uri === source?.uri"
          @click="choose(item)"
        >
          <Check
            class="size-4 shrink-0"
            :class="item.uri === source?.uri ? 'text-primary' : 'invisible'"
          />
          <span class="min-w-0 flex-1 truncate">{{ item.name }}</span>
          <span class="shrink-0 text-xs text-muted-foreground">
            {{ $t(`equalizer.house.scenes.type_${item.media_type}`) }}
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
// What a scene plays: the library's playlists first, or anything found by a search.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import { MediaType } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { Check, Music, Search } from "@lucide/vue";
import { watchDebounced } from "@vueuse/core";
import { onMounted, ref } from "vue";
import { toast } from "vue-sonner";
import type { SceneSource } from "./data";

defineProps<{ source: SceneSource | null }>();
const emit = defineEmits<{ update: [source: SceneSource | null] }>();

const SEARCH_DELAY_MS = 350;
const PLAYLISTS = 50;
const PER_TYPE = 8;
/** what a scene can play, in the order results are shown */
const TYPES = [
  MediaType.PLAYLIST,
  MediaType.ALBUM,
  MediaType.RADIO,
  MediaType.ARTIST,
  MediaType.TRACK,
] as const;
type Kind = (typeof TYPES)[number];

interface Item {
  uri: string;
  name: string;
  media_type: Kind;
}

const query = ref("");
const items = ref<Item[]>([]);
const loading = ref(false);
const pick = (list: { uri: string; name: string }[], type: Kind): Item[] =>
  list.map((x) => ({ uri: x.uri, name: x.name, media_type: type }));

let asked = 0;
async function load() {
  const turn = ++asked;
  const q = query.value.trim();
  loading.value = true;
  try {
    let found: Item[];
    if (!q) {
      found = pick(
        await api.getLibraryPlaylists(undefined, undefined, PLAYLISTS),
        MediaType.PLAYLIST,
      );
    } else {
      const r = await api.search(q, [...TYPES], PER_TYPE);
      found = [
        ...pick(r.playlists ?? [], MediaType.PLAYLIST),
        ...pick(r.albums ?? [], MediaType.ALBUM),
        ...pick(r.radio ?? [], MediaType.RADIO),
        ...pick(r.artists ?? [], MediaType.ARTIST),
        ...pick(r.tracks ?? [], MediaType.TRACK),
      ];
    }
    if (turn === asked) items.value = found;
  } catch (err) {
    if (turn === asked) {
      items.value = [];
      toast.error(
        $t("equalizer.house.scenes.search_failed", [
          (err as Error)?.message ?? String(err),
        ]),
      );
    }
  } finally {
    if (turn === asked) loading.value = false;
  }
}
onMounted(load);
watchDebounced(query, load, { debounce: SEARCH_DELAY_MS });

function choose(item: Item) {
  emit("update", {
    uri: item.uri,
    name: item.name,
    mediaType: item.media_type,
  });
}
</script>
