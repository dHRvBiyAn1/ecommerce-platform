import { screen, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { ProfilePage } from "@/pages/account/profile";
import { open } from "@/test/open";
import { server } from "@/test/server";

let status: { available: boolean; enabled: boolean; backupCodesLeft: number };
let hasPassword: boolean;
let sent: unknown[];

beforeEach(() => {
  status = { available: true, enabled: false, backupCodesLeft: 0 };
  hasPassword = true;
  sent = [];
  const answer = (path: string, body?: () => object) =>
    http.post(`*/user/two-step/${path}`, async ({ request }) => {
      sent.push({ [path]: await request.json() });
      return body ? HttpResponse.json(body()) : new HttpResponse(null, { status: 204 });
    });
  server.use(
    http.get("*/user/profile", () => HttpResponse.json({ data: { id: "user-1", email: "a@example.test", hasPassword } })),
    http.get("*/user/two-step", () => HttpResponse.json(status)),
    answer("setup", () => ({ secret: "ABCDEFGHIJKLMNOP", link: "otpauth://totp/x", qrCode: "data:image/svg+xml;base64,AA==" })),
    answer("enable", () => {
      status = { available: true, enabled: true, backupCodesLeft: 10 };
      return { codes: ["AAAA-BBBB-CCCC-DDDD", "EEEE-FFFF-GGGG-HHHH"] };
    }),
    answer("disable", () => {
      status = { available: true, enabled: false, backupCodesLeft: 0 };
      return {};
    }),
  );
});

async function openCard() {
  await open("/", [{ path: "", component: ProfilePage }]);
  await userEvent.click(await screen.findByRole("tab", { name: "Security" }));
  return within(await screen.findByRole("region", { name: "Two-step login" }));
}

it("switches two-step login on, shows the backup codes once, and off again", async () => {
  const card = await openCard();
  await userEvent.type(card.getByLabelText("Your password"), "secret-pass");
  await userEvent.click(card.getByRole("button", { name: "Set up" }));

  expect(await card.findByRole("img", { name: /QR code/ })).toHaveAttribute("src", expect.stringContaining("data:image/svg+xml"));
  expect(card.getByText("ABCD EFGH IJKL MNOP")).toBeVisible();
  expect(card.getByRole("link", { name: /on this phone/ })).toHaveAttribute("href", "otpauth://totp/x");
  await userEvent.type(card.getByLabelText("Code from the app"), "123456");
  await userEvent.click(card.getByRole("button", { name: "Switch on" }));

  expect(await card.findByText("AAAA-BBBB-CCCC-DDDD")).toBeVisible();
  // A look at another tab does not lose the codes. They cannot be shown again.
  await userEvent.click(screen.getByRole("tab", { name: "My devices" }));
  await userEvent.click(screen.getByRole("tab", { name: "Security" }));
  expect(card.getByText("AAAA-BBBB-CCCC-DDDD")).toBeVisible();
  await userEvent.click(card.getByRole("button", { name: "I have saved them" }));
  expect(card.queryByText("AAAA-BBBB-CCCC-DDDD")).toBeNull();
  expect(await card.findByText(/10 backup codes left/)).toBeVisible();

  await userEvent.type(card.getByLabelText("Code from the app"), "654321");
  await userEvent.click(card.getByRole("button", { name: "Switch off" }));
  expect(await card.findByRole("button", { name: "Set up" })).toBeVisible();
  expect(sent).toEqual([{ setup: { password: "secret-pass" } }, { enable: { code: "123456" } }, { disable: { code: "654321" } }]);
});

it("does not ask for a password that a Google account does not have", async () => {
  hasPassword = false;
  const card = await openCard();
  expect(card.queryByLabelText("Your password")).toBeNull();
  await userEvent.click(card.getByRole("button", { name: "Set up" }));
  expect(await card.findByRole("img", { name: /QR code/ })).toBeVisible();
  expect(sent).toEqual([{ setup: {} }]);
});

it("is not offered when the server cannot do it", async () => {
  status = { available: false, enabled: false, backupCodesLeft: 0 };
  hasPassword = false;
  await open("/", [{ path: "", component: ProfilePage }]);
  await screen.findByRole("tab", { name: "My devices" });
  expect(screen.queryByRole("tab", { name: "Security" })).toBeNull();
});

it("can still be switched off when the server lost its key", async () => {
  status = { available: false, enabled: true, backupCodesLeft: 3 };
  hasPassword = false;
  const card = await openCard();
  await userEvent.type(card.getByLabelText("Code from the app"), "AAAA-BBBB-CCCC-DDDD");
  await userEvent.click(card.getByRole("button", { name: "Switch off" }));
  await vi.waitFor(() => expect(sent).toEqual([{ disable: { code: "AAAA-BBBB-CCCC-DDDD" } }]));
});
