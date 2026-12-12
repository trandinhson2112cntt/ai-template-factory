// Client for the commerce backend's REST API (backends/keystone-commerce/src/http/store-api.ts).
import type { CheckoutResult, PublicOrder, StoreProduct } from "./types";

export class StoreApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface StoreClient {
  baseUrl: string;
  products(): Promise<{ currency: string; products: StoreProduct[] }>;
  checkout(input: { items: { productId: string; quantity: number }[]; email?: string; successUrl: string; cancelUrl: string }): Promise<CheckoutResult>;
  order(id: string, token: string): Promise<PublicOrder>;
}

export function createStoreClient(baseUrl: string, fetchImpl: typeof fetch = fetch): StoreClient {
  const base = baseUrl.replace(/\/$/, "");
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}/api/store${path}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
    } catch {
      throw new StoreApiError("network", `Cannot reach the store at ${base}`, 0);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new StoreApiError(body?.error?.code ?? "http", body?.error?.message ?? `HTTP ${res.status}`, res.status);
    return body as T;
  }
  return {
    baseUrl: base,
    products: () => call("/products"),
    checkout: (input) => call("/checkout", { method: "POST", body: JSON.stringify(input) }),
    order: (id, token) => call(`/orders/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`),
  };
}
