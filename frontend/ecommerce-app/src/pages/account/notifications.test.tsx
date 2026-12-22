import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { listMyNotifications, unreadCount } from "@/api/notifications";
import { renderWithProviders } from "@/test/render";
import { NotificationsPage } from "./notifications";

vi.mock("@/api/notifications");

it("shows a message body as text, never as HTML", async () => {
  const body = 'Hi <img src="x" onerror="alert(1)">';
  vi.mocked(unreadCount).mockResolvedValue(0);
  vi.mocked(listMyNotifications).mockResolvedValue({
    content: [
      {
        id: "n-1",
        subject: "Welcome!",
        body,
        category: "ACCOUNT",
        status: "READ",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
  } as Awaited<ReturnType<typeof listMyNotifications>>);

  renderWithProviders(<NotificationsPage />);

  expect(await screen.findByText(body)).toBeInTheDocument();
  expect(document.querySelector("img")).toBeNull();
});
