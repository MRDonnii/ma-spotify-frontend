import { parentBrowsePath } from "@/helpers/browse_path";
import type { Router } from "vue-router";

/** Goes one folder up in Browse. When the parent is also the page the user came from, it is a
 *  real "back", which keeps the parent's scroll position. */
export function browseUp(router: Router, path: string) {
  const parent = parentBrowsePath(path);
  const target =
    parent === "root"
      ? { name: "browse" }
      : { name: "browse", query: { path: parent } };
  const previous = router.options.history.state.back;
  if (
    typeof previous === "string" &&
    previous === router.resolve(target).fullPath
  )
    router.back();
  else void router.push(target);
}
