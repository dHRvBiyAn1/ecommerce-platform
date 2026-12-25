import { inject } from "@angular/core";
import { type ActivatedRouteSnapshot, Router, Scroll, type ViewTransitionInfo } from "@angular/router";
import { filter, take } from "rxjs";

function pageOf(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  return route.firstChild ? pageOf(route.firstChild) : route;
}

/** The photo of a product that is on the screen now, the one under the pointer first. */
function photoOf(productId: string): HTMLElement | undefined {
  const onScreen = [...document.querySelectorAll<HTMLElement>("[data-photo]")].filter((el) => {
    const { top, bottom, width } = el.getBoundingClientRect();
    return el.dataset["photo"] === productId && width > 0 && bottom > 0 && top < window.innerHeight;
  });
  return onScreen.find((el) => el.closest(".group")?.matches(":hover")) ?? onScreen[0];
}

/** The page change that runs now, and the photo that moves with it. Only one element may have the name at a time. */
let latest: ViewTransition | undefined;
let photo: HTMLElement | undefined;

function move(next?: HTMLElement) {
  photo?.style.removeProperty("view-transition-name");
  photo = next;
  photo?.style.setProperty("view-transition-name", "photo");
}

/** What was under the pointer when it was pressed during a fade. */
let pressed: Element | null = null;

/** Does what the browser does for a press: focus, and a click on what holds both the press and the release. */
function handOn(event: MouseEvent) {
  if (event.target !== document.documentElement) return;
  pressed?.closest<HTMLElement>("a, button, input, select, textarea, summary, [tabindex]")?.focus();
  let target = document.elementFromPoint(event.clientX, event.clientY);
  while (target && !target.contains(pressed)) target = target.parentElement;
  if (!target?.closest(":disabled")) target?.dispatchEvent(new MouseEvent("click", event));
}

/** During the fade the browser gives a press to the whole page. This ends the fade and hands the press on. */
function passClicksOn(transition: ViewTransition) {
  const onPress = (event: PointerEvent) => {
    transition.skipTransition();
    pressed = document.elementFromPoint(event.clientX, event.clientY);
    document.addEventListener("click", handOn, { once: true });
  };
  document.addEventListener("pointerdown", onPress, { once: true });
  const done = () => document.removeEventListener("pointerdown", onPress);
  transition.finished.then(done, done);
}

/** Runs when a page fades into the next one: a product's photo grows from the list into its page, and back. */
export function onPageChange({ transition, from, to }: ViewTransitionInfo) {
  const router = inject(Router);
  const [before, after] = [pageOf(from), pageOf(to)];
  // A filter, a colour or a page number changes the same page, which stays where it is.
  // Back and Forward also replace the address, but they do change the page.
  const navigation = router.currentNavigation();
  if (
    before.routeConfig === after.routeConfig &&
    navigation?.extras.replaceUrl &&
    navigation.trigger !== "popstate"
  ) {
    return transition.skipTransition();
  }
  passClicksOn(transition);

  const id = [after, before]
    .filter((page) => page.routeConfig?.path === "products/:id")
    .map((page): string => page.params["id"])
    .find(photoOf);
  latest = transition;
  move(id ? photoOf(id) : undefined);
  router.events
    .pipe(
      filter((e) => e instanceof Scroll),
      take(1),
    )
    // The router scrolls right after this event, and only then it is clear what is on the screen.
    .subscribe(() =>
      queueMicrotask(() => {
        // The page moves as a whole, so its parts do not rise one by one as well.
        for (const animation of document.getAnimations()) {
          if ((animation.effect as KeyframeEffect).target?.matches(".stagger > *")) animation.finish();
        }
        move(photo && id ? photoOf(id) : undefined);
      }),
    );
  // A quick next page change has its own photo by then.
  const done = () => latest === transition && move();
  transition.finished.then(done, done);
}
