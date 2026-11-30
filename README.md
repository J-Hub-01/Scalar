# SayMarks

A local, voice-first general table. Speak values into Add rows or Fill column, check the table, and undo a change when needed. It uses plain HTML, CSS, and JavaScript with no framework, backend, accounts, or API keys.

## Run

```sh
docker compose up --build
```

Open http://localhost:3000. No `.env` is needed. Run `npm test` with Node 20 or later.

## Enter data

The blank table has **S.No** (automatic) and **Name**. Add any Serial, ID, Text, Number, Total, Average, or Rank column from **+ Column** or the `Add column Remarks` command. Number columns may have a maximum. The column menu also renames, changes type when existing values fit, moves, sorts, and deletes. **+ Row** adds a real empty row.

In **Add rows**, values go through the editable columns from left to right, then continue on a new row. Commas, full stops, new lines, and `next` separate values; decimal points stay within numbers. `empty` or `skip` leaves a cell blank. Adjacent Text columns need separators. For columns Roll No (ID), Name, Maths, Science, one entry is:

```text
E25543 Om 20 25 E25544 Neha Das 18 22
```

In **Fill column**, select a column and speak `Om 15, Neha 18`. A row is matched by an exact ID or Text value, or a unique first word. Without names, values fill downward from the selected cell. Bulk entry never overwrites filled cells. Use a cell edit or `Change Om Maths to 17` to replace a value. `Who is missing in Maths`, `Undo`, and `Help` are also available.

Typing, pasting, and dictation only fill the input. Enter or **Apply** runs once. Invalid batches change nothing and identify the value, row, and column. Click a table cell to select it; type to replace, Enter to move down, Tab to move right, arrow keys to navigate, and Escape to cancel editing. Clicking another cell saves the current edit.

## Data and speech

Table data and undo history are stored in this browser. Download CSV for a portable copy. CSV export writes Number maxima in headers such as `Maths (out of 20)`. Import restores these maxima and calculated Total, Average, and Rank columns. It infers ID only from a Roll, ID, or Code header with unique values; IDs such as `E001`, `00123`, and `001-2/3` stay as text. Blank rows are omitted. An older SayMarks draft is migrated when possible; if saved data is damaged, the app keeps a copy in browser storage and warns you.

The app itself has no server endpoint for data or audio. Browser speech recognition and third-party dictation tools may send audio to their own services under their privacy policies. Live listen depends on browser support and microphone permission. It continues through pauses until Stop; final recognition results received during stopping are kept. **Undo text** restores only the latest dictated, pasted, or multi-character typed insertion.
