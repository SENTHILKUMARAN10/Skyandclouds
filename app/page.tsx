"use client";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Check,
  Cloud,
  Copy,
  ExternalLink,
  Heart,
  Link2,
  LogOut,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Users,
  Video,
  VideoOff,
} from "lucide-react";
type Person = { id: string; name: string; color: string; last_seen: number };
type Msg = {
  id: number;
  participant_id: string;
  name: string;
  body: string;
  kind: string;
  created_at: number;
};
type Room = {
  id: string;
  name: string;
  media_url: string;
  playback_time: number;
  playback_state: string;
  updated_at: number;
};
type Snap = {
  room: Room;
  participants: Person[];
  messages: Msg[];
  serverTime: number;
};
const ott = [
  ["Netflix", "N", "https://www.netflix.com/browse", "netflix"],
  ["Prime Video", "prime", "https://www.primevideo.com/", "prime"],
  ["ZEE5", "Z5", "https://www.zee5.com/", "zee5"],
  ["YouTube", "▶", "https://www.youtube.com/", "youtube"],
];
const colors = [
  "#7c6cff",
  "#ff5f91",
  "#35cfa0",
  "#ffae45",
  "#46a6ff",
  "#d96cff",
];
const initials = (n: string) => n.trim().slice(0, 2).toUpperCase();
async function post(body: Record<string, unknown>) {
  const r = await fetch("/api/room", {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    d = await r.json();
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
}
export default function Home() {
  const [view, setView] = useState<"login" | "room">("login"),
    [mode, setMode] = useState<"join" | "create">("join"),
    [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [roomName, setRoomName] = useState("Movie night"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [data, setData] = useState<Snap | null>(null),
    [msg, setMsg] = useState(""),
    [url, setUrl] = useState(""),
    [copied, setCopied] = useState(false),
    [camera, setCamera] = useState(false),
    [tab, setTab] = useState<"chat" | "people">("chat");
  const [id, setId] = useState<string>(""),
    color = useMemo(
      () => colors[Math.floor(Math.random() * colors.length)],
      [],
    ),
    video = useRef<HTMLVideoElement>(null),
    cam = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null),
    chat = useRef<HTMLDivElement>(null),
    generation = useRef(0);
  useEffect(() => {
    let secret = crypto.randomUUID() as string;
    try {
      secret = sessionStorage.getItem("sky-session") || secret;
      sessionStorage.setItem("sky-session", secret);
    } catch {}
    setId(secret);
    try {
      setName(
        JSON.parse(localStorage.getItem("sky-profile") || "{}").name || "",
      );
    } catch {}
    const q = new URLSearchParams(location.search).get("room");
    if (q) {
      setCode(q.toUpperCase());
      setMode("join");
    }
  }, []);
  const [member, setMember] = useState(""),
    [offline, setOffline] = useState(false),
    [sending, setSending] = useState(false),
    [mediaError, setMediaError] = useState(""),
    [blocked, setBlocked] = useState(false);
  const revision = useRef(0),
    clock = useRef(0),
    pending = useRef(0),
    queue = useRef(Promise.resolve()),
    seekTarget = useRef<number | null>(null),
    cameraRequest = useRef(0);
  const me = useMemo(
    () => ({ participantId: id, name: name.trim(), color }),
    [id, name, color],
  );
  function report(e: unknown) {
    setError(e instanceof Error ? e.message : "Connection failed. Try again.");
  }
  const enter = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Enter your display name");
    if (mode === "join" && !code.trim()) return setError("Enter a room code");
    setBusy(true);
    setError("");
    try {
      const r = await post({ action: mode, roomId: code, roomName, ...me });
      try {
        localStorage.setItem("sky-profile", JSON.stringify({ name }));
      } catch {}
      generation.current++;
      revision.current = r.data.room.updated_at;
      clock.current = r.data.serverTime - Date.now();
      setMember(r.member);
      setCode(r.roomId);
      setData(r.data);
      setUrl(r.data.room.media_url);
      setView("room");
      history.replaceState(null, "", "?room=" + r.roomId);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  };
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const session = generation.current,
      request = ++sequence.current,
      start = Date.now();
    try {
      const r = await post({ action: "heartbeat", roomId: code, ...me });
      if (session !== generation.current || request !== sequence.current)
        return;
      setOffline(false);
      if (pending.current || r.data.room.updated_at < revision.current) return;
      clock.current = r.data.serverTime - (start + Date.now()) / 2;
      revision.current = r.data.room.updated_at;
      setData(r.data);
    } catch {
      if (session === generation.current && request === sequence.current)
        setOffline(true);
    }
  }, [code, me]);
  useEffect(() => {
    if (view !== "room") return;
    let active = true,
      t: ReturnType<typeof setTimeout>;
    async function poll() {
      await refresh();
      if (active) t = setTimeout(poll, 1500);
    }
    t = setTimeout(poll, 1500);
    return () => {
      active = false;
      clearTimeout(t);
      cameraRequest.current++;
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, [view, refresh]);
  useEffect(() => {
    const list = chat.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [data?.messages.at(-1)?.id, tab]);
  useEffect(() => {
    setUrl(data?.room.media_url || "");
    setMediaError("");
    setBlocked(false);
    seekTarget.current = null;
  }, [data?.room.media_url]);
  function applyPlayback() {
    const v = video.current,
      r = data?.room;
    if (!v || !r || pending.current || v.readyState < 1 || v.error || v.seeking)
      return;
    const playing = r.playback_state === "playing";
    const target = Math.min(
      v.duration,
      r.playback_time +
        (playing
          ? Math.max(0, (Date.now() + clock.current - r.updated_at) / 1000)
          : 0),
    );
    if (
      Number.isFinite(target) &&
      Math.abs(v.currentTime - target) > (playing ? 1 : 0.12)
    ) {
      seekTarget.current = target;
      v.currentTime = target;
    }
    if (playing && v.paused && !v.ended && !blocked)
      v.play().catch((e) => {
        if (video.current === v && e.name === "NotAllowedError")
          setBlocked(true);
      });
    if (!playing) {
      v.pause();
      setBlocked(false);
    }
  }
  useEffect(applyPlayback, [data]);
  function sync(state: string, time: number, mediaUrl = data?.room.media_url) {
    const session = generation.current;
    pending.current++;
    setError("");
    queue.current = queue.current.then(async () => {
      if (session !== generation.current) return;
      try {
        const r = await post({
          action: "sync",
          roomId: code,
          ...me,
          state,
          time,
          mediaUrl,
          revision: revision.current,
        });
        if (session === generation.current) revision.current = r.updatedAt;
      } catch (e) {
        if (session === generation.current) report(e);
      } finally {
        if (session === generation.current) {
          pending.current--;
          if (pending.current === 0) void refresh();
        }
      }
    });
  }
  async function send(body = msg, kind = "chat") {
    if (!body.trim() || sending) return;
    const session = generation.current;
    setSending(true);
    setError("");
    try {
      await post({ action: "message", roomId: code, ...me, body, kind });
      if (session !== generation.current) return;
      if (kind === "chat") setMsg((old) => (old === body ? "" : old));
      void refresh();
    } catch (e) {
      if (session === generation.current) report(e);
    } finally {
      if (session === generation.current) setSending(false);
    }
  }
  async function copy() {
    const link = location.origin + "/?room=" + code;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      window.prompt("Copy your invitation link", link);
    }
  }
  async function toggleCam() {
    const request = ++cameraRequest.current;
    if (camera) {
      stream.current?.getTracks().forEach((t) => t.stop());
      if (cam.current) cam.current.srcObject = null;
      setCamera(false);
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      if (request !== cameraRequest.current || !cam.current) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = s;
      cam.current.srcObject = s;
      s.getVideoTracks()[0].onended = () => setCamera(false);
      setCamera(true);
      setError("");
    } catch {
      if (request === cameraRequest.current)
        setError("Camera unavailable. Check browser permissions.");
    }
  }
  function leave() {
    generation.current++;
    pending.current = 0;
    queue.current = Promise.resolve();
    void post({ action: "leave", roomId: code, ...me }).catch(() => {});
    setView("login");
    setData(null);
    setMsg("");
    setError("");
    setCamera(false);
    setOffline(false);
    setSending(false);
    setTab("chat");
    setCode("");
    history.replaceState(null, "", "/");
  }
  if (view === "login")
    return (
      <main className="login-page">
        <div className="aurora one" />
        <div className="aurora two" />
        <section className="welcome">
          <div className="brand-icon">
            <Cloud />
            <Sparkles />
          </div>
          <small>SKY & CLOUDS</small>
          <h1>Movie nights feel closer when everyone is in sync.</h1>
          <p>
            Create a private room for your partner, friends or family. Watch
            direct videos together, chat live and react from any device.
          </p>
          <div className="features">
            <div>
              <Users />
              <b>Private rooms</b>
              <span>One link invitation</span>
            </div>
            <div>
              <Play />
              <b>Live playback</b>
              <span>Play and pause together</span>
            </div>
            <div>
              <MessageCircle />
              <b>Real-time chat</b>
              <span>Messages and reactions</span>
            </div>
          </div>
        </section>
        <section className="login-card">
          <div className="mini-brand">
            <Cloud />
            Sky & Clouds
          </div>
          <h2>Enter the watch party</h2>
          <p>No password needed. Choose a display name.</p>
          <div className="mode">
            <button
              className={mode === "join" ? "active" : ""}
              disabled={busy}
              onClick={() => setMode("join")}
            >
              Join room
            </button>
            <button
              className={mode === "create" ? "active" : ""}
              disabled={busy}
              onClick={() => setMode("create")}
            >
              Create room
            </button>
          </div>
          <form onSubmit={enter}>
            <fieldset disabled={busy} style={{ display: "contents" }}>
              <label>
                YOUR NAME
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={28}
                  placeholder="Example: Senthil"
                />
              </label>
              {mode === "join" ? (
                <label>
                  ROOM CODE
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    maxLength={12}
                    placeholder="SKY123"
                  />
                </label>
              ) : (
                <label>
                  ROOM NAME
                  <input
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    maxLength={50}
                    placeholder="Friday movie night"
                  />
                </label>
              )}
              {error && (
                <div role="alert" className="form-error">
                  {error}
                </div>
              )}
              <button className="enter" disabled={busy || !id}>
                {busy
                  ? "Connecting…"
                  : mode === "join"
                    ? "Join watch party"
                    : "Create watch party"}
                <span>→</span>
              </button>
            </fieldset>
          </form>
          <div className="privacy">
            ● Only people with the room code can join.
          </div>
        </section>
      </main>
    );
  const room = data?.room,
    people = data?.participants || [],
    messages = data?.messages || [];
  return (
    <main className="app">
      <header>
        <div className="brand">
          <span>
            <Cloud />
            <Sparkles />
          </span>
          <b>
            Sky <i>&</i> Clouds
          </b>
        </div>
        <div className="room-pill">
          <span />
          LIVE · {room?.name}
          <b>{code}</b>
        </div>
        <div className="top-actions">
          <button aria-label="Copy invitation" onClick={copy}>
            {copied ? <Check /> : <Link2 />}
            {copied ? "Copied" : "Invite"}
          </button>
          <button aria-label="Leave room" onClick={leave}>
            <LogOut />
          </button>
        </div>
      </header>
      <div className="mobile-room">
        {room?.name} · {code}
      </div>
      {offline && (
        <div role="status" className="notice">
          Connection lost. Reconnecting…
        </div>
      )}
      {error && (
        <div role="alert" className="notice">
          {error}
        </div>
      )}
      <section className="workspace">
        <div className="stage">
          <section className="player-card">
            <div className="player-head">
              <div>
                <small>NOW WATCHING</small>
                <h1>
                  {room?.media_url ? "Shared video" : "Choose a movie together"}
                </h1>
              </div>
              <div className="avatars">
                {people.slice(0, 4).map((p) => (
                  <span key={p.id} style={{ background: p.color }}>
                    {initials(p.name)}
                  </span>
                ))}
                <b>{people.length} online</b>
              </div>
            </div>
            <div className="video-shell">
              {room?.media_url ? (
                <video
                  key={room.media_url}
                  ref={video}
                  src={room.media_url}
                  controls
                  playsInline
                  controlsList="noplaybackrate"
                  onLoadedMetadata={applyPlayback}
                  onError={() =>
                    setMediaError(
                      "Cannot play this video. Check that the HTTPS link opens directly and the format works on your device.",
                    )
                  }
                  onPlay={(e) => {
                    setBlocked(false);
                    if (room.playback_state !== "playing" || pending.current)
                      sync("playing", e.currentTarget.currentTime);
                  }}
                  onPause={(e) => {
                    const v = e.currentTarget;
                    if (
                      !v.ended &&
                      !v.error &&
                      (room.playback_state === "playing" || pending.current)
                    )
                      sync("paused", v.currentTime);
                  }}
                  onEnded={(e) => {
                    if (room.playback_state === "playing")
                      sync("paused", e.currentTarget.currentTime);
                  }}
                  onSeeked={(e) => {
                    const v = e.currentTarget,
                      target = seekTarget.current;
                    seekTarget.current = null;
                    if (
                      target !== null &&
                      Math.abs(v.currentTime - target) < 0.5
                    )
                      return;
                    sync(v.paused ? "paused" : "playing", v.currentTime);
                  }}
                />
              ) : (
                <div className="empty-player">
                  <span>
                    <Cloud />
                  </span>
                  <h2>Paste a direct video link</h2>
                  <p>
                    Use an MP4 or browser-playable link. The same video and
                    controls will sync for everyone.
                  </p>
                </div>
              )}
              <div className="sync-badge">
                <span />
                {offline ? "OFFLINE" : "ROOM SYNC"}
              </div>
            </div>
            {mediaError && (
              <div role="alert" className="notice">
                {mediaError}
              </div>
            )}
            <div className="source">
              <div>
                <Link2 />
                <input
                  aria-label="Direct HTTPS video link"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="Paste a direct MP4 or video URL"
                />
              </div>
              <button
                disabled={!url.trim()}
                onClick={() => sync("paused", 0, url.trim())}
              >
                Load for everyone
              </button>
            </div>
            <div className="sync-tools">
              <button
                disabled={!room?.media_url}
                onClick={() => sync("paused", 0)}
              >
                <RotateCcw />
                Restart
              </button>
              <button
                disabled={!room?.media_url}
                className="primary"
                onClick={() => {
                  const v = video.current;
                  if (!v) return;
                  if (blocked) {
                    v.play().catch(report);
                    return;
                  }
                  if (room?.playback_state === "playing")
                    sync("paused", v.currentTime);
                  else sync("playing", v.ended ? 0 : v.currentTime);
                }}
              >
                {room?.playback_state === "playing" && !blocked ? (
                  <Pause />
                ) : (
                  <Play />
                )}
                {blocked
                  ? "Tap to enable playback"
                  : room?.playback_state === "playing"
                    ? "Pause everyone"
                    : "Play together"}
              </button>
              <span>{offline ? "Reconnecting…" : "Room connected"}</span>
            </div>
          </section>
          <section className="services">
            <div className="section-head">
              <div>
                <small>OFFICIAL STREAMING APPS</small>
                <h2>Watch with your subscription</h2>
              </div>
              <p>Open the same title, then stay connected here.</p>
            </div>
            <div className="service-grid">
              {ott.map(([n, m, u, c]) => (
                <a
                  href={u}
                  target="_blank"
                  rel="noreferrer"
                  className={c}
                  key={n}
                >
                  <span>{m}</span>
                  <div>
                    <b>{n}</b>
                    <small>Open official app</small>
                  </div>
                  <ExternalLink />
                </a>
              ))}
            </div>
            <p className="ott-note">
              <Heart fill="currentColor" />
              Protected OTT players cannot be embedded. Never enter your
              streaming password here.
            </p>
          </section>
        </div>
        <aside>
          <section className="camera">
            <div className="aside-head">
              <b>Local camera preview</b>
              <span>{camera ? "On" : "Off"}</span>
            </div>
            <div className="camera-box">
              <video ref={cam} autoPlay muted playsInline />
              <div
                className={camera ? "camera-avatar hidden" : "camera-avatar"}
                style={{ background: color }}
              >
                {initials(name)}
              </div>
              <p>{name} · You</p>
            </div>
            <div className="camera-controls">
              <button
                aria-label="Toggle local camera preview"
                aria-pressed={camera}
                onClick={toggleCam}
              >
                {camera ? <Video /> : <VideoOff />}
              </button>
              <a
                href="https://meet.google.com/new"
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink />
                Start group call
              </a>
            </div>
          </section>
          <section className="community">
            <div className="tabs">
              <button
                className={tab === "chat" ? "active" : ""}
                onClick={() => setTab("chat")}
              >
                <MessageCircle />
                Chat
              </button>
              <button
                className={tab === "people" ? "active" : ""}
                onClick={() => setTab("people")}
              >
                <Users />
                People {people.length}
              </button>
            </div>
            {tab === "chat" ? (
              <>
                <div className="chat-list" ref={chat}>
                  {messages.length === 0 && (
                    <div className="empty-chat">
                      <MessageCircle />
                      <b>Start the conversation</b>
                      <span>Messages appear for everyone.</span>
                    </div>
                  )}
                  {messages.map((m) =>
                    m.kind === "reaction" ? (
                      <div className="reaction-event" key={m.id}>
                        <b>{m.name}</b> reacted {m.body}
                      </div>
                    ) : (
                      <div
                        className={
                          m.participant_id === member
                            ? "chat-message mine"
                            : "chat-message"
                        }
                        key={m.id}
                      >
                        {m.participant_id !== member && (
                          <span
                            style={{
                              background:
                                people.find((p) => p.id === m.participant_id)
                                  ?.color || "#7c6cff",
                            }}
                          >
                            {initials(m.name)}
                          </span>
                        )}
                        <div>
                          <small>
                            {m.name} ·{" "}
                            {new Date(m.created_at).toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </small>
                          <p>{m.body}</p>
                        </div>
                      </div>
                    ),
                  )}
                </div>
                <div className="reactions">
                  {["❤️", "😂", "😮", "🥹", "👏", "☁️"].map((x) => (
                    <button
                      disabled={sending}
                      onClick={() => send(x, "reaction")}
                      key={x}
                    >
                      {x}
                    </button>
                  ))}
                </div>
                <div className="chat-input">
                  <input
                    aria-label="Chat message"
                    maxLength={500}
                    value={msg}
                    onChange={(e) => setMsg(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && !e.nativeEvent.isComposing && send()
                    }
                    placeholder="Message everyone…"
                  />
                  <button
                    aria-label="Send message"
                    disabled={sending || !msg.trim()}
                    onClick={() => send()}
                  >
                    <Send />
                  </button>
                </div>
              </>
            ) : (
              <div className="people-list">
                {people.map((p) => (
                  <div key={p.id}>
                    <span style={{ background: p.color }}>
                      {initials(p.name)}
                    </span>
                    <div>
                      <b>
                        {p.name}
                        {p.id === member ? " (You)" : ""}
                      </b>
                      <small>● Online now</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </section>
      <footer>
        <span>
          <Cloud />
          Sky & Clouds
        </span>
        <p>Made for the moments between the miles.</p>
        <button onClick={copy}>
          <Copy />
          Copy room link
        </button>
      </footer>
    </main>
  );
}
