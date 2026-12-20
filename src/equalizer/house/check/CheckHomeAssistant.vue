<template>
  <details class="group rounded-lg border bg-card p-4 max-[600px]:p-3">
    <summary
      class="flex cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden"
    >
      <BellRing class="size-5 shrink-0 text-primary" />
      <span class="flex-1">{{ $t("equalizer.house.check.ha.title") }}</span>
      <ChevronDown class="size-4 transition-transform group-open:rotate-180" />
    </summary>
    <div class="mt-3 flex flex-col gap-3 text-sm">
      <p class="m-0 text-muted-foreground">
        {{ $t("equalizer.house.check.ha.intro") }}
      </p>
      <ol class="m-0 flex flex-col gap-2 pl-5">
        <li>
          {{ $t("equalizer.house.check.ha.step_blueprint", [path]) }}
        </li>
        <li>{{ $t("equalizer.house.check.ha.step_paste") }}</li>
      </ol>
      <div>
        <Button size="sm" variant="outline" @click="copy">
          <Copy class="size-4" />
          {{ $t("equalizer.house.check.ha.copy") }}
        </Button>
      </div>
    </div>
  </details>
</template>

<script setup lang="ts">
// The speaker check in Home Assistant: a message when a speaker drops out, also while no page
// is open. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/helpers/utils";
import { $t } from "@/plugins/i18n";
import { BellRing, ChevronDown, Copy } from "@lucide/vue";
import { toast } from "vue-sonner";
import { CHECK_BLUEPRINT_PATH, checkAutomationYaml } from "./homeassistant";

const props = defineProps<{ speakerNames: string[] }>();
const path = CHECK_BLUEPRINT_PATH;

async function copy() {
  const yaml = checkAutomationYaml(
    props.speakerNames,
    $t("equalizer.house.check.ha.title"),
  );
  if (await copyToClipboard(yaml))
    toast.success($t("equalizer.house.check.ha.copied"));
  else toast.error($t("equalizer.house.check.ha.copy_failed"));
}
</script>
