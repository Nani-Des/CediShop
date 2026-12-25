import "./load-env";
import { asc, eq } from "drizzle-orm";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { supabaseAdmin } from "./supabase-admin";

/**
 * Who may open admin.cedishop.online. Only this script can change it:
 *   npm run admin -- list
 *   npm run admin -- grant you@example.com     (the account must exist already)
 *   npm run admin -- revoke you@example.com
 *   npm run admin -- reset-2fa you@example.com (lost phone: set up two-step login again)
 */
async function main() {
  const [command, rawEmail] = process.argv.slice(2);
  if (command === "list") {
    const rows = await db.select({ email: users.email }).from(users).where(eq(users.isAdmin, true)).orderBy(asc(users.email));
    console.log(rows.length ? rows.map((r) => r.email).join("\n") : "No admins yet.");
    return;
  }
  if ((command !== "grant" && command !== "revoke" && command !== "reset-2fa") || !rawEmail) {
    throw new Error("Usage: npm run admin -- list | grant <email> | revoke <email> | reset-2fa <email>");
  }
  const email = rawEmail.trim().toLowerCase();
  if (command === "reset-2fa") {
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (!user) throw new Error(`No CediShop account uses ${email}.`);
    const admin = supabaseAdmin();
    if (!admin) throw new Error("SUPABASE_SECRET_KEY is not set.");
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: user.id });
    if (error) throw error;
    for (const f of data.factors) {
      const removed = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: user.id });
      if (removed.error) throw removed.error;
    }
    console.log(`✔ Two-step login is reset for ${email}. They set it up again at their next admin login.`);
    return;
  }
  const changed = await db.update(users).set({ isAdmin: command === "grant" }).where(eq(users.email, email)).returning({ id: users.id });
  if (!changed.length) throw new Error(`No CediShop account uses ${email}. Sign up in the dashboard first.`);
  console.log(command === "grant" ? `✔ ${email} is now an admin` : `✔ ${email} is no longer an admin`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err.message);
    process.exit(1);
  },
);
