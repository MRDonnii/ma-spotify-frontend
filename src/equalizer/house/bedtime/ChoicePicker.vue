<template>
  <div class="flex min-w-0 flex-col gap-2">
    <div class="relative">
      <Search
        class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        v-model="query"
        class="h-11 pl-8"
        type="search"
        :placeholder="$t('equalizer.house.bedtime.search')"
        :aria-label="$t('equalizer.house.bedtime.search')"
      />
    </div>
    <p v-if="loading" class="m-0 flex items-center gap-2 text-sm">
      <Spinner class="size-4" />{{ $t("equalizer.house.bedtime.searching") }}
    </p>
    <p v-else-if="!items.length" class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.house.bedtime.search_none") }}
    </p>
    <ul
      v-else
      class="m-0 flex max-h-56 list-none flex-col divide-y divide-border overflow-y-auto rounded-md border p-0"
    >
      <li v-for="item in items" :key="item.uri">
        <button
          type="button"
          class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent disabled:opacity-50"
          :disabled="taken.includes(item.uri)"
          @click="emit('pick', item)"
        >
          <Plus class="size-4 shrink-0 text-muted-foreground" />
          <span class="min-w-0 flex-1 truncate">{{ item.name }}</span>
          <span class="shrink-0 text-xs text-muted-foreground">
            {{ $t(`equalizer.house.bedtime.type_${item.mediaType}`) }}
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
// Finding what bedtime plays: the library's playlists, podcasts and audiobooks first, or
// anything a search finds. Claude AI, 2026-12-20.
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import { MediaType } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { Plus, Search } from "@lucide/vue";
import { watchDebounced } from "@vueuse/core";
import { onMounted, ref } from "vue";
import { toast } from "vue-sonner";

export interface Found {
  uri: string;
  name: string;
  mediaType: MediaType;
}

defineProps<{ taken: string[] }>();
const emit = defineEmits<{ pick: [item: Found] }>();

const SEARCH_DELAY_MS = 350;
const LIBRARY = 30;
const PER_TYPE = 8;
const TYPES = [
  MediaType.PLAYLIST,
  MediaType.PODCAST,
  MediaType.AUDIOBOOK,
  MediaType.ALBUM,
  MediaType.RADIO,
];

const query = ref("");
const items = ref<Found[]>([]);
const loading = ref(false);
const pick = (
  list: { uri: string; name: string }[] | undefined,
  type: MediaType,
) => (list ?? []).map((x) => ({ uri: x.uri, name: x.name, mediaType: type }));

let asked = 0;
async function load() {
  const turn = ++asked;
  const q = query.value.trim();
  loading.value = true;
  try {
    let found: Found[];
    if (!q) {
      const [playlists, podcasts, books] = await Promise.all([
        api.getLibraryPlaylists(undefined, undefined, LIBRARY).catch(() => []),
        api.getLibraryPodcasts(undefined, undefined, LIBRARY).catch(() => []),
        api.getLibraryAudiobooks(undefined, undefined, LIBRARY).catch(() => []),
      ]);
      found = [
        ...pick(playlists, MediaType.PLAYLIST),
        ...pick(podcasts, MediaType.PODCAST),
        ...pick(books, MediaType.AUDIOBOOK),
      ];
    } else {
      const r = await api.search(q, TYPES, PER_TYPE);
      found = [
        ...pick(r.playlists, MediaType.PLAYLIST),
        ...pick(r.podcasts, MediaType.PODCAST),
        ...pick(r.audiobooks, MediaType.AUDIOBOOK),
        ...pick(r.albums, MediaType.ALBUM),
        ...pick(r.radio, MediaType.RADIO),
      ];
    }
    if (turn === asked) items.value = found;
  } catch (err) {
    if (turn === asked) {
      items.value = [];
      toast.error(
        $t("equalizer.house.bedtime.search_failed", [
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
</script>
