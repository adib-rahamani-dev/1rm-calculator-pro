# ماشین‌حساب حرفه‌ای 1RM (آماده دیپلوی روی گوگل کلاد)

## امکانات
- محاسبه خودکار 1RM با ۵ فرمول علمی + میانگین + تنظیم RPE
- نمایش **گزارش جلسات تمرینی (`logs`)** و **رکوردهای شخصی (`prs`)** از فایل `public/workout-data.json`
- بروزرسانی خودکار PR هنگام ثبت رکورد جدید + قابلیت **ورود و خروجی JSON**
- جدول درصدهای تمرینی، چیدمان گرافیکی صفحات هالتر و نمودار پیشرفت

## اجرای سریع روی سیستم خودتان
فایل `public/index.html` را مستقیم در مرورگر باز کنید.

## دیپلوی روی Firebase Hosting
```bash
npm install -g firebase-tools
firebase login
firebase deploy --only hosting
```
*(ابتدا در `.firebaserc` شناسه پروژه خود را جایگزین `YOUR_FIREBASE_PROJECT_ID` کنید.)*

## دیپلوی روی Google Cloud Run
```bash
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID
gcloud run deploy calc-1rm --source . --region us-central1 --allow-unauthenticated
```
