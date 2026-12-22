import { Component, input } from "@angular/core";
import { LucideMoon, LucideSun } from "@lucide/angular";
import { isDark, toggleTheme } from "@/lib/theme";

@Component({
  selector: "app-theme-toggle",
  imports: [LucideMoon, LucideSun],
  template: `
    <button
      type="button"
      class="btn btn-ghost btn-icon"
      [class]="buttonClass()"
      (click)="toggle()"
      [attr.aria-label]="isDark() ? 'Switch to light theme' : 'Switch to dark theme'"
      [title]="isDark() ? 'Light mode' : 'Dark mode'"
    >
      <svg lucideSun class="transition-all" [class]="isDark() ? 'scale-0 -rotate-90' : 'scale-100 rotate-0'"></svg>
      <svg
        lucideMoon
        class="absolute transition-all"
        [class]="isDark() ? 'scale-100 rotate-0' : 'scale-0 rotate-90'"
      ></svg>
    </button>
  `,
})
export class ThemeToggle {
  readonly buttonClass = input("");
  protected readonly isDark = isDark;
  protected readonly toggle = toggleTheme;
}
