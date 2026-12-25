import type { Metadata } from "next";
import { storeFontVariables } from "@/lib/fonts";

export const metadata: Metadata = {
  title: { default: "Dashboard · CediShop", template: "%s · CediShop" },
  robots: { index: false },
};

// Everything served at app.cedishop.online. Store fonts are loaded for the live theme preview.
export default function MerchantAppLayout({ children }: LayoutProps<"/app">) {
  return <div className={`${storeFontVariables} flex flex-1 flex-col bg-slate-50 text-slate-900`}>{children}</div>;
}
