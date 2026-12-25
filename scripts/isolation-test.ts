import "./load-env";
import { createClient } from "@supabase/supabase-js";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "../src/db";
import { listBookings, placeBooking } from "../src/db/bookings";
import { checkDiscount, deleteDiscount, listDiscounts, setDiscountActive } from "../src/db/discounts";
import { getShopDomain } from "../src/db/domains";
import { changeOrderStatus, getCartProducts, getOrder, getOrderHistory, placeOrder } from "../src/db/orders";
import { startPayment } from "../src/db/payments";
import { listPlanPayments } from "../src/db/plans";
import { getProductForEdit, listCategoriesWithCounts, listProducts } from "../src/db/queries/catalog";
import { countOrders, listOrders } from "../src/db/queries/orders";
import { getSales } from "../src/db/sales";
import { categories, discountCodes, memberships, orders, products, shopDomains, staffInvites, tenants } from "../src/db/schema";
import { cancelInvite, createInvite, listStaff, removeStaff } from "../src/db/staff";
import { bookingSchema, checkoutSchema } from "../src/lib/validation";
import { supabaseAdmin, upsertConfirmedUser } from "./supabase-admin";

/**
 * npm run test:isolation
 *
 * Proves that one shop can't see or change another's data, in the database
 * .env.local points at. Makes two throwaway shops and a throwaway user, and
 * removes them afterwards. Run it after adding a table or a query.
 */

