# QikNet automation on Cloudflare Workers

This Worker runs the station monitor and the voucher sync on Cloudflare's free plan, so it doesn't depend on GitHub Actions. You don't need a card to use it.

| Job | Schedule | What it does |
|---|---|---|
| Station monitor | Every 30 minutes (:07 and :37) | Reads device status from the Ruijie API using as few requests as it can, keeps incident state in Workers KV, and sends one DOWN and one BACK UP SMS per outage (see Station alerts below). |
| Voucher sync | 05:30 and 17:30 Africa/Harare, with follow-ups at :38, :46 and :54 | Refills any voucher group below 200 with fresh Ruijie codes and uploads them to QikNet. |

Each Worker run on the free plan can make at most 50 outbound requests. The sync handles one voucher group at a time: it creates the codes and uploads them before moving to the next group. When the request limit gets close, the run stops and leaves the remaining groups for the follow-up runs. A normal refill finishes in the first run. Refilling every group in every branch (28 in all) takes four runs.

Both jobs start in **safe mode**. The monitor sends no SMS, and the sync is a dry run that only reads.

## One-time setup (about 15 minutes)

You need Node.js 20 or later on any computer. These steps use PowerShell, but any terminal works.

1. Create a free account at <https://dash.cloudflare.com/sign-up>.
2. In this repository, open the `worker` folder and sign in:

   ```powershell
   cd worker
   npm install
   npx wrangler login
   ```

3. Create the KV storage, then copy the `id` it prints into `wrangler.toml` in place of `REPLACE_WITH_KV_NAMESPACE_ID`:

   ```powershell
   npx wrangler kv namespace create STATE
   ```

4. Deploy:

   ```powershell
   npx wrangler deploy
   ```

   Make a note of the `https://qiknet-automation.<your-subdomain>.workers.dev` address it prints.

5. Add the secrets. Each command asks for the value, so it never appears in your shell history or in the repository. Use the same values as your GitHub Actions secrets:

   ```powershell
   npx wrangler secret put RUIJIE_API_APP_ID
   npx wrangler secret put RUIJIE_API_SECRET
   npx wrangler secret put QIKNET_EMAIL
   npx wrangler secret put QIKNET_PASSWORD
   npx wrangler secret put SMSPOP_TOKEN
   npx wrangler secret put STOCK_REPORT_RECIPIENT
   npx wrangler secret put DEFAULT_OUTAGE_RECIPIENTS
   npx wrangler secret put SPECIAL_OUTAGE_RECIPIENT
   npx wrangler secret put MANUAL_RUN_TOKEN
   ```

   `MANUAL_RUN_TOKEN` is a password you make up to protect the manual-run address. Use a long random string, for example from `[guid]::NewGuid()` in PowerShell.

## Test it

Replace the address and token with your own:

```powershell
$worker = "https://qiknet-automation.<your-subdomain>.workers.dev"
$auth = @{ Authorization = "Bearer <your MANUAL_RUN_TOKEN>" }

# Station monitor, read only (no SMS)
Invoke-RestMethod -Method Post -Uri "$worker/run/monitor?send_sms=false" -Headers $auth | ConvertTo-Json -Depth 6

# Voucher sync dry run (reads QikNet and Ruijie, creates and uploads nothing)
Invoke-RestMethod -Method Post -Uri "$worker/run/sync?dry_run=true" -Headers $auth | ConvertTo-Json -Depth 6

# Latest scheduled reports
Invoke-RestMethod -Uri "$worker/status" -Headers $auth | ConvertTo-Json -Depth 6
```

A good monitor result lists all seven stations and has an empty `errors` list. A good dry run has `"status": "dry-run-complete"` or `"healthy"`.

## Go live

When both tests look right, open `wrangler.toml`, change these two values to `"true"`, and deploy again:

```toml
MONITOR_SEND_SMS = "true"
SYNC_LIVE = "true"
```

```powershell
npx wrangler deploy
```

Alert history starts empty on the Worker. If a station is already down when you go live, it gets one fresh alert, and the usual 1, 2 and 4 hour spacing applies after that.

## Day to day

- **Logs:** run `npx wrangler tail`, or open the Worker in the Cloudflare dashboard and go to **Observability**.
- **A live manual sync**, for example for one branch: `POST $worker/run/sync?dry_run=false&confirm_live_upload=true&branches=Unit%20M`.
- **Branches, voucher groups and stock policy** still come from `config/sync.config.json`. Run `npx wrangler deploy` after you change it.
- **Tests:** `npm test` runs the Worker against fake QikNet, Ruijie and SMSPop APIs.

