#!/usr/bin/env bash
# Obtains (and sets up renewal of) a Let's Encrypt certificate for YaY –
# Yet another Yatzi with certbot or lego, installs it into /etc/yay/tls and
# reloads the server (SIGHUP re-reads the certificate without downtime).
#
# Usage:
#   sudo scripts/letsencrypt.sh -d game.example.com [-d alt.example.com] [options]
# Options:
#   -d DOMAIN   host name (repeatable; the first one names the certificate)
#   -m EMAIL    account e-mail for expiry notices (recommended)
#   -w DIR      webroot mode: challenge files are written to DIR and served by
#               the running game. Start the game with
#                 -port 80 -tls-port 443 -acme-webroot DIR
#               (or without TLS on port 80 and -acme-webroot DIR for the very
#               first certificate). No downtime.
#               Without -w, standalone mode is used: the ACME client listens on
#               port 80 itself, which must be free during issue and renewal.
#   -c CLIENT   certbot or lego             (default: certbot if installed, else lego)
#   -t DIR      target directory            (default: /etc/yay/tls)
#   -u UNIT     systemd unit to reload      (default: yay.service)
#   -s          use the Let's Encrypt staging environment (for testing)
#   -r          only (re)install the deploy hook / renewal timer, request nothing
#   -h          this help
#
# Renewal:
#   certbot  its own systemd timer or cron job renews; the deploy hook
#            /etc/letsencrypt/renewal-hooks/deploy/yay.sh installs the new
#            files and reloads the game.
#   lego     a systemd timer (yay-lego-renew.timer) is installed that runs
#            "lego renew" daily and then the same deploy step.
set -euo pipefail

usage() { sed -n '2,31p' "$0" | sed 's/^# \{0,1\}//'; }

domains=() email="" webroot="" client="" staging=0 hook_only=0
target=/etc/yay/tls unit=yay.service
while getopts "d:m:w:c:t:u:srh" o; do
  case "$o" in
    d) domains+=("$OPTARG") ;;
    m) email=$OPTARG ;;
    w) webroot=$OPTARG ;;
    c) client=$OPTARG ;;
    t) target=$OPTARG ;;
    u) unit=$OPTARG ;;
    s) staging=1 ;;
    r) hook_only=1 ;;
    h) usage; exit 0 ;;
    *) usage >&2; exit 1 ;;
  esac
