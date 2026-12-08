"use client";
import { Landing, Splash } from "./Welcome";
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
  Copy,
  ExternalLink,
  Link2,
  LogOut,
  Lock,
  LockOpen,
  X,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Send,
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
  host: boolean;
  locked: boolean;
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
const colors = [
  "#7c6cff",
  "#ff5f91",
  "#35cfa0",
  "#ffae45",
  "#46a6ff",
  "#d96cff",
];
const initials = (n: string) => n.trim().slice(0, 2).toUpperCase();
function invitation(value: string) {
  let raw = value.trim();
  if (URL.canParse(raw)) {
    const link = new URL(raw);
    if (link.origin !== location.origin) return "";
    raw =
      new URLSearchParams(link.hash.slice(1)).get("room") ||
      link.searchParams.get("room") ||
      "";
  }
  raw = raw.toUpperCase();
  if (/^[A-F0-9 -]+$/.test(raw) && raw.replace(/[ -]/g, "").length === 32)
    return raw.replace(/[ -]/g, "");
  return /^[A-Z0-9-]{1,12}$/.test(raw) ? raw : "";
}
class AccessError extends Error {}
async function post(body: Record<string, unknown>) {
  const r = await fetch("/api/room", {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    d = await r.json();
  if (r.status === 403 || r.status === 404) throw new AccessError(d.error);
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
}
export default function Home() {
  const [view, setView] = useState<"splash" | "landing" | "login" | "room">(
      "splash",
    ),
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
  const inviteDialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef("");
  const entering = useRef(false);
  const [locking, setLocking] = useState(false);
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
    setId(history.state?.skyGuest || crypto.randomUUID());
    requestId.current = crypto.randomUUID();
    try {
      setName(
        JSON.parse(localStorage.getItem("sky-profile") || "{}").name || "",
      );
    } catch {}
    const params = new URLSearchParams(location.search);
    const q =
        new URLSearchParams(location.hash.slice(1)).get("room") ||
        params.get("room"),
      start = params.get("start");
    if (q || start === "join" || start === "create") {
      setCode(q?.toUpperCase() || "");
      setMode(!q && start === "create" ? "create" : "join");
      setView("login");
      return;
    }
    let skip = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      skip = skip || sessionStorage.getItem("sky-welcome") === "seen";
    } catch {}
    if (skip) {
      setView("landing");
      return;
    }
    const timer = setTimeout(
      () => setView((current) => (current === "splash" ? "landing" : current)),
      1100,
    );
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (view === "landing") {
      try {
        sessionStorage.setItem("sky-welcome", "seen");
      } catch {}
    }
  }, [view]);
  useEffect(() => {
    function followInvite() {
      if (new URLSearchParams(location.hash.slice(1)).has("room"))
        location.reload();
    }
    window.addEventListener("hashchange", followInvite);
    return () => window.removeEventListener("hashchange", followInvite);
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
    if (entering.current) return;
    if (!name.trim()) return setError("Enter your display name");
    const key = invitation(code);
    if (mode === "join" && !key)
      return setError("Paste the full invitation link or room code.");
    entering.current = true;
    setBusy(true);
    setError("");
    try {
      let participantId = id;
      if (mode === "join") {
        try {
          participantId = sessionStorage.getItem("sky-host:" + key) || id;
        } catch {}
      }
      const r = await post({
        action: mode,
        roomId: key,
        roomName,
        requestId: requestId.current,
        ...me,
        participantId,
      });
      setId(participantId);
      if (r.data.room.host) {
        try {
          sessionStorage.setItem("sky-host:" + r.roomId, participantId);
        } catch {}
      }
      requestId.current = crypto.randomUUID();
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
      history.replaceState(
        { ...history.state, skyGuest: participantId },
        "",
        "/#room=" + r.roomId,
      );
    } catch (e) {
      report(e);
    } finally {
      entering.current = false;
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
    } catch (e) {
      if (session !== generation.current || request !== sequence.current)
        return;
      if (e instanceof AccessError) {
        generation.current++;
        pending.current = 0;
        queue.current = Promise.resolve();
        setView("login");
        setMode("join");
        setData(null);
        setCamera(false);
        setMsg("");
        setSending(false);
        report(e);
      } else setOffline(true);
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
    const link = location.origin + "/#room=" + code;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      window.prompt("Copy your invitation link", link);
    }
  }
  async function toggleLock() {
    if (!data?.room.host || locking) return;
    setLocking(true);
    setError("");
    try {
      await post({
        action: "lock",
        roomId: code,
        ...me,
        locked: !data.room.locked,
      });
      await refresh();
    } catch (e) {
      report(e);
    } finally {
      setLocking(false);
    }
  }
  function switchMode(next: "join" | "create") {
    setMode(next);
    setError("");
    history.replaceState(history.state, "", "/?start=" + next);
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
    setId(crypto.randomUUID());
    setView("landing");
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
  if (view === "splash") return <Splash finish={() => setView("landing")} />;
  if (view === "landing") return <Landing />;
  if (view === "login")
    return (
      <main className="login-page">
        <div className="aurora one" />
        <div className="aurora two" />
        <section className="login-card">
          <a href="/" className="homeLink">
            ← Home
          </a>
          <div className="mini-brand">
            <img className="skyMark" src="/sky-icon.png" alt="" width="38" height="38" />
            Sky & Clouds
          </div>
          <h2>
            {mode === "create" ? "Start a watch party" : "Join a watch party"}
          </h2>
          <p>
            {mode === "create"
              ? "Name your room, then invite the people you want to watch with."
              : "Use the invitation from your host. Your display name will be visible in the room."}
          </p>
          <div className="mode">
            <button
              className={mode === "join" ? "active" : ""}
              disabled={busy}
              aria-pressed={mode === "join"}
              onClick={() => switchMode("join")}
            >
              Join room
            </button>
            <button
              className={mode === "create" ? "active" : ""}
              disabled={busy}
              aria-pressed={mode === "create"}
              onClick={() => switchMode("create")}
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
                  INVITATION LINK OR ROOM CODE
                  <input
                    value={code}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setError("");
                    }}
                    maxLength={600}
                    placeholder="Paste link or code"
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
            {mode === "create"
              ? "Keep your invitation private. You can lock the room once everyone joins."
              : "Anyone with the invitation can join an unlocked room and read recent messages."}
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
            <img className="skyMark" src="/sky-icon.png" alt="" width="38" height="38" />
          </span>
          <b>
            Sky <i>&</i> Clouds
          </b>
        </div>
        <div className="room-pill">
          <span />
          LIVE · {room?.name}
          <b>{room?.locked ? "Locked" : room?.host ? "Host" : ""}</b>
        </div>
        <div className="top-actions">
          <button
            aria-label="Invite and manage access"
            onClick={() => inviteDialog.current?.showModal()}
          >
            {copied ? <Check /> : <Link2 />}
            {copied ? "Copied" : "Invite"}
          </button>
          <button aria-label="Leave room" onClick={leave}>
            <LogOut />
          </button>
        </div>
      </header>
      <div className="mobile-room">
        {room?.name} {room?.locked ? " · Locked" : room?.host ? " · Host" : ""}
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
      <dialog
        className="inviteDialog"
        ref={inviteDialog}
        aria-labelledby="inviteTitle"
      >
        <button
          className="closeDialog"
          aria-label="Close invitation"
          onClick={() => inviteDialog.current?.close()}
        >
          <X />
        </button>
        <h2 id="inviteTitle">Invite to your room</h2>
        <p>
          {room?.locked
            ? "This room is locked. New guests can join when the host unlocks it."
            : "Share privately. Anyone with this link can join, read recent chat and control playback."}
        </p>
        <label>
          Room code
          <input readOnly value={code} onFocus={(e) => e.target.select()} />
        </label>
        <button className="copyInvite" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy invitation link"}
        </button>
        {room?.host && (
          <>
            <button disabled={locking} onClick={toggleLock}>
              {room.locked ? <LockOpen /> : <Lock />}
              {room.locked ? "Unlock room" : "Lock room"}
            </button>
            <p>
              Locking blocks new guests. Keep this host tab open to manage
              access.
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </dialog>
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
                    <img className="skyMark" src="/sky-icon.png" alt="" width="38" height="38" />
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
          <img className="skyMark" src="/sky-icon.png" alt="" width="38" height="38" />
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
