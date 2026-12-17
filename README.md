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

<h1 align="center">Nerve</h1>

<p align="center">
  <b>Your Digital Nervous System — Universal Desktop AI Studio for Every Creator, Architect, Analyst &amp; Developer</b><br>
  <b>جهازك العصبي الرقمي — استوديو ذكاء اصطناعي شامل على ويندوز وأوبونتو: للدردشة، التصميم، البرمجة، وبناء المشاريع</b>
</p>

<div dir="rtl">

## ليش Nerve (العصب / الجهاز العصبي)؟

في جسم الإنسان، **الجهاز العصبي** هو حلقة الوصل بين الفكرة والفعل، وهو تماماً التصميم الذي يعكسه شعار **Nerve**:

1. **التغصّنات الخمسة**: تستقبل الإشارات من كل مصادر عملك — نصوصك، صوتك، صورك، ملفاتك ومستنداتك (`Word / Excel / PDF`)، ومشاريعك المفتوحة.
2. **جسم الخلية العصبية (المنسّق / Orchestrator)**: يحلّل الطلب ويرسم خطة خطوة بخطوة، ويوجّه المهمة إلى المجاني أو حسابات اشتراكك (`Google / Claude / ChatGPT`) قبل مفاتيح API المدفوعة.
3. **المحور العصبي**: ينفّذ عبر بطاقة خطوات حيّة، ويتحقق بمراجعة مستقلة في وضع بناء المشاريع لضمان نتيجة حقيقية.

---

## الأقسام الخمسة النظيفة

1. **💬 المحادثة (`Chat`)**: شات ذكي مع خطة وبطاقة خطوات حيّة، أوامر الصوت والملفات، قفل الصرف السريع، وزر **«✨ حسّن طلبي»**.
2. **🎨 استوديو الإبداع (`Studio`)**: توليد الصور والفيديو والصوت بقوالب جاهزة.
3. **📁 مساحات العمل (`Workspaces`)**: المشاريع، المهام المجدولة، الدفتر الذكي، والملاحظات.
4. **🧩 الإضافات (`Plugins`)**: مركز موحّد لربط حسابات الذكاء الاصطناعي، الموصلات، حزم Plugins، السكيلز، وMCP.
5. **⚙️ الحسابات والإعدادات (`Settings`)**: تسجيل دخول بنقرة (`OpenRouter PKCE OAuth`)، ربط المفاتيح وOllama، أدوات النظام، والتحديث التلقائي عبر GitHub Releases.

---

## التنزيل والتثبيت (Windows & Ubuntu Linux)

آخر إصدارات التثبيت الرسمية متوفرة في [GitHub Releases](https://github.com/tareknahas85-star/Nerve/releases/latest):

- **ويندوز (`Windows x64`)**: نزّل وشغّل `Nerve-<version>-setup.exe` (يدعم التحديث التلقائي من داخل الإعدادات).
  - **أوبونتو / لينكس (أمر واحد بالتيرمينال مع فحص SHA256 تلقائياً)**:
    ```bash
    curl -fsSL https://raw.githubusercontent.com/tareknahas85-star/Nerve/master/scripts/install-linux.sh | bash
    ```
  - _ملاحظة أمان_: حزم التثبيت غير موقّعة بشهادة مدفوعة (Unsigned) حالياً؛ يُفضّل دائماً التحقق من البصمة عبر `SHA256SUMS.txt` المرفق بكل إصدار.
- **أوبونتو / ديبيان (`.deb` يدوي)**:
  ```bash
  sudo apt install ./Nerve-*-linux.deb
  ```
- **أوبونتو / لينكس (`AppImage` مع تحديث تلقائي)**:
  ```bash
  chmod +x Nerve-*-linux.AppImage
  ./Nerve-*-linux.AppImage
  ```

## البناء من المصدر

```bash
npm install
npm run typecheck
npm test
npm run build
```

</div>

---

## Why "Nerve"?

- **Clean 5-Section Desktop Studio:** Chat (with live step checklist & activity footer), Creative Studio, Workspaces & Schedules, unified Plugins/MCP hub, and Accounts & Settings.
- **Cost-First Smart Routing:** Prioritizes free tiers and your signed-in personal CLI subscriptions before touching paid API keys, backed by independent build verification.
- **Cross-Platform Desktop Agent (`Windows` & `Ubuntu Linux`):** Native PowerShell/UI automation on Windows, native Bash execution and terminal auth helpers on Ubuntu/Linux, with one-click in-app updates via GitHub Releases (`latest.yml` and `latest-linux.yml`).
- **Download Installers:** Grab the latest Windows `.exe` or Ubuntu `.deb` / `.AppImage` from [Releases](https://github.com/tareknahas85-star/Nerve/releases/latest) along with `SHA256SUMS.txt` (installers are currently unsigned, so verify checksums with `sha256sum -c SHA256SUMS.txt`).
- **License:** Distributed under the **Nerve Source-Available License** — see [LICENSE](LICENSE) for terms and restrictions (this is **not** an OSI open-source license).
