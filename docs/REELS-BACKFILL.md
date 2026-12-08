# TikTok reel backfill: the full pipeline

One-time job. It takes the links left in `public/tiktok-reels.json`, turns each one into a
clean video file, publishes it as a reel on the site, and removes the link from the list once
the post is live and verified.

This document is the method end to end: every step, the command that does it, and the check
that has to pass before the next step runs.

---

## 0. What you need

- `ffmpeg` and `ffprobe` on the machine that does the work.
- `curl`, `jq`, and Node 18+.
- A signed-in session on the site (cookie only). Nothing else: no API key, no admin token,
  no database access. The repo is public, so no secret ever goes into it or into this file.

## 1. The list file

`public/tiktok-reels.json` is a JSON array. One entry looks like this:

```json
{"id":"7715875977053621525","h":"ahmednagy1010","d":"caption text …","p":1200000,"s":125}
```

- `id`: the TikTok video id. The source page is `https://www.tiktok.com/@<h>/video/<id>`.
- `h`: the TikTok handle. It is stored on the post as `source_handle` and shown as the credit.
- `d`: the caption, copied to the post body (the server caps the caption at 200 characters).
- `p`, `s`: the original play and like counts. Informational only, the pipeline does not use them.

The list is also the resume list. Each entry is deleted **after** its post is verified, so the
length of the file is exactly the work that is left, and a re-run picks up where the last run
stopped without touching anything twice.

## 2. Resolve the link to a direct mp4

TikTok's own CDN answers our server and the cloud browser with 403, so the bytes come from a
third-party resolver (tikwm). It returns a normal mp4 URL:

```bash
H="ahmednagy1010"; ID="7715875977053621525"
SRC="https%3A%2F%2Fwww.tiktok.com%2F%40${H}%2Fvideo%2F${ID}"
curl -sS --max-time 40 "https://www.tikwm.com/api/?url=${SRC}&hd=1" -o /tmp/res.json
URL=$(jq -r '.data.hdplay // .data.play // empty' /tmp/res.json)
case "$URL" in /*) URL="https://www.tikwm.com$URL";; esac
```

Checks before going on:

- `jq -r '.code' /tmp/res.json` is `0`.
- `URL` is not empty and starts with `http`.
- `jq -r '.data.duration' /tmp/res.json` is a number greater than 0.

Retry the resolve up to 3 times, 5 seconds apart. If it still fails, skip the entry and log it
(see §8). Never guess a CDN URL by editing the id into a pattern: a made-up URL 404s.

## 3. Download

```bash
curl -sSL --retry 3 --retry-delay 4 --max-time 600 "$URL" -o in.mp4
ffprobe -v error -select_streams v:0 -show_entries stream=width,height,duration,codec_name \
  -of csv=p=0 in.mp4
```

Check that the file is over 200 KB and that ffprobe prints a width and a height. A resolver can
answer `code: 0` with a `play` URL that serves an error page; the ffprobe check catches that.

## 4. Find the padded bars

Some of these videos are a smaller picture sitting inside a bigger canvas: black bands on the
sides, or above and below, or both. The bars are baked into the pixels, so they have to be
measured and then cut off.

```bash
ffmpeg -hide_banner -nostats -i in.mp4 -vf cropdetect=24:2:0 -f null - 2>&1 \
  | grep -o 'crop=[0-9:]*' | tail -1
# crop=576:1024:0:0
```

`cropdetect=24:2:0` means: treat anything darker than 24 as a bar, round the result to even
numbers, and reset the measurement every 0 frames (measure the whole clip). The last line of
output is the answer: `crop=W:H:X:Y`, the picture that is left after the bars.

If `W:H` equals the source width and height, there are no bars. Keep the file as it is and jump
to §6.

## 5. Cut the bars off and re-encode

```bash
ffmpeg -y -hide_banner -loglevel error -i in.mp4 \
  -vf "crop=576:1024:0:0" \
  -c:v libx264 -crf 20 -preset veryfast -pix_fmt yuv420p \
  -c:a aac -b:a 128k -movflags +faststart out.mp4
```

