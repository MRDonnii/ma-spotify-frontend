<script setup lang="ts">
// The user (profile) menu's header and entries, shared by the sidebar's
// NavUser and the Spotify layout's avatar button, so both offer the same
// actions.
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { useTour } from "@/composables/useTour";
import { authManager } from "@/plugins/auth";
import { store } from "@/plugins/store";
import {
  ChartColumn,
  Cog,
  LogOut,
  Route,
  Settings,
  SquarePen,
} from "@lucide/vue";
import { computed } from "vue";
import { useRouter } from "vue-router";
import { useNavUserIdentity } from "./useNavUserIdentity";

withDefaults(
  defineProps<{
    // Spotify layout: a direct entry to the settings pages
    withSettings?: boolean;
  }>(),
  { withSettings: false },
);

const isMenuEditMode = computed(() => store.navMenuEditMode);

const router = useRouter();
const { isMobile, openMobile, setOpenMobile } = useSidebar();
const { start: startTour } = useTour();
const { displayName, username, initial, avatarUrl } = useNavUserIdentity();

const handleProfile = () => {
  setOpenMobile(false);
  router.push({ name: "profile" });
};

const handleSettings = () => {
  setOpenMobile(false);
  router.push({ name: "settings" });
};

const handleStatistics = () => {
  setOpenMobile(false);
  router.push({ name: "statistics" });
};

const handleEditMenu = () => {
  // Keep the sidebar (sheet on mobile) open: the menu itself is being edited.
  store.navMenuEditMode = !store.navMenuEditMode;
  // opened from outside the sheet, the menu being edited has to come up
  if (store.navMenuEditMode && isMobile.value && !openMobile.value) {
    setOpenMobile(true);
  }
};

const handleTour = () => {
  // the tour points at the app itself, which the sheet would be covering
  setOpenMobile(false);
  startTour();
};

const handleLogout = () => {
  setOpenMobile(false);
  authManager.logout();
};
</script>

<template>
  <DropdownMenuLabel class="p-0 font-normal">
    <div class="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
      <Avatar class="h-8 w-8 rounded-lg">
        <AvatarImage v-if="avatarUrl" :src="avatarUrl" :alt="displayName" />
        <AvatarFallback class="rounded-lg bg-primary text-primary-foreground">
          {{ initial }}
        </AvatarFallback>
      </Avatar>
      <div class="grid flex-1 text-left text-sm leading-tight">
        <span class="truncate font-medium">{{ displayName }}</span>
        <span class="text-muted-foreground truncate text-xs">
          {{ username }}
        </span>
      </div>
    </div>
  </DropdownMenuLabel>
  <DropdownMenuSeparator />
  <DropdownMenuItem data-testid="nav-user-profile" @click="handleProfile">
    <Settings class="size-4" />
    {{ $t("auth.profile") }}
  </DropdownMenuItem>
  <DropdownMenuItem
    v-if="withSettings"
    data-testid="nav-user-settings"
    @click="handleSettings"
  >
    <Cog class="size-4" />
    {{ $t("settings.settings") }}
  </DropdownMenuItem>
  <DropdownMenuItem data-testid="nav-user-statistics" @click="handleStatistics">
    <ChartColumn class="size-4" />
    {{ $t("statistics") }}
  </DropdownMenuItem>
  <DropdownMenuItem data-testid="nav-user-edit-menu" @click="handleEditMenu">
    <SquarePen class="size-4" />
    {{ $t(isMenuEditMode ? "menu_edit_disable" : "menu_edit_enable") }}
  </DropdownMenuItem>
  <DropdownMenuItem data-testid="nav-user-tour" @click="handleTour">
    <Route class="size-4" />
    {{ $t("tour.start") }}
  </DropdownMenuItem>
  <slot name="extra"></slot>
  <template v-if="!store.isIngressSession">
    <DropdownMenuSeparator v-if="withSettings" />
    <DropdownMenuItem data-testid="nav-user-logout" @click="handleLogout">
      <LogOut class="size-4" />
      {{ $t("auth.logout") }}
    </DropdownMenuItem>
  </template>
</template>
