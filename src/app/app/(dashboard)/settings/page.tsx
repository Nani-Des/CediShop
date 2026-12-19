import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingSettingsForm } from "@/components/dashboard/booking-settings-form";
import { DomainCard } from "@/components/dashboard/domain-card";
import { FulfillmentForm } from "@/components/dashboard/fulfillment-form";
import { LogoForm } from "@/components/dashboard/logo-form";
import { PaymentsCard } from "@/components/dashboard/payments-card";
import { WhatsAppForm } from "@/components/dashboard/whatsapp-form";
import { ShopForm } from "@/components/dashboard/shop-form";
import { requireShop } from "@/lib/auth/dal";
import { dateKey, DEFAULT_BOOKING } from "@/lib/booking";
import { DEFAULT_FULFILLMENT } from "@/lib/fulfillment";
import { DEFAULT_COLORS, type PaletteName, type ThemeFont } from "@/lib/theme";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="m-6 h-64 animate-pulse rounded-2xl bg-slate-100 md:m-10" />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const { shop } = await requireShop();

  if (shop.role !== "owner") {
    return <p className="p-10 text-slate-500">Only the shop owner can change settings.</p>;
  }

  return (
    <div className="mx-auto max-w-6xl p-6 md:p-10">
      <h1 className="mb-1 text-2xl font-bold">Shop settings</h1>
      <p className="mb-8 text-slate-500">Changes appear on your shop as soon as you save.</p>
      <div className="mb-8 grid items-start gap-6 lg:grid-cols-2">
        <LogoForm key={shop.id} logoUrl={shop.theme?.logoUrl ?? null} />
        <FulfillmentForm key={`f-${shop.id}`} initial={shop.fulfillment ?? DEFAULT_FULFILLMENT} />
      </div>
      <div className="mb-8">
        <WhatsAppForm key={`w-${shop.id}`} initial={shop.whatsappOrders} hasNumber={Boolean(shop.whatsapp)} />
      </div>
      <div className="mb-8">
        <PaymentsCard shop={shop} />
      </div>
      <div className="mb-8">
        <DomainCard shop={shop} />
      </div>
      <div className="mb-8">
        <BookingSettingsForm key={`b-${shop.id}`} initial={shop.booking ?? DEFAULT_BOOKING} today={dateKey(new Date())} />
      </div>
      {/* key: remount the form when switching between shops */}
      <ShopForm
        key={shop.id}
        mode="edit"
        initial={{
          name: shop.name,
          slug: shop.slug,
          tagline: shop.tagline ?? "",
          description: shop.description ?? "",
          category: shop.category ?? "other",
          contactPhone: shop.contactPhone ?? "",
          // Stored as 233XXXXXXXXX for wa.me links; show the familiar 0XX form.
          whatsapp: shop.whatsapp ? `0${shop.whatsapp.slice(3)}` : "",
          location: shop.location ?? "",
          palette: (shop.theme?.palette ?? "fresh") as PaletteName,
          primaryColor: shop.theme?.colors?.primary ?? DEFAULT_COLORS.primary,
          font: (shop.theme?.font ?? "sans") as ThemeFont,
        }}
      />
    </div>
  );
}
