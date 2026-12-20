// Starting a scene from the page: ask first when someone else listens in one of its rooms, then
// run it and show how each room went. Claude AI, 2026-12-20.
import { api } from "@/plugins/api";
import { Scope } from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { ref } from "vue";
import { toast } from "vue-sonner";
import { useRooms } from "../../rooms/useRooms";
import { userName } from "../owner";
import type { Scene } from "./data";
import { planScene, runScene, takeovers, type SceneRun } from "./run";

export interface Question {
  title: string;
  text: string;
  answer: (yes: boolean) => void;
}

export function useSceneRun() {
  const { state: rooms } = useRooms();
  const runs = ref<Record<string, SceneRun>>({});
  const running = ref<string | null>(null);
  const question = ref<Question | null>(null);

  const nameOf = (id: string) =>
    api.players[id]?.name ?? rooms.value.rooms[id]?.name ?? id;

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

  async function play(scene: Scene) {
    if (running.value) return;
    const plan = planScene(scene, api.players);
    if (!plan.rooms.length) {
      toast.error($t("equalizer.house.scenes.no_rooms_here", [scene.name]));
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
    running.value = scene.id;
    try {
      const run = await runScene(scene, plan, {
        rooms: rooms.value.rooms,
        canChangeSound: authManager.hasScope(Scope.CONFIG_PLAYERS_WRITE),
        nameOf,
        report: (r) => (runs.value = { ...runs.value, [scene.id]: r }),
      });
      const failed = Object.entries(run).filter(
        ([, r]) => r.state === "failed",
      );
      if (!failed.length)
        toast.success($t("equalizer.house.scenes.played", [scene.name]));
      else
        toast.error(
          $t("equalizer.house.scenes.played_partly", [
            scene.name,
            failed.map(([id]) => nameOf(id)).join(", "),
          ]),
        );
    } catch (err) {
      toast.error(
        $t("equalizer.house.scenes.failed", [
          scene.name,
          (err as Error)?.message ?? String(err),
        ]),
      );
    } finally {
      running.value = null;
    }
  }

  const forget = (sceneId: string) => {
    const { [sceneId]: _gone, ...rest } = runs.value;
    runs.value = rest;
  };

  return { runs, running, question, play, forget, nameOf };
}
