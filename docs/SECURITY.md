# Security

YaY – Yet another Yatzi is a single-player browser game, so the server has little
to protect: a high score table and the host it runs on. It is nevertheless a
network service, often exposed to the internet or a home network, and it is
built so that a bug in it (or in a library it uses) gives an attacker as
little as possible. This document describes the threat model, every
hardening layer and how to verify each one.

## Threat model

**Assets**

1. The host: other services, files and credentials on the machine.
2. The TLS private key.
3. The integrity and availability of the high score table.
4. Players' browsers: they must not be served attacker-controlled script.

**Attackers**

- Anyone who can reach the port: malformed requests, path traversal, oversized
  bodies and headers, slow clients, request floods, forged score submissions.
- A malicious web page visited by a player (cross-site request forgery
  against the score API, framing / clickjacking).
- A player who edits their own browser state or crafts score submissions
  (cheating). The game logic runs in the browser, so scores cannot be proven
  honest; the server only rejects implausible ones and limits the rate.

**Out of scope**: a local root user, physical access, denial of service by
bandwidth exhaustion (use a reverse proxy or firewall), and cheating within
the plausibility limits.

## Layers

| # | Layer | Protects against | Where |
|---|-------|------------------|-------|
| 1 | Input validation and safe HTTP handling | malformed input, traversal, resource exhaustion | `internal/server`, `internal/scores`, `internal/config` |
| 2 | Browser security headers | XSS, clickjacking, MIME sniffing, data leaks | `internal/server/middleware.go` |
| 3 | TLS | eavesdropping, tampering | `internal/server/tls.go` |
| 4 | Built-in sandbox: user switch, no_new_privs, Landlock, capabilities, seccomp | code execution after a compromise | `internal/sandbox` |
| 5 | systemd hardening | the same, from the outside, plus resource limits | `deploy/systemd/yay.service` |
| 6 | SELinux / AppArmor | the same, enforced by the kernel's MAC | `deploy/selinux`, `deploy/apparmor` |

The layers overlap on purpose: each of 4, 5 and 6 alone would stop a
compromised server from reading other files, executing programs or opening
outgoing connections.

### 1. Input handling

- **Static files** come from the binary itself (`go:embed`), are read-only
  and cannot be changed at run time. Paths are cleaned and checked with
  `fs.ValidPath`; dot files, directory listings, `embed.go` and Node test
  files (`*.test.mjs`) are never served. MIME types come from a fixed table,
  never from sniffing. `-web-dir` (development only) serves from disk with the
  same rules.
- **Score submissions** (`POST /api/scores`): `Content-Type:
  application/json` required (blocks HTML form CSRF), body limited to 4 KiB,
  a single JSON object with integer fields. Names are sanitized (control and
  Unicode format characters such as bidi overrides and other non-printable
  characters removed, `< > & " ' \`` removed, whitespace collapsed, length
  capped), so stored names are safe even for a consumer that forgets to
  escape them. Difficulty, ruleset and mode must be known ids; campaign
  levels 1–40, quick games level 0; the score must not exceed the ruleset's
  theoretical maximum (`score-caps`: Yatzy 374, Yahtzee 1575, Maxi 649,
  Forced 374, Triple 2244, Generala 370); rounds and yatzies are bounded.
  The server sets the date. The table keeps at most `max-entries` per
  difficulty + ruleset, so a flood of valid submissions cannot grow the file
  without bound. Entries loaded from disk are validated
  again, and a corrupt file is moved aside instead of crashing the server.
- **Same-origin check**: browsers' `Sec-Fetch-Site` must be `same-origin` or
  `none`, and `Origin`, when present, must match `Host`. A malicious site
  therefore cannot submit scores in a visitor's name.
- **Rate limiting**: a token bucket per client IP (`rate-limit`,
  default 20 per minute). The client IP is the TCP peer unless the peer is a
  configured trusted proxy (`trusted-proxies`), in which case
  `X-Forwarded-For` is walked from the right and the first untrusted address
  is used, so clients cannot spoof their address by sending the header
  themselves. The limiter's memory is bounded. `X-Forwarded-Proto` (for
  HSTS) is likewise only believed from trusted proxies.
- **HTTP server limits**: header read timeout 10 s, `read-timeout`,
  `write-timeout`, `idle-timeout`, `max-header-bytes`; panics in handlers are
  recovered and logged.
- **Persistence**: the score table is written to a temporary file, fsynced,
  renamed over the old one and the directory fsynced: never torn, mode 0600.
- **Configuration**: unknown keys, unknown `YAY_*` variables and invalid
  values are errors, so a mistyped hardening option cannot be silently
  ignored.

Verify: `go test ./internal/...` covers these cases (see
`internal/server/server_test.go`, `internal/scores/scores_test.go`). By hand:

```sh
curl -i -X POST -H 'Content-Type: application/json' -H 'Origin: https://evil.example' \
  -d '{}' http://127.0.0.1:8080/api/scores                     # 403
curl -i http://127.0.0.1:8080/.hidden                          # 404
```

