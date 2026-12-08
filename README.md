# Espresso++

A web app for tracking espresso brews, extraction times, tasting notes, and brewing parameters, with a focus on **ease of use**, **personalization**, and **local data storage**.

The app lets you log your coffee brews, time extractions, reuse your usual setup, and filter past brews. All data is stored in your browser (**Local Storage**, with photos and videos in **IndexedDB**), so no server or account setup is required.

**Live at [espressotracker.vercel.app](https://espressotracker.vercel.app)**

---

## Features

- **Log Coffee Brews**
  - Roastery and bean (the bean is optional), roast level, machine, grinder, grind size
  - Roastery, bean, machine and grinder are type-or-pick dropdowns fed by your **Saved** lists; type anything new and it joins the list once the brew is saved
  - Picking a roastery narrows the bean dropdown to that roastery's beans
  - Dose and yield (grams) with a live brew ratio, shown next to the yield
  - Once your usual roastery, machine and grinder are filled in from your last brew, **Beans & Gear** folds into a one-line summary with a **Change** button, so the form opens at **The Shot**. It opens again by itself if one of those fields needs fixing
  - After saving, the message links to the new brew on the **Brews** tab
  - Optional 1 to 5 star shot rating
  - Tasting notes with autocomplete suggestions
  - Additional observations
  - Up to 10 photos and videos per brew (click, drag and drop, or use your phone's camera)

- **Extraction Timer**
  - Start/stop timer
  - Manual time entry (e.g. `00:28.50`) with validation
  - Clear/reset timer
  - Keeps the screen awake while it runs (where the browser supports it)

- **Photos & Videos**
  - Add several at once; photos are resized and compressed in the browser before saving
  - Videos are kept as recorded, up to 100 MB each, with a thumbnail taken from the clip
  - On phones and tablets, **Take photo** and **Record video** buttons open the rear camera directly
  - The first one is shown on the right-hand side of an open brew card; tap it to browse them all full size
  - Add or remove photos and videos while editing a brew

- **Your Brews**
  - A **Brews** tab lists every brew as a short card: bean (or roastery), stars, a roast badge, roastery and date, and dose → yield, ratio and time
  - Dates are short so they stay on one line on a phone: `Today 8:05 AM`, `Yesterday 9:05 AM`, `Fri 12:05 PM` within the week, then `Nov 27` (with the year for earlier years). Hover a date for the full one
  - Times read the same everywhere in the app, such as `29.4 s`; the timer and the edit form keep the `00:29.40` you type
  - Tap a card to open it in place: grind, the dose, yield, ratio and time tiles, tasting notes, observations, photos, and the **Edit**, **Share** and **Delete** buttons. Open cards stay open after an edit
  - The machine and grinder are left off the cards while every brew uses the same ones
  - On wide screens (1024px and up) the cards sit in two columns

- **Edit & Delete Saved Brews**
  - Inline editing with the same validation as the main form
  - Confirmation modals for deleting and discarding edits
  - Bulk delete: select several brews (or all shown) and delete them at once

- **Compare Two Brews**
  - Tap **Select**, tick exactly two brews and press **Compare**
  - The older brew sits on the left and the newer on the right, so the table reads as "what changed since"
  - Rows that differ are highlighted and show the change, such as `+2.5 s` or `−1` grind; ratio, dose, yield, time and rating all count
  - Tasting notes that only one brew has are emphasised
  - Each brew's photo shows in its column heading. Esc, the close button or a tap outside closes it, and your selection stays
- **Share a Brew as a Picture**
  - Every open brew card has a **Share** button that makes a square 1080 × 1080 picture: your photo on top (the coffee cup if there isn't one) and the recipe underneath
  - It shows bean and roastery, stars, dose, yield, ratio and time, your gear, up to four tasting notes and the date
  - On phones it opens the share sheet so you can post it straight away; elsewhere it downloads a PNG
  - The picture is redrawn from scratch, so hidden photo details such as the location it was taken at are not included

- **Search, Filtering and Sorting**
  - Search by roastery, bean, machine, grinder, tasting notes or observations as you type
  - Filter by roast level and tasting notes; filters apply as soon as you pick them, like the search
  - Sort by newest, oldest or highest rated
  - Active filters show as chips under the search with a count of matching brews: tap a chip's × to remove it, or Clear all
  - Filters and sort order are remembered between visits

- **Insights**
  - Four tabs under the title, **Log | Brews | Insights | Saved**; the back button works between them
  - Pick a bean and a period (30 days, 90 days, a year, or all time) at the top; they apply to everything on the page
  - It opens with the answer: four tiles for how many shots (and how many in the last 7 days), the average rating, how long your 4 to 5 star shots typically run, and your best bean. With one bean picked, the last tile shows its usual ratio instead
  - **Rating over time**: every rated shot plus a rolling average of the last 5
  - **Time vs rating**: see which extraction times earn your best ratings, with a marker at the typical time of your 4 to 5 star shots
  - **Average ratio per bean** and **best settings per bean**: the average dose, yield, ratio, time and grind of your 4 to 5 star shots, kept separate for each grinder since grind numbers aren't comparable across grinders
  - On wide screens the sections sit two across
  - Charts are drawn in the browser with no libraries, and follow light and dark mode

- **Saved Beans & Gear**
  - A **Saved** tab next to Log, Brews and Insights holds the beans, grinders and machines that fill your dropdowns, one list at a time: switch between **Beans | Grinders | Machines** at the top. Add the ones you use often before your first shot, then **rename**, **edit** or **delete** them any time
  - **Beans** are a list of roasteries, each showing its average and best rating (for example `avg 4.3★ · best 5★`); tap one to open it and see its beans listed under it, one per line, each with its own average and best rating. Only rated brews count. Tap a bean to rename or delete it; **Rename roastery** and **Delete roastery** sit at the bottom of the open roastery. One box at the top adds a roastery and, optionally, a bean under it
  - **Grinders and machines** are one line each with a short summary and a red **Due** badge when a reminder is due; tap a line to see its scale and reminders, or to edit or delete it
  - Logging a brew saves its roastery, bean, machine and grinder automatically; editing an old brew only adds a name you actually changed, so something you deleted doesn't creep back
  - **Rename** fixes your brews too: every brew that used the old name is updated (the confirmation tells you how many). Renaming to a name you already have merges the two, and the one you already had keeps its own scale and reminders
  - **Delete** only removes the name from your saved list and dropdowns. Brews already logged keep their name, and deleting a roastery also removes its saved beans. The form won't pre-fill something you deleted
  - After this update your lists are filled once from the brews you already have, so nothing starts empty
  - **Grind scale**: tell the app how a grinder's dial works (lowest, highest, step, and whether it counts numbers, clicks or turns). The grind size field then shows a hint such as `0–50 clicks, whole numbers` and checks your entry against it, since a 15 on one grinder means something different on another. Grinders without a scale keep the open 0 to 100 field
  - **Reminders**: add things like "Backflush every 50 shots", "Descale every 3 months" or "Clean burrs every 100 shots" to a machine or grinder. They count the shots logged on it, or days, weeks or months, from when you last tapped **Done**
  - A due reminder shows a banner above the log form with **Done** and **Later**; **Later** hides it until your next brew. Reminders only show while the app is open, as a web page can't reliably nudge you otherwise
  - Restoring a backup never rejects a brew because of a grind scale

- **Saved Progress**
  - Unfinished forms are saved as a draft and restored on reload
  - Last-used roastery, bean, roast level, machine, grinder, and tasting notes are pre-filled

- **Data menu**
  - **Back up**, **Restore** and **Download CSV** sit behind the **Data** button next to **Select**, each with a line saying what it does
  - Esc, a click elsewhere or tabbing past the last item closes the menu

- **Download CSV**
  - **Download CSV** saves every brew as a spreadsheet file; in select mode, **Download CSV (n)** saves just the ones you ticked
  - One row per brew, newest first: date, roastery, bean, roast level, machine, grinder, grind size, dose, yield, ratio, time in seconds, rating, tasting notes and observations
  - The dose column is headed **Dose (g)**; files from earlier versions called it **Dose in (g)**, so update any sheet that looks the column up by name
  - Opens in Excel, Numbers and Google Sheets with accents intact, and text that looks like a formula is saved as plain text
  - It is for reading in a spreadsheet, not a backup: it has no photos or videos and can't be restored. Use Back up for backups

- **Back up / Restore**
  - **Back up** saves all brews to a dated `.zip` holding `brews.json` (brews plus your saved beans, grinders and machines) and a `media/` folder of photos and videos
  - **Restore** adds the brews from a `.zip` backup, or a `.json` backup from an older version; invalid entries and duplicates are skipped
  - Backups made before roastery and bean were separate still restore: their single "brand" becomes the roastery
  - Restoring adds saved beans, grinders and machines you don't have yet (plus the names used by the restored brews) and never overwrites the ones you do; backups from before saved lists restore as before
  - On phones and tablets, Back up, Download CSV and Share open the share sheet so you can save to Files, Drive and more
  - A reminder appears once 10 brews aren't in a backup yet; **Later** snoozes it for 5 more brews

- **Validation & Messaging**
  - Field-level error messages with accessible markup
  - Sanity checks on dose, yield, ratio, and extraction time
  - Clear success and error status messages

- **Install to Home Screen**
  - Add it to your phone or desktop and it opens like a native app, with its own coffee-cup icon and no browser bar
  - Works offline once installed
  - Asks the browser not to clear your brews and photos when storage runs low
  - Shows a "New version available" bar with a Refresh button when an update is ready
  - On iPhone, the home-screen app keeps its data separate from Safari. To bring existing brews across, use **Back up** in Safari and **Restore** in the installed app

- **Coffee-Themed Design**
  - Warm coffee palette with a roast-coloured badge on each brew card
  - Every dropdown uses the same drawn arrow, in both themes; high-contrast modes get the system one
  - Dark mode with a persistent preference
  - Responsive layout and reduced-motion support

---

## Tech Stack

- **HTML5** for structure
- **CSS3** (vanilla, responsive, with CSS custom properties for theming)
- **JavaScript (ES6+)**
  - DOM manipulation
  - Event handling
  - Local Storage API
  - IndexedDB for photos and videos

---

## Project Structure

```
├── index.html            # Main HTML structure
├── styles.css            # Theme, layout, and component styles
├── app.js                # App logic and event handling
├── safety.js             # Screen wake lock, persistent storage, service worker and update bar
├── insights.js           # Insights page: calculations, SVG charts and the view tabs
├── combobox.js           # Type-or-pick dropdown used for roastery, bean, machine and grinder
├── beans.js              # Saved roasteries and beans: data and sums (add, rename, merge, delete)
├── gear.js               # Saved machines and grinders: grind scales, reminders, what is due
├── saved-beans.js        # The Beans list on the Saved tab: add box, collapsible roasteries, their beans and rename/delete
├── saved-page.js         # The Saved tab: the Beans/Grinders/Machines switch, grinder and machine rows, and the "maintenance due" banner
├── csv.js                # Turns brews into a CSV file for spreadsheets
├── share-card.js         # Draws the shareable brew picture on a canvas
├── compare.js            # Works out and draws the side-by-side brew comparison
├── zip.js                # Reads and writes .zip backups
├── manifest.webmanifest  # Install metadata (name, colours, icons)
├── sw.js                 # Service worker for offline use
├── favicon.svg           # Browser tab icon
├── icons/                # Home-screen icons (PNG renders of favicon.svg)
└── README.md             # Project documentation
```

---

## Getting Started

1. **Clone or Download**
   ```bash
   git clone https://github.com/IbrahimKhatibDev/Coffee-Tracker.git
   cd Coffee-Tracker
   ```

2. **Open in Browser**
   - Open `index.html` in your preferred browser. No build process is required.
   - Or serve it locally, e.g. `python3 -m http.server`, and visit `http://localhost:8000`.

---

## Deploying Changes

Bump `CACHE_VERSION` in `sw.js` whenever you deploy a change to an app file. Browsers only notice a new service worker when that file changes, and it is what triggers the "New version available" bar for people who have the app open. If you add a file the page loads, add it to the `SHELL` list in the same file so it works offline.

---

## Known Issues

- Validation messages are not yet localized
- No confirmation for the "Clear" timer action

---

## License

MIT License: free to use, modify, and distribute.
