# eta-changes – Chauvet Europe

A web page that compares the last **EU Shipping Plan** that was sent out with the current **EU Purchase Orders Details**
and builds the weekly workbook **`Chauvet EU - ETA changes - Wxx yyyy.xlsx`** (week and year of the day it is built).

**Everything happens in the browser.** Files are not sent anywhere, not stored and not read by AI.

## Put it on GitHub (once)

1. On GitHub, create a new repository called `eta-changes`.
2. Click **Add file → Upload files** and drag in **the contents** of this folder
   (`index.html`, `request.html`, `password.html`, `app.js`, `gate.js`, `request.js`, `config.js`, `style.css`, `eta.css`, `README.md`
   and the folders `src`, `lib` and `img`). Click **Commit changes**.
3. Go to **Settings → Pages**. Under *Source* choose **Deploy from a branch**, branch **main**, folder **/ (root)**, and click **Save**.
4. After a minute the link appears at the top of that page, e.g. `https://<your-name>.github.io/eta-changes/`. Share it with the team.

## Access

- **Sign in** (`index.html`): Chauvet email address (…@chauvetlighting.com, …@chauvetlighting.eu, …) + the team password.
  The password is now the **same as the Customs Checker**.
- **Remember me** (ticked by default): the person stays signed in on that computer for 30 days (`rememberDays` in `config.js`),
  so they don't have to type the password each time. Not ticked: signed in until the browser is closed.
  **Sign out** at the bottom of the page forgets the computer.
- **Request access** (`request.html`): same page as the Customs Checker. It opens a prepared email to `requestTo` in `config.js`.

**Change the password:** open `password.html`, type the new password, copy the line and use it to replace the `passwordHash`
line in `config.js` on GitHub. Everyone then has to sign in again. (`password.html` makes codes that work for both tools,
so you can give the ETA Changes page its own password or keep one password for both.)

**Important:** this is a lock on the door, not a safe. It keeps casual visitors out, but because GitHub Pages only serves plain files,
someone with technical knowledge can still read the page's code. The purchase order data is never on GitHub: it only exists in
the files the user picks on their own computer.

## How the report decides

| Rule | Result |
|---|---|
| Lines are matched on purchase order number + line number | Locations **4 and 104** are left out |
| ETA = Exp. Arrival: new from the purchase order details, previous from the shipping plan | Ready dates (new + previous) shown for information |
| ETA earlier | **Date improved** (green) |
| ETA 1–7 days later | **Minor delay** (orange) |
| ETA 8+ days later | **Date delayed** (red) |
| Same ETA | **No change** |
| Line now on the In Transit tab | **Shipped, check Incoming Shipments** – Remarks: `Container:` (SEA, only a valid ISO 6346 container number: 3-letter owner code + U/J/Z + 6 serial digits + check digit, otherwise `To be advised`), `Tracking:` BL # (AIR), `Reference:` BL # (other) |
| Line now on the Received POs tab | **Received** + receipt date |
| EU pending line not on the shipping plan | **New PO** |
| Plan line not in the purchase order details at all | **PO line not in PO file (cancelled?)** |

The workbook opens filtered: **No change** and **New PO** are hidden (switch them on with the filter on Comments).
Header row 80 px, frozen, Chauvet logo to the right of the table, colours on Days +/- and Comments.

## Publishing an update

Upload the new files again via **Add file → Upload files** (existing files are overwritten) and click **Commit changes**.
The new version is online after a minute; the version number is shown at the bottom of the page.
Tip: ask the team to refresh the page once with **Ctrl+F5**.

## Files

| File | Contents |
|---|---|
| `index.html`, `app.js`, `style.css`, `eta.css` | the tool and its sign-in screen (`style.css` is shared with the Customs Checker) |
| `request.html`, `request.js` | the request-access page |
| `config.js`, `gate.js`, `password.html` | access settings, sign-in with Remember me, password tool |
| `src/core.js` | the comparison rules and the Excel workbook layout |
| `img/chauvet-logo.png` | Chauvet logo (page and Excel sheet) |
| `lib/` | open-source libraries used (SheetJS, ExcelJS, JSZip) with their licences |
