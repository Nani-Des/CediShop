import { deleteUnusedPhotos } from "@/db/cleanup";
import { deleteOldRateLimits } from "@/db/rate-limit";
import { cronJob } from "@/lib/cron";

export const maxDuration = 300;

/** Nightly: deletes photos nothing uses any more, and used-up rate limits. */
export const GET = cronJob("clean-up", async () => {
  await deleteOldRateLimits();
  return deleteUnusedPhotos();
});
