# Deploying to Cloudflare (no command line needed)

You will use two websites: **GitHub** (holds the code) and **Cloudflare** (runs the app
AND stores the data). There is no separate database service any more. The whole thing
fits on Cloudflare's free plan. Budget about 20 minutes.

> I could not test a real deploy to your Cloudflare account from my side, only the
> same engine running on my computer. Cloudflare's dashboard menus get renamed from time
> to time, so where a button name below differs slightly, look for the closest match and
> trust the intent. If anything is confusing, send me a screenshot.

## 1. Put the code on GitHub (website only)

1. Go to https://github.com and sign in. Click **+** (top right) → **New repository**.
2. Name it `halfway`. Choose **Private**. Do **not** tick "Add a README". Click **Create repository**.
3. On the next page click **uploading an existing file**.
4. Unzip the project on your computer. Open the unzipped `halfway` folder.
5. Select **everything inside** the folder (not the folder itself) and drag it into the GitHub page.
   Folders (`server`, `public`, `data`, `docs`, `tests`) upload with their contents.
   Make sure `wrangler.jsonc` and `package.json` are included. Skip `node_modules` if you ever see it.
6. When the upload bar finishes, scroll down and click **Commit changes**.
7. Check the repository now shows `package.json`, `wrangler.jsonc`, `server`, `public`, `data`.

> GitHub's web upload may take only about 100 files at a time. If it complains, upload the
> `public` folder first, then the rest.
>
> The file `public/_headers` starts with an underscore. Some computers hide such files in
> the folder view; if you can't see it, check that GitHub shows it under `public/` after
> uploading. It holds the app's security headers.

## 2. Make a Cloudflare account

1. Go to https://dash.cloudflare.com/sign-up and sign up (free). Verify your email.
2. You do **not** need a domain name, and the free plan should not ask for a credit card. If it does, stop and tell me.

## 3. Connect the repository

1. In the Cloudflare dashboard, open **Workers & Pages** (left menu).
2. Click **Create application** (or **Create**), then choose the option that **imports a Git
   repository** ("Import a repository" or "Connect to Git"), under **Workers**.
   Be careful to pick **Workers**, not **Pages**.
3. Choose **GitHub**, click through the authorization, and allow access to the `halfway`
   repository (you can allow just that one).
4. Select the `halfway` repository and click **Next**.
5. Settings to check:
   - **Project / Worker name:** `halfway`. **It must match the `name` in `wrangler.jsonc`**,
     or the build fails with a name-mismatch message. (If you want a different name, change
     both.)
   - **Production branch:** `main`.
   - **Build command:** leave empty (Cloudflare runs `npm install` by itself).
   - **Deploy command:** leave the default, `npx wrangler deploy`.
   - Leave **Root directory** as `/`.
6. Click **Save and Deploy**.
7. Watch the build log. At the end it should say it deployed, and show an address like
   `https://halfway.YOURNAME.workers.dev`. (The first time, Cloudflare may ask you to pick
   your `workers.dev` name. This becomes part of every address. Pick anything you like.)

What happens behind the scenes: Cloudflare reads `wrangler.jsonc`, uploads the website
files from `public/`, uploads the code, and creates the **Hub** (the small program that
holds the database and the live connections). The first deploy creates the database file
inside the Hub by itself. You never set up a database.

## 4. Check that it works

1. Open `https://YOUR-ADDRESS.workers.dev/healthz`. You should see
   `{"ok":true,"ready":true,"startupError":null}`.
2. Open `https://YOUR-ADDRESS.workers.dev/healthz?db=1`. You should see the same plus `"db":"up"`.
3. Open the main address on your phone. You should see the welcome screen.

If step 1 shows `"ready":false` with a `startupError`, the Hub could not set up its
database. Copy that text to me (it has no private data in it).

## 5. Install on iPhone

In **Safari** (it must be Safari): open the address → tap **Share** → **Add to Home Screen**
→ **Add**. Open it from the home screen. The app also shows these steps during sign-up.

## 6. First run

Ayden: tap **Sign up**, set a name, email, and password, choose **Start our space**, and send
Lynn the code. Lynn: tap **Sign up**, set a name, email, and password, then choose **I have a
code**. Later, on any new phone, tap **I already have an account** and log in with your email
and password.

## 7. Optional: a private maintenance password (ADMIN_TOKEN)

This lets *you* wipe test data and see counts from a web address, without a command line.
Skip it if you don't need it. If you skip it, those addresses simply do not exist.

1. Make up a long random password (at least 16 characters; letters and numbers only is
   simplest). Keep it private.
2. Cloudflare dashboard → **Workers & Pages** → **halfway** → **Settings** →
   **Variables and Secrets** → **Add**.
3. Type: **Secret** (not "Text"). Name: `ADMIN_TOKEN`. Value: your password. Save and deploy.
4. Then, in your browser:
   - Counts only: `https://YOUR-ADDRESS.workers.dev/admin/status?token=YOUR-PASSWORD`
   - Wipe everything (couples, people, messages; keeps the questions):
     `https://YOUR-ADDRESS.workers.dev/admin/reset?token=YOUR-PASSWORD&confirm=wipe-everything`

Anyone with the password can wipe the app, so don't share it. Web addresses can end up in
browser history; change the secret if you worry about that.

## 7b. Optional: push notifications

Needs three settings: a public key and contact address (in `wrangler.jsonc`) and a private key
(a Secret). Step by step in `docs/PUSH.md`, section "Switching it on". Without them the app
works as before and just sends no notifications. (The phone side still has to be built.)

## 8. Moving over from Render (one-time cleanup)

- Your accounts on the old Render address do not carry over; this is a brand new, empty
  app on a new address. That is fine, since you said test data can go.
- Re-add the app to the home screen from the **new** address. Delete the old icon.
- When you're happy: Render dashboard → the `halfway` service → **Settings** → **Delete
  Web Service**. On Neon, you can delete the `halfway` project. Neither is used any more.

## Updating the app later

On GitHub, open a file, click the pencil, edit, **Commit changes**. Cloudflare rebuilds
and deploys by itself in about a minute. To replace many files: **Add file → Upload files**.
If an update breaks things, open the file on GitHub → **History** to find the old version.

Past deploys are also listed in Cloudflare under **Workers & Pages → halfway → Deployments**,
and you can roll back to an earlier one there.

## Things to know about the free plan

- No sleeping or cold starts like Render had. The first open is quick.
- Cloudflare limits how much a free account can do per day (requests, database rows
  written). For two people, you will be nowhere near it. If you ever hit a limit, the app
  simply stops working until the next day (it resets at midnight UTC).
- Your data lives inside the Hub on Cloudflare, so it will **not** show up under "D1" in the
  dashboard (that is a different product). To look at it, use Data Studio, described in
  `docs/DATA_MODEL.md` ("Looking at your data"). The `/admin/status` link shows counts only.

## Running it on your own computer (optional, needs Node 22+)

1. In the project folder run `npm install`, then `npm run dev`.
2. Open http://localhost:8787. Data is kept in a hidden `.wrangler` folder; delete that
   folder to start fresh.
