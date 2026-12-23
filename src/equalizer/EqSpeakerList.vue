<template>
  <section class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="m-0 text-lg font-bold">
        {{ $t("equalizer.speakers_title") }}
      </h2>
      <span class="text-sm text-muted-foreground">
        {{
          $t("equalizer.speakers_selected", [selected.size, candidates.length])
        }}
      </span>
      <div class="ml-auto flex gap-2">
        <Button
          variant="ghost"
          size="sm"
          :disabled="!!model.room"
          @click="selectAll(selected.size < candidates.length)"
        >
          {{
            selected.size < candidates.length
              ? $t("equalizer.select_all")
              : $t("equalizer.select_none")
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
      {{ $t("equalizer.speakers_help") }}
    </p>

    <ul
      class="m-0 flex list-none flex-col divide-y divide-border rounded-lg border p-0"
    >
      <li
        v-for="player in candidates"
        :key="player.player_id"
        class="flex flex-wrap items-center gap-3 px-3 py-2.5"
      >
        <Checkbox
          :model-value="selected.has(player.player_id)"
          :disabled="!allowed(player.player_id)"
          :aria-label="player.name"
          class="size-5"
          @update:model-value="toggle(player.player_id, $event === true)"
        />
        <div class="min-w-0 flex-1">
          <RouterLink
            :to="roomPage(player.player_id)"
            class="block truncate text-sm font-semibold text-foreground no-underline hover:underline"
            >{{ player.name }}</RouterLink
          >
          <p class="m-0 truncate text-xs text-muted-foreground">
            {{
              [player.device_info?.model, providerName(player)]
                .filter(Boolean)
                .join(" · ")
            }}
            <span v-if="!player.available">
              · {{ $t("equalizer.offline") }}</span
            >
          </p>
          <p
            v-if="groupNote(player)"
            class="m-0 mt-0.5 flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400"
          >
            <TriangleAlert class="size-3.5 shrink-0" />
            {{ $t(`equalizer.group.${groupNote(player)}`) }}
          </p>
        </div>
        <span
          v-if="states[player.player_id]"
          class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
          :class="STATUS_CLASS[states[player.player_id].status]"
        >
          {{ $t(`equalizer.status.${states[player.player_id].status}`) }}
        </span>
        <Button
          v-if="playerEq(player.player_id)"
          variant="ghost"
          size="sm"
          :title="$t('equalizer.load_from_speaker_help')"
          @click="emit('load', playerEq(player.player_id)!, player.name)"
        >
          <Download class="size-4" />
          {{ $t("equalizer.load_from_speaker") }}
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
        {{ $t("equalizer.apply", [selected.size]) }}
      </Button>
      <span v-if="!canWrite" class="text-xs text-muted-foreground">
        {{ $t("equalizer.no_permission") }}
      </span>
      <span v-else-if="engineFir" class="text-xs text-muted-foreground">
        {{ $t("equalizer.engine_fir") }}
      </span>
      <span v-else class="text-xs text-muted-foreground">
        {{ $t("equalizer.engine_native") }}
      </span>
    </div>

    <AlertDialog v-model:open="confirmReplace">
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.replace_title")
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t("equalizer.replace_text", [replacing.join(", ")]) }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="apply">
            {{ $t("equalizer.replace_confirm") }}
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
import { Download, RefreshCw, Speaker, TriangleAlert } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { applyEq, speakerStates, type SpeakerState } from "./applyEq";
import { needsFir } from "./fir";
import { fromParametricEq, type EqStatus } from "./maDsp";
import type { EqModel } from "./model";
import { activeEq } from "./rooms/activeVersion";
import { measuredHere } from "./rooms/applyRoom";
import { useRooms } from "./rooms/useRooms";
import { eqCandidates, groupNote, roomPage } from "./speakers";

const props = defineProps<{
  model: EqModel;
  label: string;
  /** no EQ saved yet: start from the richest EQ a speaker already has */
  startFromSpeaker?: boolean;
}>();
const emit = defineEmits<{
  load: [model: EqModel, speaker: string];
  /** the EQ to begin with, when nothing is saved yet */
  start: [model: EqModel, speaker: string];
  /** the EQ now plays on a speaker */
  applied: [];
}>();
/** chosen speakers; null = all */
const chosen = defineModel<string[] | null>("speakers", { required: true });

const STATUS_CLASS: Record<EqStatus, string> = {
  ok: "bg-primary/15 text-primary",
  differs: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  missing: "bg-muted text-muted-foreground",
  dsp_off: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
};

const candidates = computed(() => eqCandidates(Object.values(api.players)));
/** An EQ made from a measurement goes to the room it was measured in and no other. */
const allowed = (id: string) => !props.model.room || props.model.room === id;
const allowedIds = computed(() =>
  candidates.value.map((p) => p.player_id).filter(allowed),
);
const selected = computed(
  () =>
    new Set(
      chosen.value === null || props.model.room
        ? allowedIds.value
        : chosen.value.filter((id) => allowedIds.value.includes(id)),
    ),
);
const canWrite = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);
const engineFir = computed(() => needsFir(props.model));

const states = ref<Record<string, SpeakerState>>({});
const { room } = useRooms();
const measured = ref(new Set<string>());
const loading = ref(false);
const applying = ref(false);

function toggle(id: string, on: boolean) {
  if (props.model.room) return;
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
  if (!peq?.bands.length) return null;
  const model = fromParametricEq(peq);
  // one that came from a measurement keeps belonging to its room
  return measured.value.has(id) ? { ...model, room: id } : model;
}

async function refresh() {
  loading.value = true;
  try {
    const [next, irs] = await Promise.all([
      speakerStates(
        props.model,
        candidates.value.map((p) => p.player_id),
      ),
      api.getDSPIRs(true),
    ]);
    measured.value = new Set(
      Object.entries(next)
        .filter(([id, s]) =>
          measuredHere(activeEq(s.config, room(id), irs), room(id)),
        )
        .map(([id]) => id),
    );
    states.value = next;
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
    const results = await applyEq(
      props.model,
      props.label,
      [...selected.value].filter(allowed),
    );
    const failed = results.filter((r) => !r.ok);
    for (const r of failed) {
      toast.error(
        $t("equalizer.apply_failed", [
          api.players[r.playerId]?.name ?? r.playerId,
          r.error ?? "",
        ]),
      );
    }
    const done = results.length - failed.length;
    if (done) {
      toast.success($t("equalizer.applied", [done]));
      emit("applied");
    }
  } catch (err) {
    toast.error(
      $t("equalizer.apply_error", [(err as Error)?.message ?? String(err)]),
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
  if (best) emit("start", best.model, best.name);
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
