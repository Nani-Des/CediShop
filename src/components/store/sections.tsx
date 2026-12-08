import Link from "next/link";
import { getCategories, getProducts, type Shop, type StoreCategory } from "@/db/queries/storefront";
import { imageSrcSet, imageUrl } from "@/lib/images";
import type { ThemeSection } from "@/lib/theme";
import { ProductGrid, sectionHeading, storeButton } from "./product";

/** One homepage section. Which sections appear, in what order, is the shop's choice (Design page). */
export async function StoreSection({ shop, section }: { shop: Shop; section: ThemeSection }) {
  switch (section.type) {
    case "hero":
      return <Hero shop={shop} section={section} />;

    case "featured": {
      const featured = await getProducts(shop.id, { featuredOnly: true });
      if (featured.length === 0) return null;
      return (
        <section className="mx-auto max-w-6xl px-4 pt-16">
          <h2 className={sectionHeading}>{section.heading || "Featured"}</h2>
          <ProductGrid products={featured} />
        </section>
      );
    }

    case "categories": {
      const cats = await getCategories(shop.id);
      if (cats.length < 2) return null; // one category isn't worth a section
      return (
        <section className="mx-auto max-w-6xl px-4 pt-16">
          <h2 className={sectionHeading}>{section.heading || "Shop by category"}</h2>
          <CategoryTiles categories={cats} />
        </section>
      );
    }

    case "all-products": {
      const [all, cats] = await Promise.all([getProducts(shop.id), getCategories(shop.id)]);
      return (
        <section id="products" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16">
          <h2 className={sectionHeading}>{section.heading || "All products"}</h2>
          {cats.length > 0 && <CategoryChips categories={cats} />}
          <ProductGrid products={all} />
        </section>
      );
    }

    case "about":
      if (!shop.description) return null;
      return (
        <section id="about" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-20">
          <div className="rounded-store bg-store-surface p-8 sm:p-12 bold:border-2 bold:border-store-fg minimal:bg-transparent minimal:text-center">
            <h2 className={sectionHeading}>{section.heading || `About ${shop.name}`}</h2>
            <p className="max-w-2xl whitespace-pre-line leading-relaxed text-store-muted minimal:mx-auto">{shop.description}</p>
          </div>
        </section>
      );

    case "contact":
      if (!shop.whatsapp && !shop.contactPhone && !shop.location) return null;
      return (
        <section id="contact" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-20">
          <h2 className={sectionHeading}>{section.heading || "Get in touch"}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {shop.whatsapp && (
              <ContactCard label="WhatsApp" href={`https://wa.me/${shop.whatsapp}`} value="Chat with us" icon="💬" external />
            )}
            {shop.contactPhone && <ContactCard label="Call" href={`tel:${shop.contactPhone}`} value={shop.contactPhone} icon="📞" />}
            {shop.location && <ContactCard label="Find us" value={shop.location} icon="📍" />}
          </div>
        </section>
      );
  }
}

