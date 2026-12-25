import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { ErrorEvent } from "@sentry/nextjs";
import { cronJob } from "./cron";
import { publicIdOf } from "./images";
import { customerReminderSms } from "./messages";
import { scrubEvent, scrubText } from "./monitoring/scrub";
import { isOurProblem, isTemporary, MAX_ATTEMPTS, retryDelay, SendError } from "./send-error";

describe("error reports carry no personal details", () => {
  it("hides contact details, links and query values", () => {
    const text = scrubText(
      "esi@example.com 0241234567 +233 24 123 4567 /order/1f0c-22?placed=1 https://app.x.com/invite/Ab_c9 /login?code=abc insert into x\nparams: Esi Mensah,Room 214",
    );
    assert.equal(text, "[email] [phone] [phone] /order/[id] https://app.x.com/invite/[id] /login insert into x\nparams: [hidden]");
  });
  it("leaves ordinary numbers and code alone", () => {
    for (const s of ["total 4500 at 1734600000000", "db/orders.ts:173:12", "Cannot read properties of undefined (reading 'id')", "a ? b : c"]) assert.equal(scrubText(s), s);
  });
  it("drops the person and the request, keeps the error", () => {
    const event = {
      type: undefined,
      user: { ip_address: "1.2.3.4" },
      breadcrumbs: [{ message: "clicked" }],
      extra: { form: "Esi" },
      request: { url: "https://shop.x.com/order/abc?reference=1", method: "POST", headers: { cookie: "secret" }, data: "phone=1", cookies: { a: "b" } },
      exception: { values: [{ type: "Error", value: "no 0241234567", stacktrace: { frames: [{ filename: "a.ts", lineno: 3, vars: { phone: "0241234567" } }] } }] },
      contexts: { nextjs: { request_path: "/order/abc?x=1" } },
    } as unknown as ErrorEvent;
    assert.deepEqual(JSON.parse(JSON.stringify(scrubEvent(event))), {
      request: { url: "https://shop.x.com/order/[id]", method: "POST" },
      exception: { values: [{ type: "Error", value: "no [phone]", stacktrace: { frames: [{ filename: "a.ts", lineno: 3 }] } }] },
      contexts: { nextjs: { request_path: "/order/[id]" } },
    });
  });
});

it("retries only what can still work, with a limit", () => {
  assert.ok(isTemporary(new TypeError("fetch failed")) && isTemporary(new SendError("x", 503)) && isTemporary(new SendError("x", 429)));
  assert.ok(!isTemporary(new SendError("Invalid recipient", 422)) && !isTemporary(new SendError("Invalid key", 401)));
  assert.ok(isOurProblem(new SendError("No credit", 402)) && !isOurProblem(new SendError("Invalid recipient", 422)));
  assert.deepEqual([1, 2, 3, MAX_ATTEMPTS].map(retryDelay), [5, 20, 60, null]);
});

it("publicIdOf undoes a Cloudinary address", () => {
  assert.equal(publicIdOf("https://res.cloudinary.com/c/image/upload/v17/cedishop/t1/products/a-b_1.jpg"), "cedishop/t1/products/a-b_1");
  assert.equal(publicIdOf("https://example.com/a.jpg"), null);
});

it("reminder text", () => {
  const booking = { when: "Sat 19 Dec, 10:00", where: "Legon Hall" };
  const text = customerReminderSms("Kofi Bakes", { items: [{ name: "Cake class", quantity: 1, unitPriceMinor: 1 }], booking }, "0241234567");
  assert.equal(text, "Kofi Bakes: reminder of Cake class tomorrow, Sat 19 Dec, 10:00. Where: Legon Hall. Can't make it? Call 0241234567");
});

it("timed jobs only run with the secret", async () => {
  const GET = cronJob("test", async () => ({ ran: true }));
  const call = (authorization?: string) => GET(new Request("http://x/", { headers: authorization ? { authorization } : {} }));
  const before = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    assert.equal((await call("Bearer undefined")).status, 401);
    process.env.CRON_SECRET = "s3cret";
    assert.equal((await call()).status, 401);
    assert.equal((await call("Bearer wrong")).status, 401);
    assert.deepEqual(await (await call("Bearer s3cret")).json(), { ran: true });
  } finally {
    if (before === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = before;
  }
});

it("every scheduled job exists, and every job is scheduled", () => {
  const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string }[] };
  assert.deepEqual(crons.map((c) => c.path.replace("/api/cron/", "")).sort(), readdirSync("src/app/api/cron").sort());
});

/** Anyone on the internet can call a Server Action directly, whatever the page shows. */
it("every dashboard and admin action checks who is asking", () => {
  const PUBLIC = new Set(["signup", "login", "signInWithGoogle", "logout", "requestPasswordReset", "signInForInvite", "adminLogin", "adminLogout"]);
  let checked = 0;
  for (const dir of ["src/app/app", "src/app/admin"]) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith("actions.ts"))) {
      const [, ...actions] = readFileSync(join(dir, file), "utf8").split(/^export async function /m);
      for (const action of actions) {
        const name = action.match(/^\w+/)![0];
        if (PUBLIC.has(name)) continue;
        checked++;
        assert.match(action, /await require(Shop|Owner|User|Admin|AdminPassword)\(\)/, `${file}: ${name}`);
      }
    }
  }
  assert.ok(checked > 30, String(checked));
});
