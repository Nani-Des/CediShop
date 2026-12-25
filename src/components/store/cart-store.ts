"use client";

import { useSyncExternalStore } from "react";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "@/lib/cart-limits";

/**
 * The shopper's cart, kept in localStorage. Each shop is served from its own
 * origin (kofibakes.cedishop.online, amastyles.cedishop.online…), and localStorage
 * is per origin, so carts can never mix between shops.
 *
 * Prices here are only for display; the server recomputes everything at checkout.
 */

export type CartLine = {
  productId: string;
  slug: string;
  name: string;
  priceMinor: number;
  image: string | null;
  quantity: number;
  /** Stock left, or null when the shop doesn't track it. */
  maxQuantity: number | null;
};

const KEY = "cedishop:cart:v1";
const EMPTY: CartLine[] = [];
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedLines: CartLine[] = EMPTY;

function read(): CartLine[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return EMPTY; // storage blocked (private mode on some phones)
  }
  if (raw === cachedRaw) return cachedLines;
  cachedRaw = raw;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    cachedLines = Array.isArray(parsed) ? parsed.filter(isLine) : EMPTY;
  } catch {
    cachedLines = EMPTY;
  }
  return cachedLines;
}

function write(lines: CartLine[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    // Storage full or blocked: the cart just won't persist.
  }
  listeners.forEach((l) => l());
}

function isLine(v: unknown): v is CartLine {
  const l = v as CartLine;
  return !!l && typeof l.productId === "string" && typeof l.name === "string" && Number.isInteger(l.priceMinor) && Number.isInteger(l.quantity);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep other tabs of the same shop in sync.
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const clamp = (qty: number, max: number | null) => Math.max(1, Math.min(qty, MAX_LINE_QUANTITY, max ?? MAX_LINE_QUANTITY));

export const cart = {
  add(line: Omit<CartLine, "quantity">, quantity = 1) {
    const lines = read();
    const existing = lines.find((l) => l.productId === line.productId);
    if (existing) {
      write(lines.map((l) => (l === existing ? { ...l, ...line, quantity: clamp(l.quantity + quantity, line.maxQuantity) } : l)));
    } else if (lines.length < MAX_CART_LINES) {
      write([...lines, { ...line, quantity: clamp(quantity, line.maxQuantity) }]);
    }
  },
  setQuantity(productId: string, quantity: number) {
    write(read().map((l) => (l.productId === productId ? { ...l, quantity: clamp(quantity, l.maxQuantity) } : l)));
  },
  remove(productId: string) {
    write(read().filter((l) => l.productId !== productId));
  },
  clear() {
    write([]);
  },
  /**
   * Apply fresh server data: update prices/names/stock, drop products that are
   * gone or sold out, and lower quantities above what's left.
   * Returns true if anything changed, so the page can tell the shopper.
   */
  sync(fresh: { id: string; name: string; slug: string; priceMinor: number; stock: number | null; images: string[] }[]) {
    const byId = new Map(fresh.map((p) => [p.id, p]));
    const before = JSON.stringify(read());
    const next = read().flatMap((l) => {
      const p = byId.get(l.productId);
      if (!p || p.stock === 0) return [];
      return [{ ...l, name: p.name, slug: p.slug, priceMinor: p.priceMinor, image: p.images[0] ?? null, maxQuantity: p.stock, quantity: clamp(l.quantity, p.stock) }];
    });
    const changed = JSON.stringify(next) !== before;
    if (changed) write(next);
    return changed;
  },
};

/** Cart lines; an empty list during server rendering and the first client render. */
export function useCart() {
  const lines = useSyncExternalStore(subscribe, read, () => EMPTY);
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const subtotalMinor = lines.reduce((n, l) => n + l.priceMinor * l.quantity, 0);
  return { lines, count, subtotalMinor };
}
