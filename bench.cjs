'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { performance } = require('node:perf_hooks');
const { resolve } = require('node:path');
const WS = require(resolve(process.argv[2]));
const target = 'ws://127.0.0.1:13002';
const input = 'ws://127.0.0.1:13001';

function rss(pid) {
  return Number(readFileSync(`/proc/${pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+)/m)[1]) / 1024;
}

async function run(label, executable, args) {
  const child = spawn(executable, args, {env: {...process.env, SNOWLUMA_UPSTREAM_TOKEN: 'mock'}, stdio: ['ignore', 'pipe', 'inherit']});
  const exit = once(child, 'exit');
  const samples = [];
  let peak = 0;
  let monitor;
  try {
    await Promise.race([once(child.stdout, 'data'), exit.then(() => { throw Error('relay exited early'); })]);
    const idle = rss(child.pid);
    monitor = setInterval(() => { peak = Math.max(peak, rss(child.pid)); }, 5);
    const client = new WS(input);
    await once(client, 'open');
    const warmup = once(client, 'message');
    client.send('warmup');
    assert.equal((await warmup)[0].toString(), 'warmup');
    const count = 256;
    for (let round = 0; round < 10; round++) {
      const payloads = Array.from({length: count}, (_, i) => i % 2 === 0
        ? JSON.stringify({post_type:'message', message_id: round * count + i, message:'x'.repeat(512)})
        : Buffer.alloc(1024, i));
      const sent = [];
      let received = 0;
      await new Promise((ok, fail) => {
        const handler = (data, binary) => {
          try {
            const expected = payloads[received];
            assert.equal(binary, Buffer.isBuffer(expected));
            assert.deepEqual(data, Buffer.from(expected));
            const ms = performance.now() - sent[received++];
            if (round > 0) samples.push(ms);
            if (received === count) { client.off('message', handler); ok(); }
          } catch (err) { client.off('message', handler); fail(err); }
        };
        client.on('message', handler);
        for (const payload of payloads) { sent.push(performance.now()); client.send(payload); }
      });
    }
    const closed = once(client, 'close');
    for (const upstream of mock.clients) upstream.terminate();
    await closed;
    const next = new WS(input);
    await once(next, 'open');
    const reply = once(next, 'message');
    next.send('after reconnect');
    assert.equal((await reply)[0].toString(), 'after reconnect');
    next.terminate();
    samples.sort((a, b) => a - b);
    console.log(JSON.stringify({label, verified:2560, reconnect:true, idle_MiB:+idle.toFixed(2), peak_MiB:+peak.toFixed(2), p95_ms:+samples[Math.ceil(samples.length * 0.95) - 1].toFixed(2)}));
  } finally {
    clearInterval(monitor);
    child.kill('SIGTERM');
    await exit;
  }
}

const mock = new WS.Server({ host:'127.0.0.1', port:13002, verifyClient: ({req}) => req.headers.authorization === 'Bearer mock' });
mock.on('connection', socket => socket.on('message', (data, binary) => socket.send(data, {binary})));
(async () => {
  await once(mock, 'listening');
  await run('Node', process.execPath, [process.argv[3]]);
  await run('Rust', process.argv[4], ['127.0.0.1:13001', new URL(target).host]);
})().then(() => mock.close(), err => { console.error(err); process.exit(1); });
