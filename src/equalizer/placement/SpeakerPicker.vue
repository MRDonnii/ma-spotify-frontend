<template>
  <section
    class="flex flex-col gap-5 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <div>
      <h2 class="m-0 text-lg font-bold">{{ pt("pick.title") }}</h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ pt("pick.help") }}
      </p>
    </div>

    <div
      v-if="suggested"
      class="flex flex-wrap items-center gap-3 rounded-md border border-primary/50 bg-primary/5 p-3"
    >
      <SpeakerIcon :type="suggested.type" class="size-9 text-primary" />
      <div class="min-w-0 flex-1">
        <p class="m-0 text-sm text-muted-foreground">
          {{ pt("pick.suggested") }}
        </p>
        <p class="m-0 font-semibold">{{ nameOf(suggested) }}</p>
        <p
          v-if="suggested.match.note"
          class="m-0 text-xs text-muted-foreground"
        >
          {{ inLanguage(suggested.match.note) }}
        </p>
      </div>
      <Button
        class="max-sm:w-full"
        @click="emit('choose', { id: suggested.id })"
      >
        <Check class="size-4" />
        {{ pt("pick.yes") }}
      </Button>
    </div>

    <div class="relative">
      <Search
        class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        v-model="query"
        type="search"
        class="pl-9"
        :placeholder="pt('pick.search')"
        :aria-label="pt('pick.search')"
      />
    </div>
    <div
      v-for="[brand, list] in brands"
      :key="brand"
      class="flex flex-col gap-2"
    >
      <h3 class="m-0 text-sm font-semibold text-muted-foreground">
        {{ brand }}
      </h3>
      <ul class="m-0 grid list-none gap-2 p-0 @xl:grid-cols-2 @4xl:grid-cols-3">
        <li v-for="e in list" :key="e.id">
          <button
            type="button"
            :class="CARD"
            @click="emit('choose', { id: e.id })"
          >
            <SpeakerIcon
              :type="e.type"
              class="size-8 shrink-0 text-muted-foreground"
            />
            <span class="min-w-0">
              <span class="block truncate font-semibold">{{
                modelName(e, isDanish())
              }}</span>
              <span class="block text-xs text-muted-foreground">{{
                pt(`type.${e.type}`)
              }}</span>
            </span>
          </button>
        </li>
      </ul>
    </div>
    <p v-if="!brands.length" class="m-0 text-sm text-muted-foreground">
      {{ pt("pick.none", [query]) }}
    </p>

    <div class="flex flex-col gap-2">
      <h3 class="m-0 text-base font-bold">{{ pt("own.title") }}</h3>
      <p class="m-0 text-sm text-muted-foreground">{{ pt("own.help") }}</p>
      <div class="grid gap-2 @md:grid-cols-2 @xl:grid-cols-3 @4xl:grid-cols-5">
        <button
          v-for="t in SPEAKER_TYPES"
          :key="t"
          type="button"
          :class="[CARD, { 'border-primary! bg-primary/5': own === t }]"
          :aria-pressed="own === t"
          @click="own = t"
        >
          <SpeakerIcon
            :type="t"
            class="size-7 shrink-0 text-muted-foreground"
          />
          <span class="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{{
            pt(`type.${t}`)
          }}</span>
        </button>
      </div>
    </div>
    <OwnSpeakerForm
      v-if="own"
      :key="own"
      :type="own"
      :current="currentOwn"
      @choose="emit('choose', $event)"
    />
  </section>
</template>

<script setup lang="ts">
// Which speaker it is: the one the player says it is, one from the list, or the user's own.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Search } from "@lucide/vue";
import { computed, ref } from "vue";
import {
  modelName,
  searchSpeakers,
  SPEAKER_TYPES,
  type CatalogueSpeaker,
  type SpeakerType,
} from "./catalogue";
import OwnSpeakerForm from "./OwnSpeakerForm.vue";
import type { OwnSpeaker, SpeakerChoice } from "./resolve";
import SpeakerIcon from "./SpeakerIcon.vue";
import { inLanguage, isDanish, pt } from "./text";

const props = defineProps<{
  suggested: CatalogueSpeaker | null;
  current: SpeakerChoice | null;
}>();
const emit = defineEmits<{ choose: [choice: SpeakerChoice] }>();

const CARD =
  "flex min-h-14 w-full items-center gap-3 rounded-md border bg-transparent p-2.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50";
const query = ref("");
const currentOwn = computed<OwnSpeaker | null>(() =>
  props.current && "own" in props.current ? props.current.own : null,
);
const own = ref<SpeakerType | null>(currentOwn.value?.type ?? null);

const nameOf = (e: CatalogueSpeaker) =>
  [e.brand, modelName(e, isDanish())].filter(Boolean).join(" ");
const brands = computed(() => {
  const groups = new Map<string, CatalogueSpeaker[]>();
  for (const e of searchSpeakers(query.value, (t) => pt(`type.${t}`)))
    groups.set(e.brand!, [...(groups.get(e.brand!) ?? []), e]);
  return [...groups].sort((a, b) => a[0].localeCompare(b[0]));
});
</script>
