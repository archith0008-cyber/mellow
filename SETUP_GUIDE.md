# Mellow setup and deployment

This project is a static vanilla HTML/CSS/JavaScript app. The existing Mellow Supabase project is already connected in `config.js`, and the database hardening migrations in this folder have been applied to that project.

## 1. Supabase project already connected

The app is configured for the existing Mellow project in the Mumbai region. Do not create another project or replace its URL/key unless you intentionally migrate the app to a different backend.

The browser uses only the project's public publishable key. Never put a Supabase `service_role` or secret key in `config.js`, HTML, Netlify public environment variables, or any other client-side file.

## 2. Required email-verification dashboard settings

The app now sends an explicit confirmation redirect to the site origin it is currently running on. For production, that is:

`https://mellowmode.netlify.app/`

In the Supabase Dashboard for the Mellow project:

1. Open **Authentication → URL Configuration**.
2. Set **Site URL** to `https://mellowmode.netlify.app`.
3. Under **Redirect URLs**, add `https://mellowmode.netlify.app/`.
4. Also add `https://mellowmode.netlify.app/**` so future in-app callback paths on the production domain are allowed.
5. Save the changes.

For local development only, add the exact local origin and wildcard you actually use, for example `http://localhost:5500/**` if you run Live Server on port 5500. Do not set localhost as the production Site URL.

### Confirmation email template

Open **Authentication → Email Templates → Confirm signup**. If the template was customised, make sure the confirmation button links to Supabase's confirmation URL variable, not a hard-coded localhost URL or a manually constructed link:

```html
<h2>Confirm your Mellow account</h2>
<p>Thanks for signing up. Confirm your email address to finish creating your account.</p>
<p><a href="{{ .ConfirmationURL }}">Confirm email address</a></p>
```

`{{ .ConfirmationURL }}` contains the one-time confirmation URL and the redirect that the app passed to Supabase. Do not replace it with `{{ .SiteURL }}` by itself.

Open **Authentication → Email Templates → Reset password** as well. If customised, use the confirmation URL variable for the reset button:

```html
<h2>Reset your Mellow password</h2>
<p>Use the link below to choose a new password.</p>
<p><a href="{{ .ConfirmationURL }}">Reset password</a></p>
```

The app now handles the browser-side recovery session and displays a new-password form after the recovery link returns.

### Verify the full flow

1. Deploy the updated app to Netlify.
2. Open the production URL in a normal browser tab.
3. Sign up with a new test email address that has not already been registered.
4. Open the newest confirmation email and click its confirmation button.
5. Confirm that it opens `mellowmode.netlify.app`, not localhost, and that the account avatar switches from Guest to the signed-in profile.
6. Test password reset separately.

Do not reuse confirmation emails generated before the code/template changes; older emails can contain the old redirect.

## 3. Database migrations

The migration history for the connected project contains these versions, in order:

- `20261205035447_focusdock_complete_schema`
- `20261205042154_focusdock_auth_redirect_and_rls_hardening`
- `20261205042338_focusdock_rpc_and_profile_policy_hardening`
- `20261205045329_focusdock_workspace_chat_and_direct_invites`
- `20261205045659_focusdock_chat_realtime_policy_fixes`
- `20261205050326_focusdock_direct_friend_messages`
- `20261205050342_focusdock_direct_message_activity_sort`
- `20261205050649_focusdock_direct_message_reactions`

The collaboration migrations were applied and verified against the live project during this update. They:

- Create a profile automatically when an Auth user is created, including when email confirmation is still pending.
- Automatically give a workspace creator the Owner membership.
- Prevent users from self-adding to arbitrary workspaces or self-assigning elevated roles.
- Require a valid, unexpired invitation token to join a workspace.
- Restrict friend-request acceptance to the recipient.
- Tighten project, comment, activity, attachment and profile policies.
- Move privileged RPC implementation into the non-exposed `private` schema, with invoker wrappers for the browser API.
- Create a default `#general` channel for workspaces and support owner/admin-managed text channels.
- Store workspace messages, reactions and member reports with member-scoped access policies.
- Add member-only online presence, typing indicators and message-feed subscriptions.
- Support direct invitations to accepted friends and expiring shareable workspace invitation links.
- Add private one-to-one conversations and direct messages for accepted friends, including edits, deletion, typing, presence and emoji reactions.
- Make a direct invitation valid only for the intended account and suspend DM access when the friendship is no longer accepted.

If you deploy a separate Supabase project, apply the migrations in timestamp order. Do not rerun these migrations on the existing Mellow project; they are already recorded in its migration history.

## 4. Netlify deployment

This is a static site; there is no build command required.