### 2. Browser security headers

Sent with every response:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self';
  img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self';
  worker-src 'self' blob:; font-src 'self' data:; manifest-src 'self'; object-src 'none';
  base-uri 'none'; form-action 'self';
  frame-ancestors <frame-ancestors option, default 'self'>
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), … gamepad=(self), fullscreen=(self), autoplay=(self)
Cross-Origin-Resource-Policy: same-origin
Cross-Origin-Opener-Policy: same-origin
X-Permitted-Cross-Domain-Policies: none
Strict-Transport-Security: max-age=31536000        (HTTPS, or a trusted proxy reporting https; -hsts)
```

The client contains no inline scripts, no inline `<style>` elements or
`style="…"` attributes in markup, no `eval`/`new Function`, and loads nothing
from other origins (no CDNs or web fonts; graphics and audio are generated
procedurally with Canvas and WebAudio), so `script-src 'self'` and
`style-src 'self'` hold. Styles set from JavaScript through `element.style`
are not affected by `style-src`.

**Framing.** The default `frame-ancestors 'self'` is the safe choice. The
Arcade launcher does not need it widened: its gateway rewrites
`frame-ancestors` to the launcher's origin. If you embed the game yourself
on another origin, list that origin (`-frame-ancestors "'self'
https://portal.example.com"`). `*` lets any site frame the game: the score
API still refuses cross-origin submissions, but a hostile page could overlay
it (click-jacking) or pass it off as its own. `X-Frame-Options` is intentionally not
sent: the arcade launcher shows the game in an iframe, and CSP
`frame-ancestors` (configurable, rewritten by the launcher to its own origin)
is the modern, more precise control. API responses are `Cache-Control:
no-store`.

Verify: `curl -sI http://127.0.0.1:8080/ | grep -iE 'content-security|nosniff|referrer|permissions|cross-origin'`.

### 3. TLS

`tls-cert`/`tls-key` enable HTTPS: TLS 1.2 minimum, for TLS 1.2 only ECDHE
with AES-GCM or ChaCha20-Poly1305 (TLS 1.3 suites are all modern), HTTP/2,
HSTS (`hsts`, `0` disables it; useful while testing with self-signed
certificates). With `tls-port`, plain HTTP on `port` only redirects to HTTPS
(and serves ACME challenges and `/healthz`) unless `https-redirect=false`.
`SIGHUP` (`systemctl reload yay`) re-reads the certificate; a
failed reload keeps the old one. The key is root:yay 0640, the
`tls` directory 0750. `scripts/gen-selfsigned-cert.sh` and
`scripts/letsencrypt.sh` install files atomically (write then rename).

Verify:

```sh
openssl s_client -connect host:443 -tls1_1 </dev/null    # handshake failure
openssl s_client -connect host:443 -tls1_2 </dev/null | grep Cipher
```

### 4. The built-in sandbox

After the listening sockets are open, the data directory exists, the score
table and the TLS certificate are loaded, and before the first request is
served, the process confines itself (`internal/sandbox`). Order:

1. **User switch** (only when started as root with `-user`): the data
   directory is handed to the user, supplementary groups are cleared, then
   `setgid`/`setuid` on all threads; regaining root is checked to fail. The
   Landlock ruleset is prepared before this step, so paths only root can
   reach still get rules.
2. **No core dumps, not ptrace-able**: `RLIMIT_CORE=0`, `PR_SET_DUMPABLE=0`
   (the TLS key never lands in a core file).
3. **`PR_SET_NO_NEW_PRIVS`** on every thread: no set-uid/file capability
   gains, required for unprivileged Landlock and seccomp.
4. **Landlock** (kernel ≥ 5.13; best effort by ABI version):
   - file system: read-only access to the TLS certificate and key
     directories (including symlink targets, for Let's Encrypt's
     `live/` → `archive/` links), the config file, `-web-dir` and
     `-acme-webroot`; read-write access to `data-dir`; **everything else is
     inaccessible**, including `/etc`, `/home`, `/proc` and the rest of the
     disk (the client is embedded in the binary, so no web directory is
     needed in production);
   - network (ABI ≥ 4, kernel 6.7): `bind` only to the game's own ports,
     `connect` to nothing at all (the server never makes outgoing TCP
     connections, so a compromised process cannot reach internal services or
     exfiltrate over TCP);
   - scoping (ABI ≥ 6): no connections to abstract unix sockets outside the
     sandbox (e.g. the D-Bus or X11 abstract sockets).
5. **Capabilities**: ambient set cleared, bounding set emptied (when
   `CAP_SETPCAP` is held), effective/permitted/inheritable cleared on all
   threads. A root-started server binding port 80/443 therefore keeps no
   privilege after binding.
