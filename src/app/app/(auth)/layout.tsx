import { PROTOCOL, ROOT_DOMAIN } from "@/lib/platform";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <a href={`${PROTOCOL}://${ROOT_DOMAIN}`} className="mb-8 text-2xl font-bold tracking-tight">
        Cedi<span className="text-emerald-600">Shop</span>
      </a>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">{children}</div>
    </div>
  );
}
