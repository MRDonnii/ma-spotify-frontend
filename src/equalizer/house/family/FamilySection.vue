<template>
  <FamilyTrackList
    v-if="openMember && openWhat"
    :member="openMember"
    :open="openWhat"
    :known="openKnown"
    :badge="{ user: openMember, ...badgeOf(openMember) }"
    @close="closeList"
  />
  <section v-else class="flex min-w-0 flex-col gap-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <p class="m-0 max-w-prose text-sm text-muted-foreground">
        {{ $t("equalizer.house.family.intro") }}
      </p>
      <div class="flex gap-2 max-sm:w-full">
        <Button
          variant="secondary"
          class="min-h-11 max-sm:flex-1"
          :aria-expanded="setupOpen"
          @click="setupOpen = !setupOpen"
        >
          <Settings2 class="size-4" />{{ $t("equalizer.house.family.setup") }}
        </Button>
        <Button
          v-if="canPlayAs && members.length"
          variant="secondary"
          class="min-h-11 max-sm:flex-1"
          :disabled="loading"
          @click="refresh"
        >
          <RefreshCw class="size-4" :class="{ 'animate-spin': loading }" />
          {{ $t("refresh") }}
        </Button>
      </div>
    </div>

    <div
      v-if="!canPlayAs"
      class="flex gap-2 rounded-md bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300"
    >
      <TriangleAlert class="mt-0.5 size-4 shrink-0" />
      {{ $t("equalizer.house.family.no_scope_help") }}
    </div>
    <p v-if="newer" class="m-0 text-sm text-amber-600 dark:text-amber-400">
      {{ $t("equalizer.house.family.newer") }}
    </p>

    <FamilySetup v-if="setupOpen || !members.length" />

    <template v-if="canPlayAs && members.length">
      <h2 class="m-0 text-lg font-bold">{{ title }}</h2>
      <nav
        class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        :aria-label="$t('equalizer.house.family.members')"
      >
        <button
          v-for="m in members"
          :key="m.user"
          type="button"
          class="flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors hover:bg-accent aria-[current=page]:border-primary aria-[current=page]:bg-primary/10"
          :aria-current="m.user === tab ? 'page' : undefined"
          @click="selectTab(m.user)"
        >
          <FamilyBadges
            :badges="[{ user: m.user, ...badgeOf(m.user) }]"
            small
          />
          {{ badgeOf(m.user).name }}
          <span class="text-xs text-muted-foreground">{{
            countOf(m.user)
          }}</span>
        </button>
      </nav>

      <p v-for="f in failed" :key="f.user" class="m-0 text-sm text-destructive">
        {{
          $t("equalizer.house.family.read_failed", [
            badgeOf(f.user).name,
            f.error,
          ])
        }}
      </p>
      <div v-if="loading && !tabItems.length" class="flex justify-center py-8">
        <Spinner class="size-6" />
      </div>
      <p v-else-if="!tabItems.length" class="m-0 text-sm text-muted-foreground">
        {{ $t("equalizer.house.family.nothing", [badgeOf(tab).name]) }}
      </p>
      <ul
        v-else
        class="m-0 grid list-none grid-cols-2 gap-1 p-0 @[600px]:grid-cols-3 @[900px]:grid-cols-5 @[1200px]:grid-cols-6"
      >
        <li v-for="item in tabItems" :key="item.key" class="min-w-0">
          <FamilyCard
            :item="item"
            :badges="badgesOf(item)"
            :busy="busy === item.key"
            fluid
            @open="open(item, tab)"
            @play="play(item, tab)"
          />
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup lang="ts">
// The family's music on the house page: choose the members, a tab per member with everything
// that is theirs, and a member's list the signed-in user cannot open, read as the member
// (?member=<id>&open=<uri or "liked">). Claude AI, 2026-12-21.
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { RefreshCw, Settings2, TriangleAlert } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import FamilyBadges from "./FamilyBadges.vue";
import FamilyCard from "./FamilyCard.vue";
import FamilySetup from "./FamilySetup.vue";
import FamilyTrackList from "./FamilyTrackList.vue";
import { itemsOf, likedKey } from "./items";
import { familyStore } from "./store";
import { useFamily } from "./useFamily";
import { useFamilyActions } from "./useFamilyActions";

const route = useRoute();
const router = useRouter();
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
const newer = computed(() => familyStore.newer());
const setupOpen = ref(false);

const query = (key: string) =>
  typeof route.query[key] === "string" ? (route.query[key] as string) : null;
const tab = computed(() => {
  const asked = query("member");
  return members.value.some((m) => m.user === asked)
    ? asked!
    : (members.value[0]?.user ?? "");
});
const tabItems = computed(() => itemsOf(items.value, tab.value));
const countOf = (user: string) => itemsOf(items.value, user).length;
const selectTab = (user: string) =>
  router.replace({ query: { ...route.query, member: user, open: undefined } });

const openMember = computed(() => (query("open") ? query("member") : null));
const openWhat = computed(() => query("open"));
const openKnown = computed(() => {
  const what = openWhat.value;
  if (!what || !openMember.value) return null;
  const key = what === "liked" ? likedKey(openMember.value) : what;
  return items.value.find((x) => x.key === key) ?? null;
});
const closeList = () =>
  router.replace({ query: { member: openMember.value ?? undefined } });

onMounted(() => void ensure());
</script>
