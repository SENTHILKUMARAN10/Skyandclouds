import { env } from "cloudflare:workers";
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => reply({ error }, status);
const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
async function hash(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
function validMedia(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048 || !URL.canParse(value))
    return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}
function query(sql: string, ...args: (string | number)[]) {
  return env.DB.prepare(sql).bind(...args);
}
async function snapshot(id: string, member: string) {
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
  const { host_id, ...details } = room;
  return {
    room: {
      ...details,
      host: host_id === member,
      locked: Boolean(room.locked),
    },
    participants,
    messages,
    serverTime: Date.now(),
  };
}
export function GET() {
  return fail("Join the room to view it.", 405);
}
const unavailable = () => fail("Room service unavailable. Please retry.", 503);
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (
    site === "cross-site" ||
    site === "same-site" ||
    (!site &&
      origin &&
      (!URL.canParse(origin) || new URL(origin).host !== new URL(req.url).host))
  )
    return fail("Open the invitation on this site.", 403);
  if (Number(req.headers.get("content-length")) > 32768)
    return fail("Request too large", 413);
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
  let invite = clean(p.roomId).toUpperCase();
  if (
    ![
      "create",
      "join",
      "heartbeat",
      "leave",
      "message",
      "sync",
      "lock",
    ].includes(action)
  )
    return fail("Unknown action");
  if (!name || name.length > 28 || !/^[-a-zA-Z0-9_]{16,100}$/.test(secret))
    return fail("Enter a name and reconnect");
  if (action !== "create" && !/^(?:[A-Z0-9-]{1,12}|[A-F0-9]{32})$/.test(invite))
    return fail("Enter a valid room code");
  const color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : "#7c6cff";
  const now = Date.now();
  try {
    if (action === "create") {
      const nonce = clean(p.requestId) || crypto.randomUUID();
      if (!/^[a-f0-9-]{36}$/i.test(nonce)) return fail("Invalid request ID");
      // Retrying the same creation request returns the same invitation.
      invite = (await hash("invite:" + secret + ":" + nonce))
        .slice(0, 32)
        .toUpperCase();
    }
    // Older rooms use their original short code as the database key.
    const id = invite.length === 32 ? await hash("room:" + invite) : invite;
    const member = await hash(id + ":" + secret);
    if (action === "create") {
      const title = clean(p.roomName) || name + "'s watch party";
      if (title.length > 50) return fail("Room name too long");
      await query(
        "INSERT OR IGNORE INTO rooms(id,name,updated_at,created_at,host_id) VALUES(?,?,?,?,?)",
        id,
        title,
        now,
        now,
        member,
      ).run();
    }
    const room = (
      await query("SELECT host_id,locked FROM rooms WHERE id=?", id).all()
    ).results[0];
    if (!room) return fail("Room unavailable. Check the invitation.", 404);
    if (action === "create" && room.host_id !== member)
      return fail("Please create a new room.", 409);
    if (action === "join" || action === "create") {
      // Check the lock in the insert so a simultaneous lock cannot admit a new guest.
      const admitted = await query(
        `INSERT INTO participants(id,room_id,name,color,last_seen)
        SELECT ?,id,?,?,? FROM rooms WHERE id=? AND
        (locked=0 OR host_id=? OR EXISTS(SELECT 1 FROM participants WHERE room_id=? AND id=? AND last_seen>?))
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color,last_seen=excluded.last_seen`,
        member,
        name,
        color,
        now,
        id,
        member,
        id,
        member,
        now - 30000,
      ).run();
      if (!admitted.meta.changes)
        return fail(
          "The host has locked this room. Ask them to unlock it.",
          403,
        );
    } else {
      const participant = (
        await query(
          "SELECT name,last_seen FROM participants WHERE room_id=? AND id=?",
          id,
          member,
        ).all()
      ).results[0];
      if (
        !participant ||
        (room.locked &&
          room.host_id !== member &&
          Number(participant.last_seen) < now - 30000)
      )
        return fail("Your session ended. Join the room again.", 403);
      if (action === "message" && participant.name !== name)
        return fail("Rejoin to change your name.", 403);
    }
    if (action === "lock") {
      if (room.host_id !== member)
        return fail("Only the host can change access.", 403);
      if (typeof p.locked !== "boolean") return fail("Invalid lock setting");
      await query(
        "UPDATE rooms SET locked=? WHERE id=? AND host_id=?",
        Number(p.locked),
        id,
        member,
      ).run();
      return reply({ ok: true });
    }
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
    if (action === "heartbeat")
      await query(
        "UPDATE participants SET last_seen=? WHERE id=? AND room_id=? AND last_seen<?",
        now,
        member,
        id,
        now - 9000,
      ).run();
    return reply(
      { roomId: invite, member, data: await snapshot(id, member) },
      action === "create" ? 201 : 200,
    );
  } catch {
    return unavailable();
  }
}
