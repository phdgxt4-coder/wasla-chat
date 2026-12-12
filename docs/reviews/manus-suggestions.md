# Wasla product review — ranked improvement suggestions

**Review basis:** Read-through of the current `main` product code and product docs, plus a local signed-in walkthrough at **390 × 844 CSS px** in Chromium covering auth, chat, groups, explore, games, profile, settings and reels. I also reviewed the documented gate and notification behavior. This is a product review, not a code change or a claim of production usability testing. The review account had no contacts, groups or posts, which exposed first-run/empty states particularly well.

**Overall:** Wasla has unusually broad functionality for a small social/chat product—E2E private messaging, groups, media, public posts, reels, games and account controls—but the breadth is ahead of the clarity of the first-use journey. The biggest retention risk is that a new person can sign in and find little to do without an existing social graph; the biggest trust/friction risk is the forced greeting and the serious consequence of losing E2E keys. A strong next step is to make the first successful conversation easy, then help users build a reason to return through useful notifications and reliable content discovery.

## Ranked improvements (highest impact first)

### 1. Make “find someone and start a conversation” the first-run success path

- **What is wrong or missing today:** On the 390px chat screen, the empty conversation list leaves most of the viewport unused and directs a newcomer only to search by username. The group empty state similarly says to create a group or join by link. Creating a group requires existing contacts, while the screen does not help the user create that first contact. This makes the app feel empty unless a person already knows a Wasla username or arrives with an invite.
- **What to change:** Add a short first-run checklist and clear primary actions: find/invite a person, start a private chat, and create/join a group. Explain how username search works; offer a safe share-invite link/contact-invite flow with explicit consent (do not silently upload address books). On empty screens, replace dead space with the next best action and explain what appears after the first message/member.
- **Size:** **Medium** — primarily product flow and empty-state work, with invite/deep-link support if not already exposed.
- **Where observed:** Chat and group tabs at 390px in `test/screens-audit.mjs` (`SCREENS` entries for `chat`/`groups`); `public/index.html` (`#chatStart`, `#groupEmpty` and group controls); `public/groups.js` around `openCreate()` / `doCreate()` (lines 252–280); `docs/SCREENS.md` rows 11–13.

### 2. Restore a useful in-app activity inbox (or make the notification decision explicit)

- **What is wrong or missing today:** The product has web-push infrastructure and notification API routes, but the internal notification screen/bell was deliberately removed. The settings markup has a push-permission row that is hidden until `public/push.js` builds it; this controls device push enrollment, not an in-app history. Users therefore have no obvious place to catch up on follows, comments, likes or missed activity after a push is dismissed. That weakens return loops and makes “notifications” hard to discover.
- **What to change:** Add a compact activity inbox with unread count, grouped/chronological events, deep links to the relevant profile/post, and mark-read behavior. Keep message previews out of notifications to preserve E2E privacy. If a permanent inbox is intentionally out of scope, make the product choice legible and ensure Settings clearly labels push as device-level alerts rather than implying an activity center exists.
- **Size:** **Medium** — client screen and read-state interaction; the API/data path appears to exist but should be checked for the exact event coverage.
- **Where observed:** `docs/SCREENS.md` line 26 and `docs/FEATURE_MATRIX.md` lines 65 and 120 document the removed internal UI and retained API; `public/index.html` `#pushRow` (around line 1069); `public/push.js` lines 13–63.

### 3. Make account creation and the first session feel predictable

- **What is wrong or missing today:** The auth page offers login and registration in one card, but the first visit also has an animated intro and account setup may then encounter the separate greeting gate. At 390px the login card itself fits, but a new user still has little immediate context about what they must provide, what happens after registration, or whether email is needed to recover access. The product’s email/recovery rules have material consequences that are easy to miss until later.
- **What to change:** Keep the sign-in screen immediately reachable; provide a visible skip/reduced-motion path for the intro; present a concise signup checklist before submission; explain whether email is required or optional for this account state; and show a clear next step after registration (start a chat or accept an invite). Avoid chaining an unexplained intro, account form, identity/name gate and greeting into one first impression.
- **Size:** **Medium** — mostly onboarding copy and sequence, with small UI changes.
- **Where observed:** `public/index.html` auth form and labels (around lines 644–700); `public/intro.js` lines 4–11 and 50–69; `docs/SCREENS.md` lines 8–10; `README.md` lines 17 and 39.

