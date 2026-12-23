/**
 * The email that carries a sign-in link, in the name of the site it was asked
 * from.
 *
 * Someone who asked for a link on United Planet used to get "Your ReGen Civics
 * login link", from a name they may never have seen (2026-12-23). They now get
 * United Planet's, and it says who hosts it, because the sender and the link
 * are ReGen Civics' and a careful reader will check both.
 *
 * `returnTo` must already have passed normalizeReturnTo. It only picks which of
 * two fixed emails to send: nothing from the request is written into either.
 */
import { emailColorSchemeHead, EMAIL_BODY_TEXT, EMAIL_MUTED_TEXT } from "@shared/emailChrome";
import { isUpBasePath } from "@shared/upRoutes";

export type SignInEmail = { subject: string; html: string; skipBrandedWrap?: boolean };

/** Whether a (normalised) return path belongs to United Planet's app. */
export function isUpReturnPath(returnTo: string | null): boolean {
  return returnTo !== null && isUpBasePath(returnTo.split(/[?#]/)[0] ?? "");
}

export function signInEmail(verifyUrl: string, returnTo: string | null): SignInEmail {
  return isUpReturnPath(returnTo) ? unitedPlanetEmail(verifyUrl) : regenCivicsEmail(verifyUrl);
}

function regenCivicsEmail(verifyUrl: string): SignInEmail {
  return {
    subject: "Your ReGen Civics login link",
    html: `
          <h2 style="color:#1a472a;margin-top:0;">Log in to ReGen Civics</h2>
          <p style="color:#333;line-height:1.6;">Click the button below to log in. This link expires in 15 minutes.</p>
          <div style="text-align:center;margin:30px 0;">
            <a href="${verifyUrl}" style="display:inline-block;background:#7dd87d;color:#1a472a;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:bold;font-size:16px;">Log In to ReGen Civics</a>
          </div>
          <p style="color:#888;font-size:13px;">If you didn't request this, you can safely ignore this email.</p>
        `,
  };
}

// United Planet's indigo and teal (client/src/pages/up/up.css). White on the
// indigo is 18:1, the ink on the teal 9:1.
const UP_BANNER = "#170a3d";
const UP_BUTTON = "#66c4ab";
const UP_INK = "#0b0420";

function unitedPlanetEmail(verifyUrl: string): SignInEmail {
  return {
    subject: "Your United Planet sign-in link",
    // Its own frame: the shared one carries ReGen Civics' banner and links.
    skipBrandedWrap: true,
    html: `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${emailColorSchemeHead()}
<style>@media (prefers-color-scheme: dark) { .up-mail-banner { background-color: ${UP_BANNER} !important; } .up-mail-title { color: #ffffff !important; } .up-mail-button { background-color: ${UP_BUTTON} !important; color: ${UP_INK} !important; } }</style>
<title>Your United Planet sign-in link</title>
</head>
<body class="rc-page" style="margin:0;padding:0;background-color:#f5f5f5;font-family:Arial,sans-serif;">
<div class="rc-card" style="max-width:600px;margin:20px auto;background:#ffffff;border-radius:8px;">
  <div class="up-mail-banner" style="background-color:${UP_BANNER};border-radius:8px 8px 0 0;padding:26px 25px;">
    <p class="up-mail-title" style="margin:0;color:#ffffff;font-size:20px;font-weight:bold;">United Planet</p>
  </div>
  <div class="rc-text" style="padding:30px 25px;color:${EMAIL_BODY_TEXT};font-size:16px;line-height:1.6;">
    <h1 class="rc-heading" style="margin:0 0 12px;font-size:22px;color:${EMAIL_BODY_TEXT};">Sign in to United Planet</h1>
    <p class="rc-text" style="margin:0;color:${EMAIL_BODY_TEXT};">Here's the link you asked for. It works once, for the next 15 minutes.</p>
    <p style="text-align:center;margin:28px 0;">
      <a class="up-mail-button" href="${verifyUrl}" style="display:inline-block;background-color:${UP_BUTTON};color:${UP_INK};padding:14px 32px;border-radius:999px;text-decoration:none;font-weight:bold;font-size:16px;">Sign in</a>
    </p>
    <p class="rc-text" style="margin:0 0 12px;color:${EMAIL_BODY_TEXT};font-size:14px;">ReGen Civics hosts United Planet's site, so this email and its link come from regencivics.earth.</p>
    <p class="rc-muted" style="margin:0;color:${EMAIL_MUTED_TEXT};font-size:14px;">Didn't ask for this? You can ignore this email, and nobody will be signed in.</p>
  </div>
</div>
</body>
</html>`,
  };
}
