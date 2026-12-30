#!/usr/bin/env bash
set -euo pipefail

# Instala Sonora Bridge en Python 3 (sin Node 22+ — ideal para Raspberry Pi Zero W v1 ARMv6 / 32-bit)
# Uso: bash install-rpi-python.sh ws://<IP_PC>:4747/ws/bridge "Cocina RPi Zero" [alsa_device]

CORE_URL="${1:-auto}"
BRIDGE_NAME="${2:-Sonora Bridge ($(hostname))}"
AUDIO_DEVICE="${3:-auto}"
INSTALL_DIR="/opt/sonora-bridge"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Instalando dependencias (mpv, python3)..."
sudo apt-get update -qq
sudo apt-get install -y -qq mpv python3

echo "==> Copiando sonora-bridge.py a ${INSTALL_DIR}..."
sudo mkdir -p "${INSTALL_DIR}"
sudo cp "${SCRIPT_DIR}/sonora-bridge.py" "${INSTALL_DIR}/sonora-bridge.py"
sudo chmod +x "${INSTALL_DIR}/sonora-bridge.py"

echo "==> Configurando servicio systemd sonora-bridge-py..."
sudo tee /etc/systemd/system/sonora-bridge-py.service >/dev/null <<EOF
[Unit]
Description=Sonora Bridge (Python 3 / 32-bit compatible)
After=network-online.target sound.target
Wants=network-online.target

[Service]
Type=simple
Environment=SONORA_CORE=${CORE_URL}
Environment="BRIDGE_NAME=${BRIDGE_NAME}"
Environment=AUDIO_DEVICE=${AUDIO_DEVICE}
ExecStart=/usr/bin/python3 ${INSTALL_DIR}/sonora-bridge.py
Restart=always
RestartSec=4

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now sonora-bridge-py.service
echo "==> Listo! Estado del servicio:"
sudo systemctl --no-pager status sonora-bridge-py.service | head -n 12
