import { createHash, timingSafeEqual } from "node:crypto";
import { reportError } from "./monitoring/report";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Wraps a timed job (schedule: vercel.json). Vercel sends
 * `Authorization: Bearer $CRON_SECRET`; anyone else gets a 401.
 */
export function cronJob(name: string, run: () => Promise<object>) {
  return async function GET(request: Request) {
    const secret = process.env.CRON_SECRET;
    const given = request.headers.get("authorization") ?? "";
    if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return new Response("Unauthorized", { status: 401 });
    try {
      return Response.json(await run());
    } catch (err) {
      await reportError(`cron/${name}`, err);
      return Response.json({ error: "failed" }, { status: 500 });
    }
  };
}
