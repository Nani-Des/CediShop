import { remindBookings } from "@/db/notify";
import { cronJob } from "@/lib/cron";

export const maxDuration = 300;

/** Every afternoon: texts customers whose confirmed booking is tomorrow. */
export const GET = cronJob("booking-reminders", () => remindBookings());
