# YouTube Recap Live Again

**Save your personal YouTube Recap as a vertical MP4 with its original audio — automatically.**

[English](#installation) · [Polski](#instalacja-po-polsku) · [License](LICENSE)

![Chrome 116+](https://img.shields.io/badge/Chrome-116%2B-4285F4) ![Version](https://img.shields.io/badge/version-1.1.0-success) ![License](https://img.shields.io/badge/license-MIT-blue)

An independent, local Chrome extension for the Recap at [youtube.com/recap](https://www.youtube.com/recap). It starts the story from the beginning, crops the vertical cards, records the tab's original audio, automatically answers interactive quizzes and saves a video. No screen recording setup or manual image downloads are needed.

## Installation

1. [**Download v1.1.0 (ZIP)**](https://github.com/sokol8845/YouTube-Recap-Live-Again/archive/refs/tags/v1.1.0.zip), or click **Code → Download ZIP** to get the current version.
2. Extract the ZIP to a folder that you can keep (do not delete it after installation).
3. Open Chrome and go to `chrome://extensions`.
4. Enable **Developer mode** in the upper-right corner.
5. Click **Load unpacked**, then select the extracted folder that directly contains `manifest.json`.
6. Pin **YouTube Recap Live Again** from Chrome's Extensions menu.

**Requirements:** Chrome 116 or later (or a compatible Chromium browser that provides the extension APIs), a signed-in YouTube account with a visible Recap, and enough free disk space for the exported video. No Python, FFmpeg, Node.js, API key, paid service, or other installation is required. The required media library is included.

## Use

1. Open [youtube.com/recap](https://www.youtube.com/recap).
2. Left-click the **Y** extension icon to start a normal recording, or right-click to choose another speed.
3. Leave that tab open. The extension opens the story, handles quizzes, and records the cards and audio.
4. Wait for the green **OK** badge. Find the finished MP4 in Chrome's default downloads folder.

| Mode | Ordinary card duration | Behavior |
| --- | ---: | --- |
| **1:1** | 100% | Native playback speed |
| **1:2** | 50% | Advances at approximately half of a card's progress bar |
| **2:3** | 66.7% | Advances at approximately two-thirds of a card's progress bar |

Interactive quizzes take the time they need. Speed modes shorten ordinary cards rather than changing the pitch or speed of music; total film duration may therefore differ from the exact ratio. They may cut off the end of some animations.

Click the icon again while recording to stop and save a partial film. The badge shows preparation (`…`), recording (`REC`), success (`OK`), or a warning (`!`).

## Instalacja po polsku

1. [**Pobierz wersję v1.1.0 (ZIP)**](https://github.com/sokol8845/YouTube-Recap-Live-Again/archive/refs/tags/v1.1.0.zip) lub kliknij **Code → Download ZIP**.
2. Rozpakuj archiwum do stałego folderu.
3. Otwórz w przeglądarce Chrome stronę `chrome://extensions`.
4. Włącz **Tryb dewelopera**.
5. Kliknij **Załaduj rozpakowane** i wskaż rozpakowany folder zawierający plik `manifest.json`.
6. Przypnij rozszerzenie **YouTube Recap Live Again** do paska narzędzi.

**Nie trzeba instalować Pythona, FFmpeg, Node.js ani innych bibliotek.** Potrzebujesz aktualnego Chrome i dostępu do własnego Recapu.

### Użycie

- Otwórz [youtube.com/recap](https://www.youtube.com/recap) na zalogowanym koncie.
- Kliknij ikonę **Y**, aby nagrywać w normalnym tempie. Prawym przyciskiem myszy wybierzesz **1:2** (zwykłe karty po 50% czasu) lub **2:3** (po około 67%).
- Wtyczka sama uruchamia historię od początku, przechodzi przez quizy i zapisuje pionowy film z muzyką w folderze Pobrane Chrome.
- Quizy i niepewne odczyty paska czasu pozostają w normalnym tempie; całkowita długość filmu może różnić się od dokładnej proporcji.
- Nie zamykaj karty w trakcie eksportu. Zielone **OK** oznacza zakończenie. Interfejs wtyczki jest po angielsku.

## Format, privacy and limitations

- 1080 × 1920, target 30 fps; 720 × 1280 fallback if necessary.
- The extension first tests the browser's native MP4 encoder. If needed, it records WebM and locally remuxes it to MP4 with the bundled Mediabunny library. Depending on encoder support, the MP4 may contain H.264/AAC or VP9/Opus.
- It captures only the selected YouTube Recap tab and only exports its cropped card artwork. It does not use a microphone, record the desktop, request passwords, read cookies, or upload videos.
- Quizzes use accessibility controls where available, or detect the actual answer boxes and buttons visually. It automatically chooses an answer, which may be incorrect.
- Tested with YouTube's 2026 desktop Recap, multiple quiz layouts, and both speed modes. Future YouTube UI changes or other Recap layouts may need updates. The extension does not integrate with YouTube Music's separate mobile-only Recap.
- Only export your own Recap or material you have permission to save. Music remains subject to its original rights.

## Development

No build step. The repository root is the unpacked extension.

Optional regression tests (Node.js 20+):

```sh
npm test
```

- `quiz-detector.mjs` — detects quiz geometry and confirms an answer before continuing.
- `timeline.mjs` — detects the progress bar and controls the speed modes.
- `story.js` — opens and interacts with the Recap.
- `recorder.js` — tab capture, crop, audio and local video export.
- `background.js` — Chrome extension actions and file downloads.

## License

Original extension code: MIT. The included Mediabunny distribution is MPL-2.0; see [third-party notices](THIRD_PARTY_NOTICES.md). Not affiliated with YouTube or Google.
