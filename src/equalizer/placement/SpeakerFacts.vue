<template>
  <section
    class="flex flex-col gap-4 rounded-lg border bg-card p-4 max-[600px]:p-3"
  >
    <div v-for="g in lists" :key="g.key" class="flex flex-col gap-2">
      <h2 class="m-0 flex items-center gap-2 text-base font-bold">
        <component :is="g.icon" class="size-4 text-muted-foreground" />
        {{ pt(`facts.${g.key}`) }}
      </h2>
      <ul class="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm">
        <li v-for="(t, i) in g.texts" :key="i">{{ inLanguage(t) }}</li>
      </ul>
    </div>

    <Collapsible v-model:open="open" class="rounded-md border">
      <CollapsibleTrigger
        class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold"
      >
        <BookOpen class="size-4 shrink-0 text-muted-foreground" />
        <span class="flex-1">{{ pt("facts.more") }}</span>
        <ChevronDown
          class="size-4 shrink-0 transition-transform"
          :class="{ 'rotate-180': open }"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div class="flex flex-col gap-3 px-3 pb-3 text-sm">
          <dl class="m-0 flex flex-col gap-2.5">
            <div v-for="t in details" :key="t.key">
              <dt class="font-semibold">{{ pt(`facts.${t.key}`) }}</dt>
              <dd class="m-0">{{ t.text }}</dd>
            </div>
          </dl>
          <h3 class="m-0 font-semibold">{{ pt("facts.sources") }}</h3>
          <p v-if="speaker.own" class="m-0 text-muted-foreground">
            {{ pt("facts.own_general") }}
          </p>
          <p
            v-else-if="!speaker.entry.general && entry.confidence !== 'maker'"
            class="m-0 text-muted-foreground"
          >
            {{ pt("facts.few_numbers") }}
          </p>
          <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
            <li v-for="s in entry.sources" :key="s.id">
              <a
                v-if="s.url"
                :href="s.url"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-start gap-1.5 text-primary [overflow-wrap:anywhere]"
              >
                <ExternalLink class="mt-0.5 size-3.5 shrink-0" />{{ s.title }}
              </a>
              <span v-else>{{ pt("facts.rules") }}</span>
            </li>
          </ul>
        </div>
      </CollapsibleContent>
    </Collapsible>
  </section>
</template>

<script setup lang="ts">
// The rest of what the catalogue knows, and where it knows it from. Claude AI, 2026-12-20.
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  SlidersHorizontal,
  TriangleAlert,
} from "@lucide/vue";
import { computed, ref } from "vue";
import type { LocalText } from "./catalogue";
import type { Speaker } from "./resolve";
import { inLanguage, pt } from "./text";

const props = defineProps<{ speaker: Speaker }>();
const open = ref(false);
const entry = computed(() => props.speaker.entry);

const lists = computed(() => [
  { key: "mistakes", icon: TriangleAlert, texts: entry.value.mistakes },
  { key: "eq", icon: SlidersHorizontal, texts: entry.value.eqAdvice },
]);
const TEXTS = [
  "listeningDistance",
  "toeIn",
  "height",
  "orientation",
  "surface",
  "behindSpeaker",
  "roomTreatment",
] as const;
const details = computed(() => {
  const { lowestHz, lowestFrom } = props.speaker;
  const lowest = lowestHz
    ? pt(`facts.lowest_${lowestFrom}`, [lowestHz])
    : pt("facts.lowest_unknown");
  return [
    { key: "lowest", text: lowest },
    { key: "spread", text: inLanguage(entry.value.sound.dispersion) },
    ...TEXTS.flatMap((key) => {
      const text: LocalText | null = entry.value.placement[key];
      return text ? [{ key, text: inLanguage(text) }] : [];
    }),
  ];
});
</script>
