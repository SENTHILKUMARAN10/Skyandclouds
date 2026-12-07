import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";

test("room isolation, chat, concurrent playback and departure", async (t) => {
  process.env.SKY_DATABASE = ":memory:";
  const app = next({ dev: false });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    server.close();
    await app.close();
  });
  const endpoint = "http://127.0.0.1:" + server.address().port + "/api/room";
  const guest = { name: "Alex", participantId: crypto.randomUUID() };
  async function post(action, fields = {}, status = 200) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...guest, action, ...fields }),
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  const { roomId, data, member } = await post("create", {}, 201);
  assert.match(roomId, /^[A-F0-9]{12}$/);
  assert.notEqual(member, guest.participantId);
  const other = await post("create", { roomId }, 201);
  assert.notEqual(other.roomId, roomId);
  assert.notEqual(other.member, member);
  const second = { roomId, name: "Sam", participantId: crypto.randomUUID() };
  assert.equal((await post("join", second)).data.participants.length, 2);
  await post("message", { roomId, body: "hello" });
  await post("message", { ...second, kind: "reaction", body: "❤️" });
  await post("message", { roomId, body: " ".repeat(5) }, 400);
  assert.equal(
    (await post("heartbeat", { roomId: other.roomId })).data.messages.length,
    0,
  );
  const update = {
    roomId,
    revision: data.room.updated_at,
    mediaUrl: "https://example.org/movie.mp4",
    time: 3.75,
    state: "playing",
  };
  await post("sync", { ...update, mediaUrl: "javascript:alert(1)" }, 400);
  await post("sync", update);
  await post("sync", { ...update, ...second }, 409);
  await post("leave", second);
  const final = (await post("heartbeat", { roomId })).data;
  assert.equal(final.room.playback_time, 3.75);
  assert.equal(final.participants.length, 1);
  assert.deepEqual(
    final.messages.map((m) => m.body),
    ["hello", "❤️"],
  );
  await post("join", { roomId: "MISSING" }, 404);
  await post("join", { roomId: roomId + "!" }, 400);
});
