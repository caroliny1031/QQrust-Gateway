'use strict';
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { resolve } = require('node:path');
const WS = require(resolve(process.argv[2]));
const executable = process.argv[3];
const args = ['127.0.0.1:13001', '127.0.0.1:13002'];
const key = 'SNOWLUMA_UPSTREAM_TOKEN';
const env = {...process.env};
delete env[key];
let accepted = 0;
let rejected = 0;
let received = 0;
const mock = new WS.Server({host: '127.0.0.1', port: 13002, verifyClient: ({req}) => {
  const valid = req.headers.authorization === 'Bearer test-correct';
  if (valid) accepted++; else rejected++;
  return valid;
}});
mock.on('connection', socket => socket.on('message', (data, binary) => {
  received++;
  socket.send(data, {binary});
}));

async function connect(token, valid) {
  const relay = spawn(executable, args, {env: {...env, [key]: token}, stdio: ['ignore', 'pipe', 'pipe']});
  const exited = once(relay, 'exit');
  let stderr = '';
  relay.stderr.on('data', part => { stderr += part; });
  let socket;
  try {
    await Promise.race([once(relay.stdout, 'data'), exited.then(() => { throw Error('relay exited before listening'); })]);
    socket = new WS('ws://127.0.0.1:13001', {handshakeTimeout: 3000});
    if (valid) {
      await once(socket, 'open');
      const message = once(socket, 'message');
      socket.send('authenticated message');
      assert.equal((await message)[0].toString(), 'authenticated message');
    } else {
      await assert.rejects(once(socket, 'open'));
    }
  } finally {
    socket?.terminate();
    relay.kill();
    await exited;
    assert.equal(stderr.includes(token), false);
  }
}

(async () => {
  await once(mock, 'listening');
  const missing = spawnSync(executable, args, {env, encoding: 'utf8', timeout: 3000});
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /upstream credential required/);
  assert.equal(missing.stdout, '');
  assert.equal(accepted + rejected, 0);
  console.log('missing credential: refused to start');
  await connect('test-wrong', false);
  assert.equal(rejected, 1);
  assert.equal(accepted + received, 0);
  console.log('wrong credential: upstream rejected, no data forwarded');
  await connect('test-correct', true);
  assert.equal(accepted, 1);
  assert.equal(received, 1);
  console.log('correct credential: handshake and message round trip passed');
})().then(() => mock.close(), err => { console.error(err); process.exit(1); });
