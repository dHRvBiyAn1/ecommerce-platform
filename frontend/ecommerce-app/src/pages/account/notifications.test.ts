import { screen } from "@testing-library/dom";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { NotificationsPage } from "./notifications";

it("shows a message body as text, never as HTML", async () => {
  const body = 'Hi <img src="x" onerror="alert(1)">';
  const content = [{ id: "n-1", subject: "Welcome!", body, category: "ACCOUNT", status: "READ" }];
  server.use(
    http.get("*/unread*", () => HttpResponse.json({ data: 0 })),
    http.get("*/notifications*", () => HttpResponse.json({ content, data: { content } })),
  );

  await open("/", [{ path: "", component: NotificationsPage }]);

  expect(await screen.findByText(body)).toBeInTheDocument();
  expect(document.querySelector("img")).toBeNull();
});
