#!/bin/sh
set -eu
systemctl stop snowluma-onebot-rust@3001.service
systemctl start snowluma-onebot-proxy.service
systemctl is-active --quiet snowluma-onebot-proxy.service
