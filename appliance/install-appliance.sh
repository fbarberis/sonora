#!/usr/bin/env bash
# Sonora Appliance Installer — turns a Debian/Ubuntu mini PC or Raspberry Pi OS Lite
# into a dedicated headless Hi-Fi music server reachable at http://sonora.local:4747
set -euo pipefail

APP_DIR="/opt/sonora"
DATA_DIR="/var/lib/sonora"
MUSIC_DIR="${MUSIC_DIR:-/srv/music}"
REPO_URL="https://github.com/fbarberis/sonora.git"

echo "==> [1/5] Installing system packages (mpv, ffmpeg, avahi, git, curl)..."
sudo apt-get update -qq
sudo apt-get install -y -qq curl git mpv ffmpeg avahi-daemon libnss-mdns build-essential

echo "==> [2/5] Installing Node.js 22..."
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y -qq nodejs
fi

echo "==> [3/5] Setting hostname to 'sonora' (http://sonora.local:4747)..."
sudo hostnamectl set-hostname sonora || true
sudo systemctl enable --now avahi-daemon || true

echo "==> [4/5] Fetching and building Sonora Core in $APP_DIR..."
sudo mkdir -p "$DATA_DIR" "$MUSIC_DIR"
if [ -d "$APP_DIR/.git" ]; then
  sudo git -C "$APP_DIR" pull --ff-only
else
  sudo rm -rf "$APP_DIR"
  sudo git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"
sudo npm install --no-audit --no-fund
sudo npm run build:server
sudo npm run build:web

echo "==> [5/5] Installing systemd service (auto-start on boot)..."
sudo tee /etc/systemd/system/sonora-core.service >/dev/null <<EOF
[Unit]
Description=Sonora Hi-Fi Core Appliance
After=network-online.target sound.target avahi-daemon.service
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
Environment=SONORA_PORT=4747
Environment=SONORA_DATA_DIR=$DATA_DIR
ExecStart=/usr/bin/node $APP_DIR/server/dist/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now sonora-core.service

echo ""
echo "=========================================="
echo "  Sonora Appliance ready!"
echo "  Open: http://sonora.local:4747"
echo "  Music folder: $MUSIC_DIR"
echo "  Data folder:  $DATA_DIR"
echo "=========================================="
