// One typed client for the Satark API (docs/SPEC.md section 6). Every failure carries the server's ERR- id so a
// person can find it in backend/logs/errors.jsonl; network failures get a client id and are reported to /api/client-log.
import type {
  AffordResult, AgentCase, AgentMetrics, AuditEvent, BrainReply, Case, CaseStatus, CreditCheck, CreditOffer, FinanceSummary,
  GoldenHour, Goal, InsuranceProduct, Lang, PolicyAnswer, SavingsSim, ScanResult, Txn, User,
} from "./types";

// Where the API and the voice bridge live is decided at RUNTIME, so one build works everywhere:
//  - opened on localhost  -> http://localhost:8020 and http://localhost:8200
//  - opened on a public link (Cloudflare tunnel) -> the URLs in bharosa/logs/public-urls.json, served by /runtime-config
const bases = { api: "http://localhost:8020", voice: "http://localhost:8200" };
let basesReady: Promise<void> | null = null;
export function ensureBases(): Promise<void> {
  if (basesReady) return basesReady;
  if (typeof window === "undefined" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) {
    return (basesReady = Promise.resolve());
  }
  basesReady = fetch("/runtime-config", { cache: "no-store" })
    .then((r) => r.json())
    .then((j: { api?: string; voice?: string }) => { if (j.api) bases.api = j.api.replace(/\/$/, ""); if (j.voice) bases.voice = j.voice.replace(/\/$/, ""); })
    .catch(() => { /* keep the defaults */ });
  return basesReady;
}
export const apiBase = () => bases.api;
export const voiceBase = () => bases.voice;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public errorId: string, public requestId?: string) {
    super(message);
  }
}

let currentUser = "u_lakshmi";
export const setApiUser = (id: string) => { currentUser = id; };
export const getApiUser = () => currentUser;

const clientId = () => "ERR-WEB-" + Math.random().toString(36).slice(2, 10).toUpperCase();

async function req<T>(path: string, init: RequestInit & { user?: string } = {}): Promise<T> {
  const { user, ...rest } = init;
  let res: Response;
  await ensureBases();
  try {
    res = await fetch(bases.api + "/api" + path, {
      ...rest,
      headers: { "Content-Type": "application/json", "X-User-Id": user || currentUser, ...(rest.headers || {}) },
      cache: "no-store",
    });
  } catch {
    const id = clientId();
    throw new ApiError(0, "network", "Satark server is not reachable. Is the backend running on port 8020?", id);
  }
  if (!res.ok) {
    let body: { error?: { id?: string; code?: string; message?: string; request_id?: string } } = {};
    try { body = await res.json(); } catch { /* not JSON */ }
    const e = body.error || {};
    throw new ApiError(res.status, e.code || "http_" + res.status, e.message || res.statusText, e.id || clientId(), e.request_id || res.headers.get("x-request-id") || undefined);
  }
  return res.json() as Promise<T>;
}
const post = <T>(path: string, body: unknown, user?: string) => req<T>(path, { method: "POST", body: JSON.stringify(body), user });
const patch = <T>(path: string, body: unknown, user?: string) => req<T>(path, { method: "PATCH", body: JSON.stringify(body), user });

