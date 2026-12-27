// Academy phone alerts (Web Push). Deployed with verify_jwt = false.
//   GET                                  -> { publicKey }
//   POST { action: 'run' }               -> send every alert that is due (called each minute by the database when something is waiting).
//                                           Needs no key: it takes no input and each alert is handed out once, so an extra call does nothing.
//   POST { action: 'test', endpoint }    -> one test alert to the signed-in person's own device
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

let publicKey = "";
async function vapid() {
  if (publicKey) return publicKey;
  const read = async () => { const { data, error } = await db.from("acad_push_keys").select("public_key, private_key").eq("id", 1).maybeSingle(); if (error) throw new Error(error.message); return data; };
  let k = await read();
  if (!k) { // first use: make the key pair once; if two calls race, both use the one that was stored
    const n = webpush.generateVAPIDKeys();
    await db.from("acad_push_keys").upsert({ id: 1, public_key: n.publicKey, private_key: n.privateKey }, { onConflict: "id", ignoreDuplicates: true });
    k = await read();
  }
  if (!k) throw new Error("No push keys");
  webpush.setVapidDetails("https://vortex-academy-chi.vercel.app", k.public_key, k.private_key);
  return publicKey = k.public_key;
}

type Device = { endpoint: string; p256dh: string; auth: string };
async function send(d: Device, payload: unknown): Promise<"ok" | "gone" | "error"> {
  for (let i = 0; ; i++) {
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(payload), { TTL: 12 * 3600, urgency: "high", timeout: 10000 });
      return "ok";
    } catch (e: any) {
      const st = e?.statusCode;
      if (st === 404 || st === 410) return "gone";
      if (i < 2 && (!st || st === 429 || st >= 500)) { await new Promise((r) => setTimeout(r, 1000 * 3 ** i)); continue; }
      console.error("push failed", new URL(d.endpoint).host, st, String(e?.body || e?.message || e).slice(0, 300));
      return "error";
    }
  }
}
const forget = (endpoints: string[]) => db.from("acad_push_devices").delete().in("endpoint", endpoints);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const key = await vapid();
    if (req.method === "GET") return json({ publicKey: key });
    const body = await req.json().catch(() => ({}));

    if (body.action === "run") {
      const { data, error } = await db.rpc("acad_push_claim");
      if (error) throw new Error(error.message);
      const rows = (data || []) as (Device & { payload: unknown })[], out = { ok: 0, gone: 0, error: 0 }, gone = new Set<string>();
      for (let i = 0; i < rows.length; i += 20) {
        await Promise.all(rows.slice(i, i + 20).map(async (r) => { const x = await send(r, r.payload); out[x]++; if (x === "gone") gone.add(r.endpoint); }));
      }
      if (gone.size) await forget([...gone]);
      return json(out);
    }

    if (body.action === "test") {
      const { data: u } = await db.auth.getUser((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
      if (!u?.user) return json({ error: "Please sign in again" }, 401);
      const { data: d } = await db.from("acad_push_devices").select("endpoint, p256dh, auth").eq("user_id", u.user.id).eq("endpoint", String(body.endpoint || "")).maybeSingle();
      if (!d) return json({ error: "Alerts are not on for this device" }, 404);
      const r = await send(d, { title: "Alerts are working", body: "You'll get academy alerts here, even when the app is closed.", tag: "test", n: "all" });
      if (r === "gone") await forget([d.endpoint]);
      return json({ result: r });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong" }, 500);
  }
});
