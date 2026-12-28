// Model audio and pronunciation scoring. Ported from Xerra unchanged in
// behaviour — if a bug is fixed here or there, port the fix to the other repo.
//
// Azure's JavaScript Speech SDK is the supported way to reach the service from
// a browser (the REST endpoints are built for server-to-server and don't
// reliably send CORS headers). The SDK is vendored locally so the app keeps
// working offline once installed.
//
// An honest limitation of the web version: the browser's built-in speech
// synthesis can be *played* but not *captured*, so without an Azure key there
// is no model audio file to draw a waveform from or to A/B against. Listening
// still works; the visual comparison and scoring need a key.

import { audioStore, azureVoiceFor, isElevenVoice, voiceFor } from "./store.js";
import { toWav16k } from "./audio.js";
import { cardAssistant } from "./card-assistant.js";

/* The ElevenLabs voices (`say:` in VOICES) are spoken by the Worker and
   charged to the family key. Whenever that fails — no key, quota spent, no
   connection, no card assistant set up — the line is said in the Azure voice
   of the same gender instead, and cached under *that* voice, so the
   ElevenLabs one is asked again next time rather than an Azure clip being
   kept under its name. After a failure the Worker is left alone for ten
   minutes, so a spent quota does not cost a round trip on every card. */
const ELEVEN_REST_MS = 10 * 60 * 1000;
let elevenRestingUntil = 0;

function elevenWanted(voice, settings) {
  return isElevenVoice(voice) && settings.hasAssistant && Date.now() >= elevenRestingUntil;
}

async function speakWithEleven(text, language, voice, settings) {
  const { audio } = await cardAssistant.speak({ text, language, voice: voice.slice("say:".length) }, settings);
  if (!audio?.data) throw new Error("The Worker sent back no audio.");
  const binary = atob(audio.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: audio.mimeType || "audio/mpeg" });
}

let sdkPromise = null;

/** Load the vendored SDK on demand — it's 370 KB, so not on first paint. */
function loadSDK() {
  if (window.SpeechSDK) return Promise.resolve(window.SpeechSDK);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "vendor/speech-sdk.min.js";
    script.onload = () =>
      window.SpeechSDK
        ? resolve(window.SpeechSDK)
        : reject(new Error("Speech SDK loaded but didn't register."));
    script.onerror = () => reject(new Error("Couldn't load the Azure Speech SDK."));
    document.head.appendChild(script);
  });
  return sdkPromise;
}

function cacheKey(text, voice, language) {
  return `${language}|${voice}|${text}`;
}

