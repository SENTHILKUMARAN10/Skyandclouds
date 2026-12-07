# Sky & Clouds ☁️

A real-time watch-party website for couples, friends and families.

## Working features

- Guest login with display name
- Create and join private rooms using a code
- Live participant presence
- Real-time room chat and emoji reactions
- Synchronized play, pause, seek and restart for direct video URLs
- Responsive layouts for phones, tablets, laptops, desktops and landscape screens
- Local camera preview and group-call shortcut
- Official Netflix, Prime Video, ZEE5 and YouTube launchers

## Important OTT note

Netflix, Prime Video and ZEE5 use protected playback and do not allow third-party websites to embed or control their players. Open the same title in the official app and use Sky & Clouds for presence, chat and reactions. Direct browser-playable video links can synchronize inside the site.

## Production

The production app uses ChatGPT Sites with a Cloudflare D1 database for rooms, presence, messages and playback state.

[Open the live site](https://our-screen-together.senthilkumaran539.chatgpt.site)

## Run and verify

Use Node.js 24 and npm. Run `npm ci` and `npm run dev` for local development. For a release, run `npm run build`, `npm test`, then `npm start`. The integration test starts an isolated server with an in-memory database.

The Next.js Node build uses SQLite. Set `SKY_DATABASE` to a writable path on persistent storage for a single-server installation. The default is `sky.sqlite` in the project directory. Keep the database and its backups private. Serve over HTTPS for camera and clipboard access.

The Workers build needs a bundler that preserves the native `cloudflare:workers` import, a D1 binding named `DB`, and the schema in `drizzle/0000_initial.sql`. Apply that initial migration only to a fresh database. The Node build does not connect to the hosted D1 database.

Anyone with a room code can read its recent chat and change playback. Guest names are self-selected. Share invitations privately. The camera preview stays on the device. For a group call, start Google Meet and paste its invitation into room chat.
