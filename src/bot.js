'use strict';
// Rule-based replies for the demo bot "بوت وصلة". No outside service, no keys.
// The member's text is normalised, matched against topic keywords (first match wins),
// and the answer for that topic is returned in Egyptian Arabic, plain Arabic, or English.
// Every answer only describes what the app does today (checked against public/app.js, public/index.html and server.js).

const HARAKAT_RE = /[ؐ-ًؚ-ٰٟـ]/g; // tashkeel and tatweel
function normalize(s) {
  return String(s || '').toLowerCase()
    .replace(HARAKAT_RE, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Terms are written in natural spelling and normalised the same way as the member's text.
function hasAny(t, terms) { return terms.some(w => t.includes(normalize(w))); }

const EG_MARKERS = new RegExp('(?<!\\p{L})(' + [
  'مش', 'مفيش', 'ازاي', 'عايز', 'عاوز', 'عايزه', 'فين', 'دلوقت', 'كده', 'بتاع', 'ليه', 'عشان', 'ازيك', 'ايه',
  'ده', 'دي', 'دا', 'حاجه', 'اللي', 'بتعمل', 'بيعمل', 'اعمل', 'ابعت', 'ضيف', 'اضيف', 'ماينفعش', 'مينفعش', 'هعمل', 'بتاعي', 'بتاعتي', 'مين', 'امتى', 'اوي', 'خالص', 'عاوزه', 'بتاعك',
].map(w => escapeRe(normalize(w))).join('|') + ')(?!\\p{L})', 'u');

const FORGOT_VERBS = ['نسيت', 'نسيته', 'نسيتها', 'ضيعت', 'ضيعته', 'forgot', 'forget', 'lost my', 'recover', 'استرجاع', 'استرجع', 'استعاده', 'استرداد'];
const PASS_WORDS = ['باسورد', 'باسوورد', 'كلمه السر', 'كلمه المرور', 'كلمه سر', 'password', 'passcode'];
const ACCOUNT_WORDS = ['حساب', 'اكونت', 'account', 'بروفايل', 'profile', 'login'];
const DELETE_VERBS = ['احذف', 'امسح', 'حذف', 'مسح', 'delete', 'remove', 'شيل حسابي'];
const CHANGE_VERBS = ['غير', 'غيّر', 'تغيير', 'عدل', 'change', 'update', 'modify'];
const WASLA_WORDS = ['وصله', 'wasla'];
const QUESTION_WORDS = ['ايه', 'عن', 'what', 'about', 'هي', 'دي', 'يعني', 'فكره', 'بتعمل', 'بيعمل', 'do', 'is'];

// Each matcher gets the normalised text t. Order below decides which topic wins.
const TOPICS = [
  { id: 'about_bot', match: t => hasAny(t, ['انت مين', 'مين انت', 'مين حضرتك', 'اسمك', 'انت ايه', 'انت بوت', 'انت روبوت', 'انت انسان', 'who are you', 'your name', 'what are you', 'are you a bot', 'are you real', 'are you human']) },
  { id: 'forgot_password', match: t => (hasAny(t, FORGOT_VERBS) && hasAny(t, [...PASS_WORDS, ...ACCOUNT_WORDS])) || hasAny(t, ['reset password', 'reset my password', 'recover my account']) },
  { id: 'change_password', match: t => hasAny(t, CHANGE_VERBS) && hasAny(t, PASS_WORDS) },
  { id: 'logout_delete', match: t => hasAny(t, ['تسجيل الخروج', 'تسجيل خروج', 'اطلع من الحساب', 'logout', 'log out', 'sign out', 'signout']) || (hasAny(t, DELETE_VERBS) && hasAny(t, ACCOUNT_WORDS)) },
  { id: 'login', match: t => hasAny(t, ['تسجيل الدخول', 'تسجيل دخول', 'سجل دخول', 'اسجل دخول', 'ادخل', 'دخول', 'login', 'log in', 'sign in', 'signin']) },
  { id: 'signup', match: t => hasAny(t, ['اعمل حساب', 'عمل حساب', 'اعمل اكونت', 'عمل اكونت', 'حساب جديد', 'اكونت جديد', 'انشاء حساب', 'سجل حساب', 'اسجل', 'تسجيل', 'اشترك', 'sign up', 'signup', 'register', 'create account', 'make an account', 'new account', 'create an account']) },
  { id: 'post', match: t => hasAny(t, ['منشور', 'بوست', 'post', 'انشر', 'feed', 'ستوري', 'قصه', 'قصص', 'story', 'stories', 'اكتب حاجه', 'publish']) },
  { id: 'email', match: t => hasAny(t, ['ايميل', 'email', 'gmail', 'جيميل', 'mail']) },
  { id: 'timer', match: t => hasAny(t, ['تايمر', 'مسح تلقائي', 'المسح التلقائي', 'تتمسح لوحد', 'يتمسح لوحد', 'تختفي', 'يختفي', 'اختفاء', 'disappear', 'vanish', 'timer', 'auto delete', 'auto-delete', 'self destruct', 'self-destruct']) },
  { id: 'voice', match: t => hasAny(t, ['صوت', 'voice', 'audio', 'record', 'ميكروفون', 'microphone']) },
  { id: 'photo', match: t => hasAny(t, ['صور', 'photo', 'picture', 'image']) },
  { id: 'block_report', match: t => hasAny(t, ['حظر', 'احظر', 'block', 'بلاغ', 'ابلغ', 'ابلاغ', 'بلغ', 'report', 'مزعج', 'مضايق', 'بيزعجني', 'يزعجني', 'تزعجني', 'ازعجني', 'spam', 'harass']) },
  { id: 'security', match: t => hasAny(t, ['امن', 'امان', 'safe', 'secure', 'security', 'protect', 'تشفير', 'مشفر', 'encrypt', 'end to end', 'end-to-end', 'بياناتي', 'بيانات', 'data', 'يتقري', 'اتقري', 'حد يشوف', 'حد يقرا', 'يتسرق', 'اتسرق', 'hack', 'تجسس', 'spy', 'اتهكر', 'يتهكر']) },
  { id: 'privacy_lock', match: t => hasAny(t, ['خصوصي', 'privacy', 'private', 'اقفل', 'قفل', 'مقفول', 'مقفل', 'lock', 'حساب خاص', 'مين يشوف', 'يشوف بروفايلي', 'يشوف منشورات', 'مش عام', 'ظاهر']) },
  { id: 'support', match: t => hasAny(t, ['دعم', 'support', 'كلم حد', 'اكلم حد', 'كلم الدعم', 'صاحب الموقع', 'الادمن', 'ادمن', 'admin', 'contact us', 'contact support', 'contact the team', 'contact someone', 'تواصل معاكم', 'تواصل معكم', 'فريق', 'مشكله', 'عطل', 'bug', 'مش شغال', 'مش بيشتغل', 'not working', 'error']) },
  { id: 'add_friend', match: t => hasAny(t, ['ضيف', 'اضيف', 'اضف', 'اضافه', 'ضيفه', 'ضيفني', 'صديق', 'اصحاب', 'صاحب', 'زميل', 'زمايل', 'friend', 'add friend', 'add contact', 'add someone', 'contact', 'جهات', 'جهه', 'كونتاكت']) },
  { id: 'follow', match: t => hasAny(t, ['تابع', 'متابع', 'follow', 'فولو', 'يتابعني']) },
  { id: 'message', match: t => hasAny(t, ['ابعت', 'بعت', 'ابعتله', 'ابعتلها', 'رساله', 'رسايل', 'رسائل', 'message', 'messages', 'send', 'dm', 'شات', 'اكلم', 'اتكلم', 'كلم حد', 'اتواصل', 'تواصل مع', 'chat']) },
  { id: 'what_is', match: t => hasAny(t, ['ايه التطبيق', 'عن التطبيق', 'عن الموقع', 'what is this', 'what is wasla', 'what s this', 'what is it', 'what does this do', 'what does it do', 'ايه ده', 'ايه دي', 'ايه الموقع', 'بتعمل ايه', 'بيعمل ايه', 'ايه الفكره', 'what do you do', 'about this app', 'about this site'])
    || (hasAny(t, WASLA_WORDS) && hasAny(t, QUESTION_WORDS)) },
  { id: 'help', match: t => hasAny(t, ['ساعد', 'help', 'what can you', 'تقدر تعمل', 'تعرف تعمل', 'بتعرف تعمل', 'ايه اللي تقدر', 'ايه الاسئله', 'ايه الاسئلة', 'اعمل ايه', 'ابدا منين', 'ابتدي منين', 'start', 'options', 'commands']) },
  { id: 'thanks', match: t => hasAny(t, ['شكر', 'تسلم', 'يسلمو', 'يسلم ايدك', 'thanks', 'thank you', 'thx', 'متشكر', 'ميرسي', 'merci', 'جزاك الله', 'الله يخليك']) },
  { id: 'greeting', match: t => hasAny(t, ['اهلا', 'اهلين', 'مرحب', 'سلام', 'ازيك', 'ازيكم', 'عامل ايه', 'عاملين ايه', 'صباح الخير', 'مساء الخير', 'صباحو', 'مساءو', 'هاي', 'اخبارك', 'ازي حضرتك', 'good morning', 'good evening', 'how are you', 'whats up', 'what s up'])
    || t.split(' ').some(w => ['hi', 'hello', 'hey', 'yo', 'hiya'].includes(w)) },
];

const ANSWERS = {
  about_bot: {
    eg: 'أنا بوت وصلة، بوت تجريبي عشان تجرب الموقع من غير ما تحتاج حد تاني. اسألني عن الحساب، أو الشات، أو المنشورات، أو الخصوصية.',
    msa: 'أنا بوت وصلة، روبوت تجريبي يساعدك على تجربة التطبيق دون الحاجة إلى شخص آخر. اسألني عن الحساب أو المحادثات أو المنشورات أو الخصوصية.',
    en: 'I am the Wasla demo bot, here so you can try the app without needing anyone else. Ask me about the account, chats, posts or privacy.',
  },
  forgot_password: {
    eg: 'من شاشة الدخول اضغط "نسيت الباسورد؟"، واكتب اسم المستخدم، وهيوصلك كود على الإيميل المربوط بالحساب. اكتب الكود والباسورد الجديد. ده بيشتغل بس لو الحساب مربوط بإيميل، ولو غيّرت الباسورد الرسايل المشفرة القديمة مش هتتفتح تاني.',
    msa: 'من شاشة الدخول اضغط "نسيت كلمة المرور؟"، واكتب اسم المستخدم، وسيصلك رمز من ستة أرقام على البريد المرتبط بالحساب. ثم اكتب الرمز وكلمة المرور الجديدة. يعمل هذا فقط إذا كان الحساب مرتبطاً ببريد، وبعد تغيير كلمة المرور لن تفتح الرسائل المشفرة القديمة.',
    en: 'On the sign-in screen tap the forgot password link, enter your username, and a 6-digit code is sent to the email linked to the account. Then type the code and a new password. This only works if the account has an email linked. If you reset the password, your old private messages will not open again.',
  },
  change_password: {
    eg: 'من الإعدادات، قسم الأمان، اكتب الباسورد القديم وبعده الجديد، واضغط "غيّر". الباسورد الجديد لازم يكون 8 حروف على الأقل فيه حروف وأرقام.',
    msa: 'من الإعدادات، افتح قسم الأمان، واكتب كلمة المرور القديمة ثم الجديدة، واضغط "غيّر". يجب أن تكون كلمة المرور الجديدة 8 أحرف على الأقل وتتضمن حروفاً وأرقاماً.',
    en: 'Go to Settings, open the Security section, type your old password and then the new one, and tap change. The new one needs at least 8 characters with letters and numbers.',
  },
  login: {
    eg: 'اكتب اسم المستخدم والباسورد في شاشة الدخول واضغط "دخول". لو معندكش حساب اضغط "سجّل دلوقتي"، ولو نسيت الباسورد اضغط "نسيت الباسورد؟".',
    msa: 'اكتب اسم المستخدم وكلمة المرور في شاشة الدخول واضغط "دخول". إذا لم يكن لديك حساب فاضغط "سجّل الآن"، وإذا نسيت كلمة المرور فاضغط "نسيت كلمة المرور؟".',
    en: 'Type your username and password on the sign-in screen and tap Sign in. No account yet? Tap Sign up. Forgot your password? Tap the forgot password link.',
  },
  logout_delete: {
    eg: 'لو الحساب مش مربوط بإيميل، لما تخرج منه كل اللي فيه بيتمسح ومفيش رجوع. ولو مربوط بإيميل، الحساب بيفضل محفوظ وتقدر ترجعله. زرار تسجيل الخروج تحت في الإعدادات.',
    msa: 'إذا لم يكن الحساب مرتبطاً ببريد إلكتروني، فعند تسجيل الخروج يُحذف كل ما فيه ولا يمكن استرجاعه. أما إذا كان مرتبطاً ببريد، فيبقى الحساب محفوظاً. زر تسجيل الخروج في أسفل الإعدادات.',
    en: 'If your account is not linked to an email, signing out deletes everything in it and it cannot be brought back. If it is linked to an email, the account stays saved. The sign-out button is at the bottom of Settings.',
  },
  signup: {
    eg: 'من شاشة الدخول اضغط "سجّل دلوقتي"، واختار اسم مستخدم من 3 لـ 20 حرف (إنجليزي صغير أو أرقام أو _)، وباسورد 8 حروف على الأقل فيه حروف وأرقام. الإيميل اختياري.',
    msa: 'من شاشة الدخول اضغط "سجّل الآن"، واختر اسم مستخدم من 3 إلى 20 حرفاً (إنجليزي صغير وأرقام و_)، وكلمة مرور من 8 أحرف على الأقل تتضمن حروفاً وأرقاماً. البريد الإلكتروني اختياري.',
    en: 'On the sign-in screen tap Sign up. Pick a username of 3 to 20 characters (lowercase English letters, numbers or _) and a password of at least 8 characters with letters and numbers. Email is optional.',
  },
  email: {
    eg: 'الإيميل اختياري. لو ربطته من الإعدادات، في قسم الحساب، حسابك بيفضل محفوظ ومش هيتمسح لو خرجت، وتقدر تستعيد الباسورد بكود يوصلك على الإيميل.',
    msa: 'البريد الإلكتروني اختياري. إذا ربطته من الإعدادات، في قسم الحساب، يبقى حسابك محفوظاً ولا يُحذف عند الخروج، ويمكنك استعادة كلمة المرور برمز يصلك على البريد.',
    en: 'Email is optional. If you link one in Settings, under the account section, your account stays saved after you sign out, and you can get a code by email to reset your password.',
  },
  timer: {
    eg: 'في الشات مع حد، اضغط زرار المسح التلقائي فوق، واختار إن الرسايل تتمسح بعد 24 ساعة أو بعد 7 أيام، أو ما تتمسحش. ده للشات مع الناس، ومعايا أنا الكتابة بس.',
    msa: 'في المحادثة مع شخص، اضغط زر المسح التلقائي في الأعلى، واختر أن تُمسح الرسائل بعد 24 ساعة أو بعد 7 أيام، أو ألا تُمسح. معي أنا يمكنك الكتابة فقط.',
    en: 'In a chat with a person, tap the auto-delete button at the top and pick 24 hours, 7 days, or never. With me you can only type text.',
  },
  voice: {
    eg: 'في الشات مع حد، لو مكتبتش حاجة هيظهر زرار الميكروفون جنب الكتابة. اضغطه واتكلم، وابعت الرسالة الصوتية. معايا أنا الكتابة بس.',
    msa: 'في المحادثة مع شخص، إذا لم تكتب شيئاً يظهر زر الميكروفون بجانب خانة الكتابة. اضغطه وسجّل رسالتك الصوتية ثم أرسلها. معي أنا يمكنك الكتابة فقط.',
    en: 'In a chat with a person, when the box is empty a microphone button shows next to it. Tap it, speak, and send the voice message. With me you can only type text.',
  },
  photo: {
    eg: 'في الشات مع حد، زرار الصورة جنب الكتابة بيبعت صورة. وفي المنشورات تقدر تنشر صورة، وتغيّر صورتك وصورة الغلاف من البروفايل. معايا أنا الكتابة بس.',
    msa: 'في المحادثة مع شخص، زر الصورة بجانب خانة الكتابة يرسل صورة. وفي المنشورات يمكنك نشر صورة، وتغيير صورتك وصورة الغلاف من الملف الشخصي. معي أنا يمكنك الكتابة فقط.',
    en: 'In a chat with a person, the photo button next to the box sends a picture. In the posts tab you can post a photo, and you can change your profile picture and cover from your profile. With me you can only type text.',
  },
  block_report: {
    eg: 'لو حد مزعجك، افتح بروفايله واضغط "احظره". ساعتها مش هيشوف بروفايلك ولا منشوراتك ولا يبعتلك رسايل، وانت كمان مش هتشوفه. ولو عايز تبلّغ عنه اضغط "بلّغ" في نفس البروفايل.',
    msa: 'إذا كان أحد يزعجك، فافتح ملفه الشخصي واضغط "احظره". عندها لن يرى ملفك أو منشوراتك ولن يستطيع مراسلتك، ولن تراه أنت أيضاً. ولتقديم بلاغ اضغط "بلّغ" في الملف نفسه.',
    en: 'If someone bothers you, open their profile and tap Block. They cannot see your profile or posts or message you, and you cannot see them either. To report them, tap Report on the same profile.',
  },
  security: {
    eg: 'رسايلك مع الناس بتتشفّر على جهازك قبل ما تتبعت، والسيرفر بيخزن نص مشفّر بس، ومفتاح فك التشفير بيتقفل بالباسورد بتاعك. والباسورد نفسه بيتخزن بطريقة محدش يقدر يقراها. بس الكلام معايا أنا مش مشفّر، فماتبعتش هنا أي حاجة حساسة.',
    msa: 'الرسائل بينك وبين الأشخاص تُشفَّر على جهازك قبل إرسالها، ولا يخزن الخادم إلا نصاً مشفراً، ومفتاح فك التشفير محمي بكلمة مرورك. أما كلامك معي أنا فغير مشفّر، فلا ترسل هنا أي معلومات حساسة.',
    en: 'Your private messages are encrypted on your device before they are sent. The server only stores encrypted text, and the key to open them is locked with your password. Passwords are stored in a way nobody can read back. Messages with me are not encrypted, so do not send anything sensitive here.',
  },
  privacy_lock: {
    eg: 'من الإعدادات، افتح قسم الخصوصية واضغط "اقفل الحساب". بعدها اللي مش متابعك مش هيشوف منشوراتك، وطلبات المتابعة الجديدة بتستنى موافقتك. تقدر تفتح الحساب في أي وقت.',
    msa: 'من الإعدادات، افتح قسم الخصوصية واضغط "اقفل الحساب". بعدها لن يرى منشوراتك إلا من يتابعك، وتنتظر طلبات المتابعة الجديدة موافقتك. ويمكنك فتح الحساب في أي وقت.',
    en: 'In Settings, open Privacy and tap Lock account. Then only people who follow you can see your posts, and new follow requests wait for your approval. You can unlock the account any time.',
  },
  add_friend: {
    eg: 'ابحث باسم المستخدم بتاعه في خانة البحث في تبويب الشات، واضغط "ضيف" جنب اسمه. بعدها هيبقى في جهات اتصالك، وتقدر تبعتله رسالة.',
    msa: 'ابحث عن اسم المستخدم في خانة البحث في تبويب المحادثات، واضغط "ضيف" بجانب اسمه. بعدها يصبح في جهات اتصالك ويمكنك مراسلته.',
    en: 'Search for their username in the search box in the chats tab, then tap Add next to their name. They will be in your contacts and you can message them.',
  },
  follow: {
    eg: 'المتابعة غير الإضافة للجهات. افتح بروفايل الشخص واضغط "تابع"، وبعدها منشوراته هتظهر لك في تبويب "اللي بتتابعهم". لو حسابه مقفول، الطلب بيستنى موافقته.',
    msa: 'المتابعة تختلف عن الإضافة إلى جهات الاتصال. افتح ملف الشخص واضغط "تابع"، فتظهر منشوراته في تبويب "اللي بتتابعهم". إذا كان حسابه مقفلاً، فإن الطلب ينتظر موافقته.',
    en: 'Following is different from adding a contact. Open their profile and tap Follow, and their posts will show in the Following tab. If their account is locked, your request waits for their approval.',
  },
  message: {
    eg: 'عشان تبعت لحد، لازم يكون في جهات اتصالك. ابحث باسمه في تبويب الشات، واضغط "ضيف"، وبعدين اكتب رسالتك. علامة ✓ يعني اتبعتت، و✓✓ يعني وصلت أو اتقرت.',
    msa: 'لمراسلة شخص يجب أن يكون في جهات اتصالك. ابحث عن اسمه في تبويب المحادثات واضغط "ضيف"، ثم اكتب رسالتك. العلامة ✓ تعني أنها أُرسلت، و✓✓ تعني أنها وصلت أو قُرئت.',
    en: 'To message someone, they need to be in your contacts. Search their name in the chats tab, tap Add, then type your message. One tick means sent, two ticks mean delivered or read.',
  },
  post: {
    eg: 'افتح تبويب المنشورات واكتب في الخانة اللي مكتوب فيها "إيه اللي في بالك؟" لحد 500 حرف. تقدر تضيف صورة قبل ما تضغط "انشر". والقصص فوق في نفس الصفحة.',
    msa: 'افتح تبويب المنشورات واكتب في الخانة المخصصة لذلك حتى 500 حرف، ويمكنك إضافة صورة قبل النشر. والقصص تظهر في أعلى الصفحة نفسها.',
    en: 'Open the posts tab, write in the box up to 500 characters, add a photo if you want, then tap Post. Stories are at the top of the same page.',
  },
  what_is: {
    eg: 'وصلة شات فيه تبويب منشورات. تقدر تبعت رسايل لأصحابك اللي في جهات اتصالك، وتنشر منشورات وصور، وتتابع ناس. الرسايل بين الناس مشفّرة من طرف لطرف. اكتب "مساعدة" عشان تشوف الأسئلة اللي أقدر أجاوب عليها.',
    msa: 'وصلة تطبيق دردشة فيه قسم للمنشورات. يمكنك مراسلة من في جهات اتصالك، ونشر منشورات وصور، ومتابعة أشخاص. والرسائل بين الأشخاص مشفّرة من طرف إلى طرف. اكتب "مساعدة" لتعرف ما أستطيع الإجابة عنه.',
    en: 'Wasla is a chat app with a posts feed. You can message people in your contacts, post text and photos, and follow people. Messages between people are end-to-end encrypted. Type "help" to see what I can answer.',
  },
  support: {
    eg: 'مفيش دعم مباشر جوه التطبيق. لو فيه مشكلة، كلم اللي ساعدك يركّب وصلة أو صاحب الموقع.',
    msa: 'لا توجد خدمة دعم مباشرة داخل التطبيق. إذا واجهتك مشكلة، فتواصل مع من ساعدك في تشغيل وصلة أو مع صاحب الموقع.',
    en: 'There is no live support inside the app. If something is wrong, contact the person who set up Wasla for you or the site owner.',
  },
  help: {
    eg: 'أقدر أجاوبك عن: إزاي تعمل حساب، ونسيت الباسورد، وإزاي تضيف حد وتبعتله رسالة، وإزاي تنشر، والخصوصية والأمان، والمسح التلقائي للرسايل. اسألني بكلامك.',
    msa: 'يمكنني الإجابة عن: إنشاء الحساب، ونسيان كلمة المرور، وإضافة شخص ومراسلته، والنشر، والخصوصية والأمان، والمسح التلقائي للرسائل. اسألني بكلماتك.',
    en: 'I can answer questions about making an account, a forgotten password, adding someone and messaging them, posting, privacy and security, and auto-delete for messages. Ask in your own words.',
  },
  thanks: {
    eg: 'العفو! لو عندك سؤال تاني ابعته.',
    msa: 'العفو! إذا كان لديك سؤال آخر فأرسله.',
    en: 'You are welcome! Send me another question any time.',
  },
  greeting: {
    eg: 'أهلاً بيك في وصلة! اسألني عن أي حاجة في الموقع، زي الحساب، أو الشات، أو المنشورات، أو الخصوصية.',
    msa: 'أهلاً بك في وصلة! اسألني عن أي شيء في التطبيق، مثل الحساب أو المحادثات أو المنشورات أو الخصوصية.',
    en: 'Hi, welcome to Wasla! Ask me about the account, chats, posts or privacy.',
  },
  unknown: {
    eg: 'معنديش إجابة واضحة للسؤال ده. جرب تسألني بكلمتين زي "إزاي أضيف حد" أو "نسيت الباسورد".',
    msa: 'ليست لدي إجابة واضحة عن هذا السؤال. جرّب أن تسألني بكلمتين، مثل "كيف أضيف شخصاً" أو "نسيت كلمة المرور".',
    en: 'I do not have a clear answer to that. Try asking in a couple of words, like "how do I add someone" or "forgot password".',
  },
};

// Arabic letters against Latin letters decide the language. Ties and no-letter input fall back to Arabic.
function languageOf(raw) {
  const ar = (raw.match(/\p{Script=Arabic}/gu) || []).length;
  const lat = (raw.match(/[A-Za-z]/g) || []).length;
  return lat > ar ? 'en' : 'ar';
}

function topicOf(t) {
  const hit = TOPICS.find(x => x.match(t));
  return hit ? hit.id : 'unknown';
}

// The reply for one message from a member. Input is the plain text they sent.
function botAnswer(input) {
  const raw = String(input || '').slice(0, 500);
  const t = normalize(raw);
  const topic = topicOf(t);
  const set = ANSWERS[topic];
  if (languageOf(raw) === 'en') return set.en;
  // Egyptian wording when the member writes Egyptian; plain Arabic otherwise.
  return EG_MARKERS.test(t) ? set.eg : set.msa;
}

module.exports = { botAnswer, normalize, topicOf };
