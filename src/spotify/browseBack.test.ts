import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { browseUp } from "./browseBack";

const page = { template: "<i />" };
const makeRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: page },
      { path: "/browse", name: "browse", component: page },
    ],
  });
const settle = () => new Promise((r) => setTimeout(r, 20));

describe("browseUp", () => {
  it("opens the parent folder", async () => {
    const router = makeRouter();
    const path = "filesystem_local--x://Rock/Queen";
    await router.push({ name: "browse", query: { path } });
    browseUp(router, path);
    await settle();
    expect(router.currentRoute.value.query.path).toBe(
      "filesystem_local--x://Rock",
    );
  });

  it("opens the browse root from a music source's top level", async () => {
    const router = makeRouter();
    const path = "filesystem_local--x://";
    await router.push({ name: "browse", query: { path } });
    browseUp(router, path);
    await settle();
    expect(router.currentRoute.value.name).toBe("browse");
    expect(router.currentRoute.value.query.path).toBeUndefined();
  });
});
