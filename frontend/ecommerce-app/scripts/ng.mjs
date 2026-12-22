// Runs the Angular CLI with the VITE_* values from the shell or .env built into the app.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
const defines = ["VITE_API_BASE_URL", "VITE_STRIPE_PUBLISHABLE_KEY"].flatMap((name) => [
  "--define",
  `import.meta.env.${name}=${JSON.stringify(process.env[name] ?? "")}`,
]);
const { status } = spawnSync(
  process.execPath,
  ["node_modules/@angular/cli/bin/ng.js", ...process.argv.slice(2), ...defines],
  { stdio: "inherit" },
);
process.exit(status ?? 1);
