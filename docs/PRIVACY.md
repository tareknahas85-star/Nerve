# Privacy Policy · سياسة الخصوصية — Nerve

_Last updated: 2026-12-17_

## English

**Nerve** is a desktop application that runs locally on your own device. It has no central Nerve server of its own and does not collect, sell, or share your personal data.

- **Local storage:** Chats, notes, settings, and API keys stay on your device under `%APPDATA%\Nerve` (Windows) or `~/.config/Nerve` (Ubuntu/Linux). Keys are encrypted using OS secure storage (`safeStorage`: Windows DPAPI / Linux keyring / macOS Keychain); on headless/Linux environments without a desktop keyring, Nerve falls back to local file encryption and warns in Settings.
- **Google Workspace / OAuth (optional):** If you connect OpenRouter via OAuth PKCE or link Google services, access/refresh tokens are stored encrypted locally on your device only.
- **AI providers & Smart Routing:** Messages and files you send are forwarded solely to the AI provider(s), CLI subscriptions, or local Ollama/LM Studio models you configure (multi-provider fallback may retry compatible free/selected providers on error or quota limits); their respective privacy policies apply.
- **Side Browser & Optional Web Helpers:** The Side Browser and AI Web Dock run in isolated local browser partitions (`WebContentsView`) for your direct use. Optional external browser/Gemini window actions only run when you explicitly invoke them.
- **No analytics:** Nerve does not include advertising, telemetry, or tracking.

Contact: https://github.com/tareknahas85-star/Nerve/issues

## بالعربي (شامي)

**Nerve** برنامج بيشتغل عجهازك أنت، وما إلو سيرفر خاص فيه. ما بيجمع بياناتك ولا بيبيعها ولا بيشاركها مع حدا.

- **التخزين محلي:** المحادثات والملاحظات والإعدادات ومفاتيح الـ API كلها بتضل عجهازك داخل `%APPDATA%\Nerve` (على ويندوز) أو `~/.config/Nerve` (على أوبونتو/لينكس). المفاتيح مخزّنة مشفّرة بتخزين النظام الآمن (`safeStorage`)؛ وإذا ما في keyring على لينكس، البرنامج بيستخدم تشفير محلي بديل وبيظهرلك تنبيه بالإعدادات.
- **تسجيل الدخول السريع / الربط الاختياري:** إذا سجّلت دخول عبر OpenRouter OAuth أو ربطت خدمات Google، التوكنات بتتحفظ مشفّرة عجهازك أنت بس.
- **مزوّدو الذكاء الاصطناعي والتوجيه الذكي:** رسايلك بتنبعت فقط للمزوّدين أو الاشتراكات أو النماذج المحلية (Ollama / LM Studio) يلي إنت مفعّلهم (مع إمكانية الانتقال لمزوّد بديل إذا انقطع أو خلصت حصتو) وبتنطبق عليهم سياسات الخصوصية تبعتهم.
- **المتصفح الجانبي والنوافذ المساعدة:** المتصفح الجانبي بيشتغل بجلسات معزولة، وأي فتح أو استخدام اختياري لنافذة ويب أو Gemini بيتم فقط بناءً على طلبك.
- **ما في تتبّع:** ما في إعلانات ولا تحليلات بالبرنامج.

للتواصل: افتح issue على https://github.com/tareknahas85-star/Nerve/issues
