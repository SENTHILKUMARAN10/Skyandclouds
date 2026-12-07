import { env } from "cloudflare:workers";
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => reply({ error }, status);
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const code = (v: unknown) => {
  const s = clean(v).toUpperCase();
  return /^[A-Z0-9-]{1,12}$/.test(s) ? s : "";
};
function validMedia(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048 || !URL.canParse(value))
    return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}
function query(sql: string, ...args: (string | number)[]) {
  return env.DB.prepare(sql).bind(...args);
}
async function snapshot(id: string) {
  const room = (await query("SELECT * FROM rooms WHERE id=?", id).all())
    .results[0];
  if (!room) return null;
  if (!validMedia(room.media_url)) room.media_url = "";
  const participants = (
    await query(
      "SELECT id,name,color,last_seen FROM participants WHERE room_id=? AND last_seen>? ORDER BY name,id",
      id,
      Date.now() - 30000,
    ).all()
  ).results;
  const messages = (
    await query(
      "SELECT id,participant_id,name,body,kind,created_at FROM messages WHERE room_id=? ORDER BY id DESC LIMIT 80",
      id,
    ).all()
  ).results.reverse();
  return { room, participants, messages, serverTime: Date.now() };
}
export async function GET(req: Request) {
  const id = code(new URL(req.url).searchParams.get("room"));
  if (!id) return fail("Enter a valid room code");
  try {
    const data = await snapshot(id);
    return data ? reply(data) : fail("Room not found", 404);
  } catch {
    return unavailable();
  }
}
async function exists(id: string) {
  return (
    (await query("SELECT id FROM rooms WHERE id=?", id).all()).results.length >
    0
  );
}
const unavailable = () => fail("Room service unavailable. Please retry.", 503);
export async function POST(req: Request) {
  if (
    !req.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    return fail("JSON required", 415);
  let p;
  try {
    const raw = await req.text();
    if (raw.length > 8192) return fail("Request too large", 413);
    p = JSON.parse(raw);
  } catch {
    return fail("Invalid JSON");
  }
  if (!p || typeof p !== "object") return fail("Invalid request");
  const action = p.action,
    name = clean(p.name),
    secret = clean(p.participantId);
  let id = code(p.roomId);
  if (
    !["create", "join", "heartbeat", "leave", "message", "sync"].includes(
      action,
    )
  )
    return fail("Unknown action");
  if (!name || name.length > 28 || !/^[-a-zA-Z0-9_]{16,100}$/.test(secret))
    return fail("Enter a name and reconnect");
  if (action !== "create" && !id) return fail("Enter a valid room code");
  const color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : "#7c6cff";
  const now = Date.now();
  try {
    if (action === "create") {
      const title = clean(p.roomName) || name + "'s watch party";
      if (title.length > 50) return fail("Room name too long");
      for (let attempt = 0; attempt < 4; attempt++) {
        id = crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
        if (
          (
            await query(
              "INSERT OR IGNORE INTO rooms(id,name,updated_at,created_at) VALUES(?,?,?,?)",
              id,
              title,
              now,
              now,
            ).run()
          ).meta.changes
        )
          break;
        if (attempt === 3) return unavailable();
      }
    } else if (!(await exists(id)))
      return fail("Room not found. Check the invitation code.", 404);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(id + ":" + secret),
    );
    const member = Array.from(new Uint8Array(digest), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join("");
    if (action === "leave") {
      await query(
        "DELETE FROM participants WHERE room_id=? AND id=?",
        id,
        member,
      ).run();
      return reply({ ok: true });
    }
    if (action === "message") {
      const body = clean(p.body),
        kind = p.kind ?? "chat";
      if (!body || body.length > 500 || !["chat", "reaction"].includes(kind))
        return fail("Enter a message of up to 500 characters");
      await query(
        "INSERT INTO messages(room_id,participant_id,name,body,kind,created_at) VALUES(?,?,?,?,?,?)",
        id,
        member,
        name,
        body,
        kind,
        now,
      ).run();
      return reply({ ok: true });
    }
    if (action === "sync") {
      const url = clean(p.mediaUrl);
      if (!validMedia(url)) return fail("Use a direct HTTPS video link");
      if (
        !Number.isFinite(p.time) ||
        p.time < 0 ||
        p.time > 31536000 ||
        !["playing", "paused"].includes(p.state) ||
        !Number.isSafeInteger(p.revision)
      )
        return fail("Invalid playback update. Refresh the room.");
      const result = await query(
        "UPDATE rooms SET media_url=?,playback_time=?,playback_state=?,updated_at=max(updated_at+1,?) WHERE id=? AND updated_at=?",
        url,
        p.time,
        p.state,
        now,
        id,
        p.revision,
      ).run();
      if (!result.meta.changes)
        return fail("Playback changed on another device. Try again.", 409);
      return reply({ ok: true, updatedAt: Math.max(now, p.revision + 1) });
    }
    await query(
      "INSERT INTO participants(id,room_id,name,color,last_seen) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,name=excluded.name,color=excluded.color WHERE participants.last_seen<? OR participants.name!=excluded.name OR participants.color!=excluded.color",
      member,
      id,
      name,
      color,
      now,
      now - 9000,
    ).run();
    return reply(
      { roomId: id, member, data: await snapshot(id) },
      action === "create" ? 201 : 200,
    );
  } catch {
    return unavailable();
  }
}
