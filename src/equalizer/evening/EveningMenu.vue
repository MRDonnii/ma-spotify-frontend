<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        variant="overlay"
        size="icon-sm"
        :data-active="on || eqOn || undefined"
        :aria-label="
          on
            ? $t('equalizer.evening.menu_on', [name])
            : $t('equalizer.evening.menu', [name])
        "
      >
        <Spinner v-if="switching" class="size-4" />
        <MoonStar v-else-if="on" />
        <SlidersVertical v-else />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent class="z-[10001] w-72 max-w-[92vw]" align="center">
      <DropdownMenuItem
        role="menuitemcheckbox"
        class="min-h-14 items-center gap-3"
        :aria-checked="on"
        :disabled="switching || (!!note && !on)"
        @select="emit('toggle')"
      >
        <MoonStar class="size-5" />
        <span class="min-w-0 flex-1">
          <span class="block font-medium">{{
            $t("equalizer.evening.title")
          }}</span>
          <span class="block text-xs text-muted-foreground">
            {{
              note
                ? $t(`equalizer.evening.group_${note}`)
                : $t("equalizer.evening.break")
            }}
          </span>
        </span>
        <!-- only shows the state: the whole line is the switch -->
        <span
          aria-hidden="true"
          class="flex h-[1.15rem] w-8 shrink-0 items-center rounded-full"
          :class="on ? 'bg-primary' : 'bg-input'"
        >
          <span
            class="block size-4 rounded-full bg-background transition-transform"
            :class="on ? 'translate-x-[15px]' : 'translate-x-px'"
          ></span>
        </span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem class="min-h-12 gap-3" @select="emit('open')">
        <SlidersVertical class="size-5" />
        <span class="min-w-0 flex-1 truncate">{{
          $t("equalizer.player_button", [name])
        }}</span>
      </DropdownMenuItem>
      <DropdownMenuItem class="min-h-12 gap-3" @select="emit('settings')">
        <CalendarClock class="size-5" />
        {{ $t("equalizer.evening.open_settings") }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup lang="ts">
// On a phone the player's top row is full, so evening mode shares the EQ button: two taps,
// and the button turns into a moon while it is on. Claude AI, 2026-12-20.
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { $t } from "@/plugins/i18n";
import { CalendarClock, MoonStar, SlidersVertical } from "@lucide/vue";
import type { GroupNote } from "../speakers";

defineProps<{
  name: string;
  on: boolean;
  eqOn: boolean;
  switching: boolean;
  note: GroupNote;
}>();
const emit = defineEmits<{ toggle: []; open: []; settings: [] }>();
</script>
