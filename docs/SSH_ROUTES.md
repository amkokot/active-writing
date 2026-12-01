# Automatic SSH gateway recovery

This optional laptop feature runs inside the existing shared reading worker. It
adds no daemon, model, downloads or project scans. It repairs the saved SSH alias
used by both Aw and a remote coding client. It cannot force a client to reconnect.

When healthy, one small desktop identity check runs every five minutes. After a
failure, checks run about once a minute. Three failures spanning two minutes on
an unchanged, eligible campus/VPN connection permit trying another approved
gateway. Two successful desktop probes are required before changing ProxyJump.
A recovered current route is rechecked and kept before any change. A long sleep
resets the failure window. There is a ten-minute switch cooldown and a limit of two switches per hour.
A healthy route is kept; there is no automatic return to a preferred gateway.
No alternate working: keep the current route and try again after five minutes.

It never restarts Codex, cancels sessions, stores/enters a password, accepts an unknown
host key, transfers project data or bypasses the campus/VPN rule. SSH probes are
bounded, key-only and contained with their proxy children. A Wi-Fi/VPN interface
change resets the failure window. This observes connectivity at check times; it
cannot prove that no brief Wi-Fi interruption occurred between observations.

## Setup

Have an agent first verify each gateway and the exact desktop identity, with
strict host-key checking, using the existing authorized SSH hosts. This is not a
route discovery tool. Do not copy another person's host names or private config.

Save `.paperfocus/device-sync/auto/ssh-routes.json` in the controlling Aw home:

```json
{
  "version": 1,
  "enabled": true,
  "allowSignInPrompt": false,
  "target": "my-desktop",
  "hostname": "desktop.example.edu",
  "user": "my-user",
  "routes": [
    {"jump": "gateway-one", "hostname": "gateway1.example.edu", "user": "my-user"},
    {"jump": "gateway-two", "hostname": "gateway2.example.edu", "user": "my-user"}
  ]
}
```

The target needs one exact `Host my-desktop` stanza with one `ProxyJump`. Host,
user, port and strict checking are rechecked against effective SSH settings.
Complex `Match`/`Include` configurations are left for manual handling. Explicitly
configured `fallbackHosts` in each paired home's network policy can let its TCP
entry-point check use these same trusted gateways; campus/VPN eligibility still
applies. Do not replace eligibility with general Internet connectivity.

The shared reading worker adopts settings without a restart once it has this
version of `awSyncPool.ts`. An older worker needs a guarded refresh between saved
passes; do not kill an active sync write or create a second worker.

```text
node scripts/awSshRoutes.mjs status --workspace AW_HOME
node scripts/awSshRoutes.mjs check --workspace AW_HOME
```

Status and failure counters persist in `ssh-routes.json.status.json`, including
cooldown across worker/laptop restarts. Set `enabled` to false to stop checks.
Unconfigured installs do nothing. No secrets go in this file or the public repo.

Only ProxyJump changes. Exact-byte fences preserve concurrent SSH config edits;
a pre-edit config copy goes into `~/.ssh/aw-route-backups/` (last eight retained).
A crash during a config edit may leave `config.aw-route-lock`; inspect the saved
config and backup before removing that route-only claim. Never clear research
locks to repair a route. Existing sessions continue on their original route;
new connections use the new one. Some clients still need their Reconnect button.

## Private sign-in

With the human's permission, `allowSignInPrompt: true` can open a private Windows
sign-in terminal when the current route explicitly reports authentication failure
and all approved alternatives fail after the sustained-failure window. It opens
at most once per 24 hours, with the timestamp saved before launch. Connection
timeouts, a failed Wi-Fi/VPN gate, and generic gateway closures do not open it.
The worker never handles credentials. Cancelling leaves research running; enter
the university password only in the terminal. An unknown host key is still refused.
