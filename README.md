# Tote Finder

A phone-first app that answers "Do I have…?" and tells you which storage tote it's in.

Everything you enter stays on your phone. This project holds only the app's code, never your totes or photos.

**Status:** stage 2 of 4 (totes, items, search, photos and backup). QR labels and offline use are still to come, so use pretend data for now.

## The photo helper

“Add from photo” suggests names for things using Google’s [SigLIP 2](https://github.com/google-research/big_vision), a free, open-source model (Apache 2.0 licence). It runs on the phone, so photos are never sent anywhere. The names it knows are in `tools/labels.txt`; to change them, edit that file and run `tools/build_model.py`.

## For developers

```
npm install
npm run dev     # try it locally
npm test        # run the tests
npm run build   # make the finished app in dist/
```

Once this project is public and GitHub Pages is on, every change pushed to `main` is tested and published.
