import { Component, input, model } from "@angular/core";
import { LucideX } from "@lucide/angular";

let nextId = 0;

/** A list of words. Enter or a comma adds what was typed. */
@Component({
  selector: "app-tag-input",
  imports: [LucideX],
  host: { class: "block" },
  template: `
    <input
      class="input"
      placeholder="Type and press Enter"
      enterkeyhint="done"
      [attr.list]="id"
      (keydown)="$any($event).key === ',' || $any($event).key === 'Enter' ? add($event) : null"
      (change)="add($event)"
    />
    <datalist [id]="id">
      @for (word of suggestions(); track word) {
        <option [value]="word"></option>
      }
    </datalist>
    @if (words().length) {
      <ul class="mt-2 flex flex-wrap gap-1.5">
        @for (word of words(); track word) {
          <li class="inline-flex h-7 animate-rise items-center gap-1 rounded-full bg-secondary pl-3 pr-1 text-xs font-medium">
            {{ word }}
            <button
              type="button"
              class="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
              [attr.aria-label]="'Remove ' + word"
              (click)="remove(word)"
            >
              <svg lucideX class="size-3"></svg>
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class TagInput {
  readonly words = model.required<string[]>();
  readonly suggestions = input<string[]>([]);
  protected readonly id = `words-${nextId++}`;

  protected add(event: Event) {
    event.preventDefault();
    const box = event.target as HTMLInputElement;
    const word = box.value.trim();
    box.value = "";
    if (word && !this.words().includes(word)) this.words.update((words) => [...words, word]);
  }

  protected remove(word: string) {
    this.words.update((words) => words.filter((w) => w !== word));
  }
}
