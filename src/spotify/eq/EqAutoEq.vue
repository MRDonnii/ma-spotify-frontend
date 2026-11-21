<template>
  <section class="flex flex-col gap-3 rounded-lg bg-white/4 p-4">
    <h3 class="m-0 text-base font-bold">{{ $t("spotify.eq.autoeq") }}</h3>
    <p class="m-0 text-xs text-muted-foreground">
      {{ $t("spotify.eq.autoeq_help") }}
    </p>
    <div class="relative">
      <Search
        class="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        v-model="query"
        class="h-9 pl-8"
        :placeholder="$t('spotify.eq.autoeq_placeholder')"
        @focus="loadIndex"
      />
    </div>
    <p
      v-if="indexState === 'loading'"
      class="m-0 text-xs text-muted-foreground"
    >
      {{ $t("spotify.eq.autoeq_loading") }}
    </p>
    <p v-else-if="indexState === 'failed'" class="m-0 text-xs text-destructive">
      {{ $t("spotify.eq.autoeq_failed") }}
    </p>
    <ul
      v-if="results.length"
      class="m-0 flex max-h-64 list-none flex-col overflow-auto p-0"
    >
      <li v-for="entry in results" :key="entry.path">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-white/8"
          :disabled="busy"
          @click="pick(entry)"
        >
          <Headphones class="size-4 shrink-0 text-muted-foreground" />
          <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
          <span class="truncate text-xs text-muted-foreground">{{
            entry.source
          }}</span>
        </button>
      </li>
    </ul>
    <p
      v-else-if="query.trim() && indexState === 'ready'"
      class="m-0 text-xs text-muted-foreground"
    >
      {{ $t("spotify.eq.autoeq_none") }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { Input } from "@/components/ui/input";
import { $t } from "@/plugins/i18n";
import { Headphones, Search } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { parseApoConfig } from "./apoImport";
import type { EqModel } from "./model";
import {
  AUTOEQ_RAW,
  autoEqUrl,
  parseAutoEqIndex,
  searchAutoEq,
  type AutoEqEntry,
} from "./presets";

const emit = defineEmits<{ imported: [model: EqModel, name: string] }>();

const query = ref("");
const index = ref<AutoEqEntry[]>([]);
const indexState = ref<"idle" | "loading" | "ready" | "failed">("idle");
const busy = ref(false);
const results = computed(() => searchAutoEq(index.value, query.value));

// AutoEQ's measurements come straight from its GitHub repository, in the browser
async function loadIndex() {
  if (indexState.value === "loading" || indexState.value === "ready") return;
  indexState.value = "loading";
  try {
    const res = await fetch(`${AUTOEQ_RAW}/INDEX.md`);
    if (!res.ok) throw new Error(String(res.status));
    index.value = parseAutoEqIndex(await res.text());
    indexState.value = "ready";
  } catch {
    indexState.value = "failed";
  }
}

async function pick(entry: AutoEqEntry) {
  busy.value = true;
  try {
    const res = await fetch(autoEqUrl(entry));
    if (!res.ok) throw new Error(String(res.status));
    const { model } = parseApoConfig(await res.text());
    if (!model.bands.length) throw new Error("empty");
    emit("imported", model, entry.name);
    toast.success($t("spotify.eq.autoeq_loaded", [entry.name]));
  } catch {
    toast.error($t("spotify.eq.autoeq_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
