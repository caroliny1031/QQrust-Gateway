# SnowLuma relay trial

The existing Node unit remains enabled. The Rust template has no install target;
it is started manually. Both use the same loopback production port, so they
cannot serve production concurrently. Leave Cyberboss and SnowLuma running.

On approval, start a short rollback timer before stopping the old relay:

```sh
sudo systemd-run --unit=snowluma-trial-rollback --on-active=3m /opt/snowluma-onebot-rust/rollback.sh
sudo systemctl stop snowluma-onebot-proxy.service
sudo systemctl start snowluma-onebot-rust@3001.service
```

Check the OneBot status through the relay and the Cyberboss reconnect and
message round trip. If any check fails, or the result is uncertain, run:

```sh
sudo /opt/snowluma-onebot-rust/rollback.sh
```

For a successful trial that should continue, cancel the timer before its
deadline and verify the Rust unit is active and the Node unit is inactive.
The existing Node unit will still be used after a host reboot.

```sh
sudo systemctl stop snowluma-trial-rollback.timer
```
