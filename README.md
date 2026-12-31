# Manjaku Store Visit

A phone app for recording store visits: photos, observations, management decisions, next steps, PDF reports and
follow-up tracking. Everything you record stays on your phone. There is no login, server or cloud database.

## 1. Open the app
Open **https://izwan-ai.github.io/manjaku-store-visit/** in **Safari** on iPhone or **Chrome** on Android.
Do the first opening with internet. After that it works without internet.

## Updates keep your records
When a new version is published, a red dot appears on the Settings tab with an **Update available** notice.
Tap **Settings** → **UPDATE NOW**. The notice shows the date and time the version was released, and the screen always shows the
date and time of the version you are using. Your visits, photos and stores stay on the phone.
Do **not** delete the app or clear browser data to update it, because that removes your records.

## 2. Install it on your phone
- **iPhone:** open the link in Safari → tap the **Share** button → **Add to Home Screen** → **Add**.
- **Android:** open the link in Chrome → tap **⋮** (top right) → **Add to Home screen** or **Install app** → **Install**.

Always open it from the new **Store Visit** icon. On iPhone, the Home Screen app and Safari keep **separate records**,
so do not record visits in both.

## 3. Add your stores (once)
On the Home screen, type your unlock code under **Manjaku store list** and tap **Load store list**. Keep the code somewhere
safe and do not share it: anyone with the code and the app address can read the list. If the phone's data is ever lost,
enter the code again. To change the built-in list, run `node scripts/lock-stores.mjs <file.csv>` and publish.

You can also manage stores yourself:
**Settings** tab → **Store list**.
- Tap **CSV template**, open the file in Excel, fill in Store Name, Store Code, Region (Location is optional), save as CSV.
- Tap **Import CSV** and choose the file. Importing again updates stores with the same code; it does not duplicate them.
- Or add stores one at a time with **+ Add store**.

The five tabs are **Home, Visits, Actions, Reports** and **Settings**. Data input (store list, visit target,
reporting year), backup and updates are all under **Settings**. The visit target starts at 56.

## 4. Record a store visit
1. Tap **NEW STORE VISIT**, choose the store, participants and purpose, then **START VISIT**.
2. Tap **ADD OBSERVATION** → **TAKE PHOTO** → choose a category and type → add a short note
   (use the microphone key on your keyboard to dictate).
3. For follow-ups, choose type **Action** (or tick **Add a next step**) and fill in who, department, priority and date.
4. Tap **SAVE OBSERVATION**. Repeat for each item.
5. Tap **Complete Visit**, check the summary, then **CONFIRM & COMPLETE VISIT**.

**Head-office routine**
- **Before you go:** after you choose the store, the **Pre-visit briefing** shows the last visit, its score and open actions.
- **At the start:** under **Follow up from earlier visits**, tap **Done** or **In progress** for each old action.
- **Before you leave:** tap **Scorecard & closing review**, rate each area you checked (Good, Attention or Critical), note
  what went well and who you reviewed it with. The PDF has a signature line for the store manager.
- **For HQ:** the **Reports** tab shows stores visited by region and each store's latest score.

If the phone locks or the app closes, open it again and tap the **Unfinished visit** banner.

## 5. Make and share reports
- On a completed visit, tap **GENERATE VISIT REPORT** (or **Reports** tab → choose a visit).
- Tap **SHARE REPORT**, choose Outlook or Gmail, check the message, then press Send. Nothing is sent automatically.
  Some email apps take the PDF but not the message text. Tap **Copy email text** and paste it in.
- If your phone cannot attach it, the app downloads the PDF, opens your email app, and you attach the file yourself.
- **Reports** tab → **GENERATE OVERALL PDF** gives the year's totals, charts and insights.

The PDF shows English and Malay text. Emoji and Chinese or Tamil characters appear as "?".

## 6. Follow up
**Actions** tab: tap **Update** on an action to change its status, date or owner. When completed you can add
remarks and evidence photos. **Overdue only** lists late items.

## 7. Back up and restore
Your records exist **only on this phone**. If you clear browser data, delete the app, or lose the phone,
they are gone unless you have a backup.

- **Back up:** **Settings** → **CREATE BACKUP**. Keep the ZIP file somewhere other than the phone, such as your work computer.
  Do this after every visit or at least weekly.
- **Restore:** **Settings** → **RESTORE BACKUP** → choose the ZIP → keep **Merge** → **Restore now**.
  **Replace** deletes what is on the phone first and asks you to confirm.

The backup ZIP contains your photos and notes and is not password-protected, so store it carefully.
Saved PDF reports are not in the backup; generate them again after restoring.

Moving to a new phone: create a backup on the old one, install the app on the new one, then restore.

---

## For whoever maintains the code
`npm install`, `npm run dev`, `npm run build`, `npm run lint`, `npm test` (end-to-end test; needs Microsoft Edge).
Before publishing, run `npm run test:upgrade` to confirm saved records survive the update.
Pushing to `main` builds and publishes through `.github/workflows/deploy.yml`
(repository Settings → Pages → Source: **GitHub Actions**). Never commit store lists, backups, reports or photos.
Publishing under a different web address makes records saved under the old address invisible there: back up first.