done
shift $((OPTIND - 1))
[ $# -eq 0 ] || { echo "unexpected argument: $1" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || { echo "run as root" >&2; exit 1; }
[ ${#domains[@]} -gt 0 ] || { echo "at least one -d DOMAIN is required" >&2; usage >&2; exit 1; }
name_re='^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$'
for d in "${domains[@]}"; do [[ "$d" =~ $name_re ]] || { echo "invalid domain: $d" >&2; exit 1; }; done
[[ "$unit" =~ ^[A-Za-z0-9@._-]+$ ]] || { echo "invalid unit name: $unit" >&2; exit 1; }
if [ -n "$email" ] && ! [[ "$email" =~ ^[^[:space:]@]+@[^[:space:]@]+$ ]]; then echo "invalid e-mail: $email" >&2; exit 1; fi
if [ -z "$client" ]; then
  if command -v certbot >/dev/null; then client=certbot
  elif command -v lego >/dev/null; then client=lego
  else echo "neither certbot nor lego found; install one (e.g. apt install certbot)" >&2; exit 1; fi
fi
case "$client" in certbot|lego) command -v "$client" >/dev/null || { echo "$client not found" >&2; exit 1; } ;;
  *) echo "-c must be certbot or lego" >&2; exit 1 ;; esac
name=${domains[0]}
lego_dir=/var/lib/yay-lego

install -d -m 0750 "$target"
getent group yay >/dev/null 2>&1 && chgrp yay "$target"

# --- deploy step: copy the certificate atomically, fix labels, reload --------
deploy=/usr/local/sbin/yay-cert-deploy
cat > "$deploy" <<HOOK
#!/bin/sh
# Installed by scripts/letsencrypt.sh: installs a renewed certificate for
# YaY and reloads the server.
# Usage: yay-cert-deploy FULLCHAIN PRIVKEY
set -eu
umask 077
grp=root
getent group yay >/dev/null 2>&1 && grp=yay
install -m 0644 "\$1" "$target/fullchain.pem.new"
install -m 0640 -g "\$grp" "\$2" "$target/privkey.pem.new"
mv -f "$target/privkey.pem.new" "$target/privkey.pem"
mv -f "$target/fullchain.pem.new" "$target/fullchain.pem"
if command -v restorecon >/dev/null 2>&1; then restorecon -R "$target" || true; fi
systemctl reload "$unit" 2>/dev/null || pkill -HUP -x yay || true
HOOK
chmod 0755 "$deploy"

if [ "$client" = certbot ]; then
  hook=/etc/letsencrypt/renewal-hooks/deploy/yay.sh
  install -d /etc/letsencrypt/renewal-hooks/deploy
  cat > "$hook" <<HOOK
#!/bin/sh
# Installed by scripts/letsencrypt.sh
live=/etc/letsencrypt/live/$name
[ -n "\${RENEWED_LINEAGE:-}" ] && [ "\$RENEWED_LINEAGE" != "\$live" ] && exit 0
exec $deploy "\$live/fullchain.pem" "\$live/privkey.pem"
HOOK
  chmod 0755 "$hook"
  echo "certbot deploy hook installed: $hook"
else
  mode_args="--http --http.port :80"
  [ -n "$webroot" ] && mode_args="--http --http.webroot $webroot"
  dargs=""
  for d in "${domains[@]}"; do dargs+=" --domains $d"; done
  server=""
  [ "$staging" -eq 1 ] && server=" --server https://acme-staging-v02.api.letsencrypt.org/directory"
  cat > /etc/systemd/system/yay-lego-renew.service <<UNIT
[Unit]
Description=Renew the YaY Let's Encrypt certificate (lego)

[Service]
Type=oneshot
ExecStart=/bin/sh -c 'lego --accept-tos --path $lego_dir${email:+ --email $email}$server$dargs $mode_args renew --days 30 && $deploy $lego_dir/certificates/$name.crt $lego_dir/certificates/$name.key'
UNIT
  cat > /etc/systemd/system/yay-lego-renew.timer <<UNIT
[Unit]
Description=Daily renewal check of the YaY certificate

[Timer]
OnCalendar=daily
RandomizedDelaySec=6h
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now yay-lego-renew.timer
  echo "lego renewal timer installed: yay-lego-renew.timer"
fi
[ "$hook_only" -eq 1 ] && exit 0

if [ -n "$webroot" ]; then
  install -d -m 0755 "$webroot/.well-known/acme-challenge"
fi
echo "requesting a certificate for: ${domains[*]} (client: $client)"

if [ "$client" = certbot ]; then
  args=(certonly --non-interactive --agree-tos --keep-until-expiring --expand --cert-name "$name" --key-type ecdsa)
  for d in "${domains[@]}"; do args+=(-d "$d"); done
  if [ -n "$email" ]; then args+=(-m "$email"); else args+=(--register-unsafely-without-email); fi
  [ "$staging" -eq 1 ] && args+=(--staging)
  if [ -n "$webroot" ]; then args+=(--webroot -w "$webroot"); else args+=(--standalone --preferred-challenges http); fi
  certbot "${args[@]}"
  RENEWED_LINEAGE=/etc/letsencrypt/live/$name /etc/letsencrypt/renewal-hooks/deploy/yay.sh
else
  args=(--accept-tos --path "$lego_dir" --key-type ec256)
  [ -n "$email" ] && args+=(--email "$email")
  [ "$staging" -eq 1 ] && args+=(--server https://acme-staging-v02.api.letsencrypt.org/directory)
  for d in "${domains[@]}"; do args+=(--domains "$d"); done
  if [ -n "$webroot" ]; then args+=(--http --http.webroot "$webroot"); else args+=(--http --http.port :80); fi
  install -d -m 0700 "$lego_dir"
  lego "${args[@]}" run
  "$deploy" "$lego_dir/certificates/$name.crt" "$lego_dir/certificates/$name.key"
fi

cat <<MSG

Certificate installed in $target. Start the game with (or set in /etc/yay/yay.json):
  -tls-cert $target/fullchain.pem -tls-key $target/privkey.pem \\
  -port 80 -tls-port 443${webroot:+ -acme-webroot $webroot}
Ports below 1024 need CAP_NET_BIND_SERVICE (see docs/INSTALL.md), or put the
game behind a reverse proxy.
MSG
