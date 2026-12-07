# Paid, wrapped

Your UPI payments as a tap-through story, in the style of a year-end music recap. Drop in one or more statement PDFs (one from each UPI app you use) and get your total spend, your most visited spot, a guess-your-top-place quiz, your subscriptions, your busiest month and hour, your longest payment streak, and a payment personality.

## We don't save your data

- There is no database and no server code. The site is static files.
- Statements are read in your browser with [pdf.js](https://mozilla.github.io/pdf.js/) and kept only in the open tab's memory. Close the tab and they're gone.
- The page sets a Content Security Policy (`connect-src 'self'`), so the browser itself refuses to send anything from the page to another site. The only outside request is for the fonts, from Fontshare.
- `.gitignore` blocks `*.pdf`, so a statement can't be committed by accident.

## Which statements work

| Statement | Status |
| --- | --- |
| BHIM UPI "Transaction History" PDF (any bank) | Tested on a real statement |
| Statements that list payments as "Paid to" and "Received from" (PhonePe, Google Pay and similar) | Parser written and tested on sample lines; not yet on a real file |
| Several statements at once | A payment found in two files (same direction and amount, within 2 minutes) is counted once |
| Anything else | Export a CSV with `date`, `amount`, `type` (debit or credit) and `name` columns, using [sample.csv](sample.csv) as the template |

Password-protected PDFs work: the page asks for the password, and it stays on the device too.

If your statement doesn't work, open an issue with the column headings and one made-up row in the same layout. Please never post a real statement.

## How it works

- `lib/parse.js` turns statement text into payment rows (date, time, name, amount, in or out, success or failure).
- `lib/stats.js` works out every number on the slides and sorts merchants into categories by name.
- `lib/story.js` writes the slides. Slides your data can't support, such as a streak shorter than 3 days, are left out.
- `app.js` reads the file, plays the story and makes the music: a small original loop made in the browser, or `song.mp3` if you put one next to `index.html`.

Banks hide most merchant names behind x's, showing only the last few letters (`xxxxxxxxClub`). The wrap keeps them hidden and draws the hidden part as a black bar.

## Run it locally

It's a static site with no build step:

```bash
python3 -m http.server 4190
```

Then open http://localhost:4190. Run the tests with `node --test test/`.

## Limits

- Categories are a best guess from merchant names. Masked names and local shops land in "Shops and people".
- Two payments to the same person under different names count as two.
- Only successful payments are counted.

Fonts: Clash Display and Switzer from [Fontshare](https://www.fontshare.com). pdf.js is Apache-2.0 (see `vendor/pdfjs/LICENSE`).
