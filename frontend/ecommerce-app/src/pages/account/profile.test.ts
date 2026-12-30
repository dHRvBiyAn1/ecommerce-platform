import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { auth } from "@/stores/auth";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { ProfilePage } from "./profile";

it.each([
  { roles: ["ROLE_CUSTOMER"], mayBeEmpty: false },
  { roles: ["ROLE_CUSTOMER", "ROLE_SELLER"], mayBeEmpty: false },
  { roles: ["ROLE_SUPPORT"], mayBeEmpty: true },
  { roles: ["ROLE_CUSTOMER", "ROLE_ADMIN"], mayBeEmpty: true },
])("saves a profile without a mobile number for $roles: $mayBeEmpty", async ({ roles, mayBeEmpty }) => {
  auth.setAccessToken(`eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({ sub: "user-1", roles }))}.signature`);
  const user = { id: "user-1", email: "a@example.test", displayName: "Ada", phone: "+919876543210", roles };
  const sent: unknown[] = [];
  server.use(
    http.get("*/user/profile", () => HttpResponse.json({ data: user })),
    http.get("*/user/two-step", () => HttpResponse.json({ available: true, enabled: false, backupCodesLeft: 0 })),
    http.put("*/user/profile", async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: { ...user, phone: null } });
    }),
  );
  await open("/", [{ path: "", component: ProfilePage }]);

  await userEvent.clear(await screen.findByLabelText("Mobile number"));
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  if (mayBeEmpty) {
    await waitFor(() => expect(sent).toEqual([{ displayName: "Ada", phone: "", imageUrl: "" }]));
  } else {
    expect(await screen.findByText("Enter a valid mobile number")).toBeVisible();
    expect(sent).toHaveLength(0);
  }
});
