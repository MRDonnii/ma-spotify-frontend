// Playing and opening an item of the family's music from a card, with the card busy meanwhile.
// Claude AI, 2026-12-21.
import { ref } from "vue";
import type { Badge } from "./FamilyBadges.vue";
import { playsAs, type FamilyItem } from "./items";
import { openItem, playItem } from "./play";

export function useFamilyActions(
  badgeOf: (user: string) => Omit<Badge, "user">,
) {
  const busy = ref<string | null>(null);

  const badgesOf = (item: FamilyItem): Badge[] =>
    item.owners.map((user) => ({ user, ...badgeOf(user) }));

  async function play(item: FamilyItem, member?: string | null) {
    if (busy.value) return;
    const user = playsAs(item, member);
    busy.value = item.key;
    try {
      await playItem(item, user, badgeOf(user).name);
    } finally {
      busy.value = null;
    }
  }

  async function open(item: FamilyItem, member?: string | null) {
    if (busy.value) return;
    busy.value = item.key;
    try {
      await openItem(item, playsAs(item, member));
    } finally {
      busy.value = null;
    }
  }

  return { busy, badgesOf, play, open };
}
