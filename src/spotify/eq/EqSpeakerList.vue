<template>
  <section class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="m-0 text-lg font-bold">
        {{ $t("spotify.eq.speakers_title") }}
      </h2>
      <span class="text-sm text-muted-foreground">
        {{
          $t("spotify.eq.speakers_selected", [selected.size, candidates.length])
        }}
      </span>
      <div class="ml-auto flex gap-2">
        <Button
          variant="ghost"
          size="sm"
          @click="selectAll(selected.size < candidates.length)"
        >
          {{
            selected.size < candidates.length
              ? $t("spotify.eq.select_all")
              : $t("spotify.eq.select_none")
          }}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          :disabled="loading"
          :aria-label="$t('refresh')"
          @click="refresh"
        >
          <RefreshCw class="size-4" :class="{ 'animate-spin': loading }" />
        </Button>
      </div>
    </div>
    <p class="m-0 text-sm text-muted-foreground">
      {{ $t("spotify.eq.speakers_help") }}
    </p>

    <ul
      class="m-0 flex list-none flex-col divide-y divide-white/8 rounded-lg border border-white/8 p-0"
    >
      <li
        v-for="player in candidates"
        :key="player.player_id"
        class="flex flex-wrap items-center gap-3 px-3 py-2.5"
      >
        <Checkbox
          :model-value="selected.has(player.player_id)"
          :aria-label="player.name"
          class="size-5"
          @update:model-value="toggle(player.player_id, $event === true)"
        />
        <div class="min-w-0 flex-1">
          <p class="m-0 truncate text-sm font-semibold">{{ player.name }}</p>
          <p class="m-0 truncate text-xs text-muted-foreground">
            {{
              [player.device_info?.model, providerName(player)]
                .filter(Boolean)
                .join(" · ")
            }}
            <span v-if="!player.available">
              · {{ $t("spotify.eq.offline") }}</span
            >
          </p>
          <p
            v-if="groupNote(player)"
            class="m-0 mt-0.5 flex items-center gap-1 text-xs text-amber-400"
          >
            <TriangleAlert class="size-3.5 shrink-0" />
            {{ $t(`spotify.eq.group.${groupNote(player)}`) }}
          </p>
        </div>
        <span
          v-if="states[player.player_id]"
          class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
          :class="STATUS_CLASS[states[player.player_id].status]"
        >
          {{ $t(`spotify.eq.status.${states[player.player_id].status}`) }}
        </span>
        <Button
          variant="ghost"
          size="sm"
          :title="$t('spotify.eq.measure.title')"
          @click="emit('measure', player.player_id)"
        >
          <AudioLines class="size-4" />
          {{ $t("spotify.eq.measure.short") }}
        </Button>
        <Button
          v-if="playerEq(player.player_id)"
          variant="ghost"
          size="sm"
          :title="$t('spotify.eq.load_from_speaker_help')"
          @click="emit('load', playerEq(player.player_id)!, player.name)"
        >
          <Download class="size-4" />
          {{ $t("spotify.eq.load_from_speaker") }}
        </Button>
      </li>
    </ul>

    <div class="flex flex-wrap items-center gap-3">
      <Button
        :disabled="!selected.size || applying || !canWrite"
        @click="requestApply"
      >
        <Spinner v-if="applying" class="size-4" />
        <Speaker v-else class="size-4" />
        {{ $t("spotify.eq.apply", [selected.size]) }}
      </Button>
      <span v-if="!canWrite" class="text-xs text-muted-foreground">
        {{ $t("spotify.eq.no_permission") }}
      </span>
      <span v-else-if="engineFir" class="text-xs text-muted-foreground">
        {{ $t("spotify.eq.engine_fir") }}
      </span>
      <span v-else class="text-xs text-muted-foreground">
        {{ $t("spotify.eq.engine_native") }}
      </span>
    </div>

    <AlertDialog v-model:open="confirmReplace">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("spotify.eq.replace_title")
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t("spotify.eq.replace_text", [replacing.join(", ")]) }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="apply">
            {{ $t("spotify.eq.replace_confirm") }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
</template>

<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  Scope,
  type ParametricEQFilter,
  type Player,
} from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import {
  AudioLines,
  Download,
  RefreshCw,
  Speaker,
  TriangleAlert,
} from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { applyEq, speakerStates, type SpeakerState } from "./applyEq";
import { needsFir } from "./fir";
import { fromParametricEq, type EqStatus } from "./maDsp";
import type { EqModel } from "./model";
import { eqCandidates, groupNote } from "./speakers";