- The crop cannot be done without a re-encode: the frame size changes.
- `-crf 20 -preset veryfast` is the balance we settled on. Good enough to look untouched on a
  phone, small enough to upload quickly. Do not push crf lower to "be safe": it only makes the
  file bigger.
- `-pix_fmt yuv420p` keeps it playable in every browser, including Safari.
- `-movflags +faststart` puts the index at the front so playback starts before the whole file
  arrives.

## 6. Verify there are no bars left

Run the same `cropdetect` on `out.mp4`:

```bash
ffmpeg -hide_banner -nostats -i out.mp4 -vf cropdetect=24:2:0 -f null - 2>&1 \
  | grep -o 'crop=[0-9:]*' | tail -1
# must be crop=<full width>:<full height>:0:0 of the output file
```

Any other value means the crop was wrong: a real dark edge of the picture got eaten, or a band
survived. Discard the output, log the entry as skipped, and move on. Also check the output
dimensions with ffprobe and compare them with `W` and `H`.

## 7. Upload and publish

The video goes to the reels surface of the signed-in account. The publish route takes the raw
bytes and the metadata in the query string:

```
POST /api/posts/video?surface=reels&caption=…&src_handle=<h>&src_id=<id>&src_batch=<batch>
Content-Type: video/mp4
<body = the mp4 bytes>
```

- `caption` is the entry's `d`, capped at 200 characters.
- `src_handle` and `src_id` are stored on the post row, so the credit on the reel and the
  original link can always be traced back.
- `src_batch` is a label for the run (the date is enough), so a batch can be found later.
- The server sniffs the bytes and rejects anything that is not a real video. It also refuses a
  body over 50 MB (`413 too_large`) and takes at most one post per second per account, so pace
  the loop.

### 7a. One request, up to 50 MB: what the run actually uses

The server takes the whole mp4 in one body and refuses anything over 50 MB (`413 too_large`).
The 25 MB figure is the composer's own file-input cap, not the API's: a fetch from the page is
not subject to it, so a 24.8 MB reel goes up in one request. That is how every reel in the
backfill went up.

The session cookie is HttpOnly, so `curl --cookie` is not available in practice. The publish is
done from inside the signed-in page instead: the page carries a hidden `<input type="file">`,
the file is put on it, and the page posts it to the same route with the cookie the browser
already holds.

```js
// in the page, on any page of the site while signed in
const f = document.getElementById('agentpick').files[0];
const q = '?surface=reels'
  + '&caption=' + encodeURIComponent(CAPTION)
  + '&src_handle=' + encodeURIComponent(HANDLE)
  + '&src_id=' + ID
  + '&src_batch=' + BATCH;
const r = await fetch('/api/posts/video' + q, {
  method: 'POST', headers: { 'Content-Type': 'video/mp4' }, body: f
});
const j = await r.json();   // 201 + { post: { id, video, ... } }
```

If a script does have a usable cookie, the same thing is one curl call:

```bash
curl -sS -X POST \
  --cookie "$SESSION" \
  -H 'Content-Type: video/mp4' \
  --data-binary @out.mp4 \
  "https://<host>/api/posts/video?surface=reels&caption=<url-encoded>&src_handle=${H}&src_id=${ID}&src_batch=backfill-$(date +%F)"
```

### 7b. Chunked upload: for anything over 50 MB, or a link that keeps dropping

Not needed for a normal reel, but it exists and it resumes. The file goes up in 2 MB parts and
the post is created from the assembled upload. The server keeps the parts on disk for 6 hours and lets the same user resume
the same size instead of starting over:

