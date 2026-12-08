import {
  ArrowRight,
  Link2,
  Play,
  MessageCircle,
  Heart,
  Users,
  Film,
  LockKeyhole,
  Plus,
  ArrowUpRight,
} from "lucide-react";

function Brand() {
  return (
    <div className="brand">
      <span>
        <img className="skyMark" src="/sky-icon.png" alt="" width="38" height="38" />
      </span>
      <b>
        Sky <i>&amp;</i> Clouds
      </b>
    </div>
  );
}
export function Splash({ finish }: { finish: () => void }) {
  return (
    <main className="splash">
      <button aria-label="Continue to Sky and Clouds" onClick={finish}>
        <Brand />
      </button>
    </main>
  );
}
const steps = [
  [
    Link2,
    "Invite your people",
    "Create a room and send its invitation. Once everyone arrives, the host can lock the room.",
  ],
  [
    Play,
    "Pick a video",
    "Paste a direct video link, such as an HTTPS link to an MP4, and load it for everyone.",
  ],
  [
    MessageCircle,
    "Watch in sync",
    "Play, pause or skip together. Chat and react to the same moment, wherever you are.",
  ],
] as const;
const occasions = [
  [
    Heart,
    "Long-distance dates",
    "Start a film together and pause for a snack break on either side of the call.",
  ],
  [
    Users,
    "Family catch-ups",
    "Replay a birthday or wedding video together and share the stories behind each moment.",
  ],
  [
    Film,
    "Movie nights with friends",
    "Gather the group for a short film and catch everyone’s reactions to the ending.",
  ],
] as const;
export function Landing() {
  return (
    <main className="landing">
      <header>
        <Brand />
        <nav>
          <a href="#how">How it works</a>
          <a href="#ideas">Watch ideas</a>
          <a className="outlineLink" href="/?start=join">
            Join room
          </a>
        </nav>
      </header>
      <section className="nightHero">
        <div className="heroCopy">
          <h1>
            Watch together.
            <br />
            <em>Feel closer.</em>
          </h1>
          <p>
            One screen in sync across the miles. Start a private movie night
            with live chat and reactions.
          </p>
          <div className="nightActions">
            <a className="startLink" href="/?start=create">
              <Plus size={19} />
              Create room
            </a>
            <a className="outlineLink" href="/?start=join">
              Join room <ArrowUpRight size={18} />
            </a>
          </div>
          <small>
            <LockKeyhole size={14} />
            Invite by link or code. Lock the room anytime.
          </small>
        </div>
      </section>
      <section className="nightGuide" id="how">
        <h2>How it works</h2>
        <div>
          {steps.map(([Icon, label, copy]) => (
            <article key={label}>
              <Icon aria-hidden="true" />
              <h3>{label}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="ideas" id="ideas">
        <h2>
          Make a night <em>of it.</em>
        </h2>
        <div>
          {occasions.map(([Icon, label, copy]) => (
            <article key={label}>
              <Icon aria-hidden="true" />
              <div>
                <h3>{label}</h3>
                <p>{copy}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <footer>
        <Brand />
        <a href="/?start=create">
          Create room <ArrowRight size={16} />
        </a>
      </footer>
    </main>
  );
}
