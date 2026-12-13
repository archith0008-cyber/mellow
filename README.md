# Mellow

Mellow is a static productivity workspace (tasks, focus timer, schedule, projects, notes, music, workspaces and chat) built with vanilla HTML, CSS and JavaScript, with Supabase as the backend.

## Project layout (flat)

Everything lives in a single folder so it can be uploaded to GitHub without subfolders. There is no build step.

- `index.html`, `manifest.json`, `sw.js`, `vercel.json`, `_redirects`: entry point, PWA manifest, service worker and hosting config
- `*.css`: styles (`tokens.css`, `styles.css`, `polish.css`, `landing.css`, `stageshow.css`)
- `*.js`: application modules, loaded in order by `index.html` (`config.js` holds the public Supabase URL and key)
- `*.png`, `*.glb`, `config.json`, `concatenated_audio.wav`, `default-music.mp3`, `friendlyscribbles.ttf`: images, 3D models, keyboard sounds, default background music and the tour font
- The Supabase SQL migrations and the LiveKit edge function are kept separately (not needed to host the site)

## Features

- Home dashboard with widgets you can add, hide, move and resize
- Focus timer, tasks (list, table, kanban), schedule, diary
- Projects: kanban board, milestones, date-based timeline, task dependencies ("Depends on"), activity log
- Archive notes: Markdown with preview, nested folders (`Folder/Subfolder`), tags, pinning, links to projects and tasks, search
- Statistics and Insights: focus time, active days, task completions, best day and project progress for 7/30/90 days, all calculated from your own data
- Command palette (Ctrl/Cmd + K) for navigation and common actions
- Notifications: deadline, overdue and upcoming-event reminders, per-category preferences, dismiss and read state
- Backup centre: full JSON export, validated import with preview, merge or replace, and an automatic safety copy before replacing
- Appearance customisation (themes, colours, fonts, wallpapers, card style). Settings cards themselves have a fixed layout and cannot be moved or resized
- Accounts, friends and private direct messages (shared workspaces and voice/video rooms were removed)
- Interactive first-run tour with hand-drawn arrows (replay it from the command palette)
- Background music: a bundled default track plays softly, and you can change it or turn it off in Personalisation. It pauses by itself when other audio starts in Mellow or when you leave the tab or window (browsers cannot detect audio from other tabs or apps)

## Cloud sync

Signed-in users sync automatically (debounced after edits, on reconnect, on tab focus and every 90 seconds). Sync is a three-way merge against the last synced state:

- Deletions on one device remove the item on the others and never come back
- Edits to different items on two devices are both kept; edits to the same item resolve to the newest
- Items removed by a sync are kept for 30 days in a local trash (`focusdock_sync_trash`) rather than silently discarded
- Failed syncs retry with backoff; local data is always saved first and nothing is lost while offline
- Writes use optimistic concurrency on `user_sync_data.updated_at`, so two devices cannot overwrite each other

No new database migration is required. It uses the existing `user_sync_data` table and its row level security policy.

## Run locally

Serve this folder with any static server, for example `python3 -m http.server`. For sign-in to work locally, add the exact local URL in Supabase Authentication, URL Configuration.

## Deploy (GitHub and Vercel)

1. Upload every file in this folder to the root of a GitHub repository.
2. In Vercel choose Add New Project, import the repo, Framework Preset "Other", no build command, no output directory.
3. In Supabase, under Authentication, URL Configuration, set the Site URL and Redirect URLs to your Vercel domain.

See `SETUP_GUIDE.md` and `EMAIL_SETUP.md` for Supabase, email and LiveKit setup.

## Security

The browser only ever uses the public publishable key. Never put a service-role key in any file here. All tables use Row Level Security; review the SQL migrations before pointing the app at a different Supabase project.

## Profiles, saving and security

- Each Mellow profile has its own tasks, schedule, projects, notes, focus history and categories. Look and account settings are shared. The first profile keeps the data you already had; switching profiles reloads the app. Cloud sync keeps each profile's data separate.
- Automatic local snapshots (5 per profile, every 10 minutes while data changes) can be restored from Backup Centre. Imports and restores keep a safety copy first.
- `vercel.json` sets a Content-Security-Policy, HSTS and other security headers. If you add a new external service, add its host to the policy.
- Sign-in has a human check and a client-side lockout after repeated failures. Supabase also rate-limits on the server.

### Cloudflare Turnstile (real captcha)

1. Cloudflare dashboard, Turnstile, Add widget. Add your site's domain, widget mode Managed. Copy the Site Key and Secret Key.
2. Put the Site Key in `config.js` as `TURNSTILE_SITE_KEY`. It is public.
3. Supabase, Authentication, Attack Protection, enable CAPTCHA, choose Cloudflare Turnstile and paste the Secret Key there (never in this repo).
4. Redeploy. The tick box becomes the Cloudflare widget and Supabase verifies every sign-in, sign-up and reset on the server.

## hCaptcha (active)
The site key is in `config.js` (`HCAPTCHA_SITE_KEY`, public). The sign-up, sign-in and password-reset forms show the hCaptcha checkbox and send its token to Supabase as `captchaToken`.
The **secret key must never be in this repo.** Put it only in Supabase: Authentication → Attack Protection → Enable CAPTCHA protection → Provider hCaptcha → paste the secret → Save.
In the hCaptcha dashboard, add your Vercel domain (e.g. `your-project.vercel.app`, no `https://`) to the site's hostnames.
