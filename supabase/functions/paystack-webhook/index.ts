import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parsePaystackMetadata(value: unknown): Record<string, unknown> | null {
  if (isRecord(value)) return value;
  if (typeof value !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyPaystackSignature(body: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)),
  );
  const expected = toHex(digest);
  if (signature.length !== expected.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index++) {
    mismatch |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  }
  return mismatch === 0;
}

serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !supabaseUrl || !serviceKey) {
    console.error("Paystack webhook is missing required server configuration.");
    return json({ error: "Webhook is not configured." }, 503);
  }

  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-paystack-signature") || "";
    if (!await verifyPaystackSignature(rawBody, signature, secret)) {
      return json({ error: "Invalid Paystack signature." }, 401);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }
    if (!isRecord(payload) || payload.event !== "charge.success") {
      return json({ received: true, ignored: true });
    }
    const transaction = payload.data;
    if (!isRecord(transaction) || transaction.status !== "success" || transaction.currency !== "NGN") {
      return json({ received: true, ignored: true });
    }

    const metadata = parsePaystackMetadata(transaction.metadata);
    if (!metadata) {
      console.error("Ignoring signed Paystack success event with invalid deposit metadata.");
      return json({ error: "Successful transaction has invalid OddZone metadata." }, 422);
    }
    const userId = typeof metadata.user_id === "string" ? metadata.user_id : "";
    const reference = typeof transaction.reference === "string" ? transaction.reference.trim() : "";
    const amountKobo = Number(transaction.amount);
    const bonusTier = typeof metadata.bonus_tier === "string" ? metadata.bonus_tier : "standard";
    if (!userId || !reference || !Number.isSafeInteger(amountKobo) || amountKobo % 100 !== 0) {
      console.error("Ignoring signed Paystack success event with missing or invalid deposit metadata.");
      return json({ error: "Successful transaction is missing valid OddZone deposit metadata." }, 422);
    }

    const amountNaira = amountKobo / 100;
    if (!Number.isSafeInteger(amountNaira) || amountNaira < 500 || amountNaira > 10000000) {
      console.error("Ignoring signed Paystack success event outside supported deposit limits:", reference);
      return json({ error: "Deposit amount is outside supported limits." }, 422);
    }

    const service = createClient(supabaseUrl, serviceKey);
    const { data, error } = await service.rpc("record_deposit", {
      p_user_id: userId,
      p_amount: amountNaira,
      p_reference: reference,
      p_bonus_tier: bonusTier,
    });
    if (error) {
      console.error("Could not credit signed Paystack transaction:", reference, error.message);
      return json({ error: "Deposit could not be credited yet." }, 500);
    }

    return json({ received: true, credited: data });
  } catch (error) {
    console.error("Paystack webhook processing failed:", error);
    return json({ error: "Webhook processing failed." }, 500);
  }
});
