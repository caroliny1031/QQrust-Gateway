use futures_util::{SinkExt, StreamExt};
use std::{net::SocketAddr, time::Duration};
use tokio::{net::{TcpListener, TcpStream}, time::timeout};
use tokio_tungstenite::{accept_async_with_config, connect_async_with_config, tungstenite::{Message, client::IntoClientRequest, http::{HeaderValue, header::AUTHORIZATION}, protocol::WebSocketConfig}};

const MAX_MESSAGE: usize = 64 * 1024 * 1024;

fn config() -> WebSocketConfig {
    WebSocketConfig::default()
        .read_buffer_size(16 * 1024)
        .write_buffer_size(0)
        .max_write_buffer_size(MAX_MESSAGE + 16 * 1024)
        .max_message_size(Some(MAX_MESSAGE))
        .max_frame_size(Some(MAX_MESSAGE))
}

async fn relay(client: TcpStream, upstream: SocketAddr, authorization: HeaderValue) -> Result<(), Box<dyn std::error::Error>> {
    client.set_nodelay(true)?;
    let mut request = format!("ws://{upstream}").into_client_request()?;
    request.headers_mut().insert(AUTHORIZATION, authorization);
    let (mut outbound, _) = timeout(Duration::from_secs(5), connect_async_with_config(
        request, Some(config()), true,
    )).await??;
    let mut inbound = timeout(Duration::from_secs(5), accept_async_with_config(client, Some(config()))).await??;
    loop {
        tokio::select! {
            frame = inbound.next() => match frame.transpose()? {
                Some(m @ (Message::Text(_) | Message::Binary(_))) => timeout(Duration::from_secs(5), outbound.send(m)).await??,
                Some(Message::Ping(_)) => inbound.flush().await?,
                None | Some(Message::Close(_)) => break,
                _ => {},
            },
            frame = outbound.next() => match frame.transpose()? {
                Some(m @ (Message::Text(_) | Message::Binary(_))) => timeout(Duration::from_secs(5), inbound.send(m)).await??,
                Some(Message::Ping(_)) => outbound.flush().await?,
                None | Some(Message::Close(_)) => break,
                _ => {},
            },
        }
    }
    Ok(())
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let listen: SocketAddr = args.next().ok_or("missing listener")?.parse()?;
    let upstream: SocketAddr = args.next().ok_or("missing upstream")?.parse()?;
    if !listen.ip().is_loopback() || !upstream.ip().is_loopback() {
        return Err("lab accepts loopback only".into());
    }
    let token = std::env::var("SNOWLUMA_UPSTREAM_TOKEN").map_err(|_| "upstream credential required")?;
    if token.is_empty() || token.bytes().any(|b| !b.is_ascii_graphic()) {
        return Err("invalid upstream credential".into());
    }
    let mut authorization = HeaderValue::from_str(&format!("Bearer {token}"))
        .map_err(|_| "invalid upstream credential")?;
    authorization.set_sensitive(true);
    let listener = TcpListener::bind(listen).await?;
    println!("ready");
    loop {
        let (client, _) = listener.accept().await?;
        let authorization = authorization.clone();
        tokio::spawn(async move { let _ = relay(client, upstream, authorization).await; });
    }
}
