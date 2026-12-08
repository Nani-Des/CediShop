import Link from "next/link";

export function CatalogTabs({ active }: { active: "products" | "categories" }) {
  const tabs = [
    { key: "products", href: "/products", label: "Products" },
    { key: "categories", href: "/products/categories", label: "Categories" },
  ] as const;
  return (
    <nav className="flex gap-1 border-b border-slate-200">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? "page" : undefined}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
            active === t.key ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