### 4. Explain encryption recovery before users entrust important conversations to the app

- **What is wrong or missing today:** Private chats and groups are encrypted, which is a valuable differentiator, but losing the password/recovery material can make historic messages unreadable. The recovery key currently appears as a security-settings action and can be generated only once for display. This is a high-consequence choice buried after signup; users may assume a normal password reset restores every chat.
- **What to change:** Explain the difference between password change and password reset during signup and before first private chat. Offer a guided recovery-key setup with a clear “save and verify” step (including a downloadable/printable recovery option if compatible with the security design), and a persistent but dismissible reminder until the user has safely stored it. State plainly what cannot be recovered and what remains available after reset.
- **Size:** **Medium** — user education and a safer recovery flow; the cryptographic design should remain unchanged unless separately reviewed.
- **Where observed:** `public/index.html` recovery-key copy inside `#recBox` (around lines 1145–1163); `README.md` lines 142–146; `docs/FEATURE_MATRIX.md` lines 21–22 and 30–39.

### 5. Make feeds resilient and useful when the network or provider is slow

- **What is wrong or missing today:** The reels screen relies on external TikTok player iframes for the imported catalog. The local 390px capture showed a black surface while the embed had not produced visible content; more generally, blocked third-party embeds, slow networks or provider-side changes can leave users waiting without a meaningful recovery action. The custom loading/error/retry UI covers native video elements, but not the TikTok iframe path. A blank-looking surface is especially costly in a video-first tab.
- **What to change:** Give every reel an explicit loading timeout, provider-unavailable message and retry/skip action; retain a clear empty state; and prioritize first-party Wasla posts in the feed so the tab remains useful if external players fail. Where permitted, show a lightweight poster/title while the player loads and clearly label external content. Apply similar retry/empty-state treatment to Explore so a fresh account sees an invitation to follow people rather than a largely blank feed.
- **Size:** **Medium** — player state handling and feed prioritization; availability of external embeds still needs real-device/network validation.
- **Where observed:** 390px reels capture from `test/screens-audit.mjs`; `public/reels-page.js` lines 58–90, 116–120 and 234–242; `public/reels.html` lines 20–34; Explore 390px capture and `docs/SCREENS.md` lines 14–16.

### 6. Make the greeting gate controllable and accessible

- **What is wrong or missing today:** The greeting gate can require a full ~21-second audio playback before opening the app, has no visible mute or skip action, and its own code says the speaker icon is decorative. The underlying interaction also pauses/resumes on a tap anywhere. This is a significant barrier for returning users, people in quiet/public places, users with hearing or sensory needs, and anyone whose browser blocks audio or whose connection is poor.
- **What to change:** Add prominent **Skip** and **Mute/Play** controls; make the greeting optional or show it only once per user unless explicitly reopened; preserve the celebration without blocking core access. Ensure focus/keyboard behavior and reduced-motion/audio alternatives, and show a stable retry path if media cannot load.
- **Size:** **Small** for controls and a skip path; **Medium** if changing the gate’s persistence/product policy.
- **Where observed:** `public/gate.js` lines 1–4, 230–238, 480–489 and 513–527; `public/gate.html` title and media preload; `README.md` line 39; `docs/GAP_ANALYSIS.md` lines 43–44.

### 7. Make the email setup reminder less dominant on mobile

