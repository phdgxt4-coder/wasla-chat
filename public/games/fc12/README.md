# FC 1/2

لعبة كورة أركيد من وصلة: ماتش واحد ضد واحد (أنت ضد الكمبيوتر) جوّه شاشة الألعاب.
الفولدر ده فيه كل حاجة اللعبة محتاجاها، ومفيش أي اعتماد على أي حاجة برّاه غير اللي بيفتحها.

## الملفات
- `football.js` — كل كود اللعبة: WebGL خام من غير أي مكتبة، الملعب، فيزيا الكورة، الكمبيوتر اللي بيلعب ضدك، التحكم باللمس، والأصوات. بيعرّف `window.WaslaFootball` بـ`open()` و`close()` و`state()`.
- `assets/goal.glb` — موديل الجول (glTF 2.0، من غير صور جوّاه، ألوانه من الـmaterials). بيتحمّل مرة واحدة وبيتجمّع في mesh واحد.
- `assets/ball.glb` — كورة اللعبة: نفس هندسة الموديل الأصلي، من غير خرائط normal وroughness، وبخريطة اللون الأساسي بس بحجم 256.
- `assets/grass.jpg` — صورة النجيلة 1024×1024، بتتكرر على الملعب (مش بتتمط).
- `assets/kick.mp3` — صوت ضربة الكورة.
- `assets/whistle-kickoff.mp3` — صفارة بداية الماتش (وبعد كل جول).
- `assets/whistle-fulltime.mp3` — صفارة آخر الماتش.
- `assets/cheer.mp3` — هتاف الجمهور عند الجول.

## تشغيلها لوحدها
```html
<script src="football.js"></script>
<script>WaslaFootball.open();</script>
```
لازم تتقدّم من سيرفر (مش `file://`) عشان الموديلات والصور تتحمّل.

## ملاحظات
- كل الأصول اختيارية: لو أي ملف فشل تحميله، اللعبة بتكمل بالجول والكورة المبنيين في الكود.
- اللعبة بتشتغل بالعرض: المسرح بيلف لو الشاشة واقفة، وبتطلب قفل الاتجاه على العرض لو المتصفح بيسمح.

---

# FC 1/2 (English)

An arcade football match: you against the computer, built as a self-contained folder.
Raw WebGL, no engine, no external library, no CDN. Seven-ish draw calls per match.

## Files
- `football.js` — the whole game: pitch, ball physics, computer opponent, touch controls, sounds. Exposes `window.WaslaFootball` with `open()`, `close()`, `state()`, `assets()`.
- `assets/goal.glb` — the goal model (glTF 2.0, no embedded images, colours from materials). Loaded once and merged into a single mesh.
- `assets/ball.glb` — the ball: original geometry, trimmed to the base colour map only (256px), no normal or roughness maps.
- `assets/grass.jpg` — 1024x1024 grass, tiled across the pitch.
- `assets/kick.mp3` — the ball being struck.
- `assets/whistle-kickoff.mp3` — kickoff whistle (also after every goal).
- `assets/whistle-fulltime.mp3` — full-time whistle.
- `assets/cheer.mp3` — crowd cheer on a goal.

## Run it on its own
```html
<script src="football.js"></script>
<script>WaslaFootball.open();</script>
```
Serve it over HTTP (not `file://`) so the models and textures load.

## Notes
- Every asset is optional: if one fails to load, the game keeps running with the built-in goal and ball.
- The match plays in landscape: the stage rotates when the screen is portrait, and it asks for an orientation lock where the browser allows it.
