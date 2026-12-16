import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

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

type PushSubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

type ChallengeRow = {
  id: string;
  user_id: string;
  opponent_id: string | null;
  game_id: string;
  stake: number;
  payout: number;
  score: number | null;
  score_submitted_at: string | null;
  settled_at: string | null;
  winner_id: string | null;
  refund_amount: number | null;
  status: string;
  opponent_name: string | null;
};

function isUuid(value: unknown): value is string {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function httpsEndpoint(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const supportedPushHost = host === "fcm.googleapis.com"
      || host.endsWith(".push.apple.com")
      || host === "push.services.mozilla.com"
      || host.endsWith(".push.services.mozilla.com")
      || host.endsWith(".notify.windows.com");
    return url.protocol === "https:" && !url.username && !url.password
      && !url.port && supportedPushHost
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function gameTitle(gameId: string): string {
  const titles: Record<string, string> = {
    "8ball": "8-Ball Pool",
    "block-blast": "Block Blast",
    breakout: "Breakout",
    "cave-runner": "Cave Runner",
    hextris: "Hextris",
    "memory-match": "Memory Match",
    "neon-serpent": "Neon Serpent",
    pacman: "Pac-Man",
    "piano-tiles": "Piano Tiles",
    "pipe-hopper": "Pipe Hopper",
    "star-shooter-3d": "Star Shooter 3D",
  };
  return titles[gameId] || "1v1 Match";
}

function formatNaira(value: number): string {
  return `₦${Math.max(0, Math.floor(value || 0)).toLocaleString("en-NG")}`;
}

function appRoute(challengeId: string, pool = false): string {
  const params = new URLSearchParams({ push_challenge: challengeId });
  if (pool) params.set("push_pool", "1");
  return `./?${params.toString()}`;
}

async function displayName(service: ReturnType<typeof createClient>, userId: string): Promise<string> {
  const { data, error } = await service
    .from("public_profiles")
    .select("username")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.username || "Opponent";
}

async function sendToUser(
  service: ReturnType<typeof createClient>,
  userId: string,
  eventKey: string,
  challengeId: string,
  title: string,
  body: string,
  pool = false,
) {
  const { data: subscriptions, error } = await service
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId);
  if (error) throw error;
  if (!subscriptions?.length) return { sent: 0, failed: 0, expired: 0 };

  const { error: claimError } = await service
    .from("push_notification_events")
    .insert({ event_key: eventKey, user_id: userId });
  if (claimError?.code === "23505") return { sent: 0, failed: 0, expired: 0 };
  if (claimError) throw claimError;

  const payload = JSON.stringify({
    title,
    body,
    icon: "./icon.png",
    badge: "./icon.png",
    tag: eventKey,
    data: {
      url: appRoute(challengeId, pool),
      challenge_id: challengeId,
      is_pool_turn: pool,
    },
  });

  let sent = 0;
  let failed = 0;
  let expired = 0;
  await Promise.all((subscriptions as PushSubscriptionRow[]).map(async (subscription) => {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload);
      sent += 1;
    } catch (error) {
      const status = Number((error as { statusCode?: number })?.statusCode);
      if (status === 404 || status === 410) {
        const { error: deleteError } = await service
          .from("push_subscriptions")
          .delete()
          .eq("endpoint", subscription.endpoint);
        if (deleteError) {
          console.error("Could not remove an expired push endpoint:", deleteError);
          failed += 1;
        } else {
          expired += 1;
        }
      } else {
        failed += 1;
        console.error("Web Push delivery failed:", error);
      }
    }
  }));
  return { sent, failed, expired };
}