6. **seccomp-bpf allowlist**, synchronised to all threads (`TSYNC`):
   - only about 85–100 system calls (per architecture) a Go HTTPS server uses are allowed (runtime
     memory/threads/signals/timers, epoll, accept and socket I/O, reading
     files, writing the score table; see `AllowedSyscalls` in
     `seccomp_linux.go`);
   - `clone` only with `CLONE_THREAD` (new threads, never new processes),
     `clone3` returns `ENOSYS` (its flags cannot be inspected), `socket` only
     for `AF_INET`, `AF_INET6`, `AF_UNIX`;
   - everything else fails with `EPERM` (`seccomp-action errno`), kills the
     process (`kill`), or is allowed and logged (`log`, for debugging);
   - calls from a foreign architecture (32-bit compat entry points) kill the
     process; on amd64 the x32 ABI is rejected;
   - notably impossible afterwards: `execve`, `ptrace`, `mount`, `setuid`,
     `bpf`, `io_uring`, `unshare`, `keyctl`, `connect`, `ioctl`, module
     loading, `kexec`, `reboot`.

Every mechanism degrades gracefully: when the kernel lacks it, a warning is
logged and the others still apply; `-sandbox-strict` turns that into a start
failure. The result is logged at start-up:

```
level=INFO msg="sandbox applied" user_switched=false no_new_privs=true landlock_abi=7 capabilities_dropped=true seccomp=true
```

After the sandbox, the server checks that the data directory is writable and
refuses to start otherwise (scores would be lost silently).

The sandbox requires a cgo-free binary (`make build`), because the Go runtime
only offers `AllThreadsSyscall` without cgo.

Verify on a running server:

```sh
pid=$(pidof yay)
grep -E 'NoNewPrivs|Seccomp|Cap(Inh|Prm|Eff|Bnd|Amb)' /proc/$pid/status
#   NoNewPrivs: 1, Seccomp: 2, all Cap* 0000000000000000
journalctl -u yay | grep 'sandbox applied'
go test ./internal/sandbox     # re-execs itself, applies the sandbox, checks
                               # that writes outside data-dir, execve, setuid
                               # and netlink sockets fail while HTTP still works
```

When the game runs under the arcade launcher, the launcher has already
confined it; Landlock domains and seccomp filters stack, so the effective
policy is the intersection (`Seccomp_filters` shows 3 then).

### 5. systemd

`deploy/systemd/yay.service` confines the service from the outside,
independently of the code:

- dedicated user `yay`, `UMask=0077`, `StateDirectory`/
  `ConfigurationDirectory` with tight modes;
- no capabilities (`CapabilityBoundingSet=`), `NoNewPrivileges`,
  `SecureBits=noroot-locked`; `CAP_NET_BIND_SERVICE` only if you uncomment it
  for ports below 1024;
- `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `PrivateDevices`,
  `ProtectProc=invisible`, `ReadWritePaths=/var/lib/yay` only,
  `NoExecPaths=/` with `ExecPaths=` just the binary (and `kill` for reload);
- `ProtectKernelTunables/Modules/Logs`, `ProtectControlGroups`,
  `ProtectClock`, `ProtectHostname`, `LockPersonality`,
  `MemoryDenyWriteExecute`, `RestrictRealtime`, `RestrictSUIDSGID`,
  `RemoveIPC`, `PrivateUsers`, `PrivateIPC`, `RestrictNamespaces`;
- `RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX`,
  `SocketBindDeny=any` + `SocketBindAllow=` the game ports, optional
  `IPAddressDeny/Allow`;
- `SystemCallArchitectures=native`, `SystemCallFilter=@system-service` minus
  privileged groups, plus the few calls the built-in sandbox needs;
- `LimitNOFILE`, `LimitCORE=0`, `TasksMax`, `MemoryMax`, `CPUQuota`.

`yay-certs-reload.path` reloads the service when the certificate files
change.

Verify: `systemd-analyze security yay.service` (the shipped unit scores 1.3,
"OK").

### 6. SELinux / AppArmor

- **SELinux** (`deploy/selinux`): domain `yay_t` entered from
  `yay_exec_t`. Allowed: binding `yay_port_t` and the http ports,
  reading `yay_etc_t`, `yay_cert_t`, `yay_acme_t`, managing
  `yay_var_lib_t`. No `name_connect`, no execute permission on any file
  type. Verify with `ps -eZ | grep yay_t` and
  `ausearch -m AVC -ts recent`.
- **AppArmor** (`deploy/apparmor/usr.local.bin.yay`): read access to
  `/etc/yay` and the certificates, read-write to `/var/lib/yay`,
  `deny /** x`, `deny ptrace`, `deny mount`. Verify with `aa-status` and the
  kernel log.

## Operational recommendations

- Keep `listen` at `127.0.0.1` when using a reverse proxy; only set
  `trust-proxy-headers` when nothing but the proxy can reach the port.
- Prefer `trusted-proxies` (exact CIDRs) over `trust-proxy-headers`.
- Run `scripts/install.sh` rather than starting the binary as root; if you
  must start it as root, always pass `-user`.
- Watch `journalctl -u yay` for `sandbox: mechanism not applied`
  warnings after kernel upgrades.
- Back up `/var/lib/yay/scores.json` if the high scores matter to you.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository rather than
a public issue.