export const speech = {
  lastError: null,

  /**
   * Model audio for a phrase, from cache when possible. Returns null when
   * there's no Azure key — the caller falls back to browser speech.
   */
  async modelAudio(phrase, settings) {
    if (!phrase.text?.trim()) return null;
    if (!settings.hasAzure) return null;

    /* Who says it: the chosen voice, or with the mix on, the one this
       phrase's text picks (`voiceFor`) — always the same one for a phrase. */
    const voice = voiceFor(phrase, settings);
    const eleven = isElevenVoice(voice);
    const azureVoice = azureVoiceFor(voice);
    const elevenKey = cacheKey(phrase.text, voice, phrase.language);
    const azureKey = cacheKey(phrase.text, azureVoice, phrase.language);
    /* The cache read used to sit outside the try, so a database that would not
       open — a blocked version upgrade, storage evicted mid-session, private
       browsing — threw out of here, out of `loadPhrase`, and left the drill on
       "Generating audio…" for good with no way to say what had happened. A
       cache that cannot be read is a reason to synthesise, not to give up. */
    try {
      const cached = eleven ? await audioStore.getModel(elevenKey) : null;
      if (cached) return cached;
      /* An Azure clip kept for an ElevenLabs voice is only good while the
         Worker is not going to be asked: otherwise ask it first. */
      if (!eleven || !elevenWanted(voice, settings)) {
        const fallback = await audioStore.getModel(azureKey);
        if (fallback) return fallback;
      }
    } catch {
      // Nothing to report yet: the call below is still the real attempt.
    }

    if (eleven && elevenWanted(voice, settings)) {
      try {
        const blob = await speakWithEleven(phrase.text, phrase.language, voice, settings);
        try {
          await audioStore.putModel(elevenKey, blob);
        } catch {}
        this.lastError = null;
        return blob;
      } catch (error) {
        console.warn("ElevenLabs didn't answer; saying it in Azure.", error?.message);
        elevenRestingUntil = Date.now() + ELEVEN_REST_MS;
      }
    }

    try {
      const blob = await this.synthesise(phrase.text, phrase.language, settings, azureVoice);
      // Failing to *keep* it is not failing to have it. A full or unavailable
      // store costs the offline copy, never the audio you just asked for.
      try {
        await audioStore.putModel(azureKey, blob);
      } catch {}
      this.lastError = null;
      return blob;
    } catch (error) {
      this.lastError = describeAzureError(error);
      return null;
    }
  },

  /* A phrase's clip in its Azure voice — the cached one, or a new one kept
     under that voice. Never ElevenLabs: Download all lesson audio uses it. */
  async azureClip(phrase, settings) {
    const azureVoice = azureVoiceFor(voiceFor(phrase, settings));
    const key = cacheKey(phrase.text, azureVoice, phrase.language);
    try {
      const cached = await audioStore.getModel(key);
      if (cached) return cached;
    } catch {
      // Synthesised below.
    }
    try {
      const blob = await this.synthesise(phrase.text, phrase.language, settings, azureVoice);
      try {
        await audioStore.putModel(key, blob);
      } catch {}
      this.lastError = null;
      return blob;
    } catch (error) {
      this.lastError = describeAzureError(error);
      return null;
    }
  },

  /* Is this phrase already cached? Used to decide whether to show a spinner —
     which is why an unreadable database answers "no" rather than throwing.
     This is the first await in `loadPhrase`, before the drill has rendered
     anything at all, so a rejection here took the whole card off the screen:
     no phrase, no buttons, no way to tell what had happened. A question about
     a spinner should never be able to do that. */
  async isCached(phrase, settings) {
    if (!settings.hasAzure) return false;
    const voice = voiceFor(phrase, settings);
    const keys = [cacheKey(phrase.text, voice, phrase.language)];
    if (!isElevenVoice(voice) || !elevenWanted(voice, settings)) {
      keys.push(cacheKey(phrase.text, azureVoiceFor(voice), phrase.language));
    }
    try {
      for (const key of keys) if (await audioStore.getModel(key)) return true;
      return false;
    } catch {
      return false;
    }
  },

  /* Settings' test for an ElevenLabs voice: says it through the Worker and
     reports what happened, without the fallback hiding a failure. */
  async testEleven(text, language, settings) {
    const blob = await speakWithEleven(text, language, settings.azureVoice, settings);
    elevenRestingUntil = 0;
    return blob;
  },

  async synthesise(text, language, settings, voice = settings.azureVoice) {
    const SDK = await loadSDK();
    const config = SDK.SpeechConfig.fromSubscription(
      settings.azureKey.trim(),
      settings.azureRegion.trim()
    );
    // Always an Azure voice: an ElevenLabs choice names its own stand-in.
    config.speechSynthesisVoiceName = azureVoiceFor(voice);
    config.speechSynthesisOutputFormat =
      SDK.SpeechSynthesisOutputFormat.Audio24Khz96KBitRateMonoMp3;

    // A null audio config stops the SDK playing it through the speakers and
    // hands us the bytes instead.
    const synthesiser = new SDK.SpeechSynthesizer(config, null);

    return new Promise((resolve, reject) => {
      synthesiser.speakTextAsync(
        text,
        (result) => {
          synthesiser.close();
          if (result.reason === SDK.ResultReason.SynthesizingAudioCompleted && result.audioData?.byteLength) {
            resolve(new Blob([result.audioData], { type: "audio/mpeg" }));
          } else {
            reject(new Error(result.errorDetails || "Azure returned no audio."));
          }
        },
        (error) => {
          synthesiser.close();
          reject(new Error(error));
        }
      );
    });
  },

  /** Warm the cache for a set of phrases so a session runs with no signal. */
  /* Azure's phrases only (from Xerra's v181). With the mix on — the default —
     `voiceFor` deals most cards to the ElevenLabs voices, and downloading the
     lot would have charged the family key for every one of them in a single
     tap. Those are skipped, not re-voiced: the drill plays the ElevenLabs clip
     whenever it can, so an Azure copy would be a download for nothing. A
     clip is counted only once it reads back from the cache, and five
     failures in a row stop it (no signal, or a bad key).

     Which cards are ElevenLabs' is decided by the voice and the card
     assistant alone, never by the ten-minute rest after a failure, and each
     clip is made by `azureClip`, which cannot reach the Worker (Codex's
     review): a batch begun during the rest used to admit those cards and then
     ask ElevenLabs for them once the rest ran out part way. */
  async prefetch(phrases, settings, onProgress) {
    const paid = (p) => isElevenVoice(voiceFor(p, settings)) && settings.hasAssistant;
    const drillable = settings.hasAzure ? phrases.filter((p) => p.text?.trim() && !paid(p)) : [];
    let done = 0;
    let made = 0;
    let failedInARow = 0;
    for (const phrase of drillable) {
      const key = cacheKey(phrase.text, azureVoiceFor(voiceFor(phrase, settings)), phrase.language);
      const got = await this.azureClip(phrase, settings);
      const kept = got && (await audioStore.getModel(key).catch(() => null));
      if (kept) {
        made += 1;
        failedInARow = 0;
      } else if (got) {
        failedInARow = 0;
      } else if (++failedInARow >= 5) {
        break;
      }
      onProgress?.(++done, drillable.length);
    }
    return { made, total: drillable.length, skipped: phrases.length - drillable.length };
  },
};

