<!-- TANA-LAB-BRAND-V2-START -->
<p align="center">
  <img src="https://raw.githubusercontent.com/tareknahas85-star/tareknahas85-star/main/assets/banners/nerve.png" alt="Nerve AI — TaNa Lab" width="100%">
</p>

<p align="center">
  <a href="https://github.com/tareknahas85-star"><img src="https://img.shields.io/badge/TaNa_Lab-Source_Available-0B192C?style=for-the-badge&logo=github&logoColor=00B4D8" alt="TaNa Lab"></a>
  <a href="https://www.youtube.com/playlist?list=PLOkqkpyhDN_E"><img src="https://img.shields.io/badge/YouTube-Playlist-F15A24?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube Playlist"></a>
  <a href="https://github.com/tareknahas85-star/Nerve/releases/latest"><img src="https://img.shields.io/badge/Download-Latest_Release-00B4D8?style=for-the-badge&logo=github&logoColor=white" alt="Latest Release"></a>
</p>
<!-- TANA-LAB-BRAND-V2-END -->

<div align="center">

# Nerve

**جهازك العصبي الرقمي: استوديو ذكاء اصطناعي كامل على ويندوز وأوبونتو، للدردشة والتصميم والبرمجة وبناء المشاريع.**

*Your digital nervous system: a desktop AI studio for Windows and Ubuntu, for chat, design, code and full projects.*

