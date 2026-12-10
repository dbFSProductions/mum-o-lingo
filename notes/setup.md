# Setup (from Dad-o-lingo, v38)

Ported from Dad-o-lingo's `setup.js` (its v10), whose `notes/setup.md` has the
reasoning for every choice: three numbered steps in order (Home Screen, the
code, the microphone), the keys living on Setup and nowhere else, one code to
paste, forgiving input, a fix for every failure naming the box, and boot
opening on Setup while no key is set. Read that before changing this.

Why now: Mum's phone was still on the phone's own voice months after the
ElevenLabs voices shipped. Nothing told her the key was missing — the
Settings card just sat there — and a key typed in Safari does not follow the
app onto the Home Screen.

What differs from Dad's:

- **The code is `MUM1-`**, and a `DAD1-` code is read too (the payload is the
  same four things), so the code Fin already made for Dad can be sent as is.
  *For Fin: copy these as a setup code* makes a `MUM1-` one.
- **A third check, the ElevenLabs voices.** Once the voice and the card
  builder both pass, Setup asks the Worker's `/speak` for a line in Monserrat
  (`account: "family"`, as every ElevenLabs call here). The result is
  `setupElevenOk` in settings. It **never holds step 2 back**: a failure is
  an amber "!" row saying Elvira and Álvaro will speak instead, because that
  is exactly what the drill does (`speech.js` falls back per gender). With
  *Mix them up* on (the default since v36) a pass says the lessons mix them.
- Nothing about Mum's voice choice changes: Elvira stays the default and the
  mix stays on. What was missing on her phone was the key and the passcode,
  not a setting.

Checked in `tools/checks/setup.js` (Dad's, plus the ElevenLabs row, the
warning when it fails, and a `DAD1-` code), headless against a fake Azure and
a stubbed Worker. **Not tried on an iPhone**, including the Paste button.
