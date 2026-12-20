<template>
  <div
    v-if="target && sources.length"
    class="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3"
  >
    <template v-if="sources.length === 1">
      <Button
        class="min-h-11 w-full justify-start whitespace-normal text-left sm:w-auto"
        :disabled="!!moving"
        @click="move(sources[0], target)"
      >
        <Spinner v-if="moving" class="size-4 shrink-0" />
        <MoveRight v-else class="size-4 shrink-0" />
        {{ $t("equalizer.house.move.here_from", [name(sources[0].player)]) }}
      </Button>
      <p class="m-0 truncate text-xs text-muted-foreground">
        {{ playing(sources[0]) }}
      </p>
    </template>
    <template v-else>
      <h2 class="m-0 flex items-center gap-2 text-sm font-semibold">
        <MoveRight class="size-4 text-primary" />
        {{ $t("equalizer.house.move.here") }}
      </h2>
      <ul class="m-0 flex list-none flex-col gap-1 p-0">
        <li v-for="s in sources" :key="s.queue.queue_id">
          <button
            type="button"
            class="flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent disabled:opacity-60"
            :disabled="!!moving"
            @click="move(s, target)"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium">{{
                $t("equalizer.house.move.from", [name(s.player)])
              }}</span>
              <span class="block truncate text-xs text-muted-foreground">{{
                playing(s)
              }}</span>
            </span>
            <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
      </ul>
    </template>
    <MoveConfirm :question="question" />
  </div>
</template>

<script setup lang="ts">
// On a room's page: take the music that plays elsewhere to this room with one tap.
// Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { getPlayerDisplayName } from "@/helpers/players";
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { ChevronRight, MoveRight } from "@lucide/vue";
import { computed } from "vue";
import MoveConfirm from "./MoveConfirm.vue";
import { moveSources, type MoveSource } from "./sources";
import { useMove } from "./useMove";

const props = defineProps<{ playerId: string }>();
const { question, moving, move } = useMove();

const target = computed(() =>
  authManager.hasScope(Scope.PLAYERS_CONTROL)
    ? api.players[props.playerId]
    : undefined,
);
const sources = computed(() =>
  target.value ? moveSources(target.value, api.players) : [],
);
const name = getPlayerDisplayName;
const playing = (s: MoveSource) => s.queue.current_item?.name ?? "";
</script>
