<template>
  <template v-if="from && targets.length">
    <Button
      variant="overlay"
      :aria-label="$t('equalizer.house.move.button_label', [fromName])"
      @click="open = true"
    >
      <MoveRight />
      <span v-if="!store.mobileLayout">{{
        $t("equalizer.house.move.button")
      }}</span>
    </Button>
    <Sheet v-model:open="open">
      <SheetContent
        side="bottom"
        class="eq-touch mx-auto max-h-[80dvh] w-full max-w-[560px] overflow-y-auto rounded-t-xl"
      >
        <SheetHeader>
          <SheetTitle>{{ $t("equalizer.house.move.sheet_title") }}</SheetTitle>
          <SheetDescription>
            {{ $t("equalizer.house.move.sheet_help", [fromName]) }}
          </SheetDescription>
        </SheetHeader>
        <ul class="m-0 flex list-none flex-col gap-1 px-4 pb-6">
          <li v-for="p in targets" :key="p.player_id">
            <button
              type="button"
              class="flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-accent disabled:opacity-60"
              :disabled="!!moving"
              @click="moveTo(p)"
            >
              <Spinner v-if="moving === p.player_id" class="size-5 shrink-0" />
              <Speaker v-else class="size-5 shrink-0 text-muted-foreground" />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{{
                  getPlayerDisplayName(p)
                }}</span>
                <span
                  class="block truncate text-xs"
                  :class="
                    listeners[p.player_id]
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-muted-foreground'
                  "
                  >{{ status(p) }}</span
                >
              </span>
            </button>
          </li>
        </ul>
      </SheetContent>
    </Sheet>
    <MoveConfirm :question="question" />
  </template>
</template>

<script setup lang="ts">
// The full-screen player's "Move the music": the rooms what plays here can move to, and who
// listens in them. For everyone who may control players. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { getPlayerDisplayName } from "@/helpers/players";
import { api } from "@/plugins/api";
import { PlaybackState, Scope, type Player } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { MoveRight, Speaker } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { playingUser, someoneElse, userName } from "../owner";
import MoveConfirm from "./MoveConfirm.vue";
import { movable, moveTargets } from "./sources";
import { useMove } from "./useMove";

const open = ref(false);
const { question, moving, move } = useMove();

const from = computed(() =>
  authManager.hasScope(Scope.PLAYERS_CONTROL)
    ? movable(store.activePlayer, api.players)
    : null,
);
const fromName = computed(() =>
  from.value ? getPlayerDisplayName(from.value.player) : "",
);
const targets = computed(() =>
  from.value ? moveTargets(from.value, api.players) : [],
);

/** who else listens in each room, by name; filled in when the sheet opens */
const listeners = ref<Record<string, string>>({});
watch(open, async (isOpen) => {
  if (!isOpen) return;
  const found: Record<string, string> = {};
  await Promise.all(
    targets.value.map(async (p) => {
      if (!someoneElse(p.player_id)) return;
      const id = playingUser(p.player_id);
      found[p.player_id] =
        (id && (await userName(id))) || $t("equalizer.house.move.someone");
    }),
  );
  listeners.value = found;
});

function status(p: Player) {
  const who = listeners.value[p.player_id];
  if (who) return $t("equalizer.house.move.listens", [who]);
  if (p.playback_state === PlaybackState.PLAYING)
    return $t("equalizer.house.move.plays");
  return $t("equalizer.house.move.free");
}

async function moveTo(p: Player) {
  if (!from.value) return;
  if (await move(from.value, p)) open.value = false;
}
</script>
