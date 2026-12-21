// Starting bedtime from the page: ask first when someone else listens in one of its rooms, run
// it for the user it plays as, remember tonight's choice for the rotation and where a playlist
// was, and say how it went.
// Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { $t } from "@/plugins/i18n";
import { ref } from "vue";
import { toast } from "vue-sonner";
import { userName } from "../owner";
import { takeovers } from "../scenes/run";
import type { Question } from "../scenes/useSceneRun";
import { nightOf, tonight, type Bedtime } from "./data";
import { withStart } from "./nightly";
import { chooseNew, type NewStart } from "./nightlyApi";
import { planBedtime, runBedtime } from "./run";
import { bedtimeStore } from "./store";
import { playAsNow } from "./usePlayAs";

export function useBedtimeRun() {
  const running = ref<string | null>(null);
  const question = ref<Question | null>(null);
  const nameOf = (id: string) => api.players[id]?.name ?? id;

  const ask = (title: string, text: string) =>
    new Promise<boolean>((resolve) => {
      question.value = {
        title,
        text,
        answer: (yes) => {
          question.value = null;
          resolve(yes);
        },
      };
    });

  /** Plays the setup; without `index`, tonight's choice. */
  async function play(b: Bedtime, index?: number) {
    if (running.value) return;
    const at = new Date();
    const pick = index ?? tonight(b, at);
    const choice = b.choices[pick];
    if (!choice) {
      toast.error($t("equalizer.house.bedtime.no_choice", [b.name]));
      return;
    }
    const plan = planBedtime(b, api.players);
    if (!plan.rooms.length) {
      toast.error($t("equalizer.house.bedtime.no_rooms_here", [b.name]));
      return;
    }
    const taken = takeovers(plan);
    if (taken.length) {
      const lines = await Promise.all(
        taken.map(async (t) =>
          $t("equalizer.house.scenes.someone_listens", [
            (await userName(t.userId)) ?? $t("equalizer.house.scenes.someone"),
            nameOf(t.playerId),
          ]),
        ),
      );
      const yes = await ask(
        $t("equalizer.house.scenes.take_over_title"),
        `${lines.join(" ")} ${$t("equalizer.house.scenes.take_over_question")}`,
      );
      if (!yes) return;
    }
    running.value = b.id;
    const night = nightOf(at);
    const user = playAsNow(b).user;
    try {
      let fresh: NewStart | null = null;
      if (choice.how === "new")
        fresh = await chooseNew(choice, user, night).catch((err: unknown) => {
          toast.warning(
            $t("equalizer.house.bedtime.new_failed", [
              (err as Error)?.message ?? String(err),
            ]),
          );
          return null;
        });
      const result = await runBedtime(b, pick, plan, nameOf, user, fresh);
      await bedtimeStore.update(
        (s) => ({
          ...s,
          setups: s.setups.map((x) =>
            x.id !== b.id
              ? x
              : {
                  ...x,
                  last: pick,
                  lastNight: night,
                  choices: x.choices.map((c) =>
                    c.uri !== choice.uri
                      ? c
                      : {
                          ...c,
                          lastTrack: result.lastTrack ?? c.lastTrack,
                          started: result.started
                            ? withStart(c.started, night, result.started)
                            : c.started,
                        },
                  ),
                },
          ),
        }),
        true,
      );
      const missing = [...plan.missing, ...result.failed];
      if (b.minutes && result.endsAt === null && !result.failed.length)
        toast.warning($t("equalizer.house.bedtime.timer_failed"));
      if (!missing.length)
        toast.success(
          b.minutes
            ? $t("equalizer.house.bedtime.played_timer", [
                choice.name,
                b.minutes,
              ])
            : $t("equalizer.house.bedtime.played", [choice.name]),
        );
      else
        toast.error(
          $t("equalizer.house.bedtime.played_partly", [
            choice.name,
            missing.map(nameOf).join(", "),
          ]),
        );
    } catch (err) {
      toast.error(
        $t("equalizer.house.bedtime.failed", [
          b.name,
          (err as Error)?.message ?? String(err),
        ]),
      );
    } finally {
      running.value = null;
    }
  }

  return { running, question, play, nameOf };
}