The GitHub Actions workflows remain for manual runs only. Their schedules are off, so jobs never run in both places.

## Usage-hour vouchers

`src/usage.mjs` runs inside each blocker run. It also enforces each sold voucher's Ruijie data cap (13 GB on 2h, 16 GB on 6h and so on, Weekly included), which the APs don't enforce themselves: device data counters are added up per voucher, and a voucher over its cap is disabled and kicked the same way. Ruijie counts voucher time on the clock from first sign-in, so the Worker counts hours of use instead: each run adds the time since the last run to every voucher with a device signed in on the portal and connected right now. When a voucher reaches its hours (`USAGE_HOURS`: 2h = 2, 6h = 6, Full Day = 24) plus 1 hour of grace, it is disabled in the console (staff can re-enable it) and its devices are kicked off the portal. Weekly, staff, vendor and AgentUnlimited packages aren't metered. A package is only metered once its Ruijie clock limit is longer than its hours; the 2h, 6h and Full Day packages are set to 3 days as a safety net. `USAGE_METER_LIVE = "false"` makes it report only.

## Outage payback

`src/outage.mjs` runs in each blocker run. When a site's AP shows offline in Ruijie Cloud for two runs in a row (5-10 minutes), every 2h, 6h or Full Day clock voucher used at that site in the hour before is moved to the matching `QikNetUsage` package (3-day clock limit, metered by hours of use); its meter starts at the clock minutes used before the outage, so the downtime isn't charged. Weekly vouchers move to `QikNetUsageWeek` (14-day clock limit): each outage's length is added back, and the meter ends the voucher after 7 days of clock time minus outages (plus the hour of grace). Outages (start, end, minutes, vouchers paid back) are kept in KV `blocker-state.usage.outageLog`, and the midnight SMS counts paybacks. `USAGE_PAYBACK_LIVE = "false"` makes it report only.

## Non-payer blocker

`src/blocker.mjs` runs every 5 minutes (`*/5 * * * *`), reusing its console session between runs. It signs in to the Ruijie web console (`src/console.mjs`, needs the `RUIJIE_WEB_USER` and `RUIJIE_WEB_PASSWORD` secrets) and, for each site:

- counts a device on a portal SSID as **paid** only if its MAC signed in within the last 7 days with a voucher that is still active (status 2 and not past its expiry), or its voucher expired less than 12 hours ago (grace period);
- blocks an unpaid device that never had a voucher once it has used 10 MB or is moving more than 50 kbps;
- blocks a device whose voucher expired only while it is moving more than 50 kbps (so it can still reach the portal to buy again);
- on password SSIDs without the portal (QikCam, VIP2), keeps the two oldest devices and blocks extras;
- skips a site if any lookup fails or more than 12 devices would be blocked at once.

The 22:00 UTC run (00:00 Africa/Harare) sends one day-end SMS report (`BLOCKER_REPORT_SMS`, to `BLOCKER_REPORT_RECIPIENT` or else `STOCK_REPORT_RECIPIENT`), and every run lifts blocks whose time is up: 30 minutes for a first offence that day, then 1, 2, 4, 6 and 12 hours. At midnight every block the job made is lifted and the counts start again. Each run reads the real console blocklist and re-blocks anyone who has been removed from it. MACs blocked by hand are never touched. `BLOCKER_ALLOW_MACS` (comma-separated) is never blocked. `BLOCKER_LIVE = "false"` makes it report only. Manual run: `POST /run/blocker?live=false`.

## Station alerts

To keep SMS down, the monitor follows these rules (set in `[vars]` in `wrangler.toml`):

- A station must fail `MONITOR_CONFIRM_CHECKS` checks in a row (default 2, so 30 to 60 minutes) before anyone gets an SMS. Blips that clear before then send nothing.
- Each outage gets one DOWN SMS and, after the same number of good checks, one BACK UP SMS with how long it was down. It doesn't send repeat reminders, and a station flipping between down and degraded counts as the same outage.
- From 22:00 to 07:00 Harare (`MONITOR_QUIET_HOURS = "22-7"`) nothing is sent. At 07:00 (`MONITOR_SUMMARY_HOUR = "7"`) each person gets one SMS listing the stations still down and the ones that came back overnight. The summary repeats every morning while a station stays down.

Set `MONITOR_QUIET_HOURS = ""` to alert at night, or `MONITOR_SUMMARY_HOUR = ""` to drop the morning summary.

To spare the Ruijie open-API quota (which the whole account shares), a normal check makes about one request per device type per station (about 8 in all). It reuses the access token for 50 minutes and reads the project list and each station's device types once a day. If Ruijie answers "too many requests" (code 44), the next check is skipped.
