import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { routes } from "@/app.routes";
import { open } from "@/test/open";

it("opens from the sign-in page and says that no email can be sent yet", async () => {
  await open("/login", routes);
  await userEvent.click(screen.getByRole("link", { name: "Forgot password?" }));

  expect(await screen.findByRole("heading", { name: "Forgot password?" })).toBeVisible();
  expect(screen.getByText(/We cannot send reset emails yet/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Send link" })).toBeDisabled();
});
