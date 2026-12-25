// One room's equalizer: the EQ in the editor, what its speaker plays, its versions, and the
// actions that change them. Everything here reaches this speaker only. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import {
  DSPFilterType,
  EventType,
  type DSPConfig,
  type ParametricEQFilter,
} from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import { toast } from "vue-sonner";
import { ownIrIds, sameChain, statusOf } from "../applyEq";
import { hasEq } from "../hasEq";
import { eqSlot, fromParametricEq } from "../maDsp";
import { lowerLimit } from "../measure/autofit";
import { correctedDb, profileFor } from "../measure/micProfile";
import { speakerLowestHz } from "../placement/usePlacements";
import { hasPendingDsp, restorePendingDsp } from "../measure/session";
import {
  cloneModel,
  defaultModel,
  emptyModel,
  type EqModel,
  type EqTaste,
} from "../model";
import { asText } from "../stored";
import { withoutTaste } from "../taste/layer";
import { withoutTone } from "../tone";
import { activeEq, versionModel, type ActiveEq } from "./activeVersion";
import {
  chainWith,
  keepBefore,
  measuredHere,
  playedBy,
  putBackBefore,
  putOn,
  readRoomDsp,
  type RoomDsp,
} from "./applyRoom";
import { NO_CHAIN } from "./chain";
import { formerRooms, moveRoom } from "./moveRoom";
import {
  addMeasurement,
  addVersion,
  archiveRoom,
  removeEntry,
  renameEntry,
  roomEntries,
  type Room,
  type RoomEntry,
  type RoomMeasurement,
  type RoomVersion,
} from "./roomData";
import { useRooms } from "./useRooms";

const limited = (limit?: number) => (limit ? { limit } : {});
const message = (err: unknown) => (err as Error)?.message || String(err);

/** A speaker's DSP with its EQ switched on. */
function switchedOn({ config, irs }: RoomDsp): DSPConfig {
  const slot = eqSlot(config, ownIrIds(irs));
  return {
    ...config,
    enabled: true,
    filters: config.filters.map((f, i) =>
      slot.includes(i) ? { ...f, enabled: true } : f,
    ),
  };
}
/** The speaker's own parametric EQ as a model, if it has one. */
export function speakerEq(config: DSPConfig): EqModel | null {
  const peq = config.filters.find(
    (f): f is ParametricEQFilter => f.type === DSPFilterType.PARAMETRIC_EQ,
  );
  return peq?.bands.length ? fromParametricEq(peq) : null;
}