- **What is wrong or missing today:** At 390px, a prominent “link your email” reminder occupies the top of Chat, Groups, Explore, Games and Profile until dismissed. The app does provide a dismiss action and remembers that choice locally, but the reminder still competes for scarce vertical space across unrelated tasks during first use. Email recovery is important, so hiding it permanently would also be a poor trade-off.
- **What to change:** Keep the existing dismiss behavior, but consider presenting the reminder in a compact account-setup checklist or a lower-profile banner; retain a durable status/action in account settings and offer a later reminder only if the account is still unlinked. Respect safe areas and test with the keyboard open and in landscape.
- **Size:** **Small** — presentation and persistence policy.
- **Where observed:** 390px captures of `chat`, `groups`, `explore`, `games` and `me` from `test/screens-audit.mjs`; `public/index.html` `#mailNudge` (searchable by ID); `public/app.js` email-nudge rendering.

### 8. Make discovery and following the bridge between empty sections

- **What is wrong or missing today:** Explore includes suggested/recent/popular filters, but a brand-new account with no social graph has no obvious guided route from “nothing here” to following people. This compounds the empty chat, group and reels experience: the app has multiple destinations, but not a clear way to seed them with relevant people or first-party content.
- **What to change:** Add a compact “find people” onboarding step (username search, invite link and opt-in suggestions), a clear follow action on profiles/posts, and empty-state actions that cross-link from Explore to chat/groups. Explain why suggested users appear and provide hide/not-interested controls so discovery feels intentional rather than arbitrary.
- **Size:** **Medium** — discovery flow and cross-links, using existing search/follow primitives.
- **Where observed:** 390px Explore capture; `public/explore.js`; `public/index.html` `#paneExplore`; `docs/FEATURE_MATRIX.md` lines 58–64.

### 9. Reduce choice overload in the Games Centre and clarify who can play

- **What is wrong or missing today:** The Games tab is visually polished and card-based, but it exposes many different game types and currency/shop/leaderboard controls at once. A new user can see a long catalogue before knowing which games are quick solo play, which need another player/room, or what the zero-balance/coin indicators mean. The current 390px surface is scroll-heavy.
- **What to change:** Organize games by “play now,” “with friends,” and “more”; label player count, expected session length and whether a room/invite is needed; put the most accessible game first; and explain currency before showing a balance/shop action. Add a return-to-game/recently-played row so repeat play is easy.
- **Size:** **Small** — mostly content hierarchy and labels; **Medium** if game discovery/recent-play state is added.
- **Where observed:** 390px Games capture; `public/games.css` grid/card rules; `public/app.js` `renderGames()`; `test/games-screen.mjs`.

### 10. Make group joining and setup understandable before the user commits

- **What is wrong or missing today:** The Groups screen puts “new group” and “search/join” controls together, but the join field accepts a group link or `@username`, while creating a group depends on having contacts who have initialized encrypted chat keys. Those constraints are not obvious until the user hits an error. Group creation is consequently least discoverable to someone just starting out.
- **What to change:** Separate “Create group” from “Join with invite”; explain that an invite may require admin approval and that adding people requires them to have a Wasla account/key setup. On failure, give the next action in plain language and retain entered data. Offer an invite/share path from the empty state.
- **Size:** **Small** — copy and flow; **Medium** if an invite/join landing flow is added.
- **Where observed:** 390px Groups capture; `public/index.html` group controls and `#grpCreate`; `public/groups.js` lines 252–280; `docs/FEATURE_MATRIX.md` lines 46–49.

## Mobile review notes (390px)

- The bottom navigation remains visible and touch-sized across primary tabs; chat switches between list and conversation rather than squeezing both into one narrow view. These are good mobile foundations (`public/index.html` responsive rules around lines 413–437).
- The auth form fits the tested 390 × 844 viewport, and the empty chat/groups states avoid horizontal overflow. The main mobile opportunity is not basic fit but making each available vertical pixel productive and limiting repeated banners.
- The reels view is full-screen and immersive by design, but that makes provider/loading failures especially visible. Validate on real iOS Safari and Android Chrome, on weak connections, with reduced motion, and with external embeds blocked.
- The product already documents responsive screenshot checks (`test/screens-audit.mjs`), but visual/user-journey checks should also assert recovery actions and meaningful empty/loading/error states—not only overflow, font size and the presence of core elements.