async function sendStakeUpdate(
  service: ReturnType<typeof createClient>,
  userId: string,
  challengeId: string,
) {
  const { data: own, error } = await service
    .from("stake_challenges")
    .select("id, user_id, opponent_id, game_id, stake, payout, score, score_submitted_at, settled_at, winner_id, refund_amount, status, opponent_name")
    .eq("id", challengeId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!own) return json({ error: "Challenge not found for this account." }, 404);
  const challenge = own as ChallengeRow;

  if (challenge.settled_at) {
    if (!challenge.opponent_id) {
      return json({ error: "The settled match has no opponent record." }, 409);
    }
    const { data: rival, error: rivalError } = await service
      .from("stake_challenges")
      .select("id, user_id, opponent_id, game_id, stake, payout, score, score_submitted_at, settled_at, winner_id, refund_amount, status, opponent_name")
      .eq("user_id", challenge.opponent_id)
      .eq("opponent_id", userId)
      .eq("game_id", challenge.game_id)
      .eq("stake", challenge.stake)
      .eq("settled_at", challenge.settled_at)
      .maybeSingle();
    if (rivalError) throw rivalError;
    if (!rival) return json({ error: "The other settled match record is missing." }, 409);

    const rows = [challenge, rival as ChallengeRow];
    const winnerId = challenge.winner_id;
    const game = gameTitle(challenge.game_id);
    const settledAt = challenge.settled_at;
    const totals = await Promise.all(rows.map(async (recipient) => {
      const isTie = !winnerId;
      const won = winnerId === recipient.user_id;
      const opponentName = recipient.opponent_name
        || await displayName(service, recipient.opponent_id || "");
      const title = isTie ? "Match Result" : won ? "Match Completed — Winner" : "Match Completed";
      const body = isTie
        ? `Your ${game} match ended in a tie. Your stake was refunded.`
        : won
        ? `You Won! You beat ${opponentName} in ${game} and won ${formatNaira(recipient.payout)}.`
        : `Match Result: ${opponentName} won your ${game} match. Tap to view final scores.`;
      return await sendToUser(
        service,
        recipient.user_id,
        `stake-settled:${recipient.id}:${settledAt}`,
        recipient.id,
        title,
        body,
      );
    }));
    return json({
      success: true,
      event: "match_settled",
      deliveries: totals.reduce((sum, item) => sum + item.sent, 0),
      expired: totals.reduce((sum, item) => sum + item.expired, 0),
      failed: totals.reduce((sum, item) => sum + item.failed, 0),
    });
  }

  if (!challenge.score_submitted_at) {
    return json({ error: "The score has not been submitted yet." }, 409);
  }
  if (!challenge.opponent_id) {
    return json({ success: true, event: "no_opponent_waiting", deliveries: 0 });
  }

  const { data: waiting, error: waitingError } = await service
    .from("stake_challenges")
    .select("id, user_id, opponent_id, game_id, stake, score_submitted_at, settled_at, refund_amount, status")
    .eq("user_id", challenge.opponent_id)
    .eq("opponent_id", userId)
    .eq("game_id", challenge.game_id)
    .eq("stake", challenge.stake)
    .is("score_submitted_at", null)
    .is("settled_at", null)
    .is("refund_amount", null)
    .in("status", ["playing", "queued", "solo"])
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (waitingError) throw waitingError;
  if (!waiting) return json({ success: true, event: "no_score_needed", deliveries: 0 });

  const actorName = await displayName(service, userId);
  const game = gameTitle(challenge.game_id);
  const result = await sendToUser(
    service,
    waiting.user_id,
    `stake-submitted:${challenge.id}:${challenge.score_submitted_at}`,
    waiting.id,
    "Your Turn!",
    `${actorName} just played in ${game}! Your turn to submit your score.`,
  );
  return json({ success: true, event: "opponent_submitted", ...result });
}