// ---------------------------------------------- browser speech (play only)

export const browserSpeech = {
  /** Best available browser voice for a language, or null. */
  voiceFor(language) {
    const voices = window.speechSynthesis?.getVoices?.() ?? [];
    const exact = voices.filter((v) => v.lang?.replace("_", "-") === language);
    if (exact.length) return exact.find((v) => v.localService) ?? exact[0];
    const prefix = language.slice(0, 2);
    const loose = voices.filter((v) => v.lang?.toLowerCase().startsWith(prefix));
    return loose[0] ?? null;
  },

  available(language) {
    return Boolean(window.speechSynthesis && this.voiceFor(language));
  },

  /* iOS will take an utterance, report a voice for the language, and then
     simply never say it — after an <audio> element has played, with the ringer
     switch off, or for no reason it will admit to. `speechSynthesis.speak`
     returns nothing and throws nothing, so the app had no way to tell that
     apart from working, and the button did nothing and said nothing.

     `onSilent` closes that: if the utterance has neither started nor been
     queued a beat later, nothing is going to come out and the caller can say
     so. Deliberately a callback rather than a promise — speaking is fire and
     forget, and only the failure is worth waiting around for. */
  speak(text, language, { rate = 1, onSilent = null } = {}) {
    if (!window.speechSynthesis) return false;
    this.stop();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = this.voiceFor(language);
    // Assigning a voice can throw if the list went stale under us, and a throw
    // here would come out of the click handler as nothing at all. The default
    // voice for the utterance's `lang` is a better outcome than silence.
    try {
      if (voice) utterance.voice = voice;
    } catch {}
    utterance.lang = language;
    utterance.rate = rate;
    let started = false;
    utterance.onstart = () => (started = true);
    this.current = utterance;
    utterance.onerror = (event) => {
      // Cancelling a voice sends it an error too. Cut off is not silent.
      if (this.current !== utterance || event?.error === "interrupted" || event?.error === "canceled") return;
      onSilent?.();
    };
    window.speechSynthesis.speak(utterance);
    if (onSilent) {
      this.silentTimer = setTimeout(() => {
        const busy = window.speechSynthesis.speaking || window.speechSynthesis.pending;
        if (!started && !busy) onSilent();
      }, 800);
    }
    return true;
  },

  stop() {
    // Stopped is not silent: no "No sound came out" for a voice you cut off.
    clearTimeout(this.silentTimer);
    this.current = null;
    window.speechSynthesis?.cancel();
  },
};

