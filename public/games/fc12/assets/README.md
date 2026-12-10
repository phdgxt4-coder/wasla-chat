# أصول لعبة FC 1/2 — FC 1/2 game assets

كل ملفات الأصول اللي المستخدم بعتها للعبة، بأسماء واضحة. الملفات اللي اللعبة بتحمّلها فعلاً
موجودة في الجذر، والنسخ الأصلية زي ما اتبعتت موجودة في `source/` عشان نرجع لها بعدين.

Every asset the user sent for the game, under a descriptive name. Files the game actually loads
sit in this folder; the untouched originals are kept in `source/` so we can come back to them.

## الملفات اللي اللعبة بتحمّلها — files the game loads

| File | Size | What it is |
| --- | --- | --- |
| `goal.glb` | 212 KB | مرمى كورة بجول وشبكة، 100 عقدة، من غير صور. `goal.glb` is the football goal (posts, net), 100 nodes, no textures. Loaded and scaled to the pitch width and height. |
| `ball.glb` | 949 KB | كورة خفيفة اللعبة بتحمّلها. A lightweight ball built from the user's source ball and its base colour map, tinted because the source maps are dark. Meant to be swapped when the white base map arrives. |
| `grass.jpg` | 347 KB | صورة النجيلة الأصلية مضغوطة لـ 1024×1024. The user's pitch photo, downscaled to 1024×1024 and tiled 6×10 across the field. Original kept at `source/grass-turf-original.jpg`. |
| `kick.mp3` | 117 KB | صوت رفسة الكورة (3.25 ثانية). Ball kick sound, 3.25 s. Byte-identical to the file the user sent. |
| `whistle-kickoff.mp3` | 37 KB | صفارة بداية الماتش (1.41 ثانية، كذا نفخة). Kick-off whistle, 1.41 s, multi-blast. Byte-identical to the file the user sent. |
| `whistle-fulltime.mp3` | 21 KB | صفارة نهاية الماتش (0.59 ثانية). Full-time whistle, 0.59 s. Byte-identical to the file the user sent. |
| `cheer.mp3` | 82 KB | صوت جمهور بعد الجول (4.32 ثانية). Crowd cheer for goals, 4.32 s. Byte-identical to the file the user sent. |

## النسخ الأصلية — originals in `source/`

