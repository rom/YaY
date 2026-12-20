# Installing and running YaY – Yet another Yatzi

YaY is one static Linux binary, `yay`. It contains the
whole browser client (HTML, CSS, JavaScript, three.js, translations and
images) and serves it together with a small JSON API for high scores. Players
only need a modern browser: phone, tablet, desktop or a 4K TV.

- [Building](#building)
- [Running](#running)
- [Configuration](#configuration): file, environment, flags, [all options](#all-options)
- [Changing the port](#changing-the-port)
- [Installing as a systemd service](#installing-as-a-systemd-service)
- [HTTPS](#https): [self-signed](#self-signed-certificate), [Let's Encrypt](#lets-encrypt)
- [Behind a reverse proxy](#behind-a-reverse-proxy)
- [SELinux and AppArmor](#selinux-and-apparmor)
- [Arcade launcher integration](#arcade-launcher-integration)
- [HTTP API](#http-api)
- [Troubleshooting](#troubleshooting)

See [SECURITY.md](SECURITY.md) for the threat model and the hardening layers.

## Building

Requirements: Go 1.24 or newer, `make`, `git`. For the certificate scripts:
`openssl`; for Let's Encrypt: `certbot` or `lego`.

```sh
git clone https://github.com/rom/YaY
cd YaY
make build          # -> bin/yay (static, CGO_ENABLED=0, -trimpath, stripped)
make test           # go test -race ./..., the sandbox tests without cgo, and the
                    # JavaScript rules engine tests (node --test) when node is installed
make lint           # go vet (linux/amd64, linux/arm64, darwin), gofmt, shellcheck
bin/yay -version
```

The binary must be built with `CGO_ENABLED=0` (the Makefile does this): the
sandbox applies security attributes to every OS thread with
`syscall.AllThreadsSyscall`, which Go only supports in cgo-free programs. A
cgo build still runs, but refuses the sandbox with a clear message (disable
it with `-sandbox=false` for such builds).

Cross compiling works as usual, e.g. for a Raspberry Pi 4:
`GOARCH=arm64 make build`. The seccomp filter supports amd64 and arm64; on
other architectures it is skipped with a warning.

## Running

```sh
bin/yay                         # http://127.0.0.1:8080, scores in ./data
bin/yay -listen 0.0.0.0         # reachable from the local network
bin/yay -port 9000 -lang sv -ruleset maxi -difficulty hard -view 2d
bin/yay -demo                   # the client starts straight into demo mode
make run                        # development: client from ./web, debug log
```

Useful command flags (command line only):

| Flag | Effect |
|------|--------|
| `-version` | print the version and exit |
| `-print-config` | print the effective configuration as JSON and exit; the output is a valid config file |
| `-check-config` | validate the configuration (including that TLS files and directories exist) and exit with 0, or print every problem and exit with 2 |
| `-config FILE` | read a JSON configuration file (also `YAY_CONFIG`). Without it, `./yay.json` and then `/etc/yay/yay.json` are used if they exist |
| `-h` | list all options |

Signals: `SIGTERM`/`SIGINT` shut down gracefully (open requests get up to
`shutdown-timeout`, 10 seconds by default), `SIGHUP` reloads the TLS certificate and key without dropping
connections (a broken new certificate is logged and the old one kept).

## Configuration

Every option has one name used in all three places (the config file is
`-config FILE`, `YAY_CONFIG`, else `./yay.json`, else `/etc/yay/yay.json`):

| Place | Form | Example |
|-------|------|---------|
| JSON file (`-config`) | key | `"data-dir": "/var/lib/yay"` |
| Environment | `YAY_` + upper case, `-` → `_` | `YAY_DATA_DIR=/var/lib/yay` |
| Command line | flag | `-data-dir /var/lib/yay` |

Precedence, lowest first: **built-in defaults < config file < environment <
command line**. Configuration is validated strictly: unknown keys in the file,
unknown `YAY_*` variables, values of the wrong type and out-of-range
values are all errors, reported together, and the server does not start.

[configs/yay.json](../configs/yay.json) lists every key with its
default value; copy it and delete what you do not change. Booleans in the
environment are `true`/`false`/`1`/`0`; lists (`trusted-proxies`) are comma
separated on the command line and in the environment, and a JSON array (or a
comma separated string) in the file; durations are Go durations (`15s`,
`2m`, `8760h`) or a number of seconds; `score-caps` is `ruleset=max,…` on the
command line and in the environment and an object in the file (named
rulesets are changed, the others keep their defaults).

```sh
bin/yay -config configs/yay.json -print-config   # what will be used
YAY_PORT=9000 bin/yay -config my.json -log-level debug
```

### All options

**Network**

| Option | Default | Description |
|--------|---------|-------------|
| `listen` | `127.0.0.1` | address to listen on: an IP, a host name, or empty for all interfaces |
| `port` | `8080` | TCP port (1–65535) of the game. With TLS and no `tls-port` this port speaks HTTPS; with `tls-port` it is the plain HTTP port |
| `tls-cert` | | PEM certificate chain; together with `tls-key` enables HTTPS (TLS 1.2+, HTTP/2) |
| `tls-key` | | PEM private key |
| `tls-port` | `0` | with TLS: serve HTTPS on this port and plain HTTP on `port` (e.g. `port` 80, `tls-port` 443); must differ from `port`. 0 = HTTPS on `port` only |
| `https-redirect` | `true` | with `tls-port`: plain HTTP answers with a 301 redirect to HTTPS (plus `/healthz` and ACME challenges). `false` serves the game on both ports |
| `acme-webroot` | | directory whose `.well-known/acme-challenge/` files are served on plain HTTP (Let's Encrypt webroot mode). With TLS it needs `tls-port`, because challenges arrive over plain HTTP |
| `hsts` | `8760h` | `Strict-Transport-Security` max-age, sent over HTTPS and behind a trusted proxy that reports `X-Forwarded-Proto: https`; `0` = off |
| `trusted-proxies` | none | IPs/CIDRs of reverse proxies whose `X-Forwarded-For` / `X-Forwarded-Proto` are believed, e.g. `127.0.0.1/32,::1/128` |
| `trust-proxy-headers` | `false` | believe `X-Forwarded-For` from every peer (only when the port is reachable exclusively through a proxy that sets the header) |
| `read-timeout` | `15s` | maximum time to read a request (1s–1h) |
| `write-timeout` | `30s` | maximum time to write a response (1s–1h) |
| `idle-timeout` | `2m` | keep-alive idle timeout (1s–24h) |
| `shutdown-timeout` | `10s` | time open requests get on shutdown (0–10m) |
| `max-header-bytes` | `32768` | maximum request header size (4 KiB–1 MiB) |
| `frame-ancestors` | `'self'` | CSP `frame-ancestors` sources: who may show the game in a frame, e.g. `'self' https://arcade.example.com`, `*`; `'none'` forbids framing. See [framing](#framing-and-frame-ancestors) |

**Files and logging**

| Option | Default | Description |
|--------|---------|-------------|
| `data-dir` | `data` | persistent data (the high score table `scores.json`); created with mode 0700 |
| `web-dir` | | serve the client from this directory instead of the embedded copy (development; files are re-read on every request) |
| `log-level` | `info` | `debug` (adds static file requests), `info`, `warn`, `error` |
| `log-format` | `text` | `text` or `json` (to stderr; under systemd it goes to the journal) |

**High scores**

| Option | Default | Description |
|--------|---------|-------------|
| `max-name-length` | `16` | maximum characters of a player name (1–64) |
| `rate-limit` | `20` | score submissions (POST) per client IP and minute (token bucket; 0 = unlimited) |
| `max-entries` | `200` | entries kept per difficulty + ruleset combination (10–100000) |
| `score-caps` | see below | highest accepted score of one game per ruleset |

Default score caps (the theoretical maxima of the rulesets as the client's
rules engine scores them): `yatzy` 374, `forced` 374, `yahtzee` 1575,
`maxi` 649, `triple` 2244, `generala` 370.

**Client defaults** (sent to the browser by `GET /api/config`; players can
change them in the in-game settings, which are stored in the browser)

| Option | Default | Allowed values |
|--------|---------|----------------|
| `lang` | `en` | `en`, `sv` |
| `difficulty` | `normal` | `super-easy`, `easy`, `normal`, `hard`, `super-hard`, `insane` |
| `ruleset` | `yatzy` | `yatzy`, `yahtzee`, `maxi`, `forced`, `triple`, `generala` |
| `view` | `3d` | `2d`, `3d` |
| `theme` | `classic` | theme id (`[a-z0-9][a-z0-9_-]{0,31}`) |
| `demo` | `false` | start the client in demo mode (kiosk / shop window) |
| `attract-seconds` | `60` | idle seconds in the menu before the demo (attract mode) starts; 0 = never (max 86400) |
| `music-volume` | `70` | 0–100 |
| `sfx-volume` | `80` | 0–100 |
| `arcade-mode` | `auto` | `auto` (detect the arcade launcher), `on`, `off` |

**Sandbox** (Linux; see [SECURITY.md](SECURITY.md))

| Option | Default | Description |
|--------|---------|-------------|
| `sandbox` | `true` | master switch; `false` disables everything below |
| `landlock` | `true` | file system and TCP restrictions with Landlock |
| `seccomp` | `true` | seccomp-bpf system call allowlist |
| `seccomp-action` | `errno` | for calls outside the allowlist: `errno` (fail with EPERM), `kill` (kill the process), `log` (allow, log to the audit log; for finding missing calls) |
| `drop-caps` | `true` | drop all capabilities after binding |
| `no-new-privs` | `true` | set `PR_SET_NO_NEW_PRIVS` (implied by Landlock and seccomp) |
| `sandbox-strict` | `false` | refuse to start when a mechanism is not available, instead of logging a warning |
| `user` | | when started as root: switch to this user after binding (e.g. `yay`); the data directory is handed over to it |
| `group` | | group for `user` (default: its primary group) |

Environment examples: `YAY_PORT=9000`, `YAY_LANG=sv`, `YAY_ATTRACT_SECONDS=0`,
`YAY_SCORE_CAPS=maxi=700`, `YAY_TRUSTED_PROXIES=127.0.0.1/32,::1/128`,
`YAY_DROP_CAPS=false`.

### Framing and `frame-ancestors`

The default `'self'` lets only pages of the game's own origin frame it. The
Arcade launcher does not need more: its gateway rewrites `frame-ancestors` to
the launcher's origin on every proxied response. Widen it only when you embed
the game yourself in a page on another origin, preferably with the exact
origin (`'self' https://portal.example.com`). `*` (or `'self' http: https:`)
lets any web site frame the game: harmless for the game's data (the score API
refuses cross-origin submissions), but it enables click-jacking style tricks
and makes the game look like part of someone else's site.

## Changing the port

Any of these works (highest precedence last):

```sh
# config file
echo '{"port": 9000}' > my.json && bin/yay -config my.json
# environment
YAY_PORT=9000 bin/yay
# flag
bin/yay -port 9000
```

For the systemd service, edit `/etc/yay/yay.json` (or add
`Environment=YAY_PORT=9000` with `systemctl edit yay`), then also:

1. allow the port in the unit: `systemctl edit yay` and add
   `[Service]` / `SocketBindAllow=tcp:9000`;
2. with SELinux: `deploy/selinux/build.sh 9000` (labels it `yay_port_t`);
3. `systemctl restart yay`.

Ports below 1024 (80, 443) need `CAP_NET_BIND_SERVICE`: uncomment
`CapabilityBoundingSet=CAP_NET_BIND_SERVICE` and
`AmbientCapabilities=CAP_NET_BIND_SERVICE` in the unit and set
`PrivateUsers=no`. The server binds first and drops the capability
immediately afterwards. When started as root by hand, use `-user yay`:
it binds as root, then switches user and drops all capabilities.

`scripts/install.sh -p PORT` writes the port into a new
`/etc/yay/yay.json` and into `SocketBindAllow=` of the unit.

## Installing as a systemd service

```sh
make build
sudo scripts/install.sh            # options: -p PORT, -n (no start), -S/-A (skip SELinux/AppArmor)
```

`scripts/install.sh` creates the system user `yay`, installs
`/usr/local/bin/yay`, creates `/etc/yay/yay.json` from the
example (listening on 127.0.0.1, data in `/var/lib/yay`) unless it
exists, `/etc/yay/tls` (root:yay 0750) and `/var/lib/yay`
(yay 0700), validates the configuration as the service user, installs
`deploy/systemd/*`, loads the SELinux module or the AppArmor profile when
those are active, and starts the service. `sudo scripts/install.sh
--uninstall` removes everything except configuration and data.

| Path | Purpose |
|------|---------|
| `/usr/local/bin/yay` | the server (root:root 0755) |
| `/etc/yay/yay.json` | configuration (root:yay 0640) |
| `/etc/yay/tls/` | `fullchain.pem` (0644), `privkey.pem` (root:yay 0640) |
| `/var/lib/yay/scores.json` | high scores (yay 0600) |

```sh
systemctl status yay
journalctl -u yay -f
systemctl reload yay          # re-read the TLS certificate (SIGHUP)
systemd-analyze security yay.service
```

The unit (`deploy/systemd/yay.service`) uses a fixed `User=yay`. To
use `DynamicUser=yes` instead, drop `User=`/`Group=`, keep
`StateDirectory=yay` (systemd then uses `/var/lib/private/yay`) and
pass the key with `LoadCredential=privkey.pem:/etc/yay/tls/privkey.pem`
and `-tls-key ${CREDENTIALS_DIRECTORY}/privkey.pem`.

## HTTPS

Set `tls-cert` and `tls-key`. The server speaks TLS 1.2 and 1.3 with
forward-secret AEAD cipher suites only, offers HTTP/2 and sends HSTS
(`hsts`, one year by default). Two layouts:

| Layout | Options | Result |
|--------|---------|--------|
| HTTPS only | `-port 8443` | HTTPS on 8443 |
| HTTPS + HTTP redirect | `-port 80 -tls-port 443` | HTTPS on 443; port 80 redirects to it and answers ACME challenges |
| HTTPS + plain HTTP | `-port 8080 -tls-port 8443 -https-redirect=false` | the game on both (e.g. for old smart TVs on a LAN) |

### Self-signed certificate

```sh
scripts/gen-selfsigned-cert.sh -o tls                     # localhost, 127.0.0.1, ::1
scripts/gen-selfsigned-cert.sh -o tls -n game.lan -i 192.168.1.20   # extra names
bin/yay -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem -port 8443
# or: make certs
```

The script creates a small private CA (`ca.pem`, reused on later runs) and a
server certificate signed by it (397 days, the maximum browsers accept).
Import `ca.pem` into the browser or operating system trust store to avoid
warnings; on phones and TVs this is usually under security settings. The key
is written with mode 0600; for the service use
`sudo scripts/gen-selfsigned-cert.sh -o /etc/yay/tls -g yay`
(root:yay 0640) and set in `/etc/yay/yay.json`:

```json
"tls-cert": "/etc/yay/tls/fullchain.pem",
"tls-key": "/etc/yay/tls/privkey.pem"
```

Then `systemctl enable --now yay-certs-reload.path`: it reloads the
server whenever the certificate files change.

### Let's Encrypt

The host must be reachable from the internet on port 80 under its DNS name.

**Webroot mode (no downtime)**: the running game answers the challenges.

```sh
sudo install -d -m 0755 /var/lib/yay-acme
# /etc/yay/yay.json: "port": 80, "tls-port": 443,
#   "acme-webroot": "/var/lib/yay-acme", "listen": "",
#   and the tls-cert/tls-key paths above
# unit: enable CAP_NET_BIND_SERVICE (see "Changing the port") and uncomment
#   ReadOnlyPaths=-/var/lib/yay-acme
sudo scripts/letsencrypt.sh -d game.example.com -m admin@example.com -w /var/lib/yay-acme
```

For the very first certificate the game has no certificate yet: either start
with a self-signed one (above), or run it temporarily without TLS on port 80
with `-acme-webroot` (the main port then answers the challenges as well).

**Standalone mode**: omit `-w`; certbot/lego listen on port 80 themselves,
which must be free during issue and every renewal.

`scripts/letsencrypt.sh` uses certbot if installed, otherwise lego (`-c` to
choose; `-s` for the staging environment). It installs a deploy step
(`/usr/local/sbin/yay-cert-deploy`) that copies the renewed certificate
atomically to `/etc/yay/tls` (key root:yay 0640), restores SELinux
labels and runs `systemctl reload yay`. certbot calls it through its
renewal hook; for lego a `yay-lego-renew.timer` is installed.

## Behind a reverse proxy

Run the game on loopback without TLS and let the proxy terminate TLS. The
example `deploy/nginx/yay.conf` shows the essentials:

- keep the public `Host` header (the score API compares `Origin` with `Host`);
- set `X-Forwarded-For` to the client address and start the game with
  `-trusted-proxies 127.0.0.1/32,::1/128`, so rate limiting sees real clients;
- add HSTS in the proxy (the game only sees plain HTTP);
- to embed the game in a page on another origin, set `frame-ancestors`.

## SELinux and AppArmor

**SELinux** (Fedora, RHEL, …): `sudo deploy/selinux/build.sh [PORT]` builds
and loads the `yay` module (needs `selinux-policy-devel`), labels the
port and the installed files. The server runs as `yay_t`: it may bind
its port (and the http ports 80/443), read `/etc/yay` and the ACME
webroot, manage `/var/lib/yay`, and nothing else; no program execution,
no outgoing connections.

```sh
ps -eZ | grep yay_t
ausearch -m AVC -ts recent | grep yay
```

**AppArmor** (Debian, Ubuntu, SUSE):

```sh
sudo cp deploy/apparmor/usr.local.bin.yay /etc/apparmor.d/
sudo apparmor_parser -r /etc/apparmor.d/usr.local.bin.yay
sudo aa-status | grep yay
```

`scripts/install.sh` does either automatically when the framework is active.

## Arcade launcher integration

YaY plugs into the [Arcade launcher](https://github.com/rom/arcadelauncher)
and also runs standalone without any change:

1. Add the entry from [`deploy/arcade/arcade-entry.json`](../deploy/arcade/arcade-entry.json)
   to the `games` array of the launcher's `configs/arcade.json` and put a
   960×600 cover image `yay.jpg` into the launcher's `web/img/covers/`.
2. Build and install it with the launcher's tooling
   (`scripts/build-games.sh yay`), which clones this repository, runs
   `make build` and copies `bin/yay` to `<gamesDir>/yay/yay`.
3. Restart the launcher.

The launcher starts the game on demand as

```
yay -listen {address} -port {port} -data-dir {data} -trusted-proxies 127.0.0.1/32,::1/128 -arcade-mode on
```

waits for `GET /healthz`, proxies it into an iframe on its own origin per
game (rewriting `frame-ancestors` to the launcher's origin, which is why the
game never sends `X-Frame-Options`, and dropping `Cross-Origin-Opener-Policy`),
injects its bridge script `/__arcade/bridge.js` (served from the game's
origin, so `script-src 'self'` allows it), reads the top 10 for its hall of
fame from `GET /api/scores?difficulty=all` (`entries[].name/score/date`,
detail `difficulty`), and treats a `POST /api/scores` as "round over".

Leaving the game: hold Esc (or Select+Start on a gamepad) for about a second;
a short Esc press still opens the game's pause menu. The client's "Exit to
arcade" menu item (shown in arcade mode) asks the launcher to close the game.

The game's own sandbox stacks on top of the launcher's: Landlock domains and
seccomp filters nest, so the game ends up with the stricter of both. Gamepad
buttons and the launcher's shared key mapping are translated by the bridge
using the `keys` object: A = Space (roll), B = Tab (dice ↔ scorecard),
X = H (help), Y = V (2D/3D), Start = Enter (confirm/score), Select = Escape
(pause; hold to exit), D-pad = arrows.

## HTTP API

| Method & path | Answer |
|---------------|--------|
| `GET /healthz` | `ok` (text/plain) |
| `GET /api/config` | client defaults (below) |
| `GET /api/scores` | the high score list (below) |
| `POST /api/scores` | submit a finished game (below) |
| `GET /…` | the client files; paths without a file extension (`/help`, `/play`) return the app (`index.html`) |

`GET /api/config`:

```json
{"lang":"en","difficulty":"normal","ruleset":"yatzy","view":"3d","theme":"classic",
 "demo":false,"arcadeMode":"auto","musicVolume":70,"sfxVolume":80,"attractSeconds":60,
 "maxNameLength":16,"scoreCaps":{"yatzy":374,"forced":374,"yahtzee":1575,"maxi":649,"triple":2244,"generala":370},
 "difficulties":["super-easy","easy","normal","hard","super-hard","insane"],
 "rulesets":["yatzy","yahtzee","maxi","forced","triple","generala"],"version":"v1.0.0"}
```

`GET /api/scores?difficulty=…&ruleset=…&mode=…&limit=…` — every parameter is
optional: `difficulty` = `all` or a difficulty id, `ruleset` = `all` or a
ruleset id, `mode` = `all`, `campaign` or `quick`, `limit` = 1–100 (default
10). Answer, best first (equal scores: the older entry first):

```json
{"difficulty":"all","ruleset":"all","mode":"all","limit":10,"entries":[
  {"name":"Ana","score":312,"difficulty":"hard","ruleset":"yatzy","mode":"campaign",
   "level":3,"rounds":15,"yatzies":1,"date":"2026-12-20T11:14:56Z"}]}
```

`POST /api/scores` with `Content-Type: application/json`, at most 4 KiB:

```json
{"name":"Ana","score":312,"difficulty":"hard","ruleset":"yatzy","mode":"campaign",
 "level":3,"rounds":15,"yatzies":1}
```

- `name` is cleaned: control, format and non-printable characters and
  `< > & " ' \`` removed, whitespace collapsed, cut to `max-name-length`; it
  must not end up empty.
- `difficulty` and `ruleset` must be known ids; `mode` is `campaign` (then
  `level` 1–40) or `quick` (then `level` 0); demo games never submit.
- `score` 0 … the ruleset's cap (`score-caps`); `rounds` 0–100; `yatzies`
  0–100 and not more than `rounds`.
- The server sets `date` (RFC 3339, UTC).
- Browser requests must be same-origin (`Origin` host = `Host`;
  `Sec-Fetch-Site` same-origin or none). Requests without these headers
  (scripts) are accepted.
- Rate limit: `rate-limit` per client IP and minute (429 with `Retry-After`).

Answer: `{"accepted":true,"rank":3,"rankAll":17,"entry":{…}}`. `rank` is the
place among entries with the same difficulty, ruleset and mode (≤ 10 means
it made that top-10 list; 0 means it was not kept because that
difficulty + ruleset already holds `max-entries` better scores); `rankAll`
is the place on the overall list. Rejections have `"accepted":false` and an
`"error"` message with status 400, 403, 413, 415, 429 or 500.

## Troubleshooting

| Symptom | Cause / fix |
|---------|-------------|
| `configuration error: … unknown field` | a typo in the JSON file; keys are the flag names (`data-dir`, not `dataDir`) |
| `unknown environment variable YAY_…` | remove or rename the variable |
| `data directory … is not writable` | wrong owner of `data-dir` (must be the service user) or a parent directory it cannot enter |
| `sandbox: this binary was built with cgo` | rebuild with `make build`, or run with `-sandbox=false` |
| `sandbox: mechanism not applied mechanism=landlock` | old kernel or Landlock not enabled (`lsm=` boot parameter); the rest still applies; `-sandbox-strict` turns this into an error |
| `listen …: permission denied` | port < 1024 without `CAP_NET_BIND_SERVICE` (see [Changing the port](#changing-the-port)), or SELinux port label missing |
| scores missing in the launcher's hall of fame | `curl http://127.0.0.1:<game port>/api/scores?difficulty=all` on the launcher host |
| a feature fails only with seccomp | run once with `-seccomp-action log` and check `journalctl -k` / `ausearch -m SECCOMP` for the missing call, then report it |
