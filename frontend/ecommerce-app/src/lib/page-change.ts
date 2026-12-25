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

/** During the fade the browser gives a press to the whole page. This ends the fade and hands the click on. */
function passClicksOn(transition: ViewTransition) {
  const onPress = () => {
    transition.skipTransition();
    const onClick = (event: MouseEvent) => {
      if (event.target !== document.documentElement) return;
      document.elementFromPoint(event.clientX, event.clientY)?.dispatchEvent(new MouseEvent("click", event));
    };
    document.addEventListener("click", onClick, { once: true });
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
  if (before.routeConfig === after.routeConfig && router.currentNavigation()?.extras.replaceUrl) {
    return transition.skipTransition();
  }
  passClicksOn(transition);

  const id = [after, before].find((page) => page.routeConfig?.path === "products/:id")?.params["id"];
  latest = transition;
  move(id && photoOf(id));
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
        move(photo && photoOf(id));
      }),
    );
  // A quick next page change has its own photo by then.
  const done = () => latest === transition && move();
  transition.finished.then(done, done);
}
