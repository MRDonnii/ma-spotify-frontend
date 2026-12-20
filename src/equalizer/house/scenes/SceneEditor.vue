<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="eq-touch flex max-h-[92dvh] flex-col gap-4 overflow-y-auto sm:max-w-[640px]"
    >
      <DialogHeader>
        <DialogTitle>{{
          isNew
            ? $t("equalizer.house.scenes.new_title")
            : $t("equalizer.house.scenes.edit_title")
        }}</DialogTitle>
        <DialogDescription>
          {{ $t("equalizer.house.scenes.editor_help") }}
        </DialogDescription>
      </DialogHeader>

      <label class="flex flex-col gap-1 text-sm font-medium">
        {{ $t("equalizer.house.scenes.name") }}
        <Input
          v-model="draft.name"
          class="h-11"
          :maxlength="MAX_NAME"
          :placeholder="$t('equalizer.house.scenes.name_example')"
        />
      </label>

      <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend class="mb-1 text-sm font-medium">
          {{ $t("equalizer.house.scenes.rooms") }}
        </legend>
        <ul class="m-0 flex list-none flex-col gap-2 p-0">
          <SceneRoomRow
            v-for="(r, i) in draft.rooms"
            :key="r.playerId"
            :room="r"
            :name="nameOf(r.playerId)"
            :first="i === 0"
            :leads="draft.together && i === 0 && draft.rooms.length > 1"
            :can-change-sound="canChangeSound"
            @update="(next) => (draft.rooms[i] = next)"
            @remove="draft.rooms.splice(i, 1)"
            @up="up(i)"
          />
        </ul>
        <p class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.house.scenes.volume_rule") }}
        </p>
        <div v-if="free.length" class="flex flex-wrap gap-2">
          <Button
            v-for="p in free"
            :key="p.player_id"
            variant="secondary"
            class="min-h-11"
            @click="add(p.player_id)"
          >
            <Plus class="size-4" />{{ p.name }}
          </Button>
        </div>
      </fieldset>

      <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend class="mb-1 text-sm font-medium">
          {{ $t("equalizer.house.scenes.source") }}
        </legend>
        <SourcePicker
          :source="draft.source"
          @update="(s) => (draft.source = s)"
        />
      </fieldset>

      <div class="flex flex-col gap-3">
        <label
          v-for="o in options"
          :key="o.key"
          class="flex items-start justify-between gap-3 text-sm"
        >
          <span>
            <span class="block font-medium">{{
              $t(`equalizer.house.scenes.${o.key}`)
            }}</span>
            <span class="block text-xs text-muted-foreground">{{
              $t(`equalizer.house.scenes.${o.key}_help`)
            }}</span>
          </span>
          <Switch
            :model-value="draft[o.key]"
            :disabled="o.disabled"
            @update:model-value="(v) => (draft[o.key] = v)"
          />
        </label>
      </div>

      <DialogFooter class="gap-2">
        <Button
          variant="secondary"
          class="min-h-11"
          @click="emit('update:open', false)"
        >
          {{ $t("cancel") }}
        </Button>
        <Button class="min-h-11" :disabled="!valid" @click="save">
          {{ $t("equalizer.house.scenes.save") }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
// Making or changing a scene. Nothing plays or changes on a speaker here; that happens when the
// scene is started. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { Plus } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { emptyScene, MAX_NAME, type Scene } from "./data";
import { sceneCandidates } from "./run";
import SceneRoomRow from "./SceneRoomRow.vue";
import SourcePicker from "./SourcePicker.vue";

const props = defineProps<{
  open: boolean;
  /** null makes a new one */
  scene: Scene | null;
  nameOf: (playerId: string) => string;
}>();
const emit = defineEmits<{
  "update:open": [open: boolean];
  save: [scene: Scene];
}>();

const canChangeSound = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);
const draft = ref<Scene>(emptyScene());
const isNew = computed(() => !props.scene);
watch(
  () => props.open,
  (open) => {
    if (open)
      draft.value = props.scene
        ? (JSON.parse(JSON.stringify(props.scene)) as Scene)
        : emptyScene();
  },
  { immediate: true },
);

const free = computed(() => {
  const taken = new Set(draft.value.rooms.map((r) => r.playerId));
  return sceneCandidates(api.players).filter((p) => !taken.has(p.player_id));
});
const add = (playerId: string) =>
  draft.value.rooms.push({ playerId, volume: null, version: null });
function up(i: number) {
  const rooms = draft.value.rooms;
  [rooms[i - 1], rooms[i]] = [rooms[i], rooms[i - 1]];
}

type Option = "together" | "shuffle" | "stopOthers";
const options = computed<{ key: Option; disabled: boolean }[]>(() => [
  { key: "together", disabled: draft.value.rooms.length < 2 },
  { key: "shuffle", disabled: !draft.value.source },
  { key: "stopOthers", disabled: false },
]);

const valid = computed(
  () => !!draft.value.name.trim() && draft.value.rooms.length > 0,
);
function save() {
  if (!valid.value) return;
  emit("save", { ...draft.value, name: draft.value.name.trim() });
}
</script>
