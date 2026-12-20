<template>
  <section class="flex flex-col gap-3 rounded-lg border bg-card p-4">
    <div>
      <h2 class="m-0 text-lg font-bold">
        {{ $t("equalizer.compare.title") }}
      </h2>
      <p class="m-0 mt-0.5 text-sm text-muted-foreground">
        {{ $t("equalizer.compare.help") }}
      </p>
    </div>

    <div
      v-for="warning in warnings"
      :key="warning"
      class="flex gap-2 rounded-md bg-amber-500/10 p-3 text-sm"
    >
      <TriangleAlert
        class="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
      />
      <p class="m-0">{{ warning }}</p>
    </div>

    <ul class="m-0 grid list-none gap-1 p-0 sm:grid-cols-2">
      <li v-for="c in choices" :key="c.m.id" class="min-w-0">
        <label
          class="flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
        >
          <Checkbox
            :model-value="chosen.includes(c.m.id)"
            :disabled="!chosen.includes(c.m.id) && chosen.length >= MAX_CURVES"
            @update:model-value="toggle(c.m.id, $event === true)"
          />
          <span class="min-w-0">
            <span class="block truncate font-medium">{{ c.title }}</span>
            <span class="block truncate text-xs text-muted-foreground">
              {{ formatDate(c.m.date) }} · {{ measurementDetails(c.m) }}
            </span>
          </span>
        </label>
      </li>
    </ul>

    <template v-if="picked.length > 1">
      <MeasureGraph :freqs="RESPONSE_FREQS" :curves="curves" />
      <ul class="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        <li v-for="b in bands" :key="b.band">
          <span class="font-semibold">{{
            $t(`equalizer.compare.band_${b.band}`)
          }}</span>
          {{
            $t(`equalizer.compare.${b.agreement}`, [
              formatFreq(b.worst.freq),
              num(b.worst.db),
            ])
          }}
        </li>
      </ul>
      <p v-if="verdict" class="m-0 rounded-md bg-muted/50 p-3 text-sm">
        {{ $t(`equalizer.compare.means_${verdict}`) }}
      </p>
      <div v-if="pair" class="rounded-md border p-3 text-sm">
        <p class="m-0">
          {{ $t("equalizer.compare.profile_offer", [pair.device.device]) }}
        </p>
        <Button class="mt-2" variant="secondary" size="sm" @click="makeProfile">
          <Mic class="size-4" />
          {{ $t("equalizer.compare.profile_make", [pair.device.device]) }}
        </Button>
      </div>
    </template>
    <p v-else class="m-0 text-sm text-muted-foreground">
      {{ $t("equalizer.compare.choose") }}
    </p>

    <ul v-if="profiles.length" class="m-0 flex list-none flex-col gap-2 p-0">
      <li
        v-for="[key, profile] in profiles"
        :key="key"
        class="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm"
      >
        <label class="flex min-w-48 flex-1 items-center gap-3">
          <Switch
            :model-value="profile.enabled"
            @update:model-value="
              emit('profile', key, { ...profile, enabled: $event })
            "
          />
          <span>
            {{ $t("equalizer.compare.profile_of", [nameOfDevice(key)]) }}
            <span class="block text-xs text-muted-foreground">{{
              $t("equalizer.compare.profile_help")
            }}</span>
          </span>
        </label>
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="$t('equalizer.delete')"
          @click="emit('profile', key, null)"
        >
          <Trash2 class="size-4" />
        </Button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { Mic, Trash2, TriangleAlert } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { formatFreq, num } from "../format";
import { RESPONSE_FREQS } from "../measure/analysis";
import { compareCurves, conclusion, levelled } from "../measure/compare";
import MeasureGraph, { type GraphCurve } from "../measure/MeasureGraph.vue";
import {
  correctedDb,
  deriveProfile,
  deviceKey,
  sharedSigns,
  type MicProfile,
} from "../measure/micProfile";
import { formatDate, measurementDetails } from "./describe";
import type { RoomMeasurement, RoomsState } from "./roomData";

const props = defineProps<{ playerId: string; state: RoomsState }>();
const emit = defineEmits<{
  profile: [key: string, profile: MicProfile | null];
}>();

const STYLES = [
  { class: "stroke-primary" },
  { class: "stroke-amber-500", dash: "6 3" },
  { class: "stroke-fuchsia-500", dash: "2 3" },
  { class: "stroke-foreground/70", dash: "10 4" },
];
const MAX_CURVES = STYLES.length;