// ------------------------------------------------------------------ scoring

export const scoring = {
  lastError: null,
  /* The recordings Azure ran on and heard no speech in (NoMatch), kept by
     recording because two goes can be in flight at once: a single flag let one
     go read the other's answer. A failed connection is not in here: that go
     was spoken, just not scored. */
  silent: new WeakSet(),
  heardNothing(recordingBlob) {
    return this.silent.has(recordingBlob);
  },

  /**
   * Pronunciation assessment for one recording. Spanish is one of Azure's
   * best-supported locales, so this returns real per-phoneme detail.
   */
  async score(recordingBlob, phrase, settings) {
    this.lastError = null;
    if (!settings.hasAzure) {
      this.lastError = "Scoring needs the speech key — finish Setup (Settings → Open Setup).";
      return null;
    }

    try {
      const SDK = await loadSDK();
      const wav = await toWav16k(recordingBlob);
      const file = new File([wav], "attempt.wav", { type: "audio/wav" });

      const config = SDK.SpeechConfig.fromSubscription(
        settings.azureKey.trim(),
        settings.azureRegion.trim()
      );
      config.speechRecognitionLanguage = phrase.language;

      const audioConfig = SDK.AudioConfig.fromWavFileInput(file);
      const recogniser = new SDK.SpeechRecognizer(config, audioConfig);

      const assessment = new SDK.PronunciationAssessmentConfig(
        phrase.text,
        SDK.PronunciationAssessmentGradingSystem.HundredMark,
        SDK.PronunciationAssessmentGranularity.Phoneme,
        true // enableMiscue — catches skipped and inserted words
      );
      assessment.applyTo(recogniser);

      const result = await new Promise((resolve, reject) => {
        recogniser.recognizeOnceAsync(
          (r) => {
            recogniser.close();
            resolve(r);
          },
          (error) => {
            recogniser.close();
            reject(new Error(error));
          }
        );
      });

      if (result.reason === SDK.ResultReason.NoMatch) {
        this.silent.add(recordingBlob);
        this.lastError =
          "Azure couldn't make out any speech — try again, a bit closer to the mic.";
        return null;
      }
      if (result.reason === SDK.ResultReason.Canceled) {
        const details = SDK.CancellationDetails.fromResult(result);
        throw new Error(details.errorDetails || "Azure cancelled the request.");
      }

      const pa = SDK.PronunciationAssessmentResult.fromResult(result);
      const words = (pa.detailResult?.Words ?? []).map((word) => ({
        word: word.Word,
        score: word.PronunciationAssessment?.AccuracyScore ?? null,
        errorType: word.PronunciationAssessment?.ErrorType ?? null,
        phonemes: (word.Phonemes ?? []).map((p) => ({
          phoneme: p.Phoneme,
          score: p.PronunciationAssessment?.AccuracyScore ?? null,
        })),
      }));

      return {
        overall: pa.pronunciationScore ?? null,
        accuracy: pa.accuracyScore ?? null,
        fluency: pa.fluencyScore ?? null,
        completeness: pa.completenessScore ?? null,
        transcript: result.text || null,
        words,
        engine: "Azure",
      };
    } catch (error) {
      this.lastError = describeAzureError(error);
      return null;
    }
  },
};

function describeAzureError(error) {
  const message = String(error?.message ?? error ?? "");
  if (/401|403|Forbidden|Unauthorized/i.test(message)) {
    return "Azure rejected the key. Check the key, and that the region matches the resource.";
  }
  if (/429/i.test(message)) return "Azure rate limit reached. Wait a moment and try again.";
  if (/network|fetch|Failed to fetch|ECONN/i.test(message)) {
    return "Couldn't reach Azure — check your connection.";
  }
  return message || "Something went wrong talking to Azure.";
}
