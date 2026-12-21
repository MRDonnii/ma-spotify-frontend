<template>
  <section class="flex min-w-0 flex-col gap-4">
    <div class="flex items-center gap-2">
      <Button
        variant="ghost"
        size="icon"
        class="size-11"
        :aria-label="$t('back')"
        @click="emit('close')"
      >
        <ArrowLeft class="size-5" />
      </Button>
      <div class="min-w-0 flex-1">
        <h2 class="m-0 truncate text-lg font-bold">{{ name }}</h2>
        <p class="m-0 flex items-center gap-2 text-sm text-muted-foreground">
          <FamilyBadges :badges="[badge]" small />
          {{ $t("equalizer.house.family.read_as", [badge.name]) }}
        </p>
      </div>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button
        class="min-h-11 max-sm:flex-1"
        :disabled="busy || (!rows.length && !playableWithout)"
        @click="play()"
      >
        <Play class="size-4" fill="currentColor" :stroke-width="0" />
        {{ $t("equalizer.house.family.play") }}
      </Button>
      <Button
        variant="secondary"
        class="min-h-11 max-sm:flex-1"
        :disabled="busy || !rows.length"
        @click="play({ shuffle: true })"
      >
        <Shuffle class="size-4" />{{ $t("equalizer.house.family.shuffle") }}
      </Button>
    </div>

    <div v-if="loading" class="flex justify-center py-8">
      <Spinner class="size-6" />
    </div>
    <p v-else-if="error" class="m-0 text-sm text-destructive">{{ error }}</p>
    <p v-else-if="!rows.length" class="m-0 text-sm text-muted-foreground">
      {{
        playableWithout
          ? $t("equalizer.house.family.no_list")
          : $t("equalizer.house.family.empty")
      }}
    </p>
    <ol v-else class="m-0 flex list-none flex-col p-0">
      <li v-for="(r, i) in rows" :key="r.uri + i">
        <button
          type="button"
          class="flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-accent disabled:opacity-60"
          :disabled="busy"
          @click="play({ index: i, uri: r.uri })"
        >
          <span
            class="w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground"
          >
            {{ i + 1 }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">{{ r.name }}</span>
            <span class="block truncate text-xs text-muted-foreground">
              {{ r.artist }}
            </span>
          </span>
          <span class="shrink-0 text-xs tabular-nums text-muted-foreground">
            {{ formatDuration(r.duration) }}
          </span>
        </button>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
// A list a member has that the signed-in user cannot open (a playlist on the member's own
// account, their liked songs), read as the member, read-only. Every button plays it as the
// member in the room chosen now. Claude AI, 2026-12-21.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { MediaType } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { ArrowLeft, Play, Shuffle } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { asMember, tracksFor, type ListEntry } from "./api";
import type { Badge } from "./FamilyBadges.vue";
import FamilyBadges from "./FamilyBadges.vue";
import { likedKey, uriParts, type FamilyItem } from "./items";
import { playItem } from "./play";

const SECONDS_PER_MINUTE = 60;

const props = defineProps<{
  member: string;
  /** the uri of what is shown, or "liked" for the member's liked songs */
  open: string;
  /** the item as listed for the member, when it is known */
  known: FamilyItem | null;
  badge: Badge;
}>();
const emit = defineEmits<{ (e: "close"): void }>();

const liked = computed(() => props.open === "liked");
const mediaType = computed<MediaType>(
  () =>
    props.known?.mediaType ??
    (uriParts(props.open)?.type as MediaType | undefined) ??
    MediaType.PLAYLIST,
);
const fetchedName = ref<string | null>(null);
const name = computed(
  () =>
    props.known?.name ??
    (liked.value ? $t("equalizer.house.family.liked") : fetchedName.value) ??
    "",
);
/** what plays without a list here, such as an audiobook */
const playableWithout = computed(
  () => !liked.value && mediaType.value === MediaType.AUDIOBOOK,
);

const rows = ref<ListEntry[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
const busy = ref(false);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    rows.value = await tracksFor(
      liked.value ? null : props.open,
      mediaType.value,
      props.member,
    );
    if (!props.known && !liked.value)
      fetchedName.value = await asMember<{ name: string }>(
        "music/item_by_uri",
        { uri: props.open },
        props.member,
      )
        .then((x) => x.name)
        .catch(() => null);
  } catch (err) {
    rows.value = [];
    error.value = $t("equalizer.house.family.list_failed", [
      (err as Error)?.message ?? String(err),
    ]);
  } finally {
    loading.value = false;
  }
}
watch(() => [props.member, props.open], load, { immediate: true });

async function play(
  o: { shuffle?: boolean; index?: number; uri?: string } = {},
) {
  busy.value = true;
  try {
    await playItem(
      {
        key: liked.value ? likedKey(props.member) : props.open,
        uri: liked.value ? "" : props.open,
        name: name.value,
        mediaType: mediaType.value,
      },
      props.member,
      props.badge.name,
      { shuffle: o.shuffle, startItem: o.uri, from: o.index },
    );
  } finally {
    busy.value = false;
  }
}

function formatDuration(seconds: number) {
  if (!seconds) return "";
  const m = Math.floor(seconds / SECONDS_PER_MINUTE);
  const s = Math.floor(seconds % SECONDS_PER_MINUTE);
  return `${m}:${String(s).padStart(2, "0")}`;
}
</script>
