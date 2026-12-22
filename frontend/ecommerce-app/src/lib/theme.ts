import { computed, signal } from "@angular/core";

const STORAGE_KEY = "ecom-theme";
const system = window.matchMedia("(prefers-color-scheme: dark)");
const systemDark = signal(system.matches);
system.addEventListener("change", (e) => systemDark.set(e.matches));

const theme = signal(localStorage.getItem(STORAGE_KEY));

export const isDark = computed(() => (theme() === "light" || theme() === "dark" ? theme() === "dark" : systemDark()));

export function toggleTheme() {
  const next = isDark() ? "light" : "dark";
  theme.set(next);
  localStorage.setItem(STORAGE_KEY, next);
}

export function applyTheme() {
  const root = document.documentElement;
  root.classList.toggle("dark", isDark());
  root.style.colorScheme = isDark() ? "dark" : "light";
}
