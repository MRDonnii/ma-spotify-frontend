<template>
  <div class="flex min-w-0 flex-col gap-4">
    <p class="m-0 flex gap-2 rounded-md bg-muted/50 p-3 text-sm">
      <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      {{ $t("equalizer.evening.ha_warning") }}
    </p>
    <div class="flex flex-col gap-2">
      <h4 class="m-0 text-sm font-semibold">
        {{ $t("equalizer.evening.ha_step_1") }}
      </h4>
      <p class="m-0 text-xs text-muted-foreground">
        {{ $t("equalizer.evening.ha_step_1_help") }}
        {{ $t("equalizer.evening.ha_limit_hint") }}
      </p>
      <ul
        class="m-0 flex list-none flex-col divide-y divide-border rounded-md border p-0"
      >
        <li
          v-for="row in rows"
          :key="row.id"
          class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
        >
          <span class="min-w-40 flex-1 text-sm">
            <span class="block font-medium">{{ row.name }}</span>
            <span
              class="block text-xs"
              :class="
                row.warn
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-muted-foreground'
              "
              >{{ row.text }}</span
            >
          </span>
          <Spinner v-if="busy === row.id" class="size-4" />
          <template v-else-if="row.ready">
            <Button
              variant="secondary"
              class="min-h-11"
              :disabled="!!busy"
              @click="copyAutomation(row.id, row.name)"
            >
              <Copy class="size-4" />{{ $t("equalizer.evening.ha_copy") }}
            </Button>
            <Button
              variant="ghost"
              class="size-11"
              :disabled="!!busy"
              :aria-label="$t('equalizer.evening.ha_remove', [row.name])"
              @click="run(row.id, removePresets)"
            >
              <Trash2 class="size-4" />
            </Button>
          </template>
          <Button
            v-else
            variant="secondary"
            class="min-h-11"
            :disabled="!!busy || !row.here"
            @click="run(row.id, makePresets)"
          >
            {{ $t("equalizer.evening.ha_make") }}
          </Button>
        </li>
      </ul>
    </div>
    <div class="flex flex-col gap-2">
      <h4 class="m-0 text-sm font-semibold">
        {{ $t("equalizer.evening.ha_step_2") }}
      </h4>
      <ol class="m-0 flex flex-col gap-1.5 pl-5 text-sm">
        <li v-for="n in 5" :key="n" class="[overflow-wrap:anywhere]">
          {{ $t(`equalizer.evening.ha_do_${n}`) }}
        </li>
      </ol>
      <div class="flex flex-wrap gap-2">
        <Button
          v-for="c in copies"
          :key="c.key"
          variant="secondary"
          class="min-h-11"
          @click="copy(c.text)"
        >
          <Copy class="size-4" />{{ $t(`equalizer.evening.ha_${c.key}`) }}
        </Button>
        <Button variant="secondary" class="min-h-11" @click="saveBlueprint">
          <Download class="size-4" />{{ $t("equalizer.evening.ha_blueprint") }}
        </Button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Home Assistant runs the plan: the presets it switches between, what to paste there, and
// whether the last planned change really happened. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { copyToClipboard } from "@/helpers/utils";
import { api } from "@/plugins/api";
import { EventType, type Player } from "@/plugins/api/interfaces";
import { $t, i18n } from "@/plugins/i18n";
import { Copy, Download, Info, Trash2 } from "@lucide/vue";
import { useIntervalFn } from "@vueuse/core";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { downloadText } from "../download";
import {
  findPresets,
  makePresets,
  readEvening,
  removePresets,
  roomLimit,
} from "./control";
import { automationYaml, restCommand, SECRET_LINE } from "./homeassistant";
import blueprint from "./homeassistant/evening-mode.yaml?raw";
import { lastChange, planFor } from "./schedule";
import { soundFor } from "./state";
import { eveningState as state } from "./store";

const props = defineProps<{ speakers: Player[] }>();
const MINUTE_MS = 60_000;
/** Home Assistant gets this long before a change counts as missed. */
const GRACE_MS = 2 * MINUTE_MS;

