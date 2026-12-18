import "./load-env";
import { inArray } from "drizzle-orm";
import { db } from "../src/db";
import { categories, memberships, products, tenants, tenantThemes, users } from "../src/db/schema";
import { supabaseAdmin, upsertConfirmedUser } from "./supabase-admin";
import type { ThemeColors, ThemeSection } from "../src/lib/theme";

type SeedShop = {
  tenant: typeof tenants.$inferInsert;
  theme: { template: string; palette: string; font: string; colors: ThemeColors; sections: ThemeSection[] };
  categories: string[];
  products: {
    name: string;
    category: string;
    price: number; // cedis
    compareAt?: number;
    type?: "good" | "service";
    stock?: number | null;
    durationMinutes?: number;
    serviceLocation?: "shop" | "customer" | "online";
    featured?: boolean;
    description: string;
  }[];
};

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const SHOPS: SeedShop[] = [
  {
    tenant: {
      slug: "kofibakes",
      name: "Kofi Bakes",
      tagline: "Fresh pastries, delivered to your hall",
      description:
        "Student-run bakery on campus. We bake meat pies, cakes and chips every morning and deliver to all halls before lectures.",
      contactPhone: "0241234567",
      whatsapp: "233241234567",
      location: "Legon Hall Annex, University of Ghana",
      category: "food",
      fulfillment: {
        pickup: { enabled: true, instructions: "Legon Hall Annex B, room 12 — 7am to 8pm" },
        delivery: { enabled: true, feeMinor: 500, note: "All halls on Legon campus, before lectures" },
      },
    },
    theme: {
      template: "classic",
      palette: "warm",
      font: "rounded",
      colors: {
        primary: "#b45309",
        primaryForeground: "#ffffff",
        background: "#fffbf5",
        foreground: "#292524",
        surface: "#fdf0dc",
        muted: "#78716c",
      },
      sections: [
        { type: "hero", heading: "Warm. Fresh. Campus-made.", ctaLabel: "Order now" },
        { type: "featured", heading: "Today's favourites" },
        { type: "all-products", heading: "Full menu" },
        { type: "about", heading: "Our story" },
      ],
    },
    categories: ["Pastries", "Cakes", "Snacks"],
    products: [
      { name: "Meat Pie", category: "Pastries", price: 10, featured: true, stock: 40, description: "Flaky pastry filled with spiced minced beef." },
      { name: "Chicken Pie", category: "Pastries", price: 12, stock: 30, description: "Creamy chicken and vegetable filling." },
      { name: "Chocolate Birthday Cake (8\")", category: "Cakes", price: 250, compareAt: 280, featured: true, stock: null, description: "Made to order. Order 24 hours ahead. Custom message included." },
      { name: "Red Velvet Cupcakes (6 pack)", category: "Cakes", price: 60, stock: 12, description: "Cream cheese frosting, baked daily." },
      { name: "Plantain Chips", category: "Snacks", price: 8, featured: true, stock: 100, description: "Crunchy, lightly salted ripe plantain chips." },
      { name: "Chin Chin (Large jar)", category: "Snacks", price: 35, stock: 20, description: "Sweet, crunchy and perfect for exam season." },
    ],
  },
  {
    tenant: {
      slug: "amastyles",
      name: "Ama Styles",
      tagline: "Kente-inspired fashion & styling",
      description:
        "Contemporary African wear for students and young professionals. We also offer styling sessions for SRC dinners, graduations and photoshoots.",
      contactPhone: "0559876543",
      whatsapp: "233559876543",
      location: "KNUST, Kumasi",
      category: "fashion",
    },
    theme: {
      template: "classic",
      palette: "fresh",
      font: "serif",
      colors: {
        primary: "#111111",
        primaryForeground: "#facc15",
        background: "#ffffff",
        foreground: "#111111",
        surface: "#f5f5f4",
        muted: "#57534e",
      },
      sections: [
        { type: "hero", heading: "Wear your heritage.", subheading: "Handmade pieces & personal styling.", ctaLabel: "Shop the collection" },
        { type: "featured", heading: "New this week" },
        { type: "all-products", heading: "Collection" },
        { type: "about" },
      ],
    },
    categories: ["Dresses", "Shirts", "Styling Services"],
    products: [
      { name: "Kente Wrap Dress", category: "Dresses", price: 420, featured: true, stock: 5, description: "Hand-woven kente panels on a fitted wrap silhouette." },
      { name: "Ankara Midi Dress", category: "Dresses", price: 280, compareAt: 320, stock: 8, description: "Bold wax print, side pockets, fully lined." },
      { name: "Men's Smock Shirt", category: "Shirts", price: 350, featured: true, stock: 6, description: "Northern fugu smock, made to your measurements." },
      { name: "Dashiki Shirt", category: "Shirts", price: 150, stock: 15, description: "Breathable cotton with embroidered neckline." },
      { name: "Graduation Styling Session", category: "Styling Services", price: 200, type: "service", durationMinutes: 90, serviceLocation: "shop", featured: true, stock: null, description: "1.5-hour session: outfit selection, accessories and photo-ready finish." },
    ],
  },
];

