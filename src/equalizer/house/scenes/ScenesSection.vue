<template>
  <section class="flex min-w-0 flex-col gap-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <p class="m-0 max-w-prose text-sm text-muted-foreground">
        {{ $t("equalizer.house.scenes.intro") }}
      </p>
      <Button class="min-h-11 max-sm:w-full" @click="openEditor(null)">
        <Plus class="size-4" />{{ $t("equalizer.house.scenes.new") }}
      </Button>
    </div>
    <p
      v-if="!scenes.length"
      class="m-0 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground"
    >
      {{ $t("equalizer.house.scenes.empty") }}
    </p>
    <ul
      v-else
      class="m-0 grid list-none gap-3 p-0 @[720px]:grid-cols-2 @[1100px]:grid-cols-3"
    >
      <SceneCard
        v-for="s in scenes"
        :key="s.id"
        :scene="s"
        :run="runs[s.id]"
        :busy="running === s.id"
        :disabled="!!running && running !== s.id"
        :name-of="nameOf"
        @play="play(s)"
        @edit="openEditor(s)"
        @remove="removing = s"
        @home-assistant="forHa = s"
      />
    </ul>

    <SceneEditor
      v-model:open="editorOpen"
      :scene="editing"
      :name-of="nameOf"
      @save="save"
    />
    <SceneHomeAssistant
      :scene="forHa"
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
            $t("equalizer.house.scenes.remove_title", [removing?.name ?? ""])
          }}</AlertDialogTitle>
          <AlertDialogDescription>
            {{ $t("equalizer.house.scenes.remove_help") }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t("cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="remove">
            {{ $t("equalizer.house.scenes.remove_yes") }}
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
          <AlertDialogCancel>
            {{ $t("cancel") }}
          </AlertDialogCancel>
          <AlertDialogAction @click="question?.answer(true)">
            {{ $t("equalizer.house.scenes.take_over_yes") }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>
</template>

<script setup lang="ts">
// The scenes: start one with a tap, make, change or remove them, and take one to Home
// Assistant. Claude AI, 2026-12-20.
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
import { $t } from "@/plugins/i18n";
import { Plus } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import type { Scene } from "./data";
import SceneCard from "./SceneCard.vue";
import SceneEditor from "./SceneEditor.vue";
import SceneHomeAssistant from "./SceneHomeAssistant.vue";
import { scenesState, updateScenes } from "./store";
import { useSceneRun } from "./useSceneRun";

const scenes = computed(() => scenesState.value.scenes);
const { runs, running, question, play, forget, nameOf } = useSceneRun();

const editorOpen = ref(false);
const editing = ref<Scene | null>(null);
function openEditor(scene: Scene | null) {
  editing.value = scene;
  editorOpen.value = true;
}
async function save(scene: Scene) {
  const ok = await updateScenes((s) => {
    const at = s.scenes.findIndex((x) => x.id === scene.id);
    const list = [...s.scenes];
    // what a newer app added to the saved scene stays
    if (at >= 0) list[at] = { ...list[at], ...scene };
    else list.push(scene);
    return { ...s, scenes: list };
  });
  if (!ok) return;
  editorOpen.value = false;
  forget(scene.id);
  toast.success($t("equalizer.house.scenes.saved", [scene.name]));
}

/** after the dialog's own button has had its click */
const later = (fn: () => void) => setTimeout(fn);
const removing = ref<Scene | null>(null);
const forHa = ref<Scene | null>(null);
async function remove() {
  const scene = removing.value;
  removing.value = null;
  if (!scene) return;
  const ok = await updateScenes((s) => ({
    ...s,
    scenes: s.scenes.filter((x) => x.id !== scene.id),
  }));
  if (ok) {
    forget(scene.id);
    toast.success($t("equalizer.house.scenes.removed", [scene.name]));
  }
}
</script>
