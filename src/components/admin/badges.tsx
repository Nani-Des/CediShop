const badge = "rounded-full px-2.5 py-0.5 text-xs font-medium";

export function PlanBadge({ plan }: { plan: "free" | "pro" }) {
  return plan === "pro" ? (
    <span className={`${badge} bg-emerald-100 text-emerald-800`}>Pro</span>
  ) : (
    <span className={`${badge} bg-slate-100 text-slate-700`}>Free</span>
  );
}

export function SuspendedBadge() {
  return <span className={`${badge} bg-red-100 text-red-800`}>Suspended</span>;
}
