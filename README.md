# SayMarks

A local browser app for previewing and confirming student marks. The browser stores class data locally; nothing is sent to a server. There are no accounts, API keys, external services, fonts or analytics.

## Run

```sh
docker compose up --build
```

Open http://localhost:3000. No `.env` is needed. Run tests with `npm test` (Node 20 or later).

## Commands

Use the Help panel in the app for examples. Type, paste or dictate into the command field. Enter previews a change; a second Enter confirms it. Shift+Enter adds a line, Escape cancels preview. `Undo` restores the previous data change. `Undo text` restores a pasted or dictated insertion. Manual cell edits save on Enter or blur and cancel on Escape.

## Limits

At most 500 students and 30 columns. Subject maxima must be above 0 and at most 1000. Marks have at most two decimals. Ambiguous student names and invalid batches are rejected; review the preview before confirming. Speech recognition depends on the browser and microphone permission. CSV import replaces the current class only after confirmation. Local storage is device and browser specific; download CSV for a portable copy.
