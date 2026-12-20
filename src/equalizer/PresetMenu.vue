<template>
  <DropdownMenu v-if="choices.length">
    <DropdownMenuTrigger as-child>
      <Button variant="secondary" size="sm">
        <ListMusic class="size-4" />
        {{ $t("equalizer.load_preset") }}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" class="eq-touch">
      <DropdownMenuItem
        v-for="choice in choices"
        :key="choice.key"
        @click="emit('choose', choice.model())"
      >
        {{ choice.label }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { $t } from "@/plugins/i18n";
import { ListMusic } from "@lucide/vue";
import { computed } from "vue";
import { cloneModel, type EqModel } from "./model";
import { BUILTIN_PRESETS } from "./presets";
import { useEqualizer } from "./useEqualizer";

const props = defineProps<{
  /** the speaker it is for: an EQ measured in another room is not offered */
  playerId?: string;
}>();
const emit = defineEmits<{ choose: [model: EqModel] }>();

const { state } = useEqualizer();
const choices = computed(() => [
  ...Object.entries(state.value.presets)
    .filter(([, m]) => !m.room || m.room === props.playerId)
    .map(([name, m]) => ({
      key: `own:${name}`,
      label: name,
      model: () => cloneModel(m),
    })),
  ...Object.entries(BUILTIN_PRESETS).map(([id, make]) => ({
    key: `builtin:${id}`,
    label: $t(`equalizer.builtin.${id}`),
    model: make,
  })),
]);
</script>
