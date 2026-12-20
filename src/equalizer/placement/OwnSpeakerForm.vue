<template>
  <form
    class="flex flex-col gap-3 rounded-md border p-3"
    @submit.prevent="submit"
  >
    <label class="flex flex-col gap-1 text-sm">
      {{ pt("own.name") }}
      <Input
        v-model="name"
        maxlength="40"
        :placeholder="pt('own.name_example')"
      />
    </label>
    <p class="m-0 text-sm text-muted-foreground">{{ pt("own.sizes") }}</p>
    <NumberStepper
      :label="pt(type === 'open-baffle' ? 'own.baffle_width' : 'own.width')"
      :model-value="width"
      :min="1"
      :max="300"
      :from="usual?.width"
      :step="1"
      :placeholder="String(usual?.width ?? '')"
      @change="width = $event"
    />
    <p
      v-if="baffleHz"
      class="m-0 flex gap-2 rounded-md bg-muted p-3 text-sm"
      role="status"
    >
      <Waves class="mt-0.5 size-4 shrink-0 text-primary" />
      {{ pt("own.baffle_result", [baffleHz]) }}
    </p>
    <NumberStepper
      :label="pt('own.depth')"
      :model-value="depth"
      :min="1"
      :max="300"
      :from="usual?.depth"
      :step="1"
      :placeholder="String(usual?.depth ?? '')"
      @change="depth = $event"
    />
    <NumberStepper
      :label="pt('own.height')"
      :model-value="height"
      :min="1"
      :max="300"
      :from="100"
      @change="height = $event"
    />
    <NumberStepper
      :label="pt('own.lowest')"
      :model-value="lowestHz"
      :min="10"
      :max="500"
      :from="45"
      :step="1"
      unit="Hz"
      @change="lowestHz = $event"
    />
    <Button type="submit" class="self-start max-sm:w-full">
      <Check class="size-4" />
      {{ pt("own.use") }}
    </Button>
  </form>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Waves } from "@lucide/vue";
import { computed, ref } from "vue";
import { baffleBassHz } from "./acoustics";
import type { SpeakerType } from "./catalogue";
import NumberStepper from "./NumberStepper.vue";
import { resolveSpeaker, type OwnSpeaker } from "./resolve";
import { pt } from "./text";

const props = defineProps<{ type: SpeakerType; current: OwnSpeaker | null }>();
const emit = defineEmits<{ choose: [choice: { own: OwnSpeaker }] }>();

const same = props.current?.type === props.type ? props.current : null;
const name = ref(props.current?.name ?? "");
const width = ref(same?.width);
const depth = ref(same?.depth);
const height = ref(same?.height);
const lowestHz = ref(same?.lowestHz);
const usual = computed(() =>
  resolveSpeaker({ own: { name: "", type: props.type } }),
);
const baffleHz = computed(() =>
  props.type === "open-baffle" && width.value
    ? baffleBassHz(width.value)
    : null,
);

function submit() {
  const sizes = {
    width: width.value,
    depth: depth.value,
    height: height.value,
    lowestHz: lowestHz.value,
  };
  emit("choose", {
    own: {
      name: name.value.trim(),
      type: props.type,
      ...Object.fromEntries(
        Object.entries(sizes).filter(([, v]) => v !== undefined),
      ),
    },
  });
}
</script>
