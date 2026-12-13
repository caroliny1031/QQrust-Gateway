# QQrust网关

给 SnowLuma 使用的本机 OneBot WebSocket 转发程序。网关为每个客户端建立独立的上游连接，双向转发文本和二进制消息。监听端和上游均限制在回环地址，单条消息上限为 64 MiB。

## 构建

使用支持 Rust 2024 edition 的稳定版工具链：

```sh
cargo build --release --locked
```

产物为 `target/release/snowluma-relay-lab`。运行时依次传入监听地址和上游地址。生产部署时使用 `deploy/launch.py` 注入运行参数，凭据单独由服务管理器提供。

## 目录

- `src/main.rs`：转发服务。
- `deploy/`：systemd 模板、启动程序和从 Rust 版回退到旧版的说明。部署前按所在主机调整服务用户、路径和端口。模板使用的程序名为 `snowluma-onebot-relay`。
- `auth-test.cjs`、`bench.cjs`：独立测试环境下的握手测试与对照基准，需要 Node.js 和 `ws`。基准另需旧版 Node 转发程序。测试占用本机 13001 和 13002 端口，请在与生产服务隔离的环境中运行。
