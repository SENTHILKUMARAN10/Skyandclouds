import {
  Cloud,
  Sparkles,
  ArrowRight,
  Link2,
  Play,
  MessageCircle,
  Heart,
  Users,
  Film,
} from "lucide-react";

function Brand() {
  return (
    <div className="brand">
      <span>
        <Cloud />
        <Sparkles />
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
    "Choose a display name, create a room and share its link or code. Guests can join without an account.",
  ],
  [
    Play,
    "Pick a video",
    "Paste a direct HTTPS video link, such as a playable MP4, and select Load for everyone.",
  ],
  [
    MessageCircle,
    "Watch in sync",
    "Anyone can play, pause or skip for the whole room. Chat and send emoji reactions as you watch.",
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
        <div>
          <h1>
            Movie nights,
            <br />
            <em>miles apart.</em>
          </h1>
          <p>
            Watch the same video at the same time. Share a laugh, pause together
            and chat from wherever you are.
          </p>
          <div className="nightActions">
            <a className="startLink" href="/?start=create">
              Create room <ArrowRight size={18} />
            </a>
            <a className="outlineLink" href="/?start=join">
              Join room
            </a>
          </div>
        </div>
      </section>
      {(
        [
          ["how", "How it works", steps],
          ["ideas", "Who’s watching with you?", occasions],
        ] as const
      ).map(([id, title, items]) => (
        <section className="nightGuide" id={id} key={id}>
          <h2>{title}</h2>
          <div>
            {items.map(([Icon, label, copy]) => (
              <article key={label}>
                <Icon aria-hidden="true" />
                <h3>{label}</h3>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </section>
      ))}
      <footer>
        <Brand />
        <a href="/?start=create">
          Create room <ArrowRight size={16} />
        </a>
      </footer>
    </main>
  );
}