const props = defineProps<{
  model: EqModel;
  label: string;
  /** no EQ saved yet: start from the richest EQ a speaker already has */
  startFromSpeaker?: boolean;
}>();
const emit = defineEmits<{
  load: [model: EqModel, speaker: string];
  measure: [playerId: string];
}>();
/** chosen speakers; null = all */
const chosen = defineModel<string[] | null>("speakers", { required: true });

const STATUS_CLASS: Record<EqStatus, string> = {
  ok: "bg-primary/15 text-primary",
  differs: "bg-amber-500/15 text-amber-400",
  missing: "bg-white/8 text-muted-foreground",
  dsp_off: "bg-amber-500/15 text-amber-400",
};

const candidates = computed(() => eqCandidates(Object.values(api.players)));
const selected = computed(
  () =>
    new Set(
      chosen.value === null
        ? candidates.value.map((p) => p.player_id)
        : chosen.value.filter((id) =>
            candidates.value.some((p) => p.player_id === id),
          ),
    ),
);
const canWrite = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);
const engineFir = computed(() => needsFir(props.model));

const states = ref<Record<string, SpeakerState>>({});
const loading = ref(false);
const applying = ref(false);

function toggle(id: string, on: boolean) {
  const next = new Set(selected.value);
  if (on) next.add(id);
  else next.delete(id);
  chosen.value = next.size === candidates.value.length ? null : [...next];
}
function selectAll(all: boolean) {
  chosen.value = all ? null : [];
}
const providerName = (player: Player) => api.providers[player.provider]?.name;

/** The speaker's own parametric EQ, to open in the editor. */
function playerEq(id: string): EqModel | null {
  const peq = states.value[id]?.config.filters.find(
    (f): f is ParametricEQFilter => f.type === DSPFilterType.PARAMETRIC_EQ,
  );
  return peq && peq.bands.length ? fromParametricEq(peq) : null;
}

async function refresh() {
  loading.value = true;
  try {
    states.value = await speakerStates(
      props.model,
      props.label,
      candidates.value.map((p) => p.player_id),
    );
  } finally {
    loading.value = false;
  }
}

/** Selected speakers whose own, different EQ would be replaced. */
const replacing = computed(() =>
  [...selected.value]
    .filter((id) => states.value[id]?.status === "differs")
    .map((id) => api.players[id]?.name ?? id),
);
const confirmReplace = ref(false);
/** Never overwrite a speaker's own EQ without asking first. */
function requestApply() {
  if (replacing.value.length) confirmReplace.value = true;
  else void apply();
}

/** The speaker EQ with the most bands, to start from instead of a flat one. */
function richestSpeakerEq(): { model: EqModel; name: string } | null {
  let best: { model: EqModel; name: string } | null = null;
  for (const player of candidates.value) {
    const model = playerEq(player.player_id);
    if (model && (!best || model.bands.length > best.model.bands.length)) {
      best = { model, name: player.name };
    }
  }
  return best;
}

async function apply() {
  confirmReplace.value = false;
  applying.value = true;
  try {
    const results = await applyEq(props.model, props.label, [
      ...selected.value,
    ]);
    const failed = results.filter((r) => !r.ok);
    for (const r of failed) {
      toast.error(
        $t("spotify.eq.apply_failed", [
          api.players[r.playerId]?.name ?? r.playerId,
          r.error ?? "",
        ]),
      );
    }
    const done = results.length - failed.length;
    if (done) toast.success($t("spotify.eq.applied", [done]));
  } catch (err) {
    toast.error(
      $t("spotify.eq.apply_error", [(err as Error)?.message ?? String(err)]),
    );
  } finally {
    applying.value = false;
    void refresh();
  }
}

onMounted(async () => {
  await refresh();
  if (!props.startFromSpeaker) return;
  const best = richestSpeakerEq();
  if (best) emit("load", best.model, best.name);
});
onBeforeUnmount(() => clearTimeout(timer));
// the status follows the EQ, a little after the last change
let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => JSON.stringify(props.model),
  () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 1200);
  },
);
</script>
