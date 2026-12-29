#!/usr/bin/env bash
set -euo pipefail

# One-command installer for Sonora Bridge on Raspberry Pi OS / Debian
CORE_URL="${1:-ws://192.168.68.120:4747/ws/bridge}"
BRIDGE_NAME="${2:-Sonora RPi ($(hostname))}"
AUDIO_DEVICE="${3:-auto}"

echo "Installing dependencies (mpv)..."
sudo apt-get update -y
sudo apt-get install -y mpv curl

if ! command -v node >/dev/null 2>&1; then
  echo "Please install Node.js 22+ first (e.g. via NodeSource or nvm)."
  exit 1
fi

sudo mkdir -p /opt/sonora-bridge
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
sudo cp "$SCRIPT_DIR/sonora-bridge.mjs" /opt/sonora-bridge/sonora-bridge.mjs

NODE_BIN="$(command -v node)"
sudo tee /etc/systemd/system/sonora-bridge.service >/dev/null <<EOF
[Unit]
Description=Sonora Bridge Audio Endpoint
After=network-online.target sound.target
Wants=network-online.target

[Service]
Type=simple
Environment=SONORA_CORE=${CORE_URL}
Environment=BRIDGE_NAME=${BRIDGE_NAME}
Environment=AUDIO_DEVICE=${AUDIO_DEVICE}
ExecStart=${NODE_BIN} /opt/sonora-bridge/sonora-bridge.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now sonora-bridge.service
echo "Sonora Bridge installed and running! Status:"
sudo systemctl status sonora-bridge.service --no-pager -l
