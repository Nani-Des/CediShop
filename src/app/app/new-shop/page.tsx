import type { Metadata } from "next";
import { Suspense } from "react";
import { ShopForm } from "@/components/dashboard/shop-form";
import { requireUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Create your shop" };

export default function NewShopPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600">Step 2 of 2</p>
      <h1 className="mt-1 text-2xl font-bold">Set up your shop</h1>
      <p className="mb-8 mt-1 text-slate-500">You can change everything except the web address later.</p>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <NewShopForm />
      </Suspense>
    </div>
  );
}

async function NewShopForm() {
  const session = await requireUser();
  return (
    <ShopForm
      mode="create"
      initial={{
        name: "",
        slug: "",
        tagline: "",
        description: "",
        category: "",
        contactPhone: session.user.phone ?? "",
        whatsapp: session.user.phone ?? "",
        location: "",
        palette: "fresh",
        primaryColor: "#0f766e",
        font: "sans",
      }}
    />
  );
}
