# Tote Finder

Answers “Do I have…?” and tells you which storage tote it’s in, even with no signal.

**Your totes and photos stay on your phone.** They are never sent anywhere, and this project holds only the app’s code. It’s free: no account, server or paid service.

## Put it on your iPhone

Do this **before** adding real totes. The Home Screen app keeps its own totes, separate from Safari’s.

1. Open <https://gpsdna.github.io/tote-finder-pwa/> in Safari.
2. Tap **Share**. If you don’t see it, tap **•••** first.
3. Tap **Add to Home Screen**. It may be under **More**.
4. Leave **Open as Web App** on if you see it, then tap **Add**.
5. Open Tote Finder from the Home Screen once while you have a signal. In **Backup**, look for “Works with no signal”.

From then on, always use the Home Screen icon.

## Back up

Your totes exist only on your phone, so a backup is your only second copy. The app reminds you once a month.

1. Tap **Backup**, then **Make a backup**.
2. Tap **Save the file**, then **Save to Files**, then **iCloud Drive**, then **Save**.

That one file holds everything, photos included.

## Restore, or move to a new phone

1. On the new phone, put the app on the Home Screen and open it from there.
2. Tap **Backup**, then **Choose a backup file**, and pick the newest one from iCloud Drive.
3. Check the date and number of totes, then tap **Restore this backup**.

Restoring **replaces** everything in the app. Printed labels keep working afterwards.

## Don’t lose your totes

These erase them from the phone, so back up first:

- deleting the Tote Finder icon from your Home Screen
- clearing Safari’s website data in Settings
- erasing or replacing the phone

Updates don’t erase anything. When one is ready, the app shows **Update now**.

## Labels

**With a NIIMBOT B1:** iPhone web apps can’t use Bluetooth, so labels go through the NIIMBOT app.

1. In **Labels**, choose **NIIMBOT B1** and the size of your label roll, then save the pictures to Photos.
2. In the NIIMBOT app, start a label of the same size, add a picture from your photos, and stretch it to fill the label.
3. Print one and try **Scan** on it before printing the rest.

**With a paper printer:** choose **Paper printer** to get a PDF to print and cut out.

**Scan** opens a tote from its label. A label’s code holds only a random ID, never what’s in the tote, and keeps working if you rename or renumber the tote.

## The photo helper

**Add from photo** suggests names for things. It’s a one-time download of about 84 MB, then works with no signal. If a guess is wrong, tap the item in the photo.

## For developers

```
npm install
npm run dev     # try it locally
npm test        # run the tests
npm run build   # make the finished app in dist/
```

Every change pushed to `main` is tested and published to GitHub Pages.

- **Keep the web address.** Saved totes belong to it, so renaming the repository or account would leave them behind. Back up first.
- **Saved data:** follow the rules at the top of `src/db.ts`. `tests/upgrade.test.ts` stops publishing if data from the first version can no longer be opened.
- **Photo helper names** are in `tools/labels.txt`. After editing, run `tools/build_model.py`.
- **Made with** [SigLIP 2](https://github.com/google-research/big_vision) (Apache 2.0), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) and [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT, built on ZXing-C++, Apache 2.0).
