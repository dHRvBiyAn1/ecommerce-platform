const target = process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8080";

// Only the backend's OAuth2 endpoints: /oauth2/redirect is a page of this app.
export default Object.fromEntries(
  ["/v1", "/api", "/.well-known", "/oauth2/authorization", "/login/oauth2"].map((path) => [
    path,
    { target, changeOrigin: true },
  ]),
);
