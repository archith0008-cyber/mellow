# Mellow email verification and email design (Supabase)

## 1. One-time setup
1. Run `supabase/migrations/20261208120000_focusdock_require_email_verification.sql` in the Supabase SQL editor. It removes the trigger that auto-confirmed every new account.
2. Authentication -> Sign In / Providers -> Email: turn **Confirm email** ON. Leave "Email" provider enabled.
3. Authentication -> URL Configuration:
   - **Site URL**: `https://mellowmode.netlify.app` (your live site).
   - **Redirect URLs**: add `https://mellowmode.netlify.app/**` and, for local testing, `http://localhost:*/**`. If the link in the email lands on the wrong page or shows an error, this list is the cause.

## 2. How it behaves
- Sign up: account is created, an email is sent, the app shows "Check your email". Clicking the link signs the user in (on any device). If the link is opened in another tab of the same browser, the first tab continues by itself.
- Log in on a new device: password is checked, then a sign-in link is emailed. Clicking it signs in and marks that device as verified.
- Log in on a device that was verified before: no email.
- "Resend verification email" appears on the Check your email screen (30 second wait between sends).
- Login attempt on an account that never confirmed its email: a fresh confirmation email is sent automatically.

## 3. Customise the emails
Dashboard -> Authentication -> Email Templates. Edit these two (both are used):
- **Confirm signup** - sent after sign up and when you press Resend after sign up.
- **Magic Link** - sent for new-device logins.

Useful variables: `{{ .ConfirmationURL }}` (the button link, required), `{{ .Email }}`, `{{ .SiteURL }}`. Each template has a Subject and an HTML body.

Subjects:
- Confirm signup: `Confirm your Mellow account`
- Magic Link: `Your Mellow sign-in link`

Paste this as the body (change the text per template where marked). The logo is loaded from your live site, so it works once deployed:

```html
<!doctype html>
<html>
<body style="margin:0;padding:0;background:#07080c;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#07080c;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:480px;background:#10121a;border:1px solid #23263a;border-radius:20px;">
        <tr><td align="center" style="padding:36px 32px 8px;">
          <img src="https://mellowmode.netlify.app/logo-white.png" width="44" height="44" alt="Mellow" style="display:block;border:0;">
        </td></tr>
        <tr><td align="center" style="padding:16px 32px 0;font-family:Inter,Arial,sans-serif;font-size:26px;font-weight:700;color:#f4f1ea;letter-spacing:-0.5px;">
          <!-- Magic Link: "Sign in to Mellow" -->
          Confirm your email
        </td></tr>
        <tr><td align="center" style="padding:12px 40px 0;font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.55;color:#a3a6b5;">
          <!-- Magic Link: "Press the button to sign in on this device." -->
          Press the button to verify {{ .Email }} and open your workspace.
        </td></tr>
        <tr><td align="center" style="padding:28px 32px 8px;">
          <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#00ddff;color:#07080c;font-family:Inter,Arial,sans-serif;font-size:16px;font-weight:700;text-decoration:none;padding:14px 30px;border-radius:999px;">
            <!-- Magic Link: "Sign in" -->
            Verify email
          </a>
        </td></tr>
        <tr><td align="center" style="padding:20px 40px 36px;font-family:Inter,Arial,sans-serif;font-size:12px;line-height:1.5;color:#6c6f80;">
          If you did not request this, you can ignore this email.<br>
          Button not working? Copy this link into your browser:<br>
          <a href="{{ .ConfirmationURL }}" style="color:#6c6f80;word-break:break-all;">{{ .ConfirmationURL }}</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
```

Tips:
- Keep styles inline and layouts in tables; many mail apps ignore `<style>` blocks, flexbox and web fonts (Arial is the fallback).
- Send yourself a test: sign up with a second address and check Gmail, Outlook and your phone.
- Link expiry: Authentication -> Sign In / Providers -> Email -> "Email OTP Expiration" (default 1 hour).

## 4. Sender name, address and delivery (important)
Supabase's built-in mail sender is for testing only: it is limited to a few emails per hour and sends from a Supabase address, so verification emails may be delayed or land in spam.
For real use, set up your own SMTP: Authentication -> Emails -> SMTP Settings -> enable custom SMTP. Free options: Resend, Brevo, or Gmail SMTP with an app password. There you also set the **sender name** (for example `Mellow`) and **sender email**. Use a domain you own and add the SPF/DKIM records your provider shows.
