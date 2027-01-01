# Tote Finder

A phone-first app that answers "Do I have…?" and tells you which storage tote it's in.

Everything you enter stays on your phone. This project holds only the app's code, never your totes or photos.

**Status:** stage 3 of 4 (totes, items, search, photos, backup, labels and scanning). Offline use is still to come, so use pretend data for now.

## The photo helper

“Add from photo” suggests names for things using Google’s [SigLIP 2](https://github.com/google-research/big_vision), a free, open-source model (Apache 2.0 licence). It runs on the phone, so photos are never sent anywhere. The names it knows are in `tools/labels.txt`; to change them, edit that file and run `tools/build_model.py`.

## Labels

**Labels** makes a PDF to print, and **Scan** opens a tote from its label using the camera inside the app. A label's code holds only a random ID, never what's in the tote, and keeps working if you rename or renumber the tote. Made with [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) and read with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT, built on ZXing-C++, Apache 2.0).

## For developers

```
npm install
npm run dev     # try it locally
npm test        # run the tests
npm run build   # make the finished app in dist/
```

Once this project is public and GitHub Pages is on, every change pushed to `main` is tested and published.