export const api = {
  health: () => req<{ ok: boolean; db: boolean; llm: "up" | "down" | "off"; version: string }>("/health"),
  me: () => req<User>("/me"),
  setLang: (lang: Lang) => patch<User>("/me", { lang }),
  transactions: (q: { status?: string; direction?: string; q?: string; limit?: number; offset?: number } = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
    return req<{ items: Txn[]; total: number }>("/transactions" + (p.size ? "?" + p : ""));
  },
  transaction: (id: string) => req<Txn>("/transactions/" + id),
  summary: () => req<FinanceSummary>("/finance/summary"),
  afford: (b: { amount: number; purpose?: string; by_date?: string }) => post<AffordResult>("/finance/afford", b),
  goals: () => req<Goal[]>("/savings/goals"),
  createGoal: (b: { name: string; target: number; mode: "percent" | "fixed"; value: number; emoji?: string }) => post<Goal>("/savings/goals", b),
  updateGoal: (id: string, b: Partial<Pick<Goal, "mode" | "value" | "target" | "name">>) => patch<Goal>("/savings/goals/" + id, b),
  simulate: (b: { target: number; saved?: number; mode: "percent" | "fixed"; value: number }) => post<SavingsSim>("/savings/simulate", b),
  creditOffers: () => req<CreditOffer[]>("/credit/offers"),
  creditCheck: (b: { offer_id: string; amount: number; tenure_months: number }) => post<CreditCheck>("/credit/check", b),
  insurance: () => req<InsuranceProduct[]>("/insurance/products"),
  askPolicy: (b: { product_id: string; question: string; lang?: Lang }) => post<PolicyAnswer>("/insurance/ask", b),
  scan: (b: { text: string; kind?: "sms" | "upi_request" | "link" | "call_script" }) => post<ScanResult>("/trust/scan", b),
  scanSamples: () => req<{ id: string; label: string; kind: string; text: string }[]>("/trust/samples"),
  goldenHour: (b: { narrative: string; txn_id?: string; fraud_at?: string }) => post<GoldenHour>("/trust/golden-hour", b),
  goldenStep: (id: string, step: string, done: boolean) => patch<GoldenHour>(`/trust/golden-hour/${id}/steps/${step}`, { done }),
  cases: (status?: string) => req<Case[]>("/cases" + (status ? "?status=" + status : "")),
  case: (id: string) => req<Case>("/cases/" + id),
  createCase: (b: { txn_id?: string; category: Case["category"]; description: string; channel?: Case["channel"] }) => post<Case>("/cases", b),
  escalate: (id: string, reason?: string) => post<Case>(`/cases/${id}/escalate`, { reason }),
  agentCases: (q: { status?: string; priority?: string } = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
    return req<AgentCase[]>("/agent/cases" + (p.size ? "?" + p : ""), { user: "a_priya" });
  },
  agentCase: (id: string) => req<AgentCase>("/agent/cases/" + id, { user: "a_priya" }),
  agentUpdate: (id: string, b: { status?: CaseStatus; note?: string; resolution?: string; assigned_to?: string }) => patch<Case>("/agent/cases/" + id, b, "a_priya"),
  metrics: () => req<AgentMetrics>("/agent/metrics", { user: "a_priya" }),
  audit: (q: { limit?: number; action?: string; actor?: string } = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
    return req<AuditEvent[]>("/audit" + (p.size ? "?" + p : ""), { user: "a_priya" });
  },
  errors: (limit = 50) => req<Record<string, unknown>[]>("/errors?limit=" + limit, { user: "a_priya" }),
  chat: (b: { message: string; lang?: Lang; session_id?: string }) => post<BrainReply>("/chat", b),
  voiceSession: (b: { bridge_session: string; lang: Lang }) => post<{ ok: boolean }>("/voice/session", b),
  reset: () => post<{ ok: boolean }>("/demo/reset", {}),
  clientLog: (b: { level: "error" | "warn" | "info"; message: string; error_id?: string; route?: string; context?: unknown }) =>
    post<{ ok: boolean; id: string }>("/client-log", b).catch(() => ({ ok: false, id: "" })),
};

/** Subscribe to server events (case.created / case.updated / txn.updated / metrics.changed). Reconnects with backoff. */
export function subscribeEvents(user: string, onEvent: (e: { type: string; payload: unknown }) => void): () => void {
  let ws: WebSocket | null = null; let closed = false; let delay = 800;
  const open = () => {
    if (closed) return;
    ensureBases().then(() => { if (!closed) connect(); });
  };
  const connect = () => {
    ws = new WebSocket(`${bases.api.replace(/^http/, "ws")}/ws/events?user=${encodeURIComponent(user)}`);
    ws.onopen = () => { delay = 800; };
    ws.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch { /* ignore */ } };
    ws.onclose = () => { if (!closed) setTimeout(open, (delay = Math.min(delay * 1.7, 8000))); };
  };
  open();
  return () => { closed = true; ws?.close(); };
}
