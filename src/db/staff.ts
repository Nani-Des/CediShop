import { createHash, randomBytes } from "node:crypto";
import { and, asc, count, eq, gt, ne } from "drizzle-orm";
import { db } from "@/db";
import { currentPlanSql } from "@/db/plan-sql";
import { memberships, staffInvites, tenants, users } from "@/db/schema";
import { STAFF_LIMITS } from "@/lib/plans";

/**
 * Helpers who manage a shop's orders and products with their own login.
 * An invite is a secret link tied to one email address; only a hash of the
 * link's token is stored, so the link is shown once, when it's made.
 */

const INVITE_DAYS = 7;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function listStaff(tenantId: string) {
  const [staff, invites] = await Promise.all([
    db
      .select({ userId: users.id, name: users.name, email: users.email, joinedAt: memberships.createdAt })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, "staff")))
      .orderBy(asc(memberships.createdAt)),
    db
      .select({ id: staffInvites.id, email: staffInvites.email, expiresAt: staffInvites.expiresAt })
      .from(staffInvites)
      .where(and(eq(staffInvites.tenantId, tenantId), gt(staffInvites.expiresAt, new Date())))
      .orderBy(asc(staffInvites.createdAt)),
  ]);
  return { staff, invites };
}

/** Inviting the same address again replaces its old link. */
export async function createInvite(
  tenantId: string,
  plan: keyof typeof STAFF_LIMITS,
  invitedBy: string,
  email: string,
): Promise<{ token: string } | { error: string }> {
  const [[member], [staff], [pending]] = await Promise.all([
    db
      .select({ id: users.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.tenantId, tenantId), eq(users.email, email)))
      .limit(1),
    db.select({ n: count() }).from(memberships).where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, "staff"))),
    db
      .select({ n: count() })
      .from(staffInvites)
      .where(and(eq(staffInvites.tenantId, tenantId), ne(staffInvites.email, email), gt(staffInvites.expiresAt, new Date()))),
  ]);
  if (member) return { error: "This person already has access to your shop." };
  if (staff.n + pending.n >= STAFF_LIMITS[plan]) {
    return { error: plan === "free" ? "The Free plan includes 1 helper. Upgrade to Pro to add up to 10." : `You can have up to ${STAFF_LIMITS.pro} helpers.` };
  }

  const token = randomBytes(24).toString("base64url");
  const values = { tokenHash: hash(token), invitedBy, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) };
  await db
    .insert(staffInvites)
    .values({ tenantId, email, ...values })
    .onConflictDoUpdate({ target: [staffInvites.tenantId, staffInvites.email], set: values });
  return { token };
}

export async function cancelInvite(tenantId: string, inviteId: string) {
  await db.delete(staffInvites).where(and(eq(staffInvites.id, inviteId), eq(staffInvites.tenantId, tenantId)));
}

/** Takes effect on the helper's next click: access is checked on every request. Never removes an owner. */
export async function removeStaff(tenantId: string, userId: string) {
  await db
    .delete(memberships)
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId), eq(memberships.role, "staff")));
}

/** The invite behind a link, or null if it's wrong, used, cancelled or expired. */
export async function getInvite(token: string) {
  const [row] = await db
    .select({ tenantId: staffInvites.tenantId, email: staffInvites.email, shopName: tenants.name })
    .from(staffInvites)
    .innerJoin(tenants, eq(tenants.id, staffInvites.tenantId))
    .where(and(eq(staffInvites.tokenHash, hash(token)), gt(staffInvites.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

export async function acceptInvite(token: string, user: { id: string; email: string }): Promise<{ tenantId: string } | { error: string }> {
  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(staffInvites)
      .where(and(eq(staffInvites.tokenHash, hash(token)), gt(staffInvites.expiresAt, new Date())))
      .for("update");
    if (!invite) return { error: "This invite is no longer valid. Ask the shop owner for a new link." };
    if (invite.email !== user.email.toLowerCase()) return { error: `This invite is for ${invite.email}. Log in with that email to accept it.` };

    // Locking the shop queues people accepting at the same moment, so the limit holds.
    const [shop] = await tx.select({ plan: currentPlanSql }).from(tenants).where(eq(tenants.id, invite.tenantId)).for("update");
    const [staff] = await tx
      .select({ n: count() })
      .from(memberships)
      .where(and(eq(memberships.tenantId, invite.tenantId), eq(memberships.role, "staff")));
    if (staff.n >= STAFF_LIMITS[shop.plan]) return { error: "This shop already has all the helpers its plan allows. Ask the owner to make room." };

    await tx.insert(memberships).values({ tenantId: invite.tenantId, userId: user.id, role: "staff" }).onConflictDoNothing();
    await tx.delete(staffInvites).where(eq(staffInvites.id, invite.id));
    return { tenantId: invite.tenantId };
  });
}