export function useRoomPage(playerId: Ref<string>) {
  const rooms = useRooms();
  const room = computed(() => rooms.room(playerId.value));
  const entries = computed(() => roomEntries(room.value));
  const name = computed(
    () =>
      api.players[playerId.value]?.name ?? room.value.name ?? playerId.value,
  );
  const dsp = shallowRef<RoomDsp | null>(null);
  /** the EQ in the editor, the room's tone on top included */
  const model = ref<EqModel>(defaultModel());
  /** the version that was opened into the editor */
  const shownId = ref<string | null>(null);
  const loading = ref(false);
  const busy = ref(false);

  const active = computed<ActiveEq | null>(() =>
    dsp.value ? activeEq(dsp.value.config, room.value, dsp.value.irs) : null,
  );
  const activeVersion = computed(() => {
    const a = active.value;
    return a?.kind === "version"
      ? room.value.versions.find((v) => v.id === a.id)
      : undefined;
  });
  /** True when the model has no audible bands, preamp, FIR or managed effects. */
  const isUntouchedFlat = (m: EqModel) =>
    !m.preamp &&
    !m.loudness &&
    !m.fir &&
    !m.graphic?.length &&
    !m.effects?.manage &&
    !m.tone?.bass &&
    !m.tone?.treble &&
    !m.taste &&
    !m.bands.some(
      (b) =>
        b.enabled &&
        (Boolean(b.gain) || ["HP", "LP", "NO", "BP", "AP"].includes(b.type)),
    );

  /** the editor holds something the speaker does not play */
  const differs = computed(() => {
    if (!dsp.value) return false;
    if (
      !edited.value &&
      active.value?.kind === "flat" &&
      isUntouchedFlat(model.value)
    ) {
      return false;
    }
    const { config, irs } = dsp.value;
    const status = statusOf(config, { ...model.value, enabled: true }, irs);
    if (status === "ok") return false;
    // a version can play more than the editor shows: an impulse response of its own
    const v = activeVersion.value;
    return !(
      v &&
      config.enabled &&
      asText(model.value) === asText(versionModel(v))
    );
  });

  async function read() {
    const id = playerId.value;
    if (!api.players[id]) return;
    const next = await readRoomDsp(id);
    if (id === playerId.value) dsp.value = next;
  }

  /** the EQ as it came into the editor; anything else was made by hand */
  const opened = ref("");
  const edited = computed(() => asText(model.value) !== opened.value);
  function put(next: EqModel, versionId: string | null = null) {
    model.value = cloneModel(next);
    opened.value = asText(model.value);
    shownId.value = versionId;
  }
  const putVersion = (v: RoomVersion) => put(versionModel(v), v.id);
  /** The speaker's own EQ into the editor, marked when it comes from a measurement. */
  function showSpeaker() {
    if (!dsp.value || !active.value) return;
    const v = activeVersion.value;
    if (v) {
      putVersion(v);
      return;
    }
    const own = speakerEq(dsp.value.config) ?? defaultModel();
    put(
      measuredHere(active.value, room.value)
        ? { ...own, room: playerId.value }
        : own,
    );
  }

  /** What was saved before the server gave this speaker another id. */
  async function bringAlong(id: string) {
    for (const from of formerRooms(
      api.players[id],
      rooms.state.value,
      api.players,
    ))
      await rooms.update((s) =>
        moveRoom(s, from, id, $t("equalizer.room.by_hand_name")),
      );
  }

  async function load() {
    const id = playerId.value;
    dsp.value = null;
    if (!id || !api.players[id]) return;
    loading.value = true;
    try {
      // a measurement or test that never finished puts the speaker's DSP back first
      const restored = await restorePendingDsp();
      if (restored)
        toast.success(
          $t("equalizer.measure.restored", [
            api.players[restored]?.name ?? restored,
          ]),
        );
      await bringAlong(id);
      await read();
      if (id === playerId.value) showSpeaker();
    } catch (err) {
      toast.error($t("equalizer.room.load_failed", [message(err)]));
    } finally {
      if (id === playerId.value) loading.value = false;
    }
  }

  /** Runs one change of the speaker at a time, with its outcome told. A task that answers false
   *  did not get all the way, and has said so. */
  async function change(
    task: (id: string) => Promise<void | false>,
  ): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    try {
      // a DSP setting that could not be put back yet goes first, or it would undo this later
      if (hasPendingDsp()) await restorePendingDsp();
      if (hasPendingDsp())
        throw new Error($t("equalizer.measure.restore_failed"));
      return (await task(playerId.value)) !== false;
    } catch (err) {
      toast.error($t("equalizer.room.use_failed", [name.value, message(err)]));
      return false;
    } finally {
      await read().catch(() => undefined);
      busy.value = false;
    }
  }
  const update = (edit: (room: Room) => Room) =>
    rooms.updateRoom(playerId.value, (r) => ({
      ...edit(r),
      ...(api.players[playerId.value] ? { name: name.value } : {}),
    }));

  /** Where the speaker stops playing bass, from a measurement or known speaker model. */
  const limitOf = (m?: RoomMeasurement) => {
    if (!m) return speakerLowestHz(playerId.value) ?? undefined;
    const raw = Math.round(
      lowerLimit(
        correctedDb(m, rooms.state.value.mics),
        undefined,
        m.trusted?.[0],
      ),
    );
    const knownMic = Boolean(
      m.calibrated || profileFor(m, rooms.state.value.mics),
    );
    if (knownMic) return raw;
    return speakerLowestHz(playerId.value) ?? Math.min(60, raw);
  };

  /** The way back is saved before the speaker is changed: what it had at first, and an EQ changed
   *  by hand since, also one that is switched off. Says whether that is safe now. `nextId` is
   *  the entry about to be used; `next` the version about to be made, which is no change by hand
   *  if the speaker plays it already. */
  async function keepPlaying(
    id: string,
    now: RoomDsp,
    nextId?: string,
    next?: Omit<RoomVersion, "n" | "id">,
  ): Promise<boolean> {
    const { before, versions } = room.value;
    const config = hasEq(now.config) ? now.config : switchedOn(now);
    const playing = activeEq(
      config,
      next ? addVersion(room.value, next).room : room.value,
      now.irs,
    );
    const own = playedBy(config);
    const ownText = asText(own);
    const unsaved =
      !!before &&
      playing.kind === "changed" &&
      !sameChain(now.config, before.config) &&
      !versions.some((v) => {
        const { room: _room, ...model } = v.model;
        return asText({ model, chain: v.chain }) === ownText;
      });
    if (before && !unsaved) return true;
    return await update((r) => {
      const kept = keepBefore(r, now.config);
      return unsaved
        ? addVersion(
            kept,
            {
              date: new Date().toISOString(),
              ...own,
              model: measuredHere(playing, r)
                ? { ...own.model, room: id }
                : own.model,
              name: $t("equalizer.room.by_hand_name"),
              speaker: name.value,
            },
            nextId,
          ).room
        : kept;
    });
  }

  /** "Use in this room": on the speaker, and kept as the next version. One made from a
   *  measurement starts afresh: nothing of what the speaker played before is in it. */
  const use = (next: EqModel, measurementId?: string) =>
    change(async (id) => {
      const { tone, taste } = next;
      const fresh = !!measurementId;
      const now = await readRoomDsp(id);
      const version = {
        date: new Date().toISOString(),
        model: {
          ...withoutTaste(withoutTone(cloneModel(next))),
          enabled: true,
        },
        speaker: name.value,
        chain: fresh ? NO_CHAIN : chainWith(now, next),
        ...(!fresh && tone
          ? { tone: { bass: tone.bass, treble: tone.treble } }
          : {}),
        // only ever there when the user chose it, also after a measurement
        ...(taste ? { taste } : {}),
        ...(measurementId ? { measurementId } : {}),
        ...limited(
          fresh
            ? limitOf(
                room.value.measurements.find((m) => m.id === measurementId),
              )
            : (tone?.limit ?? taste?.limit),
        ),
      };
      if (!(await keepPlaying(id, now, measurementId, version))) return false;
      await putOn(id, versionModel(version), version.chain, name.value);
      let added: RoomVersion | undefined;
      const saved = await update((r) => {
        const result = addVersion(r, version);
        added = result.version;
        return result.room;
      });
      if (!saved || !added) return false;
      putVersion(added);
      toast.success($t("equalizer.room.used", [added.n, name.value]));
    });

  const switchBack = (entry: RoomEntry) =>
    change(async (id) => {
      const v = entry.version;
      if (!v) return;
      if (!(await keepPlaying(id, await readRoomDsp(id), entry.id)))
        return false;
      await putOn(id, versionModel(v), v.chain, name.value);
      putVersion(v);
      toast.success($t("equalizer.room.switched", [v.n, name.value]));
    });
  const switchToStart = () =>
    change(async (id) => {
      if (!(await keepPlaying(id, await readRoomDsp(id)))) return false;
      await putBackBefore(id, room.value);
      await read();
      showSpeaker();
      toast.success($t("equalizer.room.switched_before", [name.value]));
    });

  /** Bass and treble, and the taste, belong to the version in use: it is changed, not a new
   *  one made. */
  const setLayer = (layer: Pick<RoomVersion, "tone" | "taste">) =>
    change(async (id) => {
      const v = activeVersion.value;
      if (!v) return;
      const next = { ...v, ...layer };
      await putOn(id, versionModel(next), v.chain, name.value);
      const saved = await update((r) => ({
        ...r,
        versions: r.versions.map((x) =>
          x.id === v.id ? { ...x, ...layer } : x,
        ),
      }));
      if (!saved) return false;
      if (shownId.value === v.id) {
        if (!edited.value) {
          putVersion(next);
        } else {
          // Keep unsaved EQ band edits in the editor while updating only the saved tone/taste layer
          const patchLayer = (base: EqModel) =>
            versionModel({
              ...next,
              model: withoutTaste(withoutTone(cloneModel(base))),
            });
          try {
            opened.value = asText(
              patchLayer(JSON.parse(opened.value) as EqModel),
            );
          } catch {
            opened.value = asText(versionModel(next));
          }
          model.value = patchLayer(model.value);
        }
      }
    });
  const setTone = (bass: number, treble: number) =>
    setLayer({ tone: bass || treble ? { bass, treble } : undefined });
  const setTaste = (taste?: EqTaste) => setLayer({ taste });

  /** The speaker stands in another room: its versions are set apart, and no correction plays. */
  const moved = () =>
    change(async (id) => {
      if (!(await keepPlaying(id, await readRoomDsp(id)))) return false;
      if (active.value && active.value.kind !== "flat")
        await putOn(id, emptyModel(), NO_CHAIN, name.value);
      if (!(await update(archiveRoom))) return false;
      put(defaultModel());
      toast.success($t("equalizer.room.moved_done", [name.value]));
    });

  function show(entry: RoomEntry) {
    const v = entry.version;
    if (v) putVersion(v);
  }

  /** A new measurement; the first one also keeps what the speaker had until now. */
  const keepMeasurement = (m: RoomMeasurement, config: DSPConfig | null) => {
    const keep = activeVersion.value?.id;
    return update((r) =>
      addMeasurement(config ? keepBefore(r, config) : r, m, keep),
    );
  };
  const rename = (id: string, text: string) =>
    update((r) => renameEntry(r, id, text));
  const remove = (id: string) => update((r) => removeEntry(r, id));

  watch(
    // also once the speaker appears, when the page opened before the players were known
    [playerId, () => !!api.players[playerId.value]],
    () => void load(),
    { immediate: true },
  );
  // changed elsewhere (the speaker's settings, another device)
  let unsubscribe: (() => void) | undefined;
  onMounted(() => {
    unsubscribe = api.subscribe(
      EventType.PLAYER_DSP_CONFIG_UPDATED,
      (evt: { object_id?: string }) => {
        // one switched off for a moment (measuring, A/B) is put back by itself
        if (evt.object_id === playerId.value && !busy.value && !hasPendingDsp())
          void read().catch(() => undefined);
      },
    );
  });
  onBeforeUnmount(() => unsubscribe?.());

  return {
    rooms,
    room,
    entries,
    name,
    dsp,
    model,
    shownId,
    loading,
    busy,
    active,
    activeVersion,
    differs,
    read,
    put,
    use,
    switchBack,
    switchToStart,
    edited,
    showSpeaker,
    setTone,
    setTaste,
    moved,
    show,
    keepMeasurement,
    rename,
    remove,
  };
}
export type RoomPageState = ReturnType<typeof useRoomPage>;