const now = ref(new Date());
useIntervalFn(() => (now.value = new Date()), MINUTE_MS / 4);
/** per speaker: whether it plays in evening mode, and whether its presets are still there */
const found = ref<Record<string, { evening: boolean; presets: boolean }>>({});
async function look() {
  try {
    const presets = await api.getDSPPresets(true);
    const entries = await Promise.all(
      props.speakers
        .filter((p) => state.value.presets[p.player_id])
        .map(async ({ player_id: id }) => {
          const have = findPresets(presets, state.value.presets[id]);
          return [
            id,
            {
              evening: await readEvening(id),
              presets: !!have.normal && !!have.evening,
            },
          ] as const;
        }),
    );
    found.value = Object.fromEntries(entries);
  } catch {
    // nothing is claimed about speakers that could not be read
    found.value = {};
  }
}
watch(
  () => [state.value.presets, props.speakers.length],
  () => void look(),
  { immediate: true, deep: true },
);
const stops = [
  EventType.PLAYER_DSP_CONFIG_UPDATED,
  EventType.DSP_PRESETS_UPDATED,
].map((type) => api.subscribe(type, () => void look()));
onBeforeUnmount(() => stops.forEach((stop) => stop()));

const rows = computed(() =>
  props.speakers.map((p) => {
    const id = p.player_id;
    const seen = found.value[id];
    const ready = !!state.value.presets[id] && seen?.presets !== false;
    const gone = !!state.value.presets[id] && seen?.presets === false;
    const check = ready && seen ? checked(id, seen.evening) : null;
    return {
      id,
      name: p.name,
      here: p.available,
      ready,
      warn: gone || check?.ok === false,
      text: gone
        ? $t("equalizer.evening.ha_gone")
        : (check?.text ??
          $t(`equalizer.evening.${ready ? "ha_ready" : "ha_not_ready"}`)),
    };
  }),
);

/** Whether the last planned change was made, when nothing was switched by hand since. */
function checked(id: string, evening: boolean) {
  const at = now.value.getTime();
  const plan = planFor(state.value.plans, id);
  const change = plan && lastChange(plan, at);
  if (
    !change ||
    at - change.at < GRACE_MS ||
    (state.value.done[id] ?? 0) >= change.at
  )
    return null;
  const ok = evening === change.evening;
  return {
    ok,
    text: $t(`equalizer.evening.${ok ? "ha_worked" : "ha_missed"}`, [
      new Date(change.at).toLocaleString(
        String(i18n.global.locale.value).replace("_", "-"),
        { weekday: "long", hour: "2-digit", minute: "2-digit" },
      ),
    ]),
  };
}

const busy = ref<string | null>(null);
async function run(id: string, task: (id: string) => Promise<void>) {
  busy.value = id;
  try {
    await task(id);
    await look();
  } catch (err) {
    toast.error(
      $t("equalizer.evening.failed", [
        api.players[id]?.name ?? id,
        (err as Error)?.message ?? String(err),
      ]),
    );
  } finally {
    busy.value = null;
  }
}

// ---------- to take along ----------
const serverUrl = computed(() => {
  const info = api.serverInfo.value;
  return info?.internal_url || info?.base_url || "http://MUSIC_ASSISTANT:8095";
});
const copies = computed(() => [
  { key: "command", text: restCommand(serverUrl.value) },
  { key: "secret", text: SECRET_LINE },
]);
async function copy(text: string) {
  if (await copyToClipboard(text))
    toast.success($t("equalizer.evening.copied"));
  else toast.error($t("equalizer.evening.copy_failed"));
}
async function copyAutomation(id: string, name: string) {
  // the room's own limit, also while evening mode has lowered it
  let limit: number;
  try {
    limit = await roomLimit(id);
  } catch (err) {
    toast.error(
      $t("equalizer.evening.failed", [
        name,
        (err as Error)?.message ?? String(err),
      ]),
    );
    return;
  }
  await copy(
    automationYaml({
      name: $t("equalizer.evening.ha_automation", [name]),
      playerId: id,
      presets: state.value.presets[id],
      plan: planFor(state.value.plans, id),
      sound: soundFor(state.value, id),
      normalVolume: limit,
    }),
  );
}
const saveBlueprint = () => downloadText("evening-mode.yaml", blueprint);
</script>
