# SayMarks

Speak values and they land in the right cells of a table. Check, undo, and download a CSV.

**The problem:** a teacher with a stack of answer sheets types each mark into a sheet, looking back and forth between paper and screen. With SayMarks the teacher says the name and the mark. The same table works for other lists, such as roll numbers, stock or attendees.

![SayMarks table](screenshots/1280-filled.jpg)

## Run

```sh
docker compose up --build
```

Open http://localhost:3000. No `.env`, account or API key is needed.

## Try it in two minutes

1. Click **Load example** (five fictional students). It selects **Fill column → Maths**.
2. Click **Live listen** in Chrome, or dictate into the box with a tool such as Wispr Flow. Use one at a time.
3. Say: **“Om fifteen and Neha eighteen apply now”**
4. Say: **“Fill Science Om twelve apply now”**
5. Say: **“undo apply now”**
6. Try a mistake, **“Fill Maths Aman twenty five apply now”**: nothing is saved and the reason is shown.
7. Click **Download CSV**.

You can type the same text and press Enter instead.

## What you can say

| To | Say |
|---|---|
| Fill marks by name or roll number | `Fill Maths Om 15 and Neha 18`, `E25545 12` |
| Switch column, then fill downward | `Fill Science`, then `15 18 absent` |
| Add rows in column order | `Add rows`, then `E25548, Sara Ali, 12, 13` |
| Leave a cell blank / mark absence | `empty` / `absent` |
| Add a column | `Add column Hindi out of 20`, `Add column Remarks`, `Add total column` |
| Correct one cell | `Change Om Maths to 17` |
| Find blank cells | `Who is missing in Maths` |
| Reverse the last change | `Undo` |
| Apply without touching the keyboard | end with `apply now` |

## Safety rules

- Nothing is applied until you press Enter or **Apply**, or end with “apply now”.
- A batch is all or nothing: one value above the maximum, unknown name or ambiguous name changes nothing.
- A similar-sounding name is suggested, never chosen for you.
- Bulk entry does not overwrite filled cells. Edit the cell or use `Change`.
- Every change can be undone.

## Table features

- Column types: Serial, ID (such as `E25543`), Text, Number with optional maximum, Total, Average, Rank.
- Click a cell and type; Enter, Tab and arrow keys move; Delete clears; paste a block from a spreadsheet.
- Rename, reorder, sort or delete columns. Average and Rank show `Incomplete` when a value is missing.
- CSV export writes maxima in headers such as `Maths (out of 20)`. Import restores those columns and Total, Average and Rank. Roll, ID and Code columns with unique values become ID columns; leading zeros are kept.

## Privacy

Table data and undo history stay in this browser, and the app has no server endpoint for data or audio. Browser speech recognition and third-party dictation tools may send audio to their own services under their privacy policies. Use fictional data in demonstrations.

## Limits

- Live listen needs a browser with speech recognition (use Chrome) and microphone permission; it is set to Indian English.
- Speech recognition can mishear names and numbers, so check the table.
- CSV only: no direct connection to school portals or spreadsheet apps.
- Not yet tested with teachers, and no speed gain has been measured.

## Code and tests

Plain HTML, CSS and JavaScript served by Nginx, with no framework or backend. Built during the hackathon with AI coding assistants. Source is in `src/`; run `npm test` with Node 20 or later.