| File | Size | What it is |
| --- | --- | --- |
| `source/goal-net-original.glb` | 212 KB | نفس ملف المرمى اللي المستخدم بعته، من غير أي تعديل. The user's goal file exactly as sent (identical checksum to `goal.glb`). |
| `source/grass-turf-original.jpg` | 2.2 MB | صورة النجيلة الأصلية 1024+ بكسل زي ما اتبعتت. The user's original pitch photo, full resolution. |
| `source/ball-source-full.glb` | 6.1 MB | كورة المستخدم الأصلية بجودة عالية، جوّه الـ zip اللي بعته (1 mesh, 7 صور جوّه الملف). The user's full-quality ball from the zip he sent, with its embedded textures. |
| `source/ball-textures/ball-panels-basecolor.png` | 963 KB | 2048×2048 base colour للكورة. Base colour map for the ball panels. |
| `source/ball-textures/ball-black-panels-basecolor.png` | 330 KB | 2048×2048 base colour للبانلات السودا. Base colour for the black panels. |
| `source/ball-textures/ball-black-panels-basecolor-alt.png` | 589 B | 2048×2048 لون واحد بديل (مش صورة حقيقية). Flat 2048×2048 placeholder colour, alternate black panels. |
| `source/ball-textures/ball-black-panels-normal.png` | 528 KB | 2048×2048 normal map للبانلات السودا. Normal map for the black panels. |
| `source/ball-textures/ball-panels-roughness.png` | 434 KB | 2048×2048 roughness (قناة G). Roughness map, G channel. |
| `source/ball-textures/ball-black-panels-roughness.png` | 261 KB | 2048×2048 roughness للبانلات السودا (قناة G). Roughness for the black panels, G channel. |
| `source/ball-textures/ball-grunge-detail.png` | 354 KB | 2048×2048 تفاصيل/بقع (قناة B). Grunge detail map, B channel. |
| `source/ball-textures/ball-grunge-detail-alt.png` | 589 B | 2048×2048 لون واحد بديل للتفاصيل. Flat placeholder for the grunge map. |
| `source/player-rigged-char1.glb` | 17.2 MB | اللاعب اللي عليه هيكل عضم وحركة جري: skin واحد، 26 عقدة، حركة `Armature\|Run_03\|baselayer`. The rigged player: one skin, 26 nodes, one run animation. Too heavy for the 3 MB game budget as-is; needs decimation before it goes on the pitch. |
| `source/player-run-small.glb` | 1.87 MB | نسخة خفيفة من اللاعب المجسّم، بنفس الحركة الحقيقية `Armature\|Run_03\|baselayer` (25 مفتاح، 0.83 ثانية، 24 عقدة) و27,816 رأس. الفرق إن التكستشر الـ4096×4096 PNG (15.5 ميجا) اتصغّر لـ1024×1024 JPEG (143 كيلو)، فالمجسّم بقى 1.87 ميجا بدل 17.2. مفيش أي تغيير في العضم أو الحركة. Lightweight copy of the rigged player with the same real run clip (25 keys, 0.83 s, 24 joints) and 27,816 vertices; only the 4096² PNG texture was downscaled to 1024² JPEG. No rig or animation change. |
| `player-run-low.glb` | 652 KB | نفس اللاعب بعد تصغير الشبكة (7,593 مثلث بدل 22,779) مع الاحتفاظ الكامل بالعضم والحركة — ده اللي بيلعب على الملعب. The same rigged player decimated to 7,593 triangles with the rig and Run_03 clip kept intact; this is the file the game loads. |
| `ball-tex.glb` | 1.06 MB | الكورة اللي في اللعبة: نفس الميش القديم (3 أجزاء) بتكستشرات المستخدم الجديدة — بانلات بيضا وسودا 1024 JPEG. The in-game ball: the same mesh with the user's new white/black panel colour maps. |
| `source/ball-textures-v2/` | 2.9 MB | تكستشرات الكورة الأصلية اللي وصلت 2026-12-10 (base/normal/roughness) + README بالمقابل. The user's original ball texture set with a mapping README. |
| `source/athlete-reference-static.glb` | 18.4 MB | مجسّم لاعب ثابت (25 mesh، 15 صورة، من غير هيكل عضم) — مرجع للشكل بس. Static athlete model, reference only, no rig. |
| `source/unidentified-node0.glb` | 16.8 MB | الملف اللي اسمه node_0. اتفحص: مش استاد — مجسّم 0.93×0.87×0.34 متر من غير هيكل عضم. محفوظ هنا للمراجعة، مش مستخدم في اللعبة. The file labelled node_0. Checked: not a stadium, a 0.93×0.87×0.34 m model with no rig. Kept for reference, not used. |

## ملاحظات — notes

- الأصوات الأربعة والمرمى مستخدمين زي ما هما، فمفيش نسخة تانية منهم في `source/` (نفس الـ checksum).
- The four sounds and the goal are used unchanged, so they are not duplicated in `source/` (same checksums).
- التكستشر الكبير كان هو سبب حجم ملفات اللاعب: 4096×4096 PNG لوحده 15.5 ميجا. The oversized texture was the whole reason the player files were heavy: one 4096² PNG at 15.5 MB.
- دي أصول المستخدم، ممنوع تتحذف. These are the user's assets and must never be deleted.

- `ball-normal.jpg` (1024, 16 KB) — من `blacknor_4.png` من نفس الـzip، خريطة النورمال.
- `ball-rough.jpg` (512, 24 KB) — قناة G من `rough_1@channels=G.png` بقت grayscale للخشونة.
