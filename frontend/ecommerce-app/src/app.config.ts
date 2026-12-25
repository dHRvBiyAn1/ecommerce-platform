import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from "@angular/core";
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withViewTransitions } from "@angular/router";
import { QueryClient, provideTanStackQuery } from "@tanstack/angular-query";
import { onPageChange } from "@/lib/page-change";
import { routes } from "./app.routes";

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: "enabled" }),
      withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated: onPageChange }),
    ),
    provideTanStackQuery(
      () =>
        new QueryClient({
          defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 } },
        }),
    ),
  ],
};
