// The speaker check's data: the speakers live from Music Assistant, and for each its DSP, its
// room version and its volume limit, read lazily one speaker at a time and kept until asked
// again. Claude AI, 2026-12-20.
import { isSpeakerPlayer } from "@/helpers/players";
import { api } from "@/plugins/api";
import {
  PLAYER_CONTROL_NONE,
  type DSPConfig,
  type DSPIRMetadata,
  type Player,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { computed, onBeforeUnmount, reactive, shallowRef, watch } from "vue";
import { isEvening, withoutEvening } from "../../evening/layer";
import { activeEq } from "../../rooms/activeVersion";
import { emptyRoom } from "../../rooms/roomData";
import { useRooms } from "../../rooms/useRooms";
import { speakerProblems, type Problem } from "./problems";

export interface SpeakerDetails {
  loading: boolean;
  /** the DSP as read, null when it could not be read */
  dsp?: DSPConfig | null;
  /** Music Assistant's max_volume, null when the speaker has none */
  limit?: number | null;
}

export interface CheckRow {
  player: Player;
  problems: Problem[];
  details: SpeakerDetails | undefined;
}

const QUIET = { suppressGlobalError: true } as const;
const details = reactive<Record<string, SpeakerDetails>>({});
let irs: Promise<DSPIRMetadata[]> | null = null;

async function readLimit(player: Player): Promise<number | null> {
  if (player.volume_control === PLAYER_CONTROL_NONE) return null;
  try {
    const value = await api.sendCommand<unknown>(
      "config/players/get_value",
      { player_id: player.player_id, key: "max_volume" },
      QUIET,
    );
    return typeof value === "number" ? value : null;
  } catch {
    return null;
  }
}

async function read(player: Player) {
  const id = player.player_id;
  details[id] = { ...details[id], loading: true };
  const [dsp, limit] = await Promise.all([
    api.getDSPConfig(id).catch(() => null),
    readLimit(player),
  ]);
  details[id] = { loading: false, dsp, limit };
}

export function useCheck() {
  const { state } = useRooms();
  let alive = true;
  let queue: Promise<void> = Promise.resolve();
  const waiting = new Set<string>();

  const speakers = computed(() =>
    Object.values(api.players)
      .filter((p) => isSpeakerPlayer(p) && !p.hide_in_ui)
      .sort(
        (a, b) =>
          Number(a.enabled === false) - Number(b.enabled === false) ||
          (a.name || "").localeCompare(b.name || ""),
      ),
  );

  /** Reads a speaker's DSP and limit, after the ones already waiting. */
  function load(id: string) {
    if (waiting.has(id)) return;
    waiting.add(id);
    queue = queue.then(async () => {
      const player = api.players[id];
      if (alive && player) await read(player);
      waiting.delete(id);
    });
  }

  watch(
    () => speakers.value.map((p) => p.player_id),
    (ids) => {
      for (const id of ids)
        if (!details[id] && api.players[id]?.enabled !== false) load(id);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => (alive = false));

  const rows = computed<CheckRow[]>(() =>
    speakers.value.map((player) => ({
      player,
      problems: speakerProblems(player, details[player.player_id]?.dsp),
      details: details[player.player_id],
    })),
  );

  const irList = shallowRef<DSPIRMetadata[] | null>(null);
  irs ??= api.getDSPIRs(true).catch(() => []);
  void irs.then((list) => (irList.value = list));

  /** The room version the speaker plays, in words; null while its DSP is not read. */
  function eqText(id: string): string | null {
    const dsp = details[id]?.dsp;
    if (!dsp || !irList.value) return null;
    const room = state.value.rooms[id] ?? emptyRoom();
    const eq = activeEq(withoutEvening(dsp), room, irList.value);
    if (eq.kind === "version") {
      const v = room.versions.find((x) => x.id === eq.id);
      const name = v?.name || $t("equalizer.room.version", [v?.n ?? ""]);
      return eq.off ? $t("equalizer.house.check.eq_off", [name]) : name;
    }
    return $t(`equalizer.house.check.eq.${eq.kind}`);
  }

  const evening = (id: string) => {
    const dsp = details[id]?.dsp;
    return dsp ? isEvening(dsp) : null;
  };

  return { rows, load, eqText, evening };
}
