# Reels from TikTok: the links method

This is the method the site uses. TikTok videos are published on Wasla as reels that play from
the video's own TikTok link inside TikTok's official player. Nothing is downloaded, nothing is
stored, nothing is re-hosted, and there is no storage or bandwidth cost on our side.

The old download-and-upload pipeline is kept at the end as an appendix. It is for the owner's own
videos only and is not the method to use for anyone else's content.

---

## 1. The file

`public/tiktok-reels.json` is a JSON array. It is served as a static asset, so it is also readable
at `https://<host>/tiktok-reels.json`. One entry:

```json
{"id":"7715875977053621525","h":"ahmednagy1010","d":"caption text …","p":1200000,"s":125}
```

- `id` — the TikTok video id, digits only, 6 to 25 of them. The source page is
  `https://www.tiktok.com/@<h>/video/<id>`. This is the only field the player needs.
- `h` — the TikTok handle that posted the video. Shown as the credit and kept so the source can
  always be traced.
- `d` — the caption, copied from the video. The site caps captions at 200 characters.
- `p` — the video's view count when it was collected. Informational.
- `s` — the video's like count when it was collected. Informational.

Entries with an `id` that is not all digits, or is shorter than 6 or longer than 25 characters,
are dropped when the page loads them.

## 2. How the reels screen renders them

`public/reels-page.js` is the whole rendering path:

1. It fetches `/tiktok-reels.json` on load, together with `/api/videos` (our own hosted videos).
2. It shuffles the link list with a per-session order kept in `sessionStorage`, so the same person
   sees the same order while they are on the page, and a different order next session.
3. It takes the first 30 entries of that order and appends them to the feed after our own videos.
4. Each entry becomes a full-screen `<section class="reel tt">` containing an iframe of
   `https://www.tiktok.com/player/v1/<id>`. Frames are created lazily: only the reel being watched
   and its neighbours get a `src`, so opening the page does not start 30 players at once.
5. The page's CSP allows `frame-src https://www.tiktok.com`; without that line the iframe renders
   a grey error box.

Because of step 3, the file is a pool, not a playlist: 3000 entries means every visitor gets 30 of
them, not 3000. The number of reels on a profile is a different number — those are hosted posts.

## 3. Adding entries

1. Collect the videos to add: `id`, handle, caption, views, likes.
2. Read the current `public/tiktok-reels.json` and drop any `id` already in it. The file is the
   record of what is published, so it is also the duplicate check.
3. Append the new entries to the end of the array. Existing entries are never rewritten or
   reordered.
4. Commit the file and push. The push deploys; no server code changes and no migration.
5. Verify: fetch `https://<host>/tiktok-reels.json` and confirm the new length, then open
   `/reels` signed in at 390px and confirm a new entry loads its player and plays.

## 4. What not to do

- Do not remove an entry after publishing it. Deleting a link entry deletes the reel: there is no
  stored copy to fall back on. The old download pipeline removed entries because the file was a
  work queue; for links the file is the content.
- Do not put anything but TikTok video ids in `id`. A made-up id is a dead player.
- Do not add videos from accounts the owner did not ask for. The list is his curation.

## 5. Trade-offs against hosting the files

Links: free, nothing stored, no bandwidth on our Cloudinary accounts, and the video keeps playing
if it is taken down elsewhere only for as long as TikTok serves it. The cost is TikTok's own
player chrome — its logo, follow button and share rail are drawn inside the frame, and the frame
cannot be stripped without cropping the picture. If a video is deleted on TikTok, the reel goes
blank.

Hosted files: our own player and a clean look, but every reel is a file on our storage, it has to
be downloaded and re-encoded first, and re-hosting someone else's video is a rights problem.

---

# Appendix: download and upload (owner's own videos only)

Kept for the case where the owner wants one of his own videos to look like the site's hosted
reels rather than a TikTok embed. Do not use this for other people's videos.

It needs `ffmpeg`, `ffprobe`, `curl`, `jq` and a signed-in session.

1. Resolve the link to a direct mp4 through the third-party resolver (TikTok's CDN answers our
   server with 403): `https://www.tikwm.com/api/?url=<encoded tiktok url>&hd=1`, then read
   `.data.hdplay // .data.play`. Retry three times, five seconds apart, then skip.
2. Download it, and check it is over 20 KB and that `ffprobe` reports a video stream and a size.
3. Find the padded bars: `ffmpeg -i in.mp4 -vf cropdetect=24:2:0 -f null -` and take the last
   `crop=W:H:X:Y`. If `W:H` equals the source size there are no bars.
4. If there are bars, cut them with a re-encode:
   `-vf crop=W:H:X:Y -c:v libx264 -crf 20 -preset veryfast -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart`.
   Non-h264 sources must be re-encoded anyway: Chrome does not play HEVC.
5. Re-run `cropdetect` on the output; the result must be the full frame. If not, discard and skip.
6. Publish it as a post on the reels surface:
   `POST /api/posts/video?surface=reels&caption=…&src_handle=<h>&src_id=<id>&src_batch=<label>`
   with the mp4 bytes as the body. The server takes up to 50 MB in one body, sniffs the bytes, and
   allows about one post per second per account. Over 50 MB, use the chunked upload route
   (`/api/uploads/init`, 2 MB parts, then publish with `?upload=<id>`).
7. Only after the post is verified playing may the source entry be removed from
   `public/tiktok-reels.json`, and only for this pipeline.

Storage: these files live on Cloudinary, roughly 3 MB per reel at the settings above, and the
accounts are the six free ones in `CLOUDINARY_ACCOUNTS`, 25 credits each per month shared between
storage and viewing bandwidth.
