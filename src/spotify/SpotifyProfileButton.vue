<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        class="sp-profile-btn"
        data-testid="spotify-profile-button"
        :aria-label="`${$t('spotify.account')}: ${displayName}`"
        :title="displayName"
      >
        <Avatar class="size-[30px] rounded-full">
          <AvatarImage v-if="avatarUrl" :src="avatarUrl" :alt="displayName" />
          <AvatarFallback
            class="rounded-full bg-primary text-sm font-extrabold text-primary-foreground"
          >
            {{ initial }}
          </AvatarFallback>
        </Avatar>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      class="z-[100001] min-w-60 rounded-lg"
      data-testid="spotify-profile-menu"
      side="bottom"
      align="end"
      :side-offset="8"
      @close-auto-focus="onCloseAutoFocus"
    >
      <NavUserMenuItems with-settings>
        <!-- the bottom tabs leave out the upstream menu sheet (plugins,
             provider pages, shortcuts), so it stays one tap away here -->
        <template v-if="isMobile" #extra>
          <DropdownMenuItem
            data-testid="spotify-profile-full-menu"
            @click="setOpenMobile(true)"
          >
            <Menu class="size-4" />
            {{ $t("spotify.full_menu") }}
          </DropdownMenuItem>
        </template>
      </NavUserMenuItems>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

<script setup lang="ts">
// Spotify's round account button at the top right: the same user menu as the
// sidebar's profile row (NavUser), plus a direct way into the settings.
import NavUserMenuItems from "@/components/navigation/NavUserMenuItems.vue";
import { useNavUserIdentity } from "@/components/navigation/useNavUserIdentity";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { useTour } from "@/composables/useTour";
import { Menu } from "@lucide/vue";

const { isMobile, setOpenMobile } = useSidebar();
const { active: tourActive } = useTour();
const { displayName, initial, avatarUrl } = useNavUserIdentity();

// as in NavUser: a tour started from the menu keeps the focus it has taken
const onCloseAutoFocus = (event: Event) => {
  if (tourActive.value) event.preventDefault();
};
</script>

<style scoped>
.sp-profile-btn {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  transition:
    transform 0.15s ease,
    background 0.15s ease;
}
.sp-profile-btn:hover {
  transform: scale(1.06);
  background: rgba(0, 0, 0, 0.7);
}
.sp-profile-btn[data-state="open"] {
  background: rgba(0, 0, 0, 0.8);
}
.sp-profile-btn:focus-visible {
  outline: 2px solid var(--sp-accent, #1ed760);
  outline-offset: 2px;
}
</style>
