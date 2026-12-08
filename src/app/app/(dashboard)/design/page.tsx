import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DesignEditor } from "@/components/dashboard/design-editor";
import { requireShop } from "@/lib/auth/dal";
import { storeUrl } from "@/lib/platform";
import { completeSections, isTemplate } from "@/lib/theme";

export const metadata: Metadata = { title: "Design" };

export default function DesignPage() {
  return (
    <div className="mx-auto max-w-7xl p-6 md:p-10">
      <h1 className="mb-1 text-2xl font-bold">Design</h1>
      <p className="mb-8 text-slate-500">
        Choose how your shop looks. Colours and font are in{" "}
        <Link href="/settings" className="text-emerald-700 hover:underline">
          Settings
        </Link>
        .
      </p>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <Design />
      </Suspense>
    </div>
  );
}

async function Design() {
  const { shop } = await requireShop();
  if (shop.role !== "owner") {
    return <p className="text-slate-500">Only the shop owner can change the design.</p>;
  }
  const template = shop.theme?.template && isTemplate(shop.theme.template) ? shop.theme.template : "classic";
  return (
    <DesignEditor
      key={shop.id}
      previewUrl={storeUrl(shop.slug)}
      initial={{
        template,
        sections: completeSections(shop.theme?.sections),
        bannerUrl: shop.theme?.bannerUrl ?? null,
      }}
    />
  );
}
