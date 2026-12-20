<template>
  <section class="flex flex-col gap-4 rounded-lg border bg-card p-4">
    <div class="flex flex-col gap-1">
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <AlarmClock class="size-5 text-primary" />
        {{ $t("equalizer.house.wake.title") }}
      </h2>
      <p class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.house.wake.help") }}
      </p>
    </div>
    <p class="m-0 flex gap-2 rounded-md bg-muted/50 p-3 text-sm">
      <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      {{ $t("equalizer.house.wake.runs_in_ha") }}
    </p>
    <p
      v-if="wakeState.newer"
      class="m-0 text-sm text-amber-600 dark:text-amber-400"
    >
      {{ $t("equalizer.house.wake.newer") }}
    </p>

    <WakeEditor
      v-if="editing && isNew"
      :key="editing.id"
      :alarm="editing"
      :speakers="speakers"
      :saving="busy"
      @save="save"
      @cancel="editing = null"
    />
    <p
      v-if="!alarms.length && !editing"
      class="m-0 text-sm text-muted-foreground"
    >
      {{ $t("equalizer.house.wake.none") }}
    </p>
    <ul
      v-if="alarms.length"
      class="m-0 grid list-none gap-3 p-0 @3xl:grid-cols-2"
      :aria-label="$t('equalizer.house.wake.title')"
    >
      <template v-for="a in alarms" :key="a.id">
        <li v-if="editing && !isNew && editing.id === a.id" class="min-w-0">
          <WakeEditor
            :alarm="editing"
            :speakers="speakers"
            :saving="busy"
            @save="save"
            @cancel="editing = null"
          />
        </li>
        <WakeCard
          v-else
          :alarm="a"
          :busy="busy"
          @edit="edit(a)"
          @remove="removing = a"
        />
      </template>
    </ul>
    <Button
      v-if="!editing"
      class="min-h-11 self-start"
      :disabled="!speakers.length || wakeState.newer"
      @click="add"
    >
      <Plus class="size-4" />{{ $t("equalizer.house.wake.add") }}
    </Button>
    <WakeGuide />

    <AlertDialog
      :open="!!removing"
      @update:open="(v) => !v && later(() => (removing = null))"
    >
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.house.wake.remove_title", [removingName])
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t("equalizer.house.wake.remove_help") }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="remove">
            {{ $t("equalizer.house.wake.remove_yes") }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
</template>

<script setup lang="ts">
// Waking up with music. Home Assistant runs it (homeassistant/wake-up-music.yaml); this page
// remembers the settings per user and makes the automation to paste there.
// Claude AI, 2026-12-20.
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
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { AlarmClock, Info, Plus } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { canLimit } from "../../evening/control";
import { eqCandidates } from "../../speakers";
import { updateWake, wakeState } from "./store";
import { newDraft, type Alarm, type AlarmDraft } from "./wake";
import WakeCard from "./WakeCard.vue";
import WakeEditor from "./WakeEditor.vue";
import WakeGuide from "./WakeGuide.vue";

// a wake-up turns the volume up, so only speakers whose volume Music Assistant controls
const speakers = computed(() =>
  eqCandidates(Object.values(api.players)).filter((p) => canLimit(p)),
);
const alarms = computed(() => wakeState.value.alarms);
const editing = ref<AlarmDraft | null>(null);
const isNew = computed(
  () =>
    !!editing.value && !alarms.value.some((a) => a.id === editing.value?.id),
);
const busy = ref(false);

function add() {
  const here = store.activePlayer?.player_id;
  editing.value = newDraft(
    speakers.value.some((p) => p.player_id === here) ? here : "",
  );
}
const edit = (a: Alarm) =>
  (editing.value = { ...a, days: [...a.days], media: { ...a.media } });

async function save(alarm: Alarm) {
  busy.value = true;
  const ok = await updateWake((list) =>
    list.some((a) => a.id === alarm.id)
      ? list.map((a) => (a.id === alarm.id ? alarm : a))
      : [...list, alarm],
  );
  busy.value = false;
  if (!ok) return;
  editing.value = null;
  toast.success($t("equalizer.house.wake.saved"));
}

/** after the dialog's own button has had its click */
const later = (fn: () => void) => setTimeout(fn);
/** the wake-up waiting for a yes before it is deleted */
const removing = ref<Alarm | null>(null);
const removingName = computed(() => {
  const a = removing.value;
  if (!a) return "";
  return (
    a.name ||
    $t("equalizer.house.wake.default_name", [
      api.players[a.playerId]?.name ?? a.playerId,
    ])
  );
});
async function remove() {
  const alarm = removing.value;
  removing.value = null;
  if (!alarm) return;
  busy.value = true;
  const ok = await updateWake((list) => list.filter((a) => a.id !== alarm.id));
  busy.value = false;
  if (ok) toast.success($t("equalizer.house.wake.removed"));
}
</script>
