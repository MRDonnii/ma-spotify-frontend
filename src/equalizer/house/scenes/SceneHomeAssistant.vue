<template>
  <Dialog :open="!!scene" @update:open="(v) => !v && emit('close')">
    <DialogContent
      v-if="scene"
      class="eq-touch flex max-h-[92dvh] flex-col gap-4 overflow-y-auto sm:max-w-[720px]"
    >
      <DialogHeader>
        <DialogTitle>{{
          $t("equalizer.house.scenes.ha_title", [scene.name])
        }}</DialogTitle>
        <DialogDescription>
          {{ $t("equalizer.house.scenes.ha_intro") }}
        </DialogDescription>
      </DialogHeader>

      <section v-if="used.length" class="flex flex-col gap-2">
        <h4 class="m-0 text-sm font-semibold">
          {{ $t("equalizer.house.scenes.ha_sounds") }}
        </h4>
        <p class="m-0 text-xs text-muted-foreground">
          {{
            canChangeSound
              ? $t("equalizer.house.scenes.ha_sounds_help")
              : $t("equalizer.house.scenes.ha_sounds_not_allowed")
          }}
        </p>
        <ul class="m-0 flex list-none flex-col gap-1 p-0 text-sm">
          <li v-for="u in used" :key="u.key" class="flex items-center gap-2">
            <CircleCheck v-if="u.ready" class="size-4 shrink-0 text-primary" />
            <Circle v-else class="size-4 shrink-0 text-muted-foreground" />
            {{ u.text }}
          </li>
        </ul>
        <Button
          v-if="canChangeSound"
          variant="secondary"
          class="min-h-11 self-start max-sm:w-full"
          :disabled="busy"
          @click="makeSounds"
        >
          <Spinner v-if="busy" class="size-4" />
          {{
            allReady
              ? $t("equalizer.house.scenes.ha_sounds_refresh")
              : $t("equalizer.house.scenes.ha_sounds_make")
          }}
        </Button>
      </section>

      <section class="flex flex-col gap-2">
        <h4 class="m-0 text-sm font-semibold">
          {{ $t("equalizer.house.scenes.ha_setup") }}
        </h4>
        <p class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.house.scenes.ha_setup_help") }}
        </p>
        <div class="flex flex-wrap gap-2">
          <Button variant="secondary" class="min-h-11" @click="copy(command)">
            <Copy class="size-4" />{{ $t("equalizer.house.scenes.ha_command") }}
          </Button>
          <Button
            variant="secondary"
            class="min-h-11"
            @click="copy(SECRET_LINE)"
          >
            <Copy class="size-4" />{{ $t("equalizer.house.scenes.ha_secret") }}
          </Button>
        </div>
      </section>

      <section class="flex min-w-0 flex-col gap-2">
        <h4 class="m-0 text-sm font-semibold">
          {{ $t("equalizer.house.scenes.ha_script") }}
        </h4>
        <ol class="m-0 flex flex-col gap-1 pl-5 text-sm">
          <li v-for="n in STEPS" :key="n" class="[overflow-wrap:anywhere]">
            {{ $t(`equalizer.house.scenes.ha_do_${n}`, [scene.name]) }}
          </li>
        </ol>
        <p
          v-if="missingSounds"
          class="m-0 flex gap-1.5 text-xs text-amber-600 dark:text-amber-400"
        >
          <TriangleAlert class="mt-0.5 size-4 shrink-0" />
          {{ $t("equalizer.house.scenes.ha_missing_sounds") }}
        </p>
        <pre
          class="m-0 max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs leading-relaxed"
        ><code>{{ script }}</code></pre>
        <Button class="min-h-11 self-start max-sm:w-full" @click="copy(script)">
          <Copy class="size-4" />{{
            $t("equalizer.house.scenes.ha_copy_script")
          }}
        </Button>
      </section>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
// A scene in Home Assistant: the sounds it needs as presets, the command that reaches Music
// Assistant, and the script to paste. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { copyToClipboard } from "@/helpers/utils";
import { api } from "@/plugins/api";
import { EventType, Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { Circle, CircleCheck, Copy, TriangleAlert } from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { useRooms } from "../../rooms/useRooms";
import { presetKey, type Scene } from "./data";
import {
  restCommand,
  sceneScriptYaml,
  scriptPlan,
  SECRET_LINE,
} from "./homeassistant";
import { makeScenePresets, versionName, versionsUsed } from "./presets";
import { scenesState } from "./store";

const props = defineProps<{
  scene: Scene | null;
  nameOf: (playerId: string) => string;
}>();
const emit = defineEmits<{ close: [] }>();
const STEPS = 4;

const { state: rooms } = useRooms();
const canChangeSound = computed(() =>
  authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
);

/** the preset ids that are still on the server */
const onServer = ref<Set<string>>(new Set());
async function look() {
  try {
    onServer.value = new Set(
      (await api.getDSPPresets(true)).flatMap((p) =>
        p.preset_id ? [p.preset_id] : [],
      ),
    );
  } catch {
    onServer.value = new Set();
  }
}
watch(
  () => props.scene?.id,
  (id) => id && void look(),
  { immediate: true },
);
const stop = api.subscribe(EventType.DSP_PRESETS_UPDATED, () => void look());
onBeforeUnmount(stop);

/** the presets the script can use: kept by this app and still on the server */
const presets = computed(() =>
  Object.fromEntries(
    Object.entries(scenesState.value.presets).filter(([, id]) =>
      onServer.value.has(id),
    ),
  ),
);
const used = computed(() =>
  props.scene
    ? versionsUsed(props.scene, rooms.value.rooms).map(
        ({ playerId, version }) => {
          const key = presetKey(playerId, version.id);
          return {
            key,
            ready: !!presets.value[key],
            text: `${props.nameOf(playerId)}: ${versionName(version)}`,
          };
        },
      )
    : [],
);
const allReady = computed(() => used.value.every((u) => u.ready));
const missingSounds = computed(() => used.value.some((u) => !u.ready));

const busy = ref(false);
async function makeSounds() {
  if (!props.scene) return;
  busy.value = true;
  try {
    await makeScenePresets(
      props.scene,
      rooms.value.rooms,
      scenesState.value.presets,
    );
    await look();
    toast.success($t("equalizer.house.scenes.ha_sounds_made"));
  } catch (err) {
    toast.error((err as Error)?.message ?? String(err));
  } finally {
    busy.value = false;
  }
}

const serverUrl = computed(() => {
  const info = api.serverInfo.value;
  return info?.internal_url || info?.base_url || "http://MUSIC_ASSISTANT:8095";
});
const command = computed(() => restCommand(serverUrl.value));
const script = computed(() => {
  const scene = props.scene;
  if (!scene) return "";
  return sceneScriptYaml({
    scene,
    plan: scriptPlan(
      scene,
      (leader, member) =>
        !!api.players[leader]?.can_group_with?.includes(member),
    ),
    presets: presets.value,
    nameOf: props.nameOf,
    alias: $t("equalizer.house.scenes.ha_alias", [scene.name]),
  });
});

async function copy(text: string) {
  if (await copyToClipboard(text))
    toast.success($t("equalizer.house.scenes.copied"));
  else toast.error($t("equalizer.house.scenes.copy_failed"));
}
</script>
