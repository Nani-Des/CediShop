import "./load-env";
import { asc, eq } from "drizzle-orm";
import { db } from "../src/db";
import { users } from "../src/db/schema";

/**
 * Who may open admin.cedishop.com. Only this script can change it:
 *   npm run admin -- list
 *   npm run admin -- grant you@example.com     (the account must exist already)
 *   npm run admin -- revoke you@example.com
 */
async function main() {
  const [command, rawEmail] = process.argv.slice(2);
  if (command === "list") {
    const rows = await db.select({ email: users.email }).from(users).where(eq(users.isAdmin, true)).orderBy(asc(users.email));
    console.log(rows.length ? rows.map((r) => r.email).join("\n") : "No admins yet.");
    return;
  }
  if ((command !== "grant" && command !== "revoke") || !rawEmail) {
    throw new Error("Usage: npm run admin -- list | grant <email> | revoke <email>");
  }
  const email = rawEmail.trim().toLowerCase();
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
