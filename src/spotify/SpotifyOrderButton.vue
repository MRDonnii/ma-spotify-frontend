<template>
  <div class="sp-order">
    <Button variant="secondary" size="sm" :disabled="busy" @click="apply">
      <ListRestart class="size-4" />
      {{ $t("spotify.use_spotify_order") }}
    </Button>
  </div>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { DISCOVER_ROWS_PREFERENCE_KEY } from "@/components/discover/utils/discoverRows";
import { readRowsConfig, writeRowsConfig } from "@/helpers/rowsConfig";
import { $t } from "@/plugins/i18n";
import { ListRestart } from "@lucide/vue";
import { ref } from "vue";
import { toast } from "vue-sonner";
import { spotifyOrderConfig } from "./homeRows";

const props = defineProps<{ availableIds: string[] }>();
const busy = ref(false);

/** Writes Spotify's order (and switches its rows on) through the same
 *  preference the row editor uses, so it can always be reset this way. */
async function apply() {
  busy.value = true;
  try {
    const cfg = readRowsConfig(DISCOVER_ROWS_PREFERENCE_KEY);
    await writeRowsConfig(
      DISCOVER_ROWS_PREFERENCE_KEY,
      spotifyOrderConfig(cfg, props.availableIds),
    );
    toast.success($t("spotify.spotify_order_applied"));
  } catch {
    toast.error($t("spotify.spotify_order_failed"));
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.sp-order {
  display: flex;
  justify-content: flex-end;
  padding: 0 28px 16px;
}
@media (max-width: 600px) {
  .sp-order {
    padding: 0 16px 12px;
  }
}
</style>
