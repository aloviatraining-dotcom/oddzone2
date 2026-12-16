import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, cache-control, pragma",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

type PaystackResponse = {
  status?: boolean;
  message?: string;
  data?: unknown;
  meta?: { pageCount?: number };
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validBankCode(value: unknown): value is string {
  return typeof value === "string" && /^\d{2,8}$/.test(value);
}

function validAccountNumber(value: unknown): value is string {
  return typeof value === "string" && /^\d{10}$/.test(value);
}

function validRequestId(value: unknown): value is string {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function readPaystackResponse(response: Response): Promise<PaystackResponse> {
  try {
    const payload: unknown = await response.json();
    return isRecord(payload) ? payload as PaystackResponse : {};
  } catch {
    return {};
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return json({ success: false, error: "Method not allowed." }, 405);
  }

  const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secretKey) {
    console.error("PAYSTACK_SECRET_KEY is not configured for bank verification.");
    return json({ success: false, error: "Bank verification is not configured." }, 503);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  try {
    const url = new URL(req.url);
    let body: Record<string, unknown> = {};

    if (req.method === "POST") {
      let payload: unknown;
      try {
        payload = await req.json();
      } catch {
        return json({ success: false, error: "Request body must be valid JSON." }, 400);
      }
      if (!isRecord(payload)) {
        return json({ success: false, error: "Request body must be a JSON object." }, 400);
      }
      body = payload;
    }

    const action = String(
      body.action ?? body.type ?? url.searchParams.get("action") ?? url.searchParams.get("type") ?? "",
    ).trim().toLowerCase();
    const authorization = req.headers.get("Authorization");
    if (!authorization || !supabaseUrl || !anonKey) {
      return json({ success: false, error: "Sign in to verify a bank account." }, 401);
    }
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return json({ success: false, error: "Your session expired. Please sign in again." }, 401);
    }
    const paystackHeaders = {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    };

    if (action === "withdraw" || action === "request_withdrawal") {
      const amount = Number(body.amount);
      const requestId = body.request_id;
      const bankCode = typeof body.bank_code === "string" ? body.bank_code.trim() : "";
      const bankName = typeof body.bank_name === "string" ? body.bank_name.trim() : "";
      const accountNumber = typeof body.account_number === "string" ? body.account_number.trim() : "";
      if (!Number.isSafeInteger(amount) || amount < 1000 || !validRequestId(requestId)
        || !validBankCode(bankCode) || !bankName || !validAccountNumber(accountNumber)) {
        return json({ success: false, error: "Provide a valid withdrawal amount, request ID, bank, and account number." }, 400);
      }
      if (!serviceKey) {
        console.error("SUPABASE_SERVICE_ROLE_KEY is not configured for withdrawals.");
        return json({ success: false, error: "Withdrawals are temporarily unavailable." }, 503);
      }

      const resolveUrl = new URL("https://api.paystack.co/bank/resolve");
      resolveUrl.searchParams.set("account_number", accountNumber);
      resolveUrl.searchParams.set("bank_code", bankCode);
      const resolveResponse = await fetch(resolveUrl, {
        headers: paystackHeaders,
        signal: AbortSignal.timeout(15000),
      });
      const resolved = await readPaystackResponse(resolveResponse);
      if (!resolveResponse.ok || resolved.status !== true || !isRecord(resolved.data)
        || typeof resolved.data.account_name !== "string" || !resolved.data.account_name.trim()) {
        return json({
          success: false,
          error: resolved.message || "Could not resolve that bank account.",
        }, 422);
      }

      const service = createClient(supabaseUrl, serviceKey);
      const { data: withdrawal, error } = await service.rpc("request_withdrawal", {
        p_user_id: userData.user.id,
        p_request_id: requestId,
        p_amount: amount,
        p_bank_code: bankCode,
        p_bank_name: bankName,
        p_account_number: accountNumber,
        p_account_name: resolved.data.account_name.trim(),
      });
      if (error) {
        const duplicateAccount = error.code === "23505";
        return json({
          success: false,
          error: duplicateAccount
            ? "This bank account or account-holder name is already linked to another OddZone account."
            : error.message,
        }, duplicateAccount ? 409 : 400);
      }
      return json({
        success: true,
        account_name: resolved.data.account_name.trim(),
        withdrawal,
      });
    }

    if (action === "get_banks" || action === "list") {
      const banks: Array<{ name: string; code: string }> = [];
      let page = 1;
      let pageCount = 1;

      do {
        const banksUrl = new URL("https://api.paystack.co/bank");
        banksUrl.searchParams.set("currency", "NGN");
        banksUrl.searchParams.set("perPage", "100");
        banksUrl.searchParams.set("page", String(page));

        const response = await fetch(banksUrl, {
          headers: paystackHeaders,
          signal: AbortSignal.timeout(15000),
        });
        const result = await readPaystackResponse(response);
        if (!response.ok || result.status !== true || !Array.isArray(result.data)) {
          console.error("Paystack bank list request failed:", response.status, result.message || "Invalid response");
          return json({
            success: false,
            error: result.message || "Could not fetch the Nigerian bank list.",
          }, 502);
        }

        for (const item of result.data) {
          if (!isRecord(item)) continue;
          const name = typeof item.name === "string" ? item.name.trim() : "";
          const code = String(item.code ?? "").trim();
          if (item.active !== false && name && validBankCode(code)) banks.push({ name, code });
        }

        pageCount = Math.min(Math.max(Number(result.meta?.pageCount) || 1, 1), 20);
        page++;
      } while (page <= pageCount);

      return json({ success: true, data: banks });
    }

    if (action === "resolve_account" || action === "resolve") {
      const rawAccountNumber = body.account_number ?? url.searchParams.get("account_number");
      const rawBankCode = body.bank_code ?? url.searchParams.get("bank_code");
      const accountNumber = typeof rawAccountNumber === "string" ? rawAccountNumber.trim() : "";
      const bankCode = typeof rawBankCode === "string" ? rawBankCode.trim() : "";

      if (!validAccountNumber(accountNumber) || !validBankCode(bankCode)) {
        return json({
          success: false,
          error: "Enter a valid 10-digit account number and select a valid bank.",
        }, 400);
      }

      const resolveUrl = new URL("https://api.paystack.co/bank/resolve");
      resolveUrl.searchParams.set("account_number", accountNumber);
      resolveUrl.searchParams.set("bank_code", bankCode);
      const response = await fetch(resolveUrl, {
        headers: paystackHeaders,
        signal: AbortSignal.timeout(15000),
      });
      const result = await readPaystackResponse(response);
      if (!response.ok || result.status !== true || !isRecord(result.data)) {
        return json({
          success: false,
          error: result.message || "Could not resolve that bank account.",
        }, 422);
      }

      return json({ success: true, data: result.data });
    }

    return json({
      success: false,
      error: "Unknown action. Use get_banks/list or resolve_account/resolve.",
    }, 400);
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return json({ success: false, error: "Paystack took too long to respond. Please try again." }, 504);
    }
    console.error("Bank verification request failed:", error);
    return json({ success: false, error: "Bank verification is temporarily unavailable." }, 502);
  }
});

// Frontend example:
// const { data, error } = await supabase.functions.invoke("bank-verification", {
//   body: { action: "get_banks" },
// });
// For account lookup, pass { action: "resolve_account", account_number: "...", bank_code: "..." }.