```bash
SIZE=$(stat -c%s out.mp4)
# 1) open the upload (or resume one with the same size)
UP=$(curl -sS -X POST --cookie "$SESSION" -H 'Content-Type: application/json' \
      -d "{\"size\":$SIZE,\"mime\":\"video/mp4\"}" "https://<host>/api/uploads/init")
ID_UP=$(echo "$UP" | jq -r '.id')
HAVE=$(echo "$UP" | jq -r '.have[]?')          # parts already on the server

# 2) send the parts that are missing, 2 MB each, numbered from 0
split -b 2097152 -d -a 4 out.mp4 part_
for f in part_*; do
  n=$((10#${f#part_}))
  echo "$HAVE" | grep -qx "$n" && continue
  curl -sS -X PUT --cookie "$SESSION" -H 'Content-Type: application/octet-stream' \
    --data-binary "@$f" "https://<host>/api/uploads/${ID_UP}/${n}"
done

# 3) publish from the assembled upload
curl -sS -X POST --cookie "$SESSION" \
  "https://<host>/api/posts/video?upload=${ID_UP}&surface=reels&caption=…&src_handle=${H}&src_id=${ID}"
```

`GET /api/uploads/<id>` returns `have`, the parts the server already holds. That is what makes a
cut connection resumable: re-run step 2 and the parts that landed are skipped. If a part is
lost, the publish answers `400 incomplete` and the loop sends the missing ones again.

## 8. Verify the post

The publish response is `201` with the post object, which carries the post `id` and the
`video_url` the video host returned. Check, in this order:

1. `201` and a numeric `post.id`.
2. Fetch the post's video and confirm it plays (the reel viewer shows it, first frame not black).
3. The published video's dimensions equal the cropped dimensions from §5. If the host re-encoded
   to something else, the framing is not what we verified, so treat it as a failure.

Only then remove the entry from `public/tiktok-reels.json` and commit that with the batch label.
A run that dies before the commit simply leaves the entry in the list, and the next run redoes
that one file. That is the safe direction: an entry is never removed before its post is checked.

## 9. Re-running, and resuming after a stop

- Re-run: start the loop again over the current `public/tiktok-reels.json`. Already-published
  entries are gone from the file, so nothing is published twice.
- Resume after a stop: nothing special. The loop is written per entry (resolve, download, crop,
  verify, upload, publish, verify, remove, commit) so a stop at any point leaves at most one
  entry half-done, and that entry is still in the list.
- Keep a plain-text run log: one line per entry, `<id> <handle> <status> <post id or reason>`.
- Keep a separate `skipped.tsv` of the ids that can never be published (no video stream, see
  §10) and filter the queue by it. Otherwise every run spends resolver calls on the same photo
  posts again and again.
  Skipped entries are listed by handle and id so they can be retried by hand later.
- Never delete a post to fix a mistake. If a wrong post lands, report its id; the owner removes
  it from the panel himself.

## 10. When something fails

| Symptom | What it means | What to do |
| --- | --- | --- |
| Resolver answers `code != 0`, or empty `play`/`hdplay` | the resolver does not have this video | retry 3 times, then skip and log |
| Resolver answers, download is 403 or a few KB | the resolved URL expired or is an error page | resolve again once, then skip |
| `cropdetect` returns a box smaller than the picture | a genuinely dark scene edge | re-run with `cropdetect=16:2:0`; if it still eats the picture, publish uncropped and log it |
| `cropdetect` still finds bars after the crop | wrong crop box, or bars on two axes | run `cropdetect` twice in a row (`cropdetect` then `cropdetect` again on the output) and use the second answer |
| The server answers `502 video_upload_failed` | the bytes are not a playable mp4, even if the download looked complete | check with `ffprobe`: `moov atom not found` means a truncated download. Delete it and fetch again |
| The server answers `502` with "Application failed to respond" | the app was restarting, usually because a push triggered a Railway redeploy | wait for the deploy to settle and retry. It has published on retry every time |
| The same file 502s twice while its neighbours publish fine | something in that encode the host refuses | re-encode with `-an` (no audio track) and retry |
| `ffprobe` shows only an audio stream, no video | the source is a photo or audio-only post | skip it, log it, and add the id to `skipped.tsv`. There is no video to publish |
| `413 too_large` | file over 50 MB after the crop | lower `-crf` to 23 and re-encode; if still over, split is not an option, skip and log |
| `415 bad_video` | the bytes are not a video the server accepts | check ffprobe; re-encode to `yuv420p` h264 mp4 |
| `429 too_many` | posting faster than the account allows | back off 30 s and continue, do not parallelise |
| Several failures in a row | a real pattern, not bad luck | stop the run and report it: do not burn the whole list on it |

