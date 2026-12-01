# Phone reading and review

At widths up to 650px Aw shows Read, PDF, Source and Notebook tabs. These choose
one surface without replacing the desktop's saved layout. Tap rendered prose to
select a passage, then Comment. A uniquely matching literal text selection can
anchor a shorter quote; formatted math that cannot map exactly uses its whole
source passage. PDF navigation can locate the source for commenting. Saved
comments and replies use the ordinary guarded Aw records. They do not execute
agents or resolve themselves. Comment sheets can be minimized while following a
Jump to text, and explicit Save remains required. Network status is advisory:
online does not establish that the server saved anything.

## Cloudflare phone access

The personal Worker in `deploy/cloudflare-phone/` connects to a chosen Aw host.
This is separate from the frozen collaborator reader. It does not require
Cloudflare Access/Zero Trust, a phone VPN app, or billing enrollment. Use only
existing free-tier services within their current limits; never upgrade or promise
unlimited usage. A fresh installation needs the owner's explicit account/setup
permission, installed Wrangler tooling, and an authorized free Worker/D1 binding.
This module is not activated by core setup or export.

The private `/open/TOKEN` link plus a long personal passcode opens the editor.
Authentication uses a salted PBKDF2 hash, scoped persistent guessing limits and
signed seven-day Secure/HttpOnly/SameSite cookies. Never reuse the short
collaborator code for a live editor. Rotating the token/hash/session secret
invalidates sessions. Keep secrets outside a manuscript or public repository;
send them to Wrangler through hidden stdin, not command arguments or logs.
The existing reader schema provides `aw_reader_attempts`; the personal Worker
uses separately scoped keys and creates `aw_phone_connections` on registration.

Required secrets: `AW_SHARE_TOKEN`, `AW_SESSION_SECRET`, `AW_CODE_SALT`,
`AW_CODE_HASH`, `AW_GATEWAY_KEY`. Token/session/gateway keys are 32 random bytes
encoded as unpadded base64url. Salt is 16 random bytes; the hash is PBKDF2-SHA256,
100,000 iterations, 32 bytes. Generate a random personal passcode of at least
16 characters. Configuration names the exact HTTPS `AW_PUBLIC_ORIGIN` and an
explicit `AW_DEFAULT_WORKSPACE`; no real project is enrolled merely by installing
or testing the feature. Never infer permission to enable every project.

The desktop uses `scripts/awPhoneGateway.mjs` in `cloudflare` mode, with the exact
public origin, gateway key and loopback app/gateway ports. A Cloudflare Tunnel
connects to this gateway, never directly to Aw. The gateway requires the secret
header before any content is available, validates browser Origin, removes private
proxy headers, then translates Host/Origin for the ordinary local app. Existing
source revisions, comment saves and notebook locks remain authoritative.

An explicitly configured `projects` list contains IDs, display names and local
app ports. The host starts local Aw handlers for those exact existing homes.
`/phone/projects` exposes names only after authentication. The browser's selected
`phoneWorkspace` binds API requests in that tab; PDF/image query project IDs
route non-fetch loads. Unknown project IDs fail closed. Keep different tabs
independent; never use a single global active-workspace cookie to route writes.
There is no extra source copy or research-data synchronization on the phone.

For the trial, a quick tunnel's changing hostname is registered with
`POST /_aw/connect`, authenticated by the separate gateway key. The Worker accepts
only a bounded HTTPS trycloudflare address and stores it in D1. The connector can
re-register after restarting, keeping the bookmarked Worker address unchanged.
Quick Tunnels are an initial trial mechanism without production availability
assurances. Use bounded reconnect/backoff, stop orphaned children, and keep the
host/connector under an owned service before promising unattended recovery.
Never put a broad Cloudflare deployment token on the research host just to update
its tunnel address.

## Interface and checks

Read/PDF/Source/Notebook tabs choose one main surface. Source can retain an
adjustable preview context strip. PDF has visible zoom and Compile controls;
compilation runs on the desktop. Comments use a minimizable sheet. Jump to text
keeps its comment available, and replies remain within their original thread.
VisualViewport resize events adjust keyboard space without manuscript updates or
polling. Short landscape windows retain phone navigation. Phone file-manager
commands are suppressed where they would open a window on the desktop.

Test on a synthetic workspace and separate origin or explicitly isolated private
route. Verify a saved comment/reply, source edit, notebook capture, PDF compile,
source/PDF jump and reload. Check portrait, reduced editing space and landscape.
Desktop viewport trials do not certify real iPhone keyboard, pinch, selection or
Safari behavior. Do not expose real manuscripts simply to finish a UI test.

Open the final private link in Safari, then Share / Add to Home Screen. The
phone uses the desktop's guarded records directly; no third device sync branch
is needed. The desktop and internet must be available. This version does not
provide offline review packs or guarantee an unsaved field survives iOS killing
a tab. Save while connected; a Home Screen icon is not offline storage.

## Optional Tailscale adapter

The gateway also supports a separately authorized Tailscale Serve configuration:
exact HTTPS ts.net origin, named `users`, `appPort`, and `gatewayPort`. It trusts
identity headers only from the loopback Serve process, which strips spoofed
headers. Do not route a public proxy or Funnel into that mode. No Tailscale
installation or account connection is required for Cloudflare mode.
