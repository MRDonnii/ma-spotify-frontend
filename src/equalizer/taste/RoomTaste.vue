<template>
  <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
    <div>
      <h2 class="m-0 flex items-center gap-2 text-lg font-bold">
        <Heart class="size-5 shrink-0 text-primary" />
        {{ $t("equalizer.taste.title") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{
          saved
            ? $t("equalizer.taste.you_like", [sayTaste(saved.taste, say)])
            : $t("equalizer.taste.none_yet")
        }}
      </p>
    </div>

    <label
      v-if="saved || here"
      class="flex min-h-11 items-center gap-3 text-sm"
    >
      <span class="min-w-0 flex-1">
        <span class="block font-medium">{{
          $t("equalizer.taste.use_here", [page.name.value])
        }}</span>
        <span class="block text-xs text-muted-foreground">{{
          $t("equalizer.taste.use_help")
        }}</span>
      </span>
      <Spinner v-if="page.busy.value" class="size-4" />
      <Switch
        :model-value="!!here"
        :disabled="blocked"
        @update:model-value="(on) => (on ? put(saved?.taste) : remove())"
      />
    </label>
    <div v-if="here && older" class="flex flex-wrap items-center gap-2 text-sm">
      <p class="m-0 min-w-0 flex-1 text-muted-foreground">
        {{ $t("equalizer.taste.older", [sayTaste(here, say)]) }}
      </p>
      <Button
        v-if="saved"
        variant="secondary"
        size="sm"
        :disabled="blocked"
        @click="put(saved.taste)"
      >
        {{ $t("equalizer.taste.update") }}
      </Button>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button
        :variant="saved ? 'secondary' : 'default'"
        :disabled="blocked || !!note"
        @click="testing = true"
      >
        <Headphones class="size-4" />
        {{ saved ? $t("equalizer.taste.again") : $t("equalizer.taste.find") }}
      </Button>
      <Button
        v-if="saved"
        variant="ghost"
        :disabled="disabled"
        @click="forgetting = true"
      >
        <Trash2 class="size-4" />
        {{ $t("equalizer.taste.forget") }}
      </Button>
    </div>

    <TasteDialog
      v-model:open="testing"
      :player-id="playerId"
      :room-name="page.name.value"
      :limit="limit"
      :worn="worn"
      @use="(taste) => (wanted = taste)"
      @closed="closed"
    />
    <AlertDialog v-model:open="forgetting">
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.taste.forget_title")
          }}</AlertDialogTitle>
          <AlertDialogDescription>{{
            $t("equalizer.taste.forget_text")
          }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="forgetIt">{{
            $t("equalizer.taste.forget")
          }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
</template>

<script setup lang="ts">
// "My taste" in a room: found here, and put on or taken off what its speaker plays.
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
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Headphones, Heart, Trash2 } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { lowerLimit } from "../measure/autofit";
import { correctedDb } from "../measure/micProfile";
import type { EqTaste } from "../model";
import { versionModel } from "../rooms/activeVersion";
import { measuredHere } from "../rooms/applyRoom";
import type { RoomPageState } from "../rooms/useRoomPage";
import { groupNote } from "../speakers";
import { sameTaste } from "./curve";
import { withoutTaste, withTaste } from "./layer";
import { eqUnder, sayTaste } from "./onRoom";
import TasteDialog from "./TasteDialog.vue";
import { useTaste } from "./useTaste";
import type { Worn } from "./variants";

const props = defineProps<{
  playerId: string;
  page: RoomPageState;
  disabled: boolean;
}>();

const say = (key: string, args: string[] = []) => $t(key, args);
const { saved, forget } = useTaste();
const testing = ref(false);
const forgetting = ref(false);
const blocked = computed(() => props.disabled || !props.page.dsp.value);
const note = computed(() => {
  const player = api.players[props.playerId];
  return player ? groupNote(player) : null;
});
/** the taste on the version that plays */
const here = computed(() => props.page.activeVersion.value?.taste);
/** The test starts from the sound without it, or the new taste would come on top of the old. */
const worn = computed<Worn | undefined>(() => {
  const v = props.page.activeVersion.value;
  if (!v?.taste || !props.page.dsp.value?.config.enabled) return undefined;
  const model = versionModel(v);
  return {
    taste: model.taste ?? v.taste,
    room: withoutTaste(model).preamp - model.preamp,
  };
});
const older = computed(() => !sameTaste(here.value, saved.value?.taste));
const limit = computed(() => {
  const own = props.page.activeVersion.value?.limit;
  if (own) return own;
  const last = props.page.entries.value.find(
    (e) => e.measurement && !e.archived,
  )?.measurement;
  return last
    ? Math.round(
        lowerLimit(correctedDb(last, props.page.rooms.state.value.mics)),
      )
    : undefined;
});

/** On the version that plays; without one it becomes a version of its own. */
async function put(taste?: EqTaste) {
  const { page } = props;
  if (!taste || !page.dsp.value || !page.active.value) return;
  if (page.activeVersion.value) {
    if (await page.setTaste({ ...taste, limit: limit.value }))
      toast.success($t("equalizer.taste.used", [page.name.value]));
    return;
  }
  const under = eqUnder(
    page.dsp.value,
    measuredHere(page.active.value, page.room.value) && props.playerId,
  );
  if (under) await page.use(withTaste(under, taste, limit.value));
  else toast.error($t("equalizer.taste.cannot_use"));
}
async function remove() {
  if (await props.page.setTaste(undefined))
    toast.success($t("equalizer.taste.removed", [props.page.name.value]));
}

/** chosen in the dialog, and put on once the test has let go of the speaker */
const wanted = ref<EqTaste | null>(null);
async function closed() {
  const taste = wanted.value;
  wanted.value = null;
  await props.page.read().catch(() => undefined);
  if (taste) await put(taste);
}
async function forgetIt() {
  if (await forget()) toast.success($t("equalizer.taste.forgotten"));
  else toast.error($t("equalizer.taste.save_failed"));
}
</script>
