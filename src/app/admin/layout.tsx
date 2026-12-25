import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "CediShop Admin", template: "%s · CediShop Admin" },
  robots: { index: false },
};

// Everything served at admin.cedishop.online.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <div className="flex flex-1 flex-col bg-slate-50 text-slate-900">{children}</div>;
}
