<template>
  <Dialog :open="!!setup" @update:open="(v) => !v && emit('close')">
    <DialogContent
      v-if="setup"
      class="eq-touch flex max-h-[92dvh] flex-col gap-4 overflow-y-auto sm:max-w-[720px]"
    >
      <DialogHeader>
        <DialogTitle>{{
          $t("equalizer.house.bedtime.ha_title", [setup.name])
        }}</DialogTitle>
        <DialogDescription>
          {{ $t("equalizer.house.bedtime.ha_intro") }}
        </DialogDescription>
      </DialogHeader>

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
            {{ $t(`equalizer.house.bedtime.ha_do_${n}`, [setup.name]) }}
          </li>
        </ol>
        <pre
          class="m-0 max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs leading-relaxed"
        ><code>{{ script }}</code></pre>
        <Button class="min-h-11 self-start max-sm:w-full" @click="copy(script)">
          <Copy class="size-4" />{{
            $t("equalizer.house.scenes.ha_copy_script")
          }}
        </Button>
        <p class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.house.bedtime.ha_fade_note") }}
        </p>
        <p v-if="forgets" class="m-0 text-xs text-muted-foreground">
          {{ $t("equalizer.house.bedtime.ha_new_note") }}
        </p>
        <p v-if="user" class="m-0 text-xs text-muted-foreground">
          {{
            $t("equalizer.house.bedtime.ha_user_note", [
              nameOfUser(user) ?? $t("equalizer.house.bedtime.play_as_other"),
            ])
          }}
        </p>
      </section>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
// A bedtime setup in Home Assistant: the command that reaches Music Assistant and the script to
// paste, for a dashboard button or a voice command. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copyToClipboard } from "@/helpers/utils";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Copy } from "@lucide/vue";
import { computed } from "vue";
import { toast } from "vue-sonner";
import type { Bedtime } from "./data";
import { bedtimeScriptYaml, restCommand, SECRET_LINE } from "./homeassistant";
import { wantedUser } from "./playas";
import { bedtimeStore } from "./store";
import { usePlayAsUsers } from "./usePlayAs";

const props = defineProps<{
  setup: Bedtime | null;
  nameOf: (playerId: string) => string;
}>();
const emit = defineEmits<{ close: [] }>();
const STEPS = 4;
const { nameOf: nameOfUser } = usePlayAsUsers();
const user = computed(() =>
  props.setup ? wantedUser(props.setup, bedtimeStore.state.value.people) : null,
);

/** what the script cannot do as the page does: something new each night, a random choice */
const forgets = computed(
  () =>
    !!props.setup &&
    (props.setup.order === "random" ||
      props.setup.choices.some((c) => c.how === "new")),
);

const serverUrl = computed(() => {
  const info = api.serverInfo.value;
  return info?.internal_url || info?.base_url || "http://MUSIC_ASSISTANT:8095";
});
const command = computed(() => restCommand(serverUrl.value));
const script = computed(() => {
  const setup = props.setup;
  if (!setup) return "";
  return bedtimeScriptYaml({
    setup,
    canGroup: (leader, member) =>
      !!api.players[leader]?.can_group_with?.includes(member),
    nameOf: props.nameOf,
    alias: $t("equalizer.house.bedtime.ha_alias", [setup.name]),
    user: user.value,
  });
});

async function copy(text: string) {
  if (await copyToClipboard(text))
    toast.success($t("equalizer.house.scenes.copied"));
  else toast.error($t("equalizer.house.scenes.copy_failed"));
}
</script>
