<template>
  <div
    class="eq-root @container mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-7 pb-16 pt-[calc(24px+var(--device-inset-top))] max-[600px]:px-4"
  >
    <header class="flex flex-col gap-1">
      <h1
        class="m-0 flex items-center gap-3 text-[clamp(1.6rem,3vw,2.2rem)] font-extrabold tracking-tight"
      >
        <House class="size-7 text-primary" />
        {{ $t("equalizer.house.title") }}
      </h1>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.house.subtitle") }}
      </p>
    </header>
    <nav
      class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      :aria-label="$t('equalizer.house.sections')"
    >
      <RouterLink
        v-for="s in sections"
        :key="s.id"
        :to="{ name: 'house', params: { section: s.id } }"
        :aria-current="s.id === current?.id ? 'page' : undefined"
        class="flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium text-foreground no-underline transition-colors hover:bg-accent aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
      >
        <component :is="s.icon" class="size-4" />
        {{ $t(s.title) }}
      </RouterLink>
    </nav>
    <component :is="view" v-if="view" :key="current?.id" />
  </div>
</template>

<script setup lang="ts">
// /house is the house page, /house/<section> one of its parts (house/*/section.ts).
// Claude AI, 2026-12-20.
import { House } from "@lucide/vue";
import { computed, defineAsyncComponent } from "vue";
import { useRoute } from "vue-router";
import "../equalizer.css";
import { guardScrolling } from "../saving/scrollGuard";
import { houseSections } from "./sections";

guardScrolling();

const route = useRoute();
const sections = houseSections();
const current = computed(
  () => sections.find((s) => s.id === route.params.section) ?? sections[0],
);
const view = computed(() =>
  current.value ? defineAsyncComponent(current.value.component) : null,
);
</script>
