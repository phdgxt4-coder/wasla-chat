# Wasla app screens, 2026-12-10 (before redesign)

Archive of every Wasla screen reachable from the live production app
(https://wasla-chat-production.up.railway.app) as it looked on 10 December 2026,
before the redesign work starts.

Captured in a real Chromium at a phone viewport: 390x844 portrait, or 844x390
landscape where the screen is landscape-first (games list, both games). Signed in
as @amr for the app screens; signed in as nobody (fresh profile) for the sign-in
and sign-up screens. One clean PNG per screen, no cropped or half-loaded frames.

| File | Screen |
| --- | --- |
| `01-splash.png` | Splash / loading screen (logo, Cairo skyline) |
| `02-sign-in.png` | Sign-in screen, signed out (`/`) |
| `03-sign-up.png` | Sign-up screen, signed out (`/`) |
| `04-chats-list.png` | Chats tab, conversation list |
| `05-chat-thread.png` | Open chat thread with a peer, composer at the bottom |
| `06-chat-profile.png` | Peer profile opened from the chat header |
| `07-chat-attachments.png` | Attachments sheet in a chat: camera, gallery, chat file, location |
| `08-explore.png` | Explore tab |
| `09-explore-search.png` | Explore tab with the search box focused |
| `10-reels.png` | Reels tab |
| `11-games-portrait.png` | Games tab, phone held upright (games render landscape, so the stage is rotated) |
| `12-games-landscape.png` | Games tab, phone held sideways: card grid |
| `13-racing-menu.png` | RC 1/2 racing game, start menu |
| `14-racing-ingame.png` | RC 1/2 racing game, driving |
| `15-football-ingame-portrait.png` | Football game, in play, upright |
| `16-football-ingame-landscape.png` | Football game, in play, sideways |
| `17-video-chat.png` | Live video chat screen (`/vc`) |
| `18-omtv-entry.png` | ome.tv entry page (`/omtv.html`) |
| `19-profile.png` | Me tab, own profile |
| `20-settings.png` | Settings, top of the list |
| `21-settings-privacy.png` | Settings, privacy section expanded |
| `22-publish.png` | Publish page (`/publish.html`) |
| `23-help.png` | Help page (`/help.html`) |
| `24-about.png` | About page (`/about.html`) |
| `25-privacy-policy.png` | Privacy policy page (`/privacy.html`) |
| `26-install-app.png` | Install-the-app page (`/app.html`) |

## Not captured

- A dedicated photo-album / media grid screen. The chat attachments sheet and the
  peer profile are here, but no separate album view was reachable from the main nav
  on this build.
- Notifications list and contacts screen. Neither exists as its own screen in this
  build; notifications live on the chats list, and contacts are reached through the
  chat list and the new-chat flow.
