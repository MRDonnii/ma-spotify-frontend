<template>
  <EditorialShelf
    v-if="shown"
    class="fam-row"
    :title="title"
    :view-all-to="items.length ? VIEW_ALL : undefined"
  >
    <template #actions>
      <Button
        variant="ghost"
        size="icon-sm"
        :title="$t('refresh')"
        :aria-label="$t('refresh')"
        :disabled="loading"
        @click="refresh"
      >
        <RefreshCw :class="{ 'animate-spin': loading }" />
      </Button>
    </template>
    <template v-if="loading && !items.length">
      <EditorialCardSkeleton v-for="n in SKELETONS" :key="n" />
    </template>
    <p
      v-for="f in failed"
      :key="f.user"
      class="m-0 shrink-0 self-center px-2 text-sm text-destructive"
    >
      {{
        $t("equalizer.house.family.read_failed", [
          badgeOf(f.user).name,
          f.error,
        ])
      }}
    </p>
    <FamilyCard
      v-for="item in rowItems"
      :key="item.key"
      :item="item"
      :badges="badgesOf(item)"
      :busy="busy === item.key"
      @open="open(item)"
      @play="play(item)"
    />
  </EditorialShelf>
</template>

<script setup lang="ts">
// The family's music as a row on the front page: everything of the chosen members, the ones
// whose music it is shown by small round letters; a tap opens it, the play button plays it as
// its member in the room chosen now. Shown only to a user who may play as others and has
// members. Equalizer hook in HomeView.vue. Claude AI, 2026-12-21.
import EditorialCardSkeleton from "@/components/discover/EditorialCardSkeleton.vue";
import EditorialShelf from "@/components/discover/EditorialShelf.vue";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "@lucide/vue";
import { computed, onMounted } from "vue";
import FamilyCard from "./FamilyCard.vue";
import { useFamily } from "./useFamily";
import { useFamilyActions } from "./useFamilyActions";

const SKELETONS = 6;
/** how many cards the row shows; "Show all" has the rest */
const ROW_LIMIT = 20;
const VIEW_ALL = { name: "house", params: { section: "family" } };

const {
  canPlayAs,
  members,
  items,
  loading,
  failed,
  title,
  badgeOf,
  ensure,
  refresh,
} = useFamily();
const { busy, badgesOf, play, open } = useFamilyActions(badgeOf);

const rowItems = computed(() => items.value.slice(0, ROW_LIMIT));
const shown = computed(
  () =>
    canPlayAs.value &&
    members.value.length > 0 &&
    (loading.value || items.value.length > 0 || failed.value.length > 0),
);

onMounted(() => void ensure().catch(() => undefined));
</script>
