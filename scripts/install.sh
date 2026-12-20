#!/usr/bin/env bash
# Installs YaY as a hardened systemd service.
#
# Usage: sudo scripts/install.sh [-b BINARY] [-p PORT] [-n] [-S] [-A]
#        sudo scripts/install.sh --uninstall
#   -b BINARY   server binary                       (default: ./bin/yay, see 'make build')
#   -p PORT     port written into a new /etc/yay/yay.json (default: 8080)
#   -n          do not enable/start the service
#   -S          skip the SELinux module
#   -A          skip the AppArmor profile
#   -h          this help
#
# What it does:
#   * creates the system user and group "yay"
#   * installs the binary to /usr/local/bin/yay (root owned, 0755)
#   * creates /etc/yay/yay.json (if absent) from configs/yay.json
#     with data-dir /var/lib/yay and listen 127.0.0.1, plus /etc/yay/tls
#   * creates /var/lib/yay (yay:yay, 0700)
#   * installs deploy/systemd/* (service + certificate reload path unit)
#   * loads the SELinux module (SELinux enabled and policy devel files present)
#     or the AppArmor profile (AppArmor enabled)
#   * enables and starts yay.service
# Configuration and data are kept on --uninstall.
set -euo pipefail

usage() { sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'; }

root=$(cd "$(dirname "$0")/.." && pwd)
units=(yay.service yay-certs-reload.path yay-certs-reload.service)

if [ "${1:-}" = "--uninstall" ]; then
  [ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
  systemctl disable --now yay.service yay-certs-reload.path 2>/dev/null || true
  for u in "${units[@]}"; do rm -f "/etc/systemd/system/$u"; done
  systemctl daemon-reload
  rm -f /usr/local/bin/yay
  rm -rf /usr/local/share/doc/yay
  if command -v semodule >/dev/null && grep -qw yay < <(semodule -l 2>/dev/null); then semodule -r yay || true; fi
  if [ -f /etc/apparmor.d/usr.local.bin.yay ]; then
    apparmor_parser -R /etc/apparmor.d/usr.local.bin.yay 2>/dev/null || true
    rm -f /etc/apparmor.d/usr.local.bin.yay
  fi
  echo "Uninstalled. Configuration (/etc/yay) and data (/var/lib/yay) were kept."
  exit 0
fi

bin=$root/bin/yay port=8080 start=1 selinux=1 apparmor=1
while getopts "b:p:nSAh" o; do
  case "$o" in
    b) bin=$OPTARG ;;
    p) port=$OPTARG ;;
    n) start=0 ;;
    S) selinux=0 ;;
    A) apparmor=0 ;;
    h) usage; exit 0 ;;
    *) usage >&2; exit 1 ;;
  esac
done
shift $((OPTIND - 1))
[ $# -eq 0 ] || { echo "unexpected argument: $1" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
[ -x "$bin" ] || { echo "binary $bin not found; run 'make build' first" >&2; exit 1; }
[[ "$port" =~ ^[0-9]+$ ]] && [ "$port" -ge 1 ] && [ "$port" -le 65535 ] || { echo "invalid port: $port" >&2; exit 1; }
command -v systemctl >/dev/null || { echo "systemd is required" >&2; exit 1; }

if ! getent group yay >/dev/null; then groupadd --system yay; fi
if ! id yay >/dev/null 2>&1; then
  useradd --system --gid yay --no-create-home --home-dir /var/lib/yay \
    --shell "$(command -v nologin || echo /bin/false)" --comment "YaY" yay
  echo "created system user yay"
fi

install -o root -g root -m 0755 "$bin" /usr/local/bin/yay
install -d -o root -g root -m 0755 /usr/local/share/doc/yay
for f in INSTALL.md SECURITY.md; do
  [ -f "$root/docs/$f" ] && install -m 0644 "$root/docs/$f" /usr/local/share/doc/yay/
done

install -d -o root -g yay -m 0750 /etc/yay
install -d -o root -g yay -m 0750 /etc/yay/tls
install -d -o yay -g yay -m 0700 /var/lib/yay
for f in /etc/yay/tls/*.pem; do
  [ -e "$f" ] || continue
  chown root:yay "$f"
  case "$f" in */ca.pem|*/fullchain.pem) chmod 0644 "$f" ;; *) chmod 0640 "$f" ;; esac
done
if [ ! -f /etc/yay/yay.json ]; then
  # the example config with production paths; TLS stays off until certificates exist
  /usr/local/bin/yay -config "$root/configs/yay.json" -data-dir /var/lib/yay \
    -listen 127.0.0.1 -port "$port" -tls-cert "" -tls-key "" -tls-port 0 -acme-webroot "" \
    -web-dir "" -print-config > /etc/yay/yay.json.new
  chown root:yay /etc/yay/yay.json.new
  chmod 0640 /etc/yay/yay.json.new
  mv /etc/yay/yay.json.new /etc/yay/yay.json
  echo "created /etc/yay/yay.json"
fi
setpriv=()
command -v setpriv >/dev/null && setpriv=(setpriv --reuid=yay --regid=yay --init-groups --)
"${setpriv[@]}" /usr/local/bin/yay -config /etc/yay/yay.json -check-config

for u in "${units[@]}"; do install -m 0644 "$root/deploy/systemd/$u" "/etc/systemd/system/$u"; done
# the unit only lets the service bind its own port
sed -i "s/^SocketBindAllow=tcp:8080$/SocketBindAllow=tcp:$port/" /etc/systemd/system/yay.service

if [ "$selinux" -eq 1 ] && command -v selinuxenabled >/dev/null && selinuxenabled; then
  if [ -f /usr/share/selinux/devel/Makefile ]; then
    "$root/deploy/selinux/build.sh" "$port"
  else
    echo "SELinux is enabled but selinux-policy-devel is missing; yay runs without its own SELinux domain." >&2
  fi
elif [ "$apparmor" -eq 1 ] && [ -d /sys/kernel/security/apparmor ] && command -v apparmor_parser >/dev/null; then
  install -m 0644 "$root/deploy/apparmor/usr.local.bin.yay" /etc/apparmor.d/usr.local.bin.yay
  apparmor_parser -r /etc/apparmor.d/usr.local.bin.yay
  echo "AppArmor profile loaded (yay)"
fi

systemctl daemon-reload
if [ "$start" -eq 1 ]; then
  systemctl enable yay.service
  systemctl restart yay.service
  if [ -f /etc/yay/tls/fullchain.pem ]; then systemctl enable --now yay-certs-reload.path; fi
  systemctl --no-pager status yay.service | head -5 || true
fi
cat <<MSG

Installed. Next steps:
  * edit /etc/yay/yay.json and: systemctl restart yay
  * HTTPS: scripts/gen-selfsigned-cert.sh -o /etc/yay/tls -g yay
           or scripts/letsencrypt.sh -d your.host.name
  * security exposure report: systemd-analyze security yay.service
  * logs: journalctl -u yay -f
MSG