## 11. The caveat that has to stay with this file

The resolver is a third-party service used for a **one-time backfill only**. It is not part of
the product: no page, no endpoint, no cron job may call it, and nothing in the app depends on it
being up. If it disappears tomorrow, the site keeps working exactly as it does now; the only
thing lost is the ability to import old TikTok links, which is a one-time job by definition.

---

## 12. How one reel looks right on a phone and on a tablet

There is one file per reel. There is no phone version and no tablet version, and there does not
need to be. Two things do the work: the crop takes TikTok's padding out before upload, and the
player fits the whole picture at its true shape wherever it is shown.

**The crop.** Some of these videos come padded: the real picture sits inside a taller or wider
canvas with black bands around it. The bands are pixels, so no player can remove them. Steps 4
and 5 find them and cut them off, and the file that gets uploaded holds only the picture, at the
picture's own shape. Everything after that can trust the file's dimensions to be the shape of
the video itself.

**The player.** Every reel is drawn with `object-fit: contain`, so the whole frame is always
inside the screen, at its true shape, never blown up to fill the screen and never trimmed at the
edges. Whatever space is left over is filled with a blurred, muted, looping copy of the same
video placed behind it, so the leftover reads as part of the picture instead of two dead black
bands. A vertical clip on a wide screen gets the backdrop at its sides; a landscape clip on a
tall phone gets it above and below; a clip whose shape already matches the screen gets no
backdrop at all and fills it edge to edge.

**Why one file and not two.** A second encode per screen size would double the storage, drift
apart from the first copy as soon as either is touched, and still be wrong on the next device
that shows up. Fitting the whole picture and filling the rest is one rule that holds on every
screen from a phone to a tablet, with no per-device work and nothing to keep in sync.

**The progress bar.** It sits at exactly the nav's height from the bottom of the screen, which
puts it on the nav's top edge: below the caption, the sound line and عرض المزيد, and above the
nav rather than behind it. The test does not hardcode that number. It reads the nav's height and
the bar's offset out of the CSS and asserts that they are equal and that the caption block sits
above the bar, so moving the nav later cannot leave the bar drawing through the text or hiding
underneath the tabbar.

**The check.** Every reel is checked at two sizes, 390x844 for a phone and 768x1024 for a
tablet, once with a vertical clip and once with a landscape one. For each, the numbers that have
to be recorded are the source dimensions, the rendered box, the computed scale, the size the
picture is actually drawn at, and whether the whole source width is visible. Nothing is cropped
and nothing is cut off at the edges if the drawn size equals source x scale and both drawn
dimensions fit inside the box. The leftover shows up as backdrop, and the screenshots have to
show it that way too.

## 13. حدود الداونلودر (ديسمبر ٢٠٢٦)

- الحد الأدنى لحجم الملف بقى ٢٠ كيلوبايت بدل ٢٠٠. الفيديوهات القصيرة HEVC بتنزل تحت ٢٠٠ كيلوبايت وكانت بتترمي غلط؛ دلوقتي اللي بيحدد هو وجود مسار فيديو مش حجم الملف.
- أي كوديك غير h264 بيتحول لـ h264 قبل النشر، لأن كروم مابيشغلش HEVC. الفايل اللي مش محتاج قص كان بيتنقل زي ما هو، فكان ممكن يطلع أسود.
- `batch.sh` بيستبعد اللي فشل فشل دائم (مفيش فيديو، داونلود ناقص، إنكود) من الباتشات الجاية. قبل كده كان بيعيد نفس الفايلات في كل باتش والطابور مايتحركش.
- الباتش بيشتغل ١٢ ملف و٥ في نفس الوقت. الأرقام الأكبر بتتقتل قبل ما تخلص والنزليت بتبدأ من الصفر كل مرة.
