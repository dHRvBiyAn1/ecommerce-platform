import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { type Route, type Routes, provideRouter, withComponentInputBinding } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { QueryClient, provideTanStackQuery } from "@tanstack/angular-query";

/** A signed-in customer. The signature is not checked in the browser. */
export const CUSTOMER_TOKEN = "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyLTEifQ.signature";

@Component({ template: "{{ text() }}" })
class TextPage {
  readonly text = input("");
}

/** A page that only shows a text, for the place a test should end up at. */
export const textPage = (path: string, text: string): Route => ({ path, component: TextPage, data: { text } });

/** Opens a page at an address, as the router does in the app. */
export function open(url: string, routes: Routes) {
  TestBed.configureTestingModule({
    providers: [provideRouter(routes, withComponentInputBinding()), provideTanStackQuery(() => new QueryClient())],
  });
  return RouterTestingHarness.create(url);
}
