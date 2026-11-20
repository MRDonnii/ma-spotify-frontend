<script setup lang="ts">
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useTour } from "@/composables/useTour";
import { MoreVertical } from "@lucide/vue";
import NavUserMenuItems from "./NavUserMenuItems.vue";
import { useNavUserIdentity } from "./useNavUserIdentity";

const { isMobile } = useSidebar();
const { active: tourActive } = useTour();
// Spotify layout: the menu entries are shared with the avatar button
const { displayName, username, initial, avatarUrl } = useNavUserIdentity();

// the menu closes behind a tour that has taken focus by then, and handing it
// back to the trigger would take it off the tour's card
const onCloseAutoFocus = (event: Event) => {
  if (tourActive.value) event.preventDefault();
};
</script>

<template>
  <SidebarMenu class="w-full">
    <SidebarMenuItem class="w-full">
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <SidebarMenuButton
            size="lg"
            class="w-full data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            data-tour="profile"
          >
            <Avatar class="h-8 w-8 shrink-0 rounded-lg">
              <AvatarImage
                v-if="avatarUrl"
                :src="avatarUrl"
                :alt="displayName"
              />
              <AvatarFallback
                class="rounded-lg bg-primary text-primary-foreground"
              >
                {{ initial }}
              </AvatarFallback>
            </Avatar>
            <!-- only the avatar fits the collapsed rail, so the name and the
                 chevron hide the moment collapsing starts rather than linger
                 over the still-shrinking row -->
            <div
              class="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden"
            >
              <span class="truncate font-medium">{{ displayName }}</span>
              <span class="text-muted-foreground truncate text-xs">
                {{ username }}
              </span>
            </div>
            <MoreVertical
              style="width: 1rem !important"
              class="ml-auto shrink-0 opacity-70 group-data-[collapsible=icon]:hidden"
            />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          class="z-[100001] w-(--reka-dropdown-menu-trigger-width) min-w-56 rounded-lg"
          :side="isMobile ? 'bottom' : 'right'"
          :side-offset="isMobile ? 4 : 15"
          align="end"
          @close-auto-focus="onCloseAutoFocus"
        >
          <NavUserMenuItems with-settings />
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  </SidebarMenu>
</template>