[![License: Source-Available](https://img.shields.io/badge/license-Source--Available-D84A32.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/tareknahas85-star/Nerve?color=D84A32)](https://github.com/tareknahas85-star/Nerve/releases/latest)

[بالعربي](#arabic) &nbsp;·&nbsp; [English](#english) &nbsp;·&nbsp; [للمطورين · Development](#development) &nbsp;·&nbsp; [Changelog](CHANGELOG.md)

| المحادثة<br>Chat | استوديو الإبداع<br>Studio |
|:---:|:---:|
| ![Nerve: Chat](docs/screenshots/home.png) | ![Nerve: Studio](docs/screenshots/studio.png) |
| **الإضافات وربط الحسابات**<br>**Plugins and accounts** | **الحسابات والإعدادات**<br>**Accounts and settings** |
| ![Nerve: Plugins and accounts](docs/screenshots/plugins.png) | ![Nerve: Accounts and settings](docs/screenshots/settings.png) |

<sub>لقطات حقيقية من Nerve 1.6.21 بأول تشغيل، بلا حسابات مربوطة.</sub>

<sub>Real screenshots of Nerve 1.6.21 on a fresh profile, with no accounts connected.</sub>

</div>

---

## ⚡ التحميل · Download

**ويندوز** — نزّل `Nerve-<version>-setup.exe` من [صفحة الإصدارات](https://github.com/tareknahas85-star/Nerve/releases/latest) وشغّلو.

***Windows** — download `Nerve-<version>-setup.exe` from the [releases page](https://github.com/tareknahas85-star/Nerve/releases/latest) and run it.*

**أوبونتو / لينكس** — أمر واحد بالتيرمينال، وبيفحص بصمة SHA-256 لحالو:

***Ubuntu / Linux** — one command, with an automatic SHA-256 check:*

```bash
curl -fsSL https://raw.githubusercontent.com/tareknahas85-star/Nerve/master/scripts/install-linux.sh | bash
```

<details>
<summary><b>تنصيب يدوي على لينكس · Manual install on Linux</b></summary>

```bash
# Ubuntu / Debian
sudo apt install ./Nerve-*-linux.deb

# AppImage (updates itself · بيتحدّث لحالو)
chmod +x Nerve-*-linux.AppImage
./Nerve-*-linux.AppImage
```

</details>

ملفات التنصيب مو موقّعة بشهادة مدفوعة، فقارن البصمة مع `SHA256SUMS.txt` المرفق بكل إصدار.

*The installers are not code-signed, so check them against the `SHA256SUMS.txt` attached to every release (`sha256sum -c SHA256SUMS.txt`).*

---

<a id="arabic"></a>

## 🇸🇾 بالعربي

**Nerve** بيجمع شغلك مع الذكاء الاصطناعي بمكان واحد: بتكتب طلبك، وهو بيرسم خطة، وبيختار المحرّك المناسب، وبينفّذ قدامك خطوة بخطوة. بيبدأ بالمجاني وبحسابات اشتراكك قبل أي مفتاح مدفوع.

### الأقسام الخمسة

- **💬 المحادثة (Chat)**: شات مع خطة وبطاقة خطوات حيّة، أوامر بالصوت والملفات، قفل سريع للصرف، وزر **«✨ حسّن طلبي»**.
- **🎨 استوديو الإبداع (Studio)**: توليد صور وفيديو وصوت بقوالب جاهزة.
- **📁 مساحات العمل (Workspaces)**: المشاريع، المهام المجدولة، الدفتر الذكي، والملاحظات.
- **🧩 الإضافات (Plugins)**: مكان واحد لربط حسابات الذكاء الاصطناعي والموصلات وحزم Plugins والسكيلز وMCP.
- **⚙️ الحسابات والإعدادات (Settings)**: تسجيل دخول بنقرة (OpenRouter PKCE OAuth)، ربط المفاتيح وOllama، أدوات النظام، والتحديث التلقائي عبر GitHub Releases.

### شو بيميّزو؟

- **بيوفّر عليك**: بيوجّه المهمة للمجاني أو لحسابات اشتراكك (Google وClaude وChatGPT) قبل مفاتيح API المدفوعة.
- **بيتحقق من النتيجة**: بوضع بناء المشاريع في مراجعة مستقلة قبل ما يقلك خلصت.
- **بيشتغل على النظامين**: PowerShell والتحكم بالواجهة على ويندوز، وBash على أوبونتو.
- **بيتحدّث من جوّاتو**: بنقرة وحدة من الإعدادات.

---

<a id="english"></a>

## 🇬🇧 In English

**Nerve** brings your AI work into one desktop app. You write a request; it draws up a plan, picks a suitable engine, and works through the steps in front of you. It starts with free tiers and the subscriptions you already have before any paid key.

### The five sections

- **💬 Chat**: a live step checklist, voice and file input, a quick spending lock, and an **"✨ Improve my prompt"** button.
- **🎨 Studio**: image, video and audio generation with ready-made templates.
- **📁 Workspaces**: projects, scheduled tasks, a smart notebook, and notes.
- **🧩 Plugins**: one hub for AI accounts, connectors, plugin packs, skills and MCP.
- **⚙️ Settings**: one-click sign-in (OpenRouter PKCE OAuth), API keys and Ollama, system tools, and automatic updates through GitHub Releases.

### What makes it different

- **Cost first**: free tiers and your signed-in Google, Claude and ChatGPT accounts come before paid API keys.
- **Checked results**: project builds go through an independent review before they count as done.
- **Two platforms**: PowerShell and UI automation on Windows, Bash and terminal sign-in helpers on Ubuntu.
- **In-app updates**: one click from Settings.

---

<a id="development"></a>

## Development · للمطورين

```bash
npm install
npm run typecheck
npm test
npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## ليش اسمو Nerve؟ · Why "Nerve"?

الجهاز العصبي هو اللي بيوصل الفكرة بالفعل، وهاد اللي بيرسمو الشعار:

1. **التغصّنات الخمسة** بتستقبل الإشارات من كل مصادر شغلك: نصوصك وصوتك وصورك وملفاتك (Word وExcel وPDF) ومشاريعك المفتوحة.
2. **جسم الخلية (المنسّق)** بيحلّل الطلب، وبيرسم الخطة، وبيوجّه المهمة.
3. **المحور العصبي** بينفّذ ببطاقة خطوات حيّة، وبيتحقق من النتيجة.

*A nervous system connects thought to action, and the logo draws exactly that: five dendrites take in your text, voice, images, files and open projects; the cell body (the orchestrator) plans and routes the task; the axon carries it out and checks the result.*

## License · الرخصة

**Nerve Source-Available License**: مجاني للاستخدام غير التجاري، ومو رخصة مفتوحة المصدر (OSI). الشروط كاملة بملف [LICENSE](LICENSE).

*Free for non-commercial use. This is **not** an OSI open-source license; see [LICENSE](LICENSE) for the full terms.*
