<template>
  <section class="flex min-w-0 flex-col gap-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <p class="m-0 max-w-prose text-sm text-muted-foreground">
        {{ $t("equalizer.house.bedtime.intro") }}
      </p>
      <div class="flex flex-wrap gap-2 max-sm:w-full">
        <Button
          v-if="setups.length"
          variant="secondary"
          class="min-h-11 max-sm:flex-1"
          :disabled="newer || startOpen"
          @click="startOpen = true"
        >
          <Sparkles class="size-4" />{{ $t("equalizer.house.bedtime.start") }}
        </Button>
        <Button
          class="min-h-11 max-sm:flex-1"
          :disabled="newer"
          @click="openEditor(null)"
        >
          <Plus class="size-4" />{{ $t("equalizer.house.bedtime.new") }}
        </Button>
      </div>
    </div>
    <p v-if="newer" class="m-0 text-sm text-amber-600 dark:text-amber-400">
      {{ $t("equalizer.house.bedtime.newer") }}
    </p>
    <BedtimeStart
      v-if="!newer && (startOpen || !setups.length)"
      :closable="setups.length > 0"
      @close="startOpen = false"
    />
    <ul
      v-if="setups.length"
      class="m-0 grid list-none gap-3 p-0 @[720px]:grid-cols-2 @[1100px]:grid-cols-3"
    >
      <BedtimeCard
        v-for="s in setups"
        :key="s.id"
        :setup="s"
        :busy="running === s.id"
        :disabled="!!running && running !== s.id"
        :sleep="s.rooms[0] ? sleepOf(s.rooms[0]) : null"
        :name-of="nameOf"
        @play="(i) => play(s, i)"
        @edit="openEditor(s)"
        @remove="removing = s"
        @home-assistant="forHa = s"
      />
    </ul>

    <BedtimeSuggestions v-if="setups.length" :setups="setups" />

    <div class="flex flex-col gap-2 rounded-md bg-muted/50 p-3 text-sm">
      <p class="m-0 flex gap-2">
        <Info class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        {{
          canCopy
            ? $t("equalizer.house.bedtime.per_user_admin")
            : $t("equalizer.house.bedtime.per_user")
        }}
      </p>
      <div
        v-if="canCopy && setups.length"
        class="flex flex-wrap items-center gap-2"
      >
        <NativeSelect
          :model-value="copyTo"
          class="h-11 min-w-48 flex-1"
          :aria-label="$t('equalizer.house.bedtime.copy_to')"
          @focus="loadUsers"
          @update:model-value="copyTo = String($event ?? '')"
        >
          <NativeSelectOption value="" disabled>
            {{ $t("equalizer.house.bedtime.copy_to") }}
          </NativeSelectOption>
          <NativeSelectOption
            v-for="u in users"
            :key="u.user_id"
            :value="u.user_id"
          >
            {{ u.display_name || u.username }}
          </NativeSelectOption>
        </NativeSelect>
        <Button
          variant="secondary"
          class="min-h-11"
          :disabled="!copyTo || copying"
          @click="copyAll"
        >
          <Spinner v-if="copying" class="size-4" />
          <Copy v-else class="size-4" />
          {{ $t("equalizer.house.bedtime.copy") }}
        </Button>
      </div>
    </div>

    <BedtimeEditor
      v-model:open="editorOpen"
      :setup="editing"
      :people="people"
      :name-of="nameOf"
      @save="save"
    />
    <BedtimeHomeAssistant
      :setup="forHa"
      :name-of="nameOf"
      @close="forHa = null"
    />

    <AlertDialog
      :open="!!removing"
      @update:open="(v) => !v && later(() => (removing = null))"
    >
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{
            $t("equalizer.house.bedtime.remove_title", [removing?.name ?? ""])
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t("equalizer.house.bedtime.remove_help") }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="remove">
            {{ $t("equalizer.house.bedtime.remove_yes") }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog
      :open="!!question"
      @update:open="(v) => !v && later(() => question?.answer(false))"
    >
      <AlertDialogContent class="eq-touch">
        <AlertDialogHeader>
          <AlertDialogTitle>{{ question?.title }}</AlertDialogTitle>
          <AlertDialogDescription>{{ question?.text }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="question?.answer(true)">
            {{ $t("equalizer.house.scenes.take_over_yes") }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
</template>

<script setup lang="ts">
// Bedtime: one big button per child or room starts tonight's story with the sleep timer; make,
// change, copy or remove the setups, and take one to Home Assistant. Claude AI, 2026-12-20.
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
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/plugins/api";
import { Scope, type User } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { Copy, Info, Plus, Sparkles } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { startSleepRunner } from "../sleep/run";
import { useSleepClock } from "../sleep/useSleepClock";
import BedtimeCard from "./BedtimeCard.vue";
import BedtimeEditor, { type RoomPerson } from "./BedtimeEditor.vue";
import BedtimeHomeAssistant from "./BedtimeHomeAssistant.vue";
import BedtimeStart from "./BedtimeStart.vue";
import BedtimeSuggestions from "./BedtimeSuggestions.vue";
import { copyToUser } from "./copy";
import { withPerson, type Bedtime } from "./data";
import { bedtimeStore } from "./store";
import { useBedtimeRun } from "./useBedtimeRun";

startSleepRunner();
const { sleepOf } = useSleepClock();
const setups = computed(() => bedtimeStore.state.value.setups);
const newer = computed(() => {
  void bedtimeStore.state.value;
  return bedtimeStore.newer();
});
const { running, question, play, nameOf } = useBedtimeRun();

const startOpen = ref(false);
const editorOpen = ref(false);
const editing = ref<Bedtime | null>(null);
function openEditor(setup: Bedtime | null) {
  editing.value = setup;
  editorOpen.value = true;
}
const people = computed(() => bedtimeStore.state.value.people);
async function save(setup: Bedtime, person: RoomPerson | null) {
  const ok = await bedtimeStore.update((s) => {
    const at = s.setups.findIndex((x) => x.id === setup.id);
    const list = [...s.setups];
    // what a newer app added to the saved setup stays
    if (at >= 0) list[at] = { ...list[at], ...setup };
    else list.push(setup);
    return { ...s, setups: list, people: withPerson(s.people, person) };
  });
  if (!ok) return;
  editorOpen.value = false;
  toast.success($t("equalizer.house.bedtime.saved", [setup.name]));
}

/** after the dialog's own button has had its click */
const later = (fn: () => void) => setTimeout(fn);
const removing = ref<Bedtime | null>(null);
const forHa = ref<Bedtime | null>(null);
async function remove() {
  const setup = removing.value;
  removing.value = null;
  if (!setup) return;
  const ok = await bedtimeStore.update((s) => ({
    ...s,
    setups: s.setups.filter((x) => x.id !== setup.id),
  }));
  if (ok) toast.success($t("equalizer.house.bedtime.removed", [setup.name]));
}

const canCopy = computed(() => authManager.hasScope(Scope.USERS_MANAGE));
const users = ref<User[]>([]);
const copyTo = ref("");
const copying = ref(false);
async function loadUsers() {
  if (users.value.length) return;
  try {
    users.value = (await api.getAllUsers()).filter(
      (u) => u.enabled && u.user_id !== store.currentUser?.user_id,
    );
  } catch (err) {
    toast.error((err as Error)?.message ?? String(err));
  }
}
void (canCopy.value && loadUsers());
async function copyAll() {
  const user = users.value.find((u) => u.user_id === copyTo.value);
  if (!user) return;
  copying.value = true;
  try {
    await copyToUser(
      user.user_id,
      setups.value,
      bedtimeStore.state.value.people,
    );
    toast.success(
      $t("equalizer.house.bedtime.copied", [
        user.display_name || user.username,
      ]),
    );
  } catch (err) {
    toast.error(
      $t("equalizer.house.bedtime.copy_failed", [
        (err as Error)?.message ?? String(err),
      ]),
    );
  } finally {
    copying.value = false;
  }
}
</script>
