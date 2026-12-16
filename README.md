# Involead Secret Santa

A Next.js app. Pages and API both live in `app/` (`app/api/*` are the server routes), with no separate server.

| Page | Who | What |
|---|---|---|
| `/hr` | HR | Set budget and number of people, add people, review and reject wishes, read reports, **Start Secret Santa**, **Reveal Secret Santa**, see all assignments |
| `/emp` | Employees | Log in, add a wish (text, Amazon/Flipkart links, price, reference images). Before the reveal they see "Secret Santa will reveal soon". After it they see their recipient's wish with QR codes and can report a wish to HR |
| `/reveal` | Old link | Sends you to `/emp` |

## Settings

| Name | Value |
|---|---|
| `ADMIN_EMAIL` | HR login email |
| `ADMIN_PASSWORD` | HR login password. Make it long: it also protects the encrypted data |
| `MONGODB_URI` | MongoDB connection string |

Data goes in a database called `secret_santa`, unless the connection string names another one.

**Don't change `ADMIN_PASSWORD` during the event.** Saved gifts and matches can't be read after that.

## Run on your computer

Needs Node.js 22.1 or newer.

1. Fill in `.env.local`. The file is hidden on some computers; `.env.example` shows the format.
2. Run `npm install`, then `npm run dev`.
3. Open http://localhost:3000/hr

## Deploy on Vercel

1. In MongoDB Atlas, open Network Access and allow `0.0.0.0/0`. Vercel's addresses change, so the database password is what protects it: use a strong one.
2. Put this folder in a **private** GitHub repository. `.env.local` is left out automatically. Keep it out.
3. In Vercel, choose Add New > Project and import the repository.
4. Add the three settings above under Environment Variables, then deploy.
5. Check that the Node.js version in the project settings is 22.x or newer.
6. Open `/hr` on your new address and log in.

## Running the event

1. HR logs in at `/hr`, sets the gift budget and how many people to onboard.
2. HR adds people and sends each one their login. Nobody can sign up on their own.
3. Employees add their wish at `/emp`. HR can reject over-budget or unsuitable wishes with a reason. The employee then has to fix the wish.
4. When every wish is in, HR presses **Start Secret Santa**. If the count is odd, the last person on the list is marked **Manual Assignment** and left out. HR arranges that person's gift outside the app. Everyone else gets exactly one recipient, never themselves.
5. Employees see a locked card until HR presses **Reveal Secret Santa**. The shuffle can be undone before the reveal. After the reveal, assignments are final.
6. After the reveal each employee sees only their own recipient: name, wish, links (with QR codes), images and budget. They can report a wish to HR in confidence. Employees never see who their own Santa is.

## How data is stored

- Employee passwords: one-way scrypt hashes.
- Gifts, links, notes, images, reports and matches: encrypted with AES-256-GCM.
- Employee names, and whether each has added a wish: readable in the database.
- Five wrong passwords lock that name for 15 minutes. A new password from HR unlocks it.
# sceret-santa
