# Cloud save (Facebook login) — setup

> **Status: parked (v1.29).** The game is **local save only** for now. Accounts stay off (`CLOUD_ACCOUNTS_ENABLED = false`) and Settings hides the account section until the first-open login screen ships (**Login with Facebook** or **Play as guest**). The parked sign-in code now uses Facebook Login through Supabase instead of email links. The local save safety steps below work today without an account.

When a player chooses **Login with Facebook**, their sanctuary is saved to their own row in a Supabase database (Auth + Postgres). They can sign in on another browser or phone to load the same sanctuary. Guests keep local save only, and the game works offline without an account.

## Prerequisites (do these first)

- [ ] A Facebook account that can use [Meta for Developers](https://developers.facebook.com/).
- [ ] A [Supabase](https://supabase.com) account and one project (the free plan is fine).
- [ ] A stable HTTPS address where the game is hosted. Facebook rejects plain HTTP callback URLs. Use the chat preview for early tests and a public site address before launch.
- [ ] Before the Meta app can go **Live** for the public (not needed for admin and tester accounts in Development mode): public pages for your **Privacy Policy**, **Terms of Service** and **User Data Deletion** instructions. The deletion page must say how a player deletes their cloud save, so build that in-app delete path first.
- [ ] The two app keys saved as Freebuff project secrets (step 4): `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

## What the app needs

Two public build-time settings:

- `VITE_SUPABASE_URL` — the Supabase Project URL (for example `https://abcdefgh.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — the anon key (or the newer publishable key, named `VITE_SUPABASE_PUBLISHABLE_KEY`)

Both are public client keys and are safe in the built web app. Never put the `service_role` key or the Facebook App Secret in the web app or in a `VITE_` variable. The Facebook App Secret goes only into the Supabase dashboard.

## 1. Create the Supabase project and table

1. Sign up or log in at https://supabase.com and create a free project.
2. Open **SQL Editor → New query**, paste [`supabase/schema.sql`](../supabase/schema.sql), and press **Run**.
   This creates `public.game_saves` with row level security: each player can read and write only their own row (`auth.uid() = user_id`).
   It also creates `public.put_game_save`, a newer-save-wins write function. If you already ran an older copy of the file before v1.28, run it again to add this function. Without it the game still works and falls back to a plain save, but a slow device could then overwrite a newer save.

## 2. Create the Meta (Facebook) app

1. Go to https://developers.facebook.com/, sign in, and open **My Apps → Create App**.
2. Pick the use case **Authenticate and request data from users with Facebook Login**. If asked for an app type, pick **Consumer**. Fill in the app name, contact email and purpose, then click **Create App**.
3. On **Add products to your app**, find **Facebook Login** and click **Set up**. Skip the quickstart.
4. In the left sidebar open **Facebook Login → Settings**. Under **Valid OAuth Redirect URIs**, enter the Callback URL copied from Supabase: `https://<project-ref>.supabase.co/auth/v1/callback`. (In Supabase: **Authentication → Sign In / Providers → Facebook** shows the exact Callback URL.) Click **Save changes**.
5. Open **Use cases → Authentication and Account Creation → Edit**. Check that both `public_profile` and `email` are added and show **Ready for testing**. Add `email` if it is missing. Supabase needs the email permission.
6. Open **App settings → Basic** and copy the **App ID**. Click **Show** next to **App Secret**, re-enter your Facebook password and copy the secret. Keep the secret private.
7. Add your own Facebook account (and each tester) under **App roles → Roles** as an Administrator or Tester. While the app is in **Development** mode, only these accounts can sign in.

## 3. Turn on Facebook sign-in in Supabase

1. In the Supabase dashboard open **Authentication → Sign In / Providers** (older dashboards: **Providers**) → **Facebook**. Turn **Facebook enabled** on.
2. Paste the Meta **App ID** as the Facebook Client ID and the **App Secret** as the Client Secret. Save.
3. Open **Authentication → URL Configuration**:
   - **Site URL**: the address where the game is hosted.
   - **Redirect URLs**: add every address the game is played on, for example `https://your-game.example.com/**`, the chat preview address, and `http://localhost:3000/**` for local testing.
   Supabase returns the player to the game page that `signInWithOAuth` sends as `redirectTo`. If that address is not allowlisted, Supabase sends the player to the Site URL instead.

## 4. Add the keys

1. In Supabase open **Project Settings → API**: copy the **Project URL** and the **anon** (or publishable) key.
2. In Freebuff open **Settings → Project settings → Secrets** and add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Restart the dev server or rebuild the app. Vite bakes `VITE_` values into the bundle at start/build time. Add the same two settings to the public hosting build.

## 5. Test in Development mode first

1. Turn accounts on for the test (`CLOUD_ACCOUNTS_ENABLED = true` in `src/systems/cloudSave.ts`, part of the login screen batch) and open the game on an allowlisted HTTPS address.
2. Open Settings → ☁️ Account & cloud save → **📘 Continue with Facebook**. Sign in with an account that has a role on the Meta app and allow the requested info.
3. You return to the game signed in ("Signed in as <name>") and the save syncs. Try again and cancel on the Facebook screen: the game returns with "Facebook sign-in was cancelled" and the local save is untouched.
4. Run the full flow in checklist item 36 (second browser, offline play, Sync now, Sign out).

## 6. Go Live for all players

When the first-open login screen is ready and testers pass item 36:

1. Publish the public pages (Privacy Policy, Terms of Service, User Data Deletion instructions) and put their URLs in **App settings → Basic**.
2. Fill in every Basic field Meta requires to switch to Live: display name, contact email, app icon, category, app purpose, Privacy Policy URL, Terms of Service URL and User Data Deletion URL. If Facebook reports "The domain of this URL isn't included in the app's domains", add your game domain and `<project-ref>.supabase.co` under **App domains**.
3. Switch the app from **Development** to **Live** in the top bar. The `public_profile` and `email` permissions usually need no extra review for this login-only use case, but Meta may still ask for verification or more details. Allow time for that.
4. Add the public game address to Supabase **Redirect URLs** and set it as the **Site URL**.

## How the sync works

- **Local save first.** Every change still saves to this browser (8 s autosave, on hide, on close). No account is needed.
- **Sign in:** on the login screen choose **Login with Facebook**, or later in Settings → ☁️ Account & cloud save → **Continue with Facebook** → approve the Facebook prompt → you return signed in. Guests skip this step and keep local save only.
- **First sync on a device:** if the account already has a save, the account save is loaded. A fresh, reset or half-played local game never overwrites it. If this device had real local progress before its first sign-in, that copy is kept in the backup slot: Settings → 💾 Save code & backup → **Restore backup save** brings it back. If the account has no save yet, the local save is uploaded once it has real progress (a rescued bird, XP, an unlock, an album pin and so on).
- **After that:** local saves are copied to the cloud at most once every 12 seconds while playing, and right away when the app is hidden or closed. "Sync now" runs a full check right away, and the game retries when the connection comes back.
- **Two devices:** if the cloud copy changed on another device, the newer save wins. Uploads use the `put_game_save` database function, so a slow device can never overwrite a save with a newer timestamp. If the server refuses a stale write, the game pulls the newer save instead.
- **Refused restore:** a browser that holds a save from a newer game version refuses to let a cloud save replace it. Update the game first.
- **Sign out:** keeps the local save on this device. The cloud copy stays in the account. On a shared device, sign out and then Reset all progress to start clean.
- **Newer game versions:** a cloud save from a newer game version is never read or overwritten. The game asks to update first.
- **Errors:** if the cloud cannot be reached, the game keeps saving locally and shows the status in Settings.

## Local save safety (works without an account)

- **Autosave:** the game saves to this browser after each action, every 8 seconds while playing, when the app goes to the background and when it closes.
- **Rolling backup:** every clean load copies the save into `mpr_save_backup`. The backup is only replaced after a save loads and migrates cleanly.
- **Damaged save:** if the main save cannot be read, the game keeps the damaged copy in `mpr_save_corrupt`, restores the backup automatically and shows a warning. Settings shows the same warning. If the backup cannot be read either, the game starts fresh with a clear message.
- **Restore backup:** Settings → 💾 Save code & backup → **Restore backup save** (two-step confirm) replaces the current sanctuary with the backup copy. This is also the undo for a first sign-in that loaded the account save over local play.
- **Newer game version:** if this browser holds a save from a newer version of the game, the game leaves it untouched, stops saving in that tab and asks you to refresh or update first.
- **Two tabs:** if another tab saves clearly newer progress, the older tab stops saving to protect the newest save and shows a reload message.
- **Daily resets:** daily goals, Coo of the Day, the golden feather, the clinic sample dose and care streaks follow the device's local calendar day, not UTC.
- **Time jumps:** a recovery timer or save timestamp far in the future is clamped on load, so a wrong device clock cannot lock a bird or a save.

## Good to know

- A browser that clears its site data (some embedded preview browsers and private tabs do) also forgets the local save and the login session. Sign in again with the same Facebook account and the cloud save comes back. On a normal phone browser or a Home Screen PWA, the session stays, so the save loads by itself.
- The Settings → Save code export/import still works as a manual backup.

## Troubleshooting

- **"Cloud save is not set up in this copy yet"**: the two `VITE_` keys were missing when the app was built or the dev server was started. Add them and restart/rebuild. Until the login screen batch, the Account section also stays hidden.
- **"Could not find the table 'public.game_saves'"** (Settings shows a cloud error): run `supabase/schema.sql` in the SQL Editor.
- **Facebook says "Can't load URL: The domain of this URL isn't included in the app's domains"** or "Redirect URI mismatch": make **Valid OAuth Redirect URIs** exactly `https://<project-ref>.supabase.co/auth/v1/callback` (no trailing slash), add `<project-ref>.supabase.co` under **App domains** if Meta asks, and check the App ID and secret match in Supabase.
- **Sign-in works for you but not for other people**: the Meta app is still in **Development** mode. Add testers under App roles, or finish step 6 and switch to **Live**.
- **Sign-in fails after the Facebook screen, or no email comes back**: add the `email` permission in **Use cases → Authentication and Account Creation** and confirm both `public_profile` and `email` show **Ready for testing**.
- **The return goes to the wrong page**: add the current game address to Supabase **Redirect URLs** and set the **Site URL**.
