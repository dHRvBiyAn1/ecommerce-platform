import { signal } from "@angular/core";

/**
 * State kept in localStorage as `{state, version}`. This is the format the earlier
 * React app wrote, so people stay signed in and keep their bag.
 */
export function persisted<T extends object>(
  key: string,
  initial: T,
  toSave: (state: T) => Partial<T> = (state) => state,
) {
  let saved: Partial<T> = {};
  try {
    saved = JSON.parse(localStorage.getItem(key) ?? "null")?.state ?? {};
  } catch {
    // Unreadable data counts as no data.
  }
  const state = signal<T>({ ...initial, ...saved });
  return {
    state: state.asReadonly(),
    patch(part: Partial<T>) {
      state.update((s) => ({ ...s, ...part }));
      localStorage.setItem(key, JSON.stringify({ state: toSave(state()), version: 0 }));
    },
  };
}
