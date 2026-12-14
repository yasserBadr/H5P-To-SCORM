# H5P Interactive Video to SCORM 1.2

تطبيق ويب يحوّل ملفًا واحدًا أو عدة ملفات `H5P.InteractiveVideo` إلى حزمة SCORM 1.2 جاهزة للرفع إلى أنظمة إدارة التعلم.

## العربية

### المزايا

- رفع عدة ملفات H5P وترتيبها داخل مقرر واحد.
- معاينة الفيديو التفاعلي قبل التصدير.
- تصدير حزمة مستقلة تتضمن مشغل H5P والمكتبات المطلوبة.
- حفظ موضع المتعلم وحالة الإكمال والنتيجة عبر SCORM.
- احتساب إكمال الفيديو عند وصوله إلى النهاية.
- تنقل حر أو تسلسلي مع تخصيص ألوان واجهة SCORM.

### التشغيل

يتطلب Node.js 20 أو أحدث وnpm:

```powershell
npm install
npm run dev
```

افتح `http://localhost:3000`، ارفع ملفات `.h5p`، اضبط الإعدادات، ثم اختر **تصدير SCORM 1.2 ZIP**.

### الاختبار والإنتاج

```powershell
npm test
npm run build
npm start
```

### Docker

```powershell
docker compose up --build
```

> ارفع ملف ZIP الناتج إلى نظام التعلم دون فك ضغطه. لا تفتح `index.html` مباشرة عبر `file://`.

### الإعدادات والأمان

كل الإعدادات اختيارية وتُضبط بمتغيرات البيئة (انظر `.env.example`):

| المتغير | الوظيفة | الافتراضي |
| --- | --- | --- |
| `APP_PASSWORD` و`APP_USER` | كلمة مرور للتطبيق كله (HTTP Basic). **اضبطها قبل نشر التطبيق خارج جهازك.** | معطّلة، والمستخدم `admin` |
| `MAX_UPLOAD_SIZE_MB` | أقصى حجم لملف H5P واحد | 1000 |
| `MAX_STORAGE_MB` | أقصى مساحة لكل الملفات المرفوعة معًا | 20480 |
| `H5P_JOB_TTL_HOURS` | تُحذف الملفات التي لم تُستخدم بعد هذه المدة (فحص كل 15 دقيقة) | 6 |
| `UPLOADS_PER_WINDOW` و`EXPORTS_PER_WINDOW` و`RATE_LIMIT_WINDOW_MINUTES` | حد عمليات الرفع والتصدير لكل عنوان IP | 60 و20 كل 10 دقائق |
| `MAX_CONCURRENT_EXPORTS` | عدد حزم SCORM التي تُبنى في الوقت نفسه | 2 |

تعمل معاينة الحزم المرفوعة داخل صندوق معزول (CSP sandbox)، فلا يصل كود JavaScript الموجود في ملف H5P إلى نطاق التطبيق. حدود المعدّل تعمل داخل الخادم الواحد؛ عند تشغيل أكثر من نسخة ضع محددًا خارجيًا أمامها.

تراخيص المكتبات المضمّنة مذكورة في `THIRD_PARTY_NOTICES.md`.

## English

A Next.js web application that converts one or more `H5P.InteractiveVideo` files into a self-contained SCORM 1.2 package.

### Features

- Upload and reorder multiple H5P files.
- Preview interactive video content before export.
- Bundle the H5P runtime, libraries, and content in the exported package.
- Track learner location, completion, and score through SCORM.
- Mark a video complete when playback reaches the end.
- Free or sequential navigation with customizable SCORM theme colors.

### Local development

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`, upload `.h5p` files, configure the course, and select **Export SCORM 1.2 ZIP**.

### Test and production

```powershell
npm test
npm run build
npm start
```

### Docker

```powershell
docker compose up --build
```

Upload the generated ZIP to your LMS without extracting it. Do not open `index.html` through `file://`.

### Configuration and security

All settings are optional environment variables (see `.env.example`):

| Variable | Purpose | Default |
| --- | --- | --- |
| `APP_PASSWORD`, `APP_USER` | Password for the whole app (HTTP Basic). **Set it before exposing the app beyond your machine.** | off, user `admin` |
| `MAX_UPLOAD_SIZE_MB` | Largest single H5P file | 1000 |
| `MAX_STORAGE_MB` | Disk space all uploads may use together | 20480 |
| `H5P_JOB_TTL_HOURS` | Uploads unused for this long are deleted (checked every 15 minutes) | 6 |
| `UPLOADS_PER_WINDOW`, `EXPORTS_PER_WINDOW`, `RATE_LIMIT_WINDOW_MINUTES` | Uploads and exports per client IP | 60 and 20 per 10 minutes |
| `MAX_CONCURRENT_EXPORTS` | SCORM packages built at the same time | 2 |

The preview of an uploaded package runs in a CSP sandbox, so JavaScript inside an H5P file cannot act on the app's origin. Rate limits are per server process; put an external limiter in front when running several instances.

Licenses of the bundled libraries are listed in `THIRD_PARTY_NOTICES.md`.

### Supported scope

- Input: `H5P.InteractiveVideo`
- Output: SCORM 1.2
- Temporary uploads and generated packages are excluded from Git by `.gitignore`.
