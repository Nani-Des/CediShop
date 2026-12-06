// Finds every *.test.ts under src/ and runs it with Node's test runner via tsx.
// (Shell globs like src/**/*.test.ts don't expand on Windows.)
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const files = readdirSync("src", { recursive: true })
  .filter((f) => f.endsWith(".test.ts"))
  .map((f) => join("src", f));

const { status } = spawnSync("npx", ["tsx", "--test", ...files], { stdio: "inherit", shell: true });
process.exit(status ?? 1);
