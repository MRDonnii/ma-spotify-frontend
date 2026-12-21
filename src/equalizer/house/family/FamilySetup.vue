<template>
  <div class="flex flex-col gap-4 rounded-lg border p-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="m-0 text-base font-semibold">
        {{ $t("equalizer.house.family.setup") }}
      </h2>
      <Button
        v-if="!usingDefault"
        variant="ghost"
        size="sm"
        class="min-h-11"
        :disabled="newer"
        @click="useDefault"
      >
        <RotateCcw class="size-4" />{{
          $t("equalizer.house.family.use_default")
        }}
      </Button>
    </div>
    <p class="m-0 text-sm text-muted-foreground">
      {{
        usingDefault
          ? defaults.length
            ? $t("equalizer.house.family.default_help")
            : $t("equalizer.house.family.no_default")
          : $t("equalizer.house.family.chosen_help")
      }}
    </p>

    <ul class="m-0 flex list-none flex-col gap-2 p-0">
      <li
        v-for="u in candidates"
        :key="u.id"
        class="rounded-md bg-muted/40 p-2"
      >
        <label class="flex min-h-11 cursor-pointer items-center gap-3">
          <Checkbox
            :model-value="isMember(u.id)"
            :disabled="newer"
            @update:model-value="(v) => setMember(u.id, v === true)"
          />
          <FamilyBadges
            v-if="isMember(u.id)"
            :badges="[{ user: u.id, ...badgeOf(u.id) }]"
          />
          <span class="min-w-0 flex-1 truncate">{{ u.name }}</span>
        </label>
        <div
          v-if="isMember(u.id)"
          class="mt-1 flex flex-wrap items-center gap-2 pl-7"
        >
          <button
            v-for="c in FAMILY_COLOURS"
            :key="c"
            type="button"
            class="size-8 rounded-full ring-offset-2 ring-offset-background aria-pressed:ring-2 aria-pressed:ring-foreground"
            :style="{ background: c }"
            :aria-pressed="badgeOf(u.id).colour === c"
            :aria-label="$t('equalizer.house.family.colour', [c])"
            :disabled="newer"
            @click="change(u.id, { colour: c })"
          ></button>
          <Input
            class="h-9 w-16 text-center"
            :model-value="memberOf(u.id)?.initial ?? ''"
            :placeholder="badgeOf(u.id).initial"
            :maxlength="MAX_INITIAL"
            :aria-label="$t('equalizer.house.family.initial')"
            :disabled="newer"
            @change="(e: Event) => change(u.id, { initial: textOf(e) })"
          />
        </div>
      </li>
    </ul>

    <label class="flex flex-col gap-1 text-sm">
      {{ $t("equalizer.house.family.row_name") }}
      <Input
        class="h-11"
        :model-value="state.title ?? ''"
        :placeholder="defaultTitle"
        :maxlength="MAX_TITLE"
        :disabled="newer"
        @change="(e: Event) => saveTitle(textOf(e))"
      />
    </label>

    <div v-if="canCopy" class="flex flex-wrap items-center gap-2">
      <NativeSelect
        :model-value="copyTo"
        class="h-11 min-w-48 flex-1"
        :aria-label="$t('equalizer.house.family.copy_to')"
        @update:model-value="copyTo = String($event ?? '')"
      >
        <NativeSelectOption value="" disabled>
          {{ $t("equalizer.house.family.copy_to") }}
        </NativeSelectOption>
        <NativeSelectOption
          v-for="u in copyTargets"
          :key="u.user_id"
          :value="u.user_id"
        >
          {{ u.display_name || u.username }}
        </NativeSelectOption>
      </NativeSelect>
      <Button
        variant="secondary"
        class="min-h-11"
        :disabled="!copyTo || copying"
        @click="copy"
      >
        <Spinner v-if="copying" class="size-4" />
        <Copy v-else class="size-4" />
        {{ $t("equalizer.house.family.copy") }}
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
// Choosing the family: which members are shown, a colour and letters for each, and the row's
// name; an administrator can copy the choice to another user. Each change is saved at once.
// Claude AI, 2026-12-21.
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";
import { Copy, RotateCcw } from "@lucide/vue";
import { computed, ref } from "vue";
import { toast } from "vue-sonner";
import { copyFamilyToUser } from "./copy";
import {
  FAMILY_COLOURS,
  MAX_INITIAL,
  MAX_TITLE,
  newMember,
  type FamilyMember,
} from "./data";
import FamilyBadges from "./FamilyBadges.vue";
import { familyStore } from "./store";
import { useFamily } from "./useFamily";

const { members, defaults, usingDefault, names, directory, badgeOf, title } =
  useFamily();
const state = familyStore.state;
const newer = computed(() => familyStore.newer());
const self = computed(() => store.currentUser?.user_id ?? null);

/** everyone who could be one of the family: the known users but the signed-in one, and no
 *  service accounts */
const candidates = computed(() => {
  const roles = new Map(
    (directory.value.users ?? []).map((u) => [u.user_id, u.role]),
  );
  return [...names.value.entries()]
    .filter(([id]) => id !== self.value && roles.get(id) !== "service")
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
});
const memberOf = (id: string) => members.value.find((m) => m.user === id);
const isMember = (id: string) => !!memberOf(id);
const defaultTitle = computed(() => (state.value.title ? "" : title.value));
const textOf = (e: Event) => (e.target as HTMLInputElement).value.trim();

/** Saves the members after `change`, starting from the default when none are chosen yet. */
function saveMembers(change: (list: FamilyMember[]) => FamilyMember[]) {
  const base = defaults.value;
  void familyStore.update((s) => ({
    ...s,
    members: change(s.members ?? base.map(newMember)),
  }));
}
function setMember(id: string, on: boolean) {
  saveMembers((list) =>
    on
      ? list.some((m) => m.user === id)
        ? list
        : [...list, newMember(id)]
      : list.filter((m) => m.user !== id),
  );
}
function change(id: string, patch: Partial<FamilyMember>) {
  saveMembers((list) =>
    list.map((m) =>
      m.user === id
        ? {
            ...m,
            ...patch,
            ...("initial" in patch ? { initial: patch.initial || null } : {}),
          }
        : m,
    ),
  );
}
function saveTitle(text: string) {
  void familyStore.update((s) => ({ ...s, title: text || null }));
}
function useDefault() {
  void familyStore.update((s) => ({ ...s, members: null }));
}

const canCopy = computed(() => authManager.hasScope(Scope.USERS_MANAGE));
const copyTargets = computed(() =>
  (directory.value.users ?? []).filter(
    (u) => u.enabled && u.user_id !== self.value && u.role !== "service",
  ),
);
const copyTo = ref("");
const copying = ref(false);
async function copy() {
  const target = copyTargets.value.find((u) => u.user_id === copyTo.value);
  if (!target) return;
  copying.value = true;
  try {
    await copyFamilyToUser(target.user_id, {
      members: state.value.members ?? members.value,
      title: state.value.title,
    });
    toast.success(
      $t("equalizer.house.family.copied", [
        target.display_name || target.username,
      ]),
    );
    copyTo.value = "";
  } catch (err) {
    toast.error(
      $t("equalizer.house.family.copy_failed", [
        (err as Error)?.message ?? String(err),
      ]),
    );
  } finally {
    copying.value = false;
  }
}
</script>