interface Choice {
  m: RoomMeasurement;
  room: string;
  title: string;
}
const roomName = (id: string) => api.players[id]?.name ?? id;
/** this room's measurements first, then the other rooms', each newest first */
const choices = computed<Choice[]>(() =>
  Object.entries(props.state.rooms)
    .sort(
      ([a], [b]) =>
        Number(b === props.playerId) - Number(a === props.playerId) ||
        roomName(a).localeCompare(roomName(b)),
    )
    .flatMap(([room, data]) =>
      [...data.measurements]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((m) => {
          const n = data.versions.find((v) => v.measurementId === m.id)?.n;
          return {
            m,
            room,
            title: [
              roomName(room),
              m.name || (n ? $t("equalizer.room.version", [n]) : ""),
              m.archived ? $t("equalizer.room.archived") : "",
            ]
              .filter(Boolean)
              .join(" · "),
          };
        }),
    ),
);

const chosen = ref<string[]>([]);
watch(
  () => props.playerId,
  () => {
    chosen.value = choices.value
      .filter((c) => c.room === props.playerId && !c.m.archived)
      .slice(0, 2)
      .map((c) => c.m.id);
  },
  { immediate: true },
);
function toggle(id: string, on: boolean) {
  chosen.value = on
    ? [...chosen.value, id]
    : chosen.value.filter((x) => x !== id);
}
const picked = computed(() =>
  choices.value.filter((c) => chosen.value.includes(c.m.id)),
);
const shown = computed(() =>
  picked.value.map((c) => correctedDb(c.m, props.state.mics)),
);
const curves = computed<GraphCurve[]>(() =>
  levelled(shown.value).map((db, i) => ({
    key: picked.value[i].m.id,
    label: [picked.value[i].title, picked.value[i].m.device]
      .filter(Boolean)
      .join(" · "),
    db,
    ...STYLES[i],
  })),
);
const bands = computed(() => compareCurves(shown.value));
const sameSpeaker = computed(
  () => new Set(picked.value.map((c) => c.room)).size === 1,
);
const verdict = computed(() => conclusion(bands.value, sameSpeaker.value));

// ---------- a device's own error, from a calibrated microphone in the same spot ----------
const pair = computed(() => {
  if (picked.value.length !== 2 || !sameSpeaker.value) return null;
  const reference = picked.value.find((c) => c.m.calibrated)?.m;
  const device = picked.value.find((c) => !c.m.calibrated)?.m;
  return reference && device?.device ? { reference, device } : null;
});
function makeProfile() {
  if (!pair.value) return;
  const { device, reference } = pair.value;
  const result = deriveProfile(device.db, reference.db);
  if (!result.ok) {
    toast.error($t("equalizer.compare.profile_refused"));
    return;
  }
  emit("profile", deviceKey(device.device), {
    points: result.points,
    date: new Date().toISOString(),
    enabled: true,
  });
  toast.success($t("equalizer.compare.profile_made", [device.device]));
}
const profiles = computed(() => Object.entries(props.state.mics));
const nameOfDevice = (key: string) =>
  choices.value.find((c) => deviceKey(c.m.device) === key)?.m.device ?? key;

// ---------- the same signs in several rooms ----------
const warnings = computed(() => {
  const byDevice = new Map<string, { name: string; rooms: Choice[] }>();
  for (const c of choices.value) {
    if (c.m.calibrated || c.m.archived) continue;
    const key = deviceKey(c.m.device);
    const group = byDevice.get(key) ?? { name: c.m.device, rooms: [] };
    // the newest of each room
    if (!group.rooms.some((x) => x.room === c.room)) group.rooms.push(c);
    byDevice.set(key, group);
  }
  return [...byDevice.values()].flatMap(({ name, rooms }) => {
    if (!rooms.some((c) => c.room === props.playerId)) return [];
    const signs = sharedSigns(
      rooms.map((c) => correctedDb(c.m, props.state.mics)),
    );
    const device = name || $t("equalizer.compare.unknown_device");
    return [
      ...(signs.peak
        ? [
            $t(
              signs.peak.ceiling
                ? "equalizer.compare.sign_peak_ceiling"
                : "equalizer.compare.sign_peak",
              [rooms.length, device, formatFreq(signs.peak.freq)],
            ),
          ]
        : []),
      ...(signs.trebleDrop
        ? [
            $t("equalizer.compare.sign_treble", [
              rooms.length,
              device,
              num(signs.trebleDrop),
            ]),
          ]
        : []),
    ];
  });
});
</script>
