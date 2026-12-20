// Evening mode of one player as a page shows it: on or off, read from the speaker itself so
// it is right whoever switched it, and the switch. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { EventType } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { onBeforeUnmount, ref, watch, type Ref } from "vue";
import { toast } from "vue-sonner";
import { heardWith, readEvening, switchByHand, withBreak } from "./control";

export function useEvening(playerId: Ref<string | undefined>) {
  const on = ref(false);
  const known = ref(false);
  const switching = ref(false);

  async function read() {
    const id = playerId.value;
    if (!id) return;
    try {
      const evening = await readEvening(id);
      if (id !== playerId.value) return;
      on.value = evening;
      known.value = true;
    } catch {
      known.value = false;
    }
  }
  watch(
    playerId,
    () => {
      on.value = false;
      known.value = false;
      void read();
    },
    { immediate: true },
  );
  const unsubscribe = api.subscribe(
    EventType.PLAYER_DSP_CONFIG_UPDATED,
    (evt: { object_id?: string }) => {
      if (evt.object_id === playerId.value) void read();
    },
  );
  onBeforeUnmount(() => unsubscribe());

  async function toggle() {
    const id = playerId.value;
    const player = id ? api.players[id] : undefined;
    if (!id || !player || switching.value) return;
    const evening = !on.value;
    switching.value = true;
    try {
      const ids = heardWith(player);
      await withBreak(id, () => switchByHand(ids, evening));
      const name =
        ids.length > 1
          ? $t("equalizer.evening.and_more", [player.name, ids.length - 1])
          : player.name;
      toast.success(
        $t(`equalizer.evening.${evening ? "is_on" : "is_off"}`, [name]),
      );
    } catch (err) {
      toast.error(
        $t("equalizer.evening.failed", [
          player.name,
          (err as Error)?.message ?? String(err),
        ]),
      );
    } finally {
      await read();
      switching.value = false;
    }
  }

  return { on, known, switching, toggle };
}