const stamp = Date.now().toString(36);
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (!ok) failed++;
  console.log(`${ok ? "✔" : "✘"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
}
const refuses = (p: Promise<unknown>) => p.then(() => false, () => true);

/** A shop with one of everything. */
async function makeShop(slug: string) {
  const [shop] = await db
    .insert(tenants)
    .values({ slug: `${slug}-${stamp}`, name: slug, fulfillment: { pickup: { enabled: true }, delivery: { enabled: false, feeMinor: 0 } }, payments: { online: false, onFulfillment: true } })
    .returning();
  const tenantId = shop.id;
  const [category] = await db.insert(categories).values({ tenantId, name: "Cakes", slug: "cakes" }).returning();
  const [good] = await db.insert(products).values({ tenantId, categoryId: category.id, name: "Cake", slug: "cake", priceMinor: 1000, stock: 5 }).returning();
  const [service] = await db
    .insert(products)
    .values({ tenantId, name: "Class", slug: "class", priceMinor: 1000, type: "service", durationMinutes: 60, serviceLocation: "shop" })
    .returning();
  const [code] = await db.insert(discountCodes).values({ tenantId, code: `ONLY${slug.toUpperCase()}`, kind: "percent", value: 10 }).returning();
  return { tenantId, good, service, code };
}

const person = { name: "Isolation Test", phone: "0240000001", email: "", notes: "", website: "" };
const orderFor = (productId: string) =>
  checkoutSchema.parse({ ...person, method: "pickup", payment: "on_fulfillment", items: JSON.stringify([{ productId, quantity: 1 }]), expectedSubtotal: "1000" });

async function testQueries(staffId: string) {
  const a = await makeShop("alpha");
  const b = await makeShop("beta");
  const order = await placeOrder(a.tenantId, orderFor(a.good.id));
  await db.insert(memberships).values({ tenantId: a.tenantId, userId: staffId, role: "staff" });
  await createInvite(a.tenantId, "pro", staffId, `invite-${stamp}@cedishop.test`);
  await db.insert(shopDomains).values({ tenantId: a.tenantId, domain: `isolation-${stamp}.com`, token: stamp, records: [] });

  // Each list must show shop A its own row, or an empty answer for shop B proves nothing.
  const lists: [string, (t: string) => Promise<number>][] = [
    ["products", async (t) => (await listProducts(t)).filter((p) => p.id === a.good.id).length],
    ["categories", async (t) => (await listCategoriesWithCounts(t)).filter((c) => c.id === a.good.categoryId).length],
    ["a product to edit", async (t) => ((await getProductForEdit(t, a.good.id)) ? 1 : 0)],
    ["cart products", async (t) => (await getCartProducts(t, [a.good.id])).length],
    ["orders", async (t) => (await listOrders(t)).length],
    ["order counts", async (t) => JSON.stringify(await countOrders(t)).replace(/[^1-9]/g, "").length],
    ["an order", async (t) => ((await getOrder(t, order.id)) ? 1 : 0)],
    ["an order's history", async (t) => (await getOrderHistory(t, order.id)).events.length],
    ["discount codes", async (t) => (await listDiscounts(t)).filter((c) => c.id === a.code.id).length],
    ["a discount at checkout", async (t) => ("error" in (await checkDiscount(db, t, a.code.code, 1000)) ? 0 : 1)],
    ["sales", async (t) => (await getSales(t, "12m", true)).topCustomers.length],
    ["helpers", async (t) => (await listStaff(t)).staff.length],
    ["invites", async (t) => (await listStaff(t)).invites.length],
    ["the shop's domain", async (t) => ((await getShopDomain(t)) ? 1 : 0)],
  ];
  for (const [what, read] of lists) {
    const [own, other] = [await read(a.tenantId), await read(b.tenantId)];
    check(`${what}: the shop sees its own, the other shop sees none`, own > 0 && other === 0, { own, other });
  }
  check("bookings and plan payments of a new shop are empty", (await listBookings(b.tenantId, "upcoming")).length + (await listPlanPayments(b.tenantId)).length === 0);

  // Shop B trying to use or change what belongs to A.
  check("ordering another shop's product is refused", await refuses(placeOrder(b.tenantId, orderFor(a.good.id))));
  const slot = new Date(Date.now() + 3 * 86_400_000);
  while (slot.getUTCDay() === 0) slot.setUTCDate(slot.getUTCDate() + 1);
  const booking = bookingSchema.parse({ ...person, payment: "on_fulfillment", productId: a.service.id, expectedPrice: "1000", slot: `${slot.toISOString().slice(0, 10)}T10:00` });
  check("booking another shop's service is refused", await refuses(placeBooking(b.tenantId, booking)));
  check("booking your own shop's service works", !(await refuses(placeBooking(a.tenantId, booking))));
  check("changing another shop's order is refused", await refuses(changeOrderStatus(b.tenantId, order.id, "processing", { actorId: staffId })));
  check("paying for another shop's order is refused", await refuses(startPayment(b.tenantId, order.id)));
  await setDiscountActive(b.tenantId, a.code.id, false);
  await deleteDiscount(b.tenantId, a.code.id);
  await removeStaff(b.tenantId, staffId);
  const [invite] = await db.select().from(staffInvites).where(eq(staffInvites.tenantId, a.tenantId));
  await cancelInvite(b.tenantId, invite.id);

  const [stillOrder] = await db.select().from(orders).where(eq(orders.id, order.id));
  const [stillCode] = await db.select().from(discountCodes).where(eq(discountCodes.id, a.code.id));
  const still = await listStaff(a.tenantId);
  check("nothing of shop A changed", stillOrder.status === "pending" && stillCode?.isActive && still.staff.length === 1 && still.invites.length === 1);
  return [a.tenantId, b.tenantId];
}

async function testDatabase() {
  const tables = await db.execute<{ name: string; rls: boolean }>(
    sql`select c.relname as name, c.relrowsecurity as rls from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')`,
  );
  const open = tables.filter((t) => !t.rls).map((t) => t.name);
  check(`row level security is on for all ${tables.length} tables`, tables.length > 0 && open.length === 0, open);
  const policies = await db.execute<{ tablename: string }>(sql`select tablename from pg_policies where schemaname = 'public'`);
  check("no policy opens a table to the public API", policies.length === 0, policies.map((p) => p.tablename));

  // Every link between two tables that both know their shop must stay within one shop.
  const links = await db.execute<{ child: string; col: string; parent: string }>(sql`
    select c.conrelid::regclass::text as child, a.attname as col, c.confrelid::regclass::text as parent
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'tenant_id' and not x.attisdropped)
      and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'tenant_id' and not x.attisdropped)`);
  for (const { child, col, parent } of links) {
    const [{ n }] = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(child)} c join ${sql.identifier(parent)} p on p.id = c.${sql.identifier(col)} where p.tenant_id <> c.tenant_id`,
    );
    check(`${child}.${col} never points at another shop`, n === 0, n);
  }
  return tables.map((t) => t.name);
}

/** The address and key of Supabase's own API are public, so it must give nothing away. */
async function testPublicApi(tables: string[], login: { email: string; password: string }) {
  const client = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const visitor = client();
  const member = client();
  const { error } = await member.auth.signInWithPassword(login);
  if (error) throw error;
  for (const [who, api] of [["a visitor", visitor], ["a logged-in merchant", member]] as const) {
    const leaks = await Promise.all(
      tables.map(async (t) => {
        const { data } = await api.from(t).select("*").limit(1);
        return data?.length ? t : null;
      }),
    );
    check(`Supabase's public API shows ${who} no rows`, leaks.every((t) => t === null), leaks.filter(Boolean));
    const { data: changed } = await api.from("tenants").update({ plan: "pro" }).not("id", "is", null).eq("slug", `alpha-${stamp}`).select();
    const [shop] = await db.select({ plan: tenants.plan }).from(tenants).where(eq(tenants.slug, `alpha-${stamp}`));
    check(`Supabase's public API lets ${who} change nothing`, !changed?.length && shop.plan === "free");
  }
}

async function main() {
  const admin = supabaseAdmin();
  if (!admin) throw new Error("Set SUPABASE_SECRET_KEY in .env.local first.");
  const login = { email: `isolation-${stamp}@cedishop.test`, password: `Isolation-${stamp}!` };
  const userId = await upsertConfirmedUser(admin, { ...login, name: "Isolation Test", phone: "0240000001" });
  try {
    await testQueries(userId);
    await testPublicApi(await testDatabase(), login);
  } finally {
    // Deleting a shop deletes everything in it.
    await db.delete(tenants).where(inArray(tenants.slug, [`alpha-${stamp}`, `beta-${stamp}`]));
    await admin.auth.admin.deleteUser(userId);
  }
  console.log(failed ? `\n${failed} FAILED` : "\nShops are kept apart.");
}

main().then(
  () => process.exit(failed ? 1 : 0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