1. Extract the project ZIP.
2. Deploy the files in this folder (the `supabase/` SQL and edge function are in the separate backend zip) to your host.
3. Wait for the deploy to finish.
4. Open the live site and hard-refresh with `Ctrl + Shift + R` (or clear the site's cached data if an older service worker remains active).

The service-worker cache is versioned to `focusdock-v13-public-onboarding` so the public welcome page, help guides, feedback form and existing app files replace older cached app shells.

### Feedback form

The app submits feedback through Netlify Forms and does not add a Supabase table or change the connected project. After the first deploy, open the Netlify site's **Forms** area and confirm `focusdock-feedback` is listed. If form detection is disabled for the site, enable form submissions and redeploy; then send one test message and verify it appears in the submissions list. The email field is optional.

## 5. Workspace chat and calling setup

### Workspace chat

Workspace chat is backed by the live Supabase project. It uses:

- `workspace_channels` for text channels (new workspaces receive `#general`).
- `workspace_messages` for channel history and live message updates.
- `workspace_message_reactions` for emoji reactions.
- `workspace_message_reports` for member reports (workspace moderators can read reports through the database).
- Supabase Realtime Presence and Broadcast for online members and typing indicators.
- Emoji reactions, message editing/deletion and message reporting.
- Direct messages between accepted friends, with private history, presence, typing indicators, editing/deletion and reactions.

Chat access is limited by workspace membership. Owners/admins can create and remove text channels; `#general` is protected from deletion. Members can send messages and manage their own messages; moderators can remove messages. Direct-message access is limited to the two participants while their friendship remains accepted.

### Workspace invitations

Owners/admins can use **Invite** in Workspace Chat or **Invite friends** in the Workspaces page. They can send an invitation directly to an accepted friend, which appears in that person's Workspaces → Invitations list, or copy a shareable token link. Shareable links expire after 48 hours and are limited to 10 uses by default. A pending link is preserved when a person signs in or completes email verification. Direct invitations are tied to the intended account and cannot be forwarded to a different account.

### Direct messages

Open **Messages** in the sidebar to chat privately with accepted friends. You can also use **Message** beside a friend on the Friends page. Messages are stored in the connected database and update through Realtime. Removing or blocking the friendship makes the private conversation inaccessible.

### Enable voice and video calls

The `livekit-token` Edge Function is already deployed to the connected Supabase project and requires a valid Supabase sign-in. It verifies workspace membership and creates a short-lived LiveKit room token. The app does not contain LiveKit secrets.

You must create or use a LiveKit project and copy its WebSocket server URL, API key and API secret. The server URL should start with `wss://`.

In the Supabase Dashboard for Mellow:

1. Open **Edge Functions → Secrets**.
2. Add the following three secrets exactly as named:
   - `LIVEKIT_URL` — the secure WebSocket URL from your LiveKit project (for example, `wss://your-project.livekit.cloud`).
   - `LIVEKIT_API_KEY` — the LiveKit API key.
   - `LIVEKIT_API_SECRET` — the LiveKit API secret.
3. Save the secrets.
4. Return to Mellow, open a workspace, and choose **Join voice** in Chat or **Join call** from Workspaces.

Supabase makes newly saved Edge Function secrets available to deployed functions without a redeploy. Keep the API secret in the Supabase secret store only. Never paste it into `config.js`, HTML, Netlify public variables, a Git repository, or a chat message.

The LiveKit browser SDK is loaded from a pinned CDN release. The browser asks for microphone/camera permission only when the user joins or enables the relevant device. Calls are not recorded by Mellow.

### Test a call with another member

1. Make sure two separate signed-in accounts are members of the same workspace.
2. Open Mellow in two browsers/devices using HTTPS.
3. Join the same workspace voice room from both accounts.
4. Allow microphone access when prompted. Turn on camera or screen sharing only when needed.
5. Confirm both participants appear and can hear one another. Use headphones to reduce echo.

If the function reports that calls are not configured, check the three Edge Function secret names and values. If the browser cannot access the microphone/camera, check the browser's site permissions and device selection. The call-token function is deployed with JWT verification and checks workspace membership, but voice/video cannot connect until these LiveKit secrets are set and two workspace members test the room from separate browsers/devices.

## 6. Remaining dashboard security recommendation

The Supabase security checks now report one remaining warning: **Leaked Password Protection Disabled**. Enable it in the Auth password-security settings when available for the project's plan. This is a dashboard-level Auth setting and is not configurable through the database migrations in this repository.

## 7. Important implementation notes

- Guest Mode remains available. Local tasks, schedules, settings, music and wallpapers continue to work without signing in.
- Avatar images are stored in the public `avatars` bucket. Upload, replacement and deletion are restricted to the authenticated user's folder.
- Profile pictures are used for the account avatar and browser favicon. Removing a picture restores the default favicon.
- The browser uses Supabase's JavaScript client implicit flow for this client-only static application, with `detectSessionInUrl` enabled so email-confirmation links can restore the session from the returned URL fragment.
- The current project board module still has local project data paths; do not assume every personal/local project is represented in the collaborative project tables.
- Workspace chat and direct messages are cloud-backed and use member-/friend-scoped Realtime subscriptions.

## Single-step sign up (no email confirmation)

1. Supabase Dashboard → Authentication → Sign In / Providers → Email → turn **Confirm email** off.
2. Apply `supabase/migrations/20261205120000_focusdock_auto_confirm_signups.sql` (SQL editor or `supabase db push`). It marks new users confirmed on insert and confirms anyone stuck waiting on an old link.

The client signs the user in straight after sign up either way.

## Email verification (required)
Sign up and logins from a new device send a verification email with a link; opening it signs you in. Devices already verified skip it.
Follow `EMAIL_SETUP.md` (migration, Supabase settings, redirect URLs, custom email templates, SMTP).

## Vercel Git Deployment
- Connect the repository root (`work_site/fd` or repo root if extracted) to Vercel as a static/Other project (`vercel.json` handles SPA rewrites and `sw.js` headers).
- Add your `https://<project>.vercel.app` and `https://<project>.vercel.app/**` URLs to Supabase Auth Site URL & Redirect URLs.
