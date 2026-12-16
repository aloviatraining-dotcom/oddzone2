// supabase/functions/verify-deposit/index.ts
//
// Confirms a Paystack payment and credits the wallet server-side.
//
// WHY THIS EXISTS
// The browser's Paystack callback used to do `userWalletBalance += amount`
// and be done. That credits money straight from a value the player controls:
// the callback fires as soon as the popup reports success, with no check that
// Paystack actually captured the funds. A player could open DevTools, call the
// callback, and mint an arbitrary balance.
//
// This function is the only thing allowed to credit a wallet. It:
//   1. Reads the caller's user id from the verified JWT — never from the body,
//      so one player cannot credit another's wallet.
//   2. Asks Paystack to verify the reference actually succeeded and that the
//      amount matches what was requested.
//   3. Credits the balance through the record_deposit() SQL function, which is
//      SECURITY DEFINER, so the client can never write wallet_balance itself.
//
// Required secret: PAYSTACK_SECRET_KEY
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, cache-control, pragma",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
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

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!paystackSecretKey || !serviceKey) {
      return json({ error: "Server is not configured." }, 500);
    }

    // The caller's identity comes from their JWT, not the request body.
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Missing authorization token" }, 401);
    }

    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return json({ error: "Not signed in." }, 401);
    }
    const userId = userData.user.id;

    const { reference, amount, bonus_tier: requestedBonusTier } = await req.json();
    if (!reference) {
      return json({ error: "reference is required" }, 400);
    }

    // Ask Paystack what actually happened to this reference.
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${paystackSecretKey}` } },
    );
    const verifyData = await verifyRes.json();

    if (!verifyData?.status || verifyData.data?.status !== "success") {
      return json(
        {
          error: "Payment has not been confirmed by Paystack yet.",
          paystack_status: verifyData?.data?.status ?? verifyData?.message ?? "unknown",
        },
        402,
      );
    }

    const txn = verifyData.data;
    const metadata = parsePaystackMetadata(txn.metadata);
    if (!metadata) {
      return json({ error: "Paystack returned invalid payment metadata." }, 400);
    }
    const bonusTier = String(metadata.bonus_tier || "standard");

    if (String(metadata.user_id ?? "") !== userId) {
      return json({ error: "This payment does not belong to the signed-in account." }, 403);
    }
    if (requestedBonusTier != null && String(requestedBonusTier) !== bonusTier) {
      return json({ error: "The selected bonus offer does not match the confirmed payment." }, 400);
    }

    // Only credit what Paystack actually received, in naira.
    const paidNaira = Math.floor(Number(txn.amount) / 100);
    if (!Number.isFinite(paidNaira) || paidNaira <= 0) {
      return json({ error: "Payment amount is invalid." }, 400);
    }

    // Refund protection: if the player asked for a different amount, reject
    // rather than silently crediting the larger of the two.
    if (amount != null && Number(amount) !== paidNaira) {
      return json(
        { error: `Amount mismatch: expected ${amount}, Paystack confirmed ${paidNaira}.` },
        400,
      );
    }

    // A reference can only ever be credited once. record_deposit() is
    // idempotent per call, so guard duplicates here.
    const service = createClient(supabaseUrl, serviceKey);
    const { data: existing, error: existingErr } = await service
      .from("transactions")
      .select("id, user_id, amount, bonus_amount, bonus_tier")
      .eq("reference", reference)
      .maybeSingle();

    if (existingErr) {
      return json({ error: "Could not check whether this payment was already credited." }, 500);
    }

    let bonusCredited = 0;
    let alreadyCredited = false;
    if (existing) {
      if (existing.user_id !== userId) {
        return json({ error: "This payment was already credited to another account." }, 409);
      }
      if (Number(existing.amount) !== paidNaira || String(existing.bonus_tier || "standard") !== bonusTier) {
        return json({ error: "This payment reference was credited with different payment details." }, 409);
      }
      bonusCredited = Number(existing.bonus_amount || 0);
      alreadyCredited = true;
    } else {
      // This callback path is also the synchronous fallback when Paystack's
      // webhook hasn't arrived. record_deposit() is idempotent by reference.
      const { data, error: creditErr } = await service.rpc("record_deposit", {
        p_user_id: userId,
        p_amount: paidNaira,
        p_reference: reference,
        p_bonus_tier: bonusTier,
      });

      if (creditErr) {
        return json({ error: creditErr.message }, 500);
      }
      bonusCredited = Number(data?.bonus_credited || 0);
    }

    const { data: wallet, error: walletError } = await service
      .from("profiles")
      .select("wallet_balance,cash_balance,bonus_balance,bonus_wager_progress,bonus_wager_target")
      .eq("id", userId)
      .single();
    if (walletError) {
      console.error("Could not read the wallet after deposit verification:", walletError.message);
      return json({ error: "Deposit was confirmed, but the updated wallet could not be loaded yet." }, 500);
    }

    return json({
      success: true,
      credited: paidNaira,
      bonus_credited: bonusCredited,
      bonus_tier: bonusTier,
      already_credited: alreadyCredited,
      reference,
      wallet_balance: Number(wallet.wallet_balance),
      cash_balance: Number(wallet.cash_balance),
      bonus_balance: Number(wallet.bonus_balance),
      bonus_wager_progress: Number(wallet.bonus_wager_progress),
      bonus_wager_target: Number(wallet.bonus_wager_target),
    });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
