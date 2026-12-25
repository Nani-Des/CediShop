import { BRAND_DOMAIN, PROTOCOL, ROOT_DOMAIN, storeUrl } from "@/lib/platform";

const APP_URL = `${PROTOCOL}://app.${ROOT_DOMAIN}`;

const FEATURES = [
  { title: "Your own website", body: `yourshop.${BRAND_DOMAIN} — or your own .com. Your logo, your colours, only your products.` },
  { title: "Mobile Money checkout", body: "Customers pay with MTN MoMo, Telecel Cash, AirtelTigo Money or card. Money goes straight to you." },
  { title: "Goods & services", body: "Sell pastries and clothes, or take bookings for haircuts, tutoring and photoshoots." },
  { title: "Run it from your phone", body: "Add products, track orders and get SMS alerts for every sale." },
];

const DEMO_SHOPS = [
  { slug: "kofibakes", name: "Kofi Bakes" },
  { slug: "amastyles", name: "Ama Styles" },
];

export default function PlatformHome() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4">
        <span className="text-lg font-bold tracking-tight">
          Cedi<span className="text-emerald-600">Shop</span>
        </span>
        <a href={APP_URL} className="text-sm font-medium hover:text-emerald-700">
          Merchant login
        </a>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-20 sm:py-28">
          <p className="text-sm font-semibold uppercase tracking-widest text-emerald-600">For student & small businesses</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
            Your own online shop. Live in minutes.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-slate-600">
            Stop selling through DMs and screenshots. CediShop gives your business a branded website where customers
            browse, order and pay with Mobile Money.
          </p>
          <a
            href={`${APP_URL}/signup`}
            className="mt-10 inline-flex h-12 items-center rounded-full bg-emerald-600 px-8 font-medium text-white hover:bg-emerald-700"
          >
            Create your shop — it&apos;s free
          </a>
        </section>

        <section className="mx-auto grid max-w-6xl gap-6 px-4 pb-20 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-slate-200 p-6">
              <h2 className="font-semibold">{f.title}</h2>
              <p className="mt-2 text-slate-600">{f.body}</p>
            </div>
          ))}
        </section>

        {process.env.NODE_ENV === "development" && (
          <section className="mx-auto max-w-6xl px-4 pb-20">
            <div className="rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-6 text-sm">
              <p className="font-semibold">Dev: demo shops (run `npm run db:seed` first)</p>
              <ul className="mt-2 space-y-1">
                {DEMO_SHOPS.map((s) => (
                  <li key={s.slug}>
                    <a className="text-emerald-700 underline" href={storeUrl(s.slug)}>
                      {storeUrl(s.slug)}
                    </a>{" "}
                    — {s.name}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 py-8 text-center text-sm text-slate-500">CediShop · Made in Ghana</footer>
    </div>
  );
}
