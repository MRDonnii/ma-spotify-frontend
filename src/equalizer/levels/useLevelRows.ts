// The rooms side by side: how loud each is, what it should be turned down by and what it is.
// Read from the speakers, so it follows an EQ that was changed since. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  EventType,
  type DSPConfig,
  type Player,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { toast } from "vue-sonner";
import { withoutEvening } from "../evening/layer";
import { hasPendingDsp } from "../measure/session";
import { eqCandidates } from "../speakers";
import { levelState, ownGain, present, type LevelState } from "./gain";
import type { LevelCheck } from "./levelData";
import { loudnessNow, planLevels, type PlannedRoom } from "./plan";
import { useLevels } from "./useLevels";

export interface LevelRow {
  player: Player;
  check?: LevelCheck;
  /** it plays a filter now whose effect is not known: only a new check tells */
  again: boolean;
  plan?: PlannedRoom;
  /** what it is turned down by now, 0 or less, dB */
  now: number;
  state: LevelState;
}

/** Less than this is not worth interrupting the music for, dB. */
const WORTH_DB = 1;

export function useLevelRows() {
  const { state, update, setLevels } = useLevels();
  const configs = ref<Record<string, DSPConfig>>({});
  const loading = ref(false);
  const busy = ref(false);
  const players = computed(() => eqCandidates(Object.values(api.players)));

  async function refresh() {
    loading.value = true;
    const known = players.value.filter(
      (p) =>
        state.value.checks[p.player_id] || state.value.applied[p.player_id],
    );
    const next: Record<string, DSPConfig> = {};
    await Promise.all(
      known.map(async ({ player_id: id }) => {
        try {
          next[id] = withoutEvening(await api.getDSPConfig(id));
        } catch {
          // one that does not answer is shown without numbers
        }
      }),
    );
    configs.value = next;
    loading.value = false;
  }

  /** the loudness of every room that can be compared */
  const loud = computed(() => {
    const out: Record<string, number | null> = {};
    for (const [id, check] of Object.entries(state.value.checks)) {
      const config = configs.value[id];
      if (!config) continue;
      const applied = state.value.applied[id];
      const own = ownGain(config, applied);
      out[id] = loudnessNow(check, config, own, applied);
    }
    return out;
  });
  const plan = computed(() =>
    planLevels(
      Object.fromEntries(
        Object.entries(loud.value).filter(
          (e): e is [string, number] =>
            e[1] !== null && !state.value.checks[e[0]]?.out,
        ),
      ),
    ),
  );
  const rows = computed<LevelRow[]>(() =>
    players.value.map((player) => {
      const id = player.player_id;
      const check = state.value.checks[id];
      const applied = state.value.applied[id];
      const config = configs.value[id];
      const is = config ? levelState(config, applied) : "none";
      return {
        player,
        check,
        again: loud.value[id] === null,
        plan: plan.value?.rooms[id],
        now:
          is === "none" || is === "changed"
            ? 0
            : (present(config, applied)?.db ?? 0),
        state: is,
      };
    }),
  );
  /** the rooms the card has something to say about */
  const shown = computed(() =>
    rows.value.filter((r) => r.check || r.state !== "none"),
  );
  const checked = computed(() => rows.value.filter((r) => r.check));
  const adjusted = computed(() =>
    rows.value.filter((r) => r.state === "on" || r.state === "dsp_off"),
  );
  /** what "equally loud" would change: the rooms in the plan, and those taken out of it */
  const wanted = computed<Record<string, number>>(() => {
    if (!plan.value) return {};
    const out: Record<string, number> = {};
    for (const r of checked.value) {
      const to = r.plan?.db ?? (r.check?.out ? 0 : null);
      if (to === null) continue;
      if (Math.abs(to - r.now) >= WORTH_DB / 2 || (to && r.state !== "on"))
        out[r.player.player_id] = to;
    }
    return out;
  });
  /** turned down already, but no longer by the right amount */
  const drifted = computed(
    () =>
      adjusted.value.length > 0 &&
      checked.value.some(
        (r) => r.plan && Math.abs(r.plan.db - r.now) >= WORTH_DB,
      ),
  );

  async function put(levels: Record<string, number>, done: string) {
    if (busy.value || !Object.keys(levels).length) return;
    busy.value = true;
    try {
      const failed = await setLevels(levels);
      for (const id of failed)
        toast.error(
          $t("equalizer.levels.failed_one", [api.players[id]?.name ?? id]),
        );
      if (failed.length < Object.keys(levels).length) toast.success($t(done));
    } catch (err) {
      toast.error(
        $t("equalizer.levels.failed", [(err as Error)?.message || String(err)]),
      );
    } finally {
      await refresh();
      busy.value = false;
    }
  }
  const apply = () => put(wanted.value, "equalizer.levels.applied");
  const takeOff = (ids: string[]) =>
    put(
      Object.fromEntries(ids.map((id) => [id, 0])),
      "equalizer.levels.taken_off",
    );
  const count = (id: string, on: boolean) =>
    update((s) => {
      const check = s.checks[id];
      if (!check) return s;
      const { out: _out, ...rest } = check;
      return {
        ...s,
        checks: { ...s.checks, [id]: on ? rest : { ...rest, out: true } },
      };
    });

  let unsubscribe: (() => void) | undefined;
  onMounted(() => {
    void refresh();
    unsubscribe = api.subscribe(
      EventType.PLAYER_DSP_CONFIG_UPDATED,
      (evt: { object_id?: string }) => {
        // one changed for a moment (measuring, A/B) is put back by itself
        if (evt.object_id && evt.object_id in configs.value)
          if (!busy.value && !hasPendingDsp()) void refresh();
      },
    );
  });
  onBeforeUnmount(() => unsubscribe?.());

  return {
    state,
    rows,
    shown,
    checked,
    adjusted,
    plan,
    wanted,
    drifted,
    loading,
    busy,
    refresh,
    apply,
    takeOff,
    count,
  };
}
