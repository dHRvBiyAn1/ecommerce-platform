import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { browserName } from "@/lib/browser-name";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { LoginList } from "./login-list";

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1 (KHTML, like Gecko) Version/19.0 Safari/604.1";

const login = (id: string, userAgent: string, current = false) => ({ id, userAgent, current, lastUsedAt: "2026-12-24T10:00:00" });

it("names browsers", () => {
  expect(browserName(WINDOWS)).toBe("Chrome on Windows");
  expect(browserName(`${WINDOWS} Edg/140.0`)).toBe("Edge on Windows");
  expect(browserName(IPHONE)).toBe("Safari on iPhone");
  expect(browserName("curl/8")).toBe("Unknown browser");
});

it("signs out one device, then all others, but offers no button for this one", async () => {
  let logins = [login("a", WINDOWS, true), login("b", IPHONE), login("c", "curl/8")];
  server.use(
    http.get("*/api/user/sessions", () => HttpResponse.json(logins)),
    http.delete("*/api/user/sessions/b", () => {
      logins = logins.filter((l) => l.id !== "b");
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete("*/api/user/sessions", () => {
      logins = logins.filter((l) => l.current);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  await open("/", [{ path: "", component: LoginList }]);

  const mine = (await screen.findByText("This device")).closest("li")!;
  expect(mine).toHaveTextContent("Chrome on Windows");
  expect(within(mine).queryByRole("button")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Sign out Safari on iPhone" }));
  await waitFor(() => expect(screen.queryByText("Safari on iPhone")).toBeNull());
  await userEvent.click(screen.getByRole("button", { name: "Sign out all other devices" }));
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(1));
  expect(screen.queryByRole("button")).toBeNull();
});

it("lets an admin end the logins of a user", async () => {
  let logins = [login("a", WINDOWS)];
  server.use(
    http.get("*/api/admin/users/ada/sessions", () => HttpResponse.json(logins)),
    http.delete("*/api/admin/users/ada/sessions", () => {
      logins = [];
      return new HttpResponse(null, { status: 204 });
    }),
  );
  await open("/ada", [{ path: ":userId", component: LoginList }]);

  await userEvent.click(await screen.findByRole("button", { name: "Sign out everywhere" }));
  expect(await screen.findByText("Not signed in anywhere.")).toBeVisible();
});
