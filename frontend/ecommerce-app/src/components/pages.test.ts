import { expect, it } from "vitest";
import { pageNumbers } from "./pages";

it("always shows the first, the last and the pages around the open one", () => {
  const text = (current: number, total: number) =>
    pageNumbers(current, total)
      .map((n) => (n === null ? "…" : n + 1))
      .join(" ");
  expect(text(0, 1)).toBe("1");
  expect(text(4, 5)).toBe("1 2 3 4 5");
  expect(text(0, 27)).toBe("1 2 3 4 5 … 27");
  expect(text(9, 27)).toBe("1 … 9 10 11 … 27");
  expect(text(26, 27)).toBe("1 … 23 24 25 26 27");
});
