# RC 1/2

لعبة سباق عربيات أركيد من وصلة: عربية على حلبة مقفولة، تلات لفات، وعدّاد للفة وأحسن لفة.
الفولدر ده فيه كل حاجة اللعبة محتاجاها — كود واحد، ومفيش أي مكتبة ولا CDN ولا صورة ولا ملف صوت من برّه.

## الملفات
- `race.js` — كل كود اللعبة: WebGL خام، الحلبة، فيزيا العربية، الكاميرا، التحكم باللمس، العدّادات. بيعرّف `window.WaslaRace` بـ`open()` و`close()` و`state()`.
- `README.md` — الملف ده.

## إزاي بتشتغل
- **الحلبة** بتتولّد من نقاط تحكم بيمرّ عليها Catmull-Rom، وعرض الأسفلت ١٦ متر، وطولها حوالي ٧٠٠ متر. الأسفلت والخطوط والكرب والنجيلة وخط البداية كلهم بيتجمّعوا في بافر واحد، فالسّباق كله ٣ draw calls.
- **العربية** فيزيا أركيد: بنزين وفرامل ودركسيون، لزوق أقل على النجيلة (أقصى سرعة ١٦٥ كم/س على الأسفلت و٦٠ على النجيلة)، ولو بعدت أوي عن التراك بترجع عليه.
- **اللفة** بتتحسب من أقرب نقطة على خط منتصف التراك: أول ما تعدّي خط البداية بتحسب لفة، ووقتها بيتسجّل، وأحسن لفة بتتحفظ.
- **التحكم**: بنزين وفرامل على اليمين، والدركسيون (شمال/يمين) على الشمال. على الكمبيوتر: الأسهم أو WASD، ومسافة فرامل، وR يعيد السباق بعد ما يخلص.
- **الشاشة**: اللعبة بالعرض. لو الموبايل واقف، المسرح بيلف ٩٠ درجة وبيظهر تنبيه "قلّب الموبايل".

## اللعب مع صاحبك (أونلاين)
- من القائمة: «العب مع صاحبك» → «اعمل غرفة» بيطلع كود ٤ حروف، أو «انضم» بالكود اللي صاحبك بعته.
- الغرفة والتزامن على WebSocket اللي على سيرفر وصلة نفسه (`/ws`): `race_create`, `race_join`, `race_start`, `race_state`, `race_finish`, `race_ready`, `race_leave`.
- السيرفر هو اللي بيولّد الكود، بيسيب لاعبين اتنين بس في الغرفة، بيبعت بداية واحدة للاتنين (عدّ متناسق)، وبيعدّي حالة كل عربية للتاني ~٨ مرات في الثانية، وبيحكم ترتيب النهاية.
- الفيزيا بتاعة كل عربية بتتحسب في متصفح صاحبها؛ عربية الخصم بتتحرك على آخر حالة وصلت مع تعويض التأخير.
- لو الخصم خرج أو الاتصال قطع، اللعبة بتقولك وترجّعك للقائمة.
- رسايل السباق ليها ميزانية لوحدها على السوكيت (٢٤٠ رسالة/١٠ث) عشان الحركة تبقى سلسة من غير ما تتلخبط مع حد الشات (٤٠/١٠ث).

## تشغيلها لوحدها
```html
<script src="race.js"></script>
<script>WaslaRace.open();</script>
```
لازم تتقدّم من سيرفر (مش `file://`).

## للاختبار
`window.WaslaRace.state()` بيرجّع حالة السباق، و`drive({gas, brake, steer})` بيحقن تحكم بدل اللمس،
و`car()` بيرجّع العربية الحية، و`track()` بيرجّع نقاط الحلبة — عشان `test/race-game.mjs` يجرّب لفة كاملة.

---

# RC 1/2 (English)

An arcade car racing game from Wasla: one car on a closed circuit, three laps, with a lap timer and a best lap.
This folder holds everything the game needs — one code file, no library, no CDN, no external image or sound.

## Files
- `race.js` — the whole game: raw WebGL, the circuit, car physics, camera, touch controls, HUD. Exposes `window.WaslaRace` with `open()`, `close()`, `state()`.
- `README.md` — this file.

## How it works
- **Circuit**: a closed Catmull-Rom spline through control points, 16 m of asphalt, about 700 m long. Asphalt, edge lines, kerbs, grass and the start line are merged into one buffer, so a race is 3 draw calls.
- **Car**: arcade physics with gas, brake and steering; less grip on grass (165 km/h max on asphalt, 60 on grass), and it is put back on the track if it strays too far.
- **Laps**: counted from the nearest point on the centre line; crossing the start line closes a lap, its time is recorded, and the best lap is kept.
- **Controls**: gas and brake on the right, steering on the left. On a computer: arrows or WASD, space to brake, R to restart after the race.
- **Screen**: landscape. If the phone is upright the stage rotates 90 degrees and a "turn the phone" note shows.

## Run it alone
```html
<script src="race.js"></script>
<script>WaslaRace.open();</script>
```
It must be served over HTTP (not `file://`).

## For tests
`window.WaslaRace.state()` returns the race state, `drive({gas, brake, steer})` injects input instead of touch,
`car()` returns the live car and `track()` returns the circuit points — that is how `test/race-game.mjs` drives a full lap.
