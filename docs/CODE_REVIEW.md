# Code review — v1.28 (save integrity pass)

An independent full-tree audit plus a save-focused review ran on the whole project before launch.
All 369 tests passed, typecheck passed and the production build passed at the start of the review.
The table lists every real finding, the risk, and its status now.

## Fixed in v1.28

| # | Finding | Risk | Fix |
|---|---------|------|-----|
| 1 | A damaged local save overwrote the good backup before it was validated. The game silently started fresh and the next autosave replaced the primary save. `loadBackupSave` was never used. | Silent loss of the whole sanctuary from one bad write. | Validate, migrate and normalize first; only then refresh the rolling backup. On failure keep the damaged text in `mpr_save_corrupt`, auto-restore `mpr_save_backup`, show a warning toast and Settings notice. Added two-step **Restore backup save** in Settings. |
| 2 | The two-tab guard was dead code: `saveNow()` bumped `savedAtMs` before the guard compared it. | A stale tab could overwrite newer progress from another tab or window. | Compare the disk save against the timestamp this tab last wrote before bumping it. A stale tab now refuses to save, shows a reload warning and leaves the newer save intact. The `storage` event message matches. |
| 3 | Cloud save had no live-code tests, a select-then-upsert race, and `Sync now` during a busy sync only queued a push. | Older device could overwrite a newer cloud save; manual sync could skip a check. | Injected a fake client through `createCloudSave` deps and added 13 manager tests (upload, download, first-sync backup notice, refused restore, flush, stale write, legacy fallback, failure, queued manual sync, sign-out). Added `put_game_save` SQL function (newer-save-wins). `Sync now` now queues a full reconcile. Push flushes on hide and close. |
| 4 | First sign-in loaded the account save over newer local play with no clear notice and no restore UI. | Player could believe their offline local progress was lost. | Policy stays (protects the account save from a fresh or reset browser). The replaced local save stays in backup; a notice explains it can be restored in Settings, and the restore button now exists. |
| 5 | Daily keys used UTC (`dayKey`), while the clinic sample used the local day. | Daily goals, Coo of the Day, golden feather, streak and doses reset at odd hours for players far from UTC. | `dayKey` now uses the local calendar day. Removed a dead fegg branch. |
| 6 | Device clocks could push `savedAtMs` or recovery timers into the future. | Wrong phone clock could block cloud uploads or lock a bird in recovery. | Save timestamps are clamped to `nowMs` on load (recovery timers were already clamped). |
| 7 | Old-save normalization only covered top-level fields. `city`, `nests`, `pendingCrates` and `pendingVetReturns` birds could be partial. | Crashes or `NaN` from an interrupted city trip or old vet return. | Normalizers added for the city session, nests, crates and vet-return birds (same bird normalizer as room birds). |
| 8 | Settings called `store.exportCode()`, which bumped `savedAtMs` on every paint. | Opening Settings made this device look newer to cloud sync and the tab guard. | `exportCode()` is pure now. Import still sets the new timestamp. |
| 9 | A save from a newer game version was treated like corruption; the next save overwrote it. | Rollback or old cached PWA could destroy a newer save. | Treated as protected: primary and backup stay untouched, `newerSaveObserved` blocks local saves, cloud restore and backup restore, with a clear refresh message. |
| 10 | Reset confirm did not mention cloud save. | A signed-in player could reset and then replace the cloud sanctuary by accident. | Settings shows a cloud note in the reset section: sign out first for a new cloud sanctuary. |
| 11 | PWA Refresh reloaded immediately, even mid-Care Bench or capture. | Up to 8 s of progress or an in-flight action could be lost. | Banner waits until no Care Bench, capture, egg mini-game, release cutscene, modal or hidden tab is active, then flushes the local and cloud save before reloading. |
| 12 | Room event chip said "final toe check" for PMV, event-release and dart cases. | Misleading label. | Per-ailment labels: settle check, wobble check-up, dart-site check, final toe check. |

## Not changed (by design or minor)

- `BALANCE.SAVE_VERSION` is 2 while the migration chain already has a tested v2→v3 step. Tests pin the active save version at 2; the v3 step is forward scaffolding for a later content wave, so a save written as v3 is intentionally not loaded by this build.
- `exportSaveCode` has no size check, while `importSaveCode` rejects codes over 256 KB. Normal saves compress far below this; raise the limit only if a very large late-game save ever hits it.
- `hasSaveProgress` ignores RP and purchase-only progress on purpose: a brand-new game has starter RP, so counting RP would let a fresh game overwrite a cloud sanctuary.

## Still needs external setup (not a code defect — parked)

The game is local save only for now. Cloud accounts are disabled (`CLOUD_ACCOUNTS_ENABLED = false`) until a future login screen offers **Login with Facebook** or **Play as guest**. The parked sign-in code now uses Facebook Login through Supabase. When that work starts, do the steps below and test on a real phone; full setup steps are in `docs/CLOUD_SAVE.md`.

1. Create the Supabase project, run the latest `supabase/schema.sql` (adds `put_game_save`), enable the Facebook provider with the Meta app's App ID and secret, and add Site URL + Redirect URLs.
2. Create the Meta (Facebook) app with the Facebook Login product and the Supabase callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`); confirm the `email` permission is enabled.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Freebuff Settings → Project settings → Secrets.
4. Before Meta Live mode: add public Privacy Policy, Terms of Service and User Data Deletion pages, and build the in-app delete-cloud-save path they describe.
5. Run checklist item 36 on a real phone: Facebook sign-in and cancel, restore on a second browser, offline→online sync, Sync now, Sign out.
