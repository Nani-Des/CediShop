import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BookingForm } from "@/components/store/booking-ui";
import { sectionHeading } from "@/components/store/product";
import { getAvailability } from "@/db/bookings";
import { getProduct, getShop } from "@/db/queries/storefront";
import { DEFAULT_DURATION, whereText } from "@/lib/booking";
import { availablePayments } from "@/lib/payments";
import { paystackConfigured } from "@/lib/paystack";

export const metadata: Metadata = { title: "Book a time", robots: { index: false } };

export default function BookPage({ params }: PageProps<"/s/[site]/book/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-store bg-store-surface" />}>
        <Book params={params} />
      </Suspense>
    </div>
  );
}

async function Book({ params }: Pick<PageProps<"/s/[site]/book/[slug]">, "params">) {
  // Free times depend on the clock and on other bookings: always read live.
  await connection();
  const { site, slug } = await params;
  const shop = await getShop(site);
  const service = shop && (await getProduct(shop.id, slug));
  if (!shop || !service) notFound();
  if (service.type !== "service") redirect(`/p/${service.slug}`);

  const durationMinutes = service.durationMinutes ?? DEFAULT_DURATION;
  const location = service.serviceLocation ?? "shop";
  const days = await getAvailability(shop.id, shop.booking, durationMinutes);
  return (
    <>
      <Link href={`/p/${service.slug}`} className="text-sm text-store-muted hover:text-store-primary">
        ← {service.name}
      </Link>
      <h1 className={`${sectionHeading} mt-3`}>Book a time</h1>
      <BookingForm
        service={{ id: service.id, name: service.name, priceMinor: service.priceMinor, durationMinutes, location }}
        days={days}
        payments={availablePayments(shop.payments, shop.hasPayout && paystackConfigured())}
        where={whereText(location, shop.location, null)}
      />
    </>
  );
}
