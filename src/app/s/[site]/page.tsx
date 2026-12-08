import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getShop } from "@/db/queries/storefront";
import { StoreSection } from "@/components/store/sections";

export default function StoreHomePage({ params }: PageProps<"/s/[site]">) {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <StoreHome params={params} />
    </Suspense>
  );
}

async function StoreHome({ params }: Pick<PageProps<"/s/[site]">, "params">) {
  const { site } = await params;
  const shop = await getShop(site);
  if (!shop) notFound();

  // The shop's theme decides which sections appear, and in what order.
  return (
    <>
      {shop.theme.sections
        .filter((s) => !s.hidden)
        .map((section, i) => (
          <StoreSection key={`${section.type}-${i}`} shop={shop} section={section} />
        ))}
    </>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 py-20">
      <div className="h-12 w-2/3 rounded bg-black/5" />
      <div className="mt-4 h-6 w-1/2 rounded bg-black/5" />
    </div>
  );
}