function Hero({ shop, section }: { shop: Shop; section: Extract<ThemeSection, { type: "hero" }> }) {
  const heading = section.heading || shop.name;
  const sub = section.subheading || shop.tagline;
  const cta = (
    <a href="#products" className={storeButton}>
      {section.ctaLabel || "Shop now"}
    </a>
  );
  const banner = shop.theme.bannerUrl;

  switch (shop.theme.template) {
    // Bold: full-width photo behind huge uppercase text.
    case "bold":
      return (
        <section className="relative overflow-hidden bg-store-fg text-store-bg">
          {banner && <BannerImage src={banner} className="absolute inset-0 h-full w-full opacity-50" full />}
          <div className="relative mx-auto max-w-6xl px-4 py-24 sm:py-36">
            <h1 className="max-w-3xl text-5xl font-black uppercase leading-none tracking-tight sm:text-7xl">{heading}</h1>
            {sub && <p className="mt-6 max-w-xl text-lg font-medium opacity-90">{sub}</p>}
            <div className="mt-10">{cta}</div>
          </div>
        </section>
      );

    // Minimal: centred quiet text, wide photo underneath.
    case "minimal":
      return (
        <section>
          <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:py-28">
            <h1 className="text-3xl font-light tracking-wide sm:text-5xl">{heading}</h1>
            {sub && <p className="mx-auto mt-4 max-w-xl text-store-muted">{sub}</p>}
            <div className="mt-8">{cta}</div>
          </div>
          {banner && (
            <div className="mx-auto max-w-6xl px-4">
              <BannerImage src={banner} className="aspect-21/9 w-full rounded-store" full />
            </div>
          )}
        </section>
      );

    // Classic: text left, banner photo right.
    default:
      return (
        <section className="bg-store-surface">
          <div className={`mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:py-24 ${banner ? "md:grid-cols-2" : ""}`}>
            <div>
              <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-6xl">{heading}</h1>
              {sub && <p className="mt-4 max-w-xl text-lg text-store-muted">{sub}</p>}
              <div className="mt-8">{cta}</div>
            </div>
            {banner && <BannerImage src={banner} className="aspect-4/3 w-full rounded-store" />}
          </div>
        </section>
      );
  }
}

function BannerImage({ src, className, full = false }: { src: string; className: string; full?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imageUrl(src, 1200, "fit")}
      srcSet={imageSrcSet(src, [640, 960, 1280, 1600], "fit")}
      sizes={full ? "100vw" : "(min-width: 768px) 50vw, 100vw"}
      alt=""
      fetchPriority="high"
      className={`object-cover ${className}`}
    />
  );
}

export function CategoryTiles({ categories }: { categories: StoreCategory[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {categories.map((c) => (
        <Link
          key={c.id}
          href={`/c/${c.slug}`}
          className="group relative block aspect-4/3 overflow-hidden rounded-store bg-store-surface bold:border-2 bold:border-store-fg"
        >
          {c.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl(c.coverUrl, 480)}
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          )}
          <div className={`absolute inset-0 flex flex-col justify-end p-4 ${c.coverUrl ? "bg-linear-to-t from-black/70 to-transparent text-white" : ""}`}>
            <span className="font-semibold bold:uppercase">{c.name}</span>
            <span className="text-xs opacity-80">
              {c.productCount} item{c.productCount === 1 ? "" : "s"}
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}

/** Horizontal category filter above product grids. `active` is the current category slug, if any. */
export function CategoryChips({ categories, active }: { categories: StoreCategory[]; active?: string }) {
  const chip =
    "shrink-0 rounded-full border px-4 py-1.5 text-sm transition bold:rounded-none bold:uppercase bold:font-semibold minimal:rounded-store";
  return (
    <nav aria-label="Categories" className="-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 pb-1 minimal:justify-center">
      <Link
        href="/#products"
        className={`${chip} ${!active ? "border-store-primary bg-store-primary text-store-primary-fg" : "border-store-muted/30 hover:border-store-primary"}`}
      >
        All
      </Link>
      {categories.map((c) => (
        <Link
          key={c.id}
          href={`/c/${c.slug}`}
          aria-current={active === c.slug ? "page" : undefined}
          className={`${chip} ${
            active === c.slug ? "border-store-primary bg-store-primary text-store-primary-fg" : "border-store-muted/30 hover:border-store-primary"
          }`}
        >
          {c.name}
        </Link>
      ))}
    </nav>
  );
}

function ContactCard({ label, value, href, icon, external }: { label: string; value: string; href?: string; icon: string; external?: boolean }) {
  const body = (
    <>
      <span className="text-2xl" aria-hidden>
        {icon}
      </span>
      <span className="mt-3 block text-sm text-store-muted">{label}</span>
      <span className="block font-medium">{value}</span>
    </>
  );
  const cls = "block rounded-store bg-store-surface p-6 bold:border-2 bold:border-store-fg minimal:border minimal:border-store-muted/20 minimal:bg-transparent minimal:text-center";
  return href ? (
    <a href={href} className={`${cls} transition hover:ring-2 hover:ring-store-primary`} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}
