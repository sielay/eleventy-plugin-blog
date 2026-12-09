// Dictation, with the browser's own speech recognition.
const $ = (id) => document.getElementById(id);
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

const ERRORS = {
  "not-allowed": "The microphone is blocked. Allow it for this page in the browser, then try again.",
  "service-not-allowed": "Speech recognition is turned off in this browser or computer.",
  "audio-capture": "No microphone found.",
  "language-not-supported": "This browser does not recognise speech in that language.",
  network: "The browser could not reach its speech service.",
};

function stored() {
  try {
    return localStorage.getItem("dictation-language");
  } catch {
    return null;
  }
}

function fillLanguages() {
  const mine = navigator.languages.filter((code) => code.includes("-"));
  const codes = [...new Set([...mine, "en-GB", "en-US", "pl-PL"])];
  const names = new Intl.DisplayNames(undefined, { type: "language" });
  $("dictate-language").replaceChildren(...codes.map((code) => new Option(names.of(code), code)));
  const saved = stored();
  if (codes.includes(saved)) $("dictate-language").value = saved;
}

/** Can the browser recognise this language without sending audio away? */
async function onThisComputer(lang) {
  try {
    return (await Recognition.available({ langs: [lang], processLocally: true })) === "available";
  } catch {
    return false; // an older browser
  }
}

/** @param {Object} host insert(speech), tidy() */
export function createDictation(host) {
  let session = null; // the recognition in progress
  let wanted = false; // the writer has not pressed Stop
  let heard = false;

  const say = (text, { tidy = false } = {}) => {
    $("dictate-text").textContent = text;
    $("dictate-tidy").hidden = !tidy;
    $("dictate-bar").hidden = !text;
  };

  function button() {
    $("dictate").textContent = wanted ? "Stop" : "Dictate";
    $("dictate").setAttribute("aria-pressed", String(wanted));
    $("dictate-language").disabled = wanted;
  }

  function end(message) {
    wanted = false;
    button();
    if (message) say(message, { tidy: heard });
    else say(heard ? "Dictation finished." : "", { tidy: heard });
  }

  async function start() {
    wanted = true;
    heard = false;
    button();
    say("Starting…");
    const lang = $("dictate-language").value;
    const local = await onThisComputer(lang);
    if (!wanted) return;
    const listening = local ? "Listening, on this computer…" : "Listening… Your browser may send the audio to its speech service.";
    const recognition = new Recognition();
    session = recognition;
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    if (local) recognition.processLocally = true;
    let failure = "";
    let startedAt = 0;
    let quickEnds = 0;

    recognition.onstart = () => {
      startedAt = Date.now();
      if (session === recognition && wanted) say(listening);
    };
    recognition.onresult = (event) => {
      if (session !== recognition) return;
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          heard = true;
          host.insert(result[0].transcript);
        } else {
          interim += result[0].transcript;
        }
      }
      if (wanted) say(interim || listening);
    };
    recognition.onerror = (event) => {
      // Silence is fine: the browser stops, and onend starts it again.
      if (event.error !== "no-speech" && event.error !== "aborted") {
        failure = ERRORS[event.error] || `Dictation stopped: ${event.error}.`;
      }
    };
    recognition.onend = () => {
      if (session !== recognition) return;
      quickEnds = Date.now() - startedAt < 1000 ? quickEnds + 1 : 0;
      if (wanted && !failure && quickEnds < 3) {
        try {
          recognition.start();
          return;
        } catch {}
      }
      if (wanted && !failure) failure = "The browser stopped listening. Press Dictate to carry on.";
      session = null;
      end(failure);
    };
    try {
      recognition.start();
    } catch (error) {
      session = null;
      end(`Dictation could not start: ${error.message}`);
    }
  }

  fillLanguages();
  if (!Recognition) $("dictate-language").hidden = true;
  $("dictate").addEventListener("click", () => {
    if (!Recognition) {
      say("This browser has no speech recognition. Use Chrome or Safari.");
    } else if (wanted) {
      // The last words arrive after Stop; onend then closes the session.
      wanted = false;
      button();
      if (session) session.stop();
      else say("");
    } else if (!session) {
      start();
    }
  });
  $("dictate-language").addEventListener("change", () => {
    try {
      localStorage.setItem("dictation-language", $("dictate-language").value);
    } catch {}
  });
  $("dictate-tidy").addEventListener("click", () => {
    say("");
    host.tidy();
  });

  return {
    /** Another post opened: stop, and drop words still on their way. */
    reset() {
      const recognition = session;
      session = null;
      wanted = false;
      heard = false;
      if (recognition) recognition.abort();
      button();
      say("");
    },
  };
}