async function sendPoolTurnUpdate(
  service: ReturnType<typeof createClient>,
  userId: string,
  challengeId: string,
) {
  if (!isUuid(challengeId)) return json({ error: "A valid pool challenge id is required." }, 400);
  const { data: match, error } = await service
    .from("pool_matches")
    .select("challenge_id, player_a_id, player_b_id, player_a_challenge_id, player_b_challenge_id, current_turn, turn_number, status, winner_id")
    .or(`player_a_challenge_id.eq.${challengeId},player_b_challenge_id.eq.${challengeId}`)
    .maybeSingle();
  if (error) throw error;
  if (!match) return json({ error: "Pool match not found." }, 404);

  const seat = String(match.player_a_challenge_id) === challengeId ? 0
    : String(match.player_b_challenge_id) === challengeId ? 1 : -1;
  const actorId = seat === 0 ? match.player_a_id : seat === 1 ? match.player_b_id : null;
  if (actorId !== userId) return json({ error: "This pool turn does not belong to this account." }, 403);

  if (match.status === "completed" && match.winner_id) {
    const challengeIds = [match.player_a_challenge_id, match.player_b_challenge_id].filter(Boolean);
    const { data: rows, error: rowsError } = await service
      .from("stake_challenges")
      .select("id, user_id, opponent_id, game_id, stake, payout, score, settled_at, winner_id, opponent_name")
      .in("id", challengeIds);
    if (rowsError) throw rowsError;
    if (rows?.length !== 2) {
      return json({ error: "The completed pool match does not have both player records." }, 409);
    }

    const eventKey = `pool-settled:${match.challenge_id}:${match.turn_number}:${match.winner_id}`;
    const deliveries = await Promise.all(rows.map(async (row: ChallengeRow) => {
      const opponentName = row.opponent_name || await displayName(service, row.opponent_id || "");
      const won = row.user_id === match.winner_id;
      const body = won
        ? `You Won! You beat ${opponentName} in 8-Ball Pool and won ${formatNaira(row.payout)}.`
        : `Match Result: ${opponentName} won your 8-Ball Pool match. Tap to view final scores.`;
      return await sendToUser(
        service,
        row.user_id,
        `${eventKey}:${row.user_id}`,
        row.id,
        won ? "Match Completed — Winner" : "Match Completed",
        body,
        true,
      );
    }));
    return json({
      success: true,
      event: "pool_match_settled",
      deliveries: deliveries.reduce((sum, item) => sum + item.sent, 0),
      expired: deliveries.reduce((sum, item) => sum + item.expired, 0),
      failed: deliveries.reduce((sum, item) => sum + item.failed, 0),
    });
  }

  if (match.status !== "active" || !match.player_b_id) {
    return json({ success: true, event: "pool_match_not_active", deliveries: 0 });
  }
  const nextSeat = Number(match.current_turn);
  if (![0, 1].includes(nextSeat) || seat === nextSeat) {
    return json({ success: true, event: "pool_turn_is_stale", deliveries: 0 });
  }
  const nextUserId = nextSeat === 0 ? match.player_a_id : match.player_b_id;
  const nextChallengeId = nextSeat === 0
    ? match.player_a_challenge_id
    : match.player_b_challenge_id;
  if (!nextUserId || !nextChallengeId) {
    return json({ error: "The next pool player could not be identified." }, 409);
  }

  const actorName = await displayName(service, userId);
  const result = await sendToUser(
    service,
    nextUserId,
    `pool-turn:${match.challenge_id}:${match.turn_number}`,
    String(nextChallengeId),
    "Your Turn!",
    `${actorName} just played in 8-Ball Pool! Your turn to submit your score.`,
    true,
  );
  return json({ success: true, event: "pool_turn_ready", ...result });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "Authentication is required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Supabase server configuration is incomplete." }, 500);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "A valid JSON request body is required." }, 400);
  }

  try {
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json({ error: "The access token is invalid." }, 401);
    const userId = userData.user.id;
    const service = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (body.action === "public_key") {
      if (!publicKey) return json({ error: "VAPID_PUBLIC_KEY is not configured." }, 503);
      return json({ publicKey });
    }

    if (body.action === "register_subscription") {
      const subscription = body.subscription as {
        endpoint?: unknown;
        keys?: { p256dh?: unknown; auth?: unknown };
      } | undefined;
      const endpoint = httpsEndpoint(subscription?.endpoint);
      const p256dh = subscription?.keys?.p256dh;
      const auth = subscription?.keys?.auth;
      if (!endpoint || typeof p256dh !== "string" || typeof auth !== "string"
        || !/^[A-Za-z0-9_-]+={0,2}$/.test(p256dh)
        || !/^[A-Za-z0-9_-]+={0,2}$/.test(auth)) {
        return json({ error: "The browser push subscription is invalid." }, 400);
      }
      const { data: existing, error: existingError } = await service
        .from("push_subscriptions")
        .select("user_id")
        .eq("endpoint", endpoint)
        .maybeSingle();
      if (existingError) throw existingError;
      if (existing && existing.user_id !== userId) {
        return json({ error: "This push endpoint is already linked to another account." }, 409);
      }
      const { error } = await service.from("push_subscriptions").upsert({
        endpoint,
        user_id: userId,
        p256dh,
        auth,
        user_agent: String(body.user_agent || "").slice(0, 512),
        updated_at: new Date().toISOString(),
      }, { onConflict: "endpoint" });
      if (error) throw error;
      return json({ success: true });
    }

    if (body.action === "remove_subscription") {
      const endpoint = httpsEndpoint(body.endpoint);
      if (!endpoint) return json({ error: "A valid push endpoint is required." }, 400);
      const { error } = await service.from("push_subscriptions")
        .delete()
        .eq("endpoint", endpoint)
        .eq("user_id", userId);
      if (error) throw error;
      return json({ success: true });
    }

    if (!publicKey || !privateKey) {
      return json({ error: "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be configured." }, 503);
    }
    webpush.setVapidDetails(
      Deno.env.get("VAPID_SUBJECT") || "mailto:notifications@oddzone.ng",
      publicKey,
      privateKey,
    );

    if (body.action === "stake_changed") {
      if (!isUuid(body.challenge_id)) return json({ error: "A valid challenge id is required." }, 400);
      return await sendStakeUpdate(service, userId, body.challenge_id);
    }
    if (body.action === "pool_turn_saved") {
      if (!isUuid(body.challenge_id)) return json({ error: "A valid challenge id is required." }, 400);
      return await sendPoolTurnUpdate(service, userId, body.challenge_id);
    }
    return json({ error: "Unsupported push action." }, 400);
  } catch (error) {
    console.error("[send-match-push] Request failed:", error);
    return json({ error: (error as Error).message || "Push request failed." }, 500);
  }
});