const DEMO_MERCHANT = { name: "Demo Merchant", email: "demo@cedishop.test", password: "demo12345" };

async function main() {
  const slugs = SHOPS.map((s) => s.tenant.slug);
  // Idempotent: wipe and re-create the demo shops (cascades to their data).
  await db.delete(tenants).where(inArray(tenants.slug, slugs));

  // One demo merchant who owns both shops (shows the shop switcher). Creating a
  // Supabase Auth user needs the secret key; without it the shops have no owner.
  const admin = supabaseAdmin();
  let merchantId: string | null = null;
  if (admin) {
    merchantId = await upsertConfirmedUser(admin, { ...DEMO_MERCHANT, phone: "0241234567" });
    // The signup trigger normally creates the profile; make sure it exists.
    await db
      .insert(users)
      .values({ id: merchantId, email: DEMO_MERCHANT.email, name: DEMO_MERCHANT.name, phone: "0241234567" })
      .onConflictDoNothing();
  }

  for (const shop of SHOPS) {
    const [tenant] = await db.insert(tenants).values(shop.tenant).returning();
    await db.insert(tenantThemes).values({ tenantId: tenant.id, ...shop.theme });
    if (merchantId) await db.insert(memberships).values({ userId: merchantId, tenantId: tenant.id, role: "owner" });

    const cats = await db
      .insert(categories)
      .values(shop.categories.map((name, i) => ({ tenantId: tenant.id, name, slug: slugify(name), sortOrder: i })))
      .returning();
    const catId = Object.fromEntries(cats.map((c) => [c.name, c.id]));

    await db.insert(products).values(
      shop.products.map((p) => ({
        tenantId: tenant.id,
        categoryId: catId[p.category],
        name: p.name,
        slug: slugify(p.name),
        description: p.description,
        type: p.type ?? "good",
        priceMinor: Math.round(p.price * 100),
        compareAtPriceMinor: p.compareAt ? Math.round(p.compareAt * 100) : null,
        stock: p.stock ?? null,
        durationMinutes: p.durationMinutes ?? null,
        serviceLocation: p.serviceLocation ?? null,
        isFeatured: p.featured ?? false,
      })),
    );
    console.log(`✔ Seeded ${tenant.name} → http://${tenant.slug}.${process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3000"}`);
  }
  if (!merchantId) {
    console.log("ℹ Skipped demo merchant: add SUPABASE_SECRET_KEY to .env.local to create it.");
  } else console.log(`✔ Demo merchant: ${DEMO_MERCHANT.email} / ${DEMO_MERCHANT.password} → http://app.${process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "localhost:3000"}/login`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
