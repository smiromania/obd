#!/usr/bin/env node
// Links the Bord web app to a Wi-Fi OBD adapter. No dependencies.
// Usage: node bridge.mjs [adapter host] [adapter port] [local port]
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { connect } from 'node:net'

const [host = '192.168.0.10', port = '35000', local = '3535'] = process.argv.slice(2)
const ALLOWED = /^(https:\/\/obd\.ionelul\.com|http:\/\/localhost(:\d+)?)$/

const server = createServer((_, res) => res.writeHead(426).end('WebSocket only'))
let busy = false

server.on('upgrade', (req, ws) => {
  const key = req.headers['sec-websocket-key']
  // Only the app itself may use the bridge, not any page open in the browser.
  if (!key || !ALLOWED.test(req.headers.origin ?? '') || busy) return ws.end(`HTTP/1.1 ${busy ? '409 Conflict' : '403 Forbidden'}\r\n\r\n`)
  busy = true
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  const car = connect(Number(port), host)
  let buf = Buffer.alloc(0)
  let up = false

  const frame = (data, op = 1) => {
    const head = data.length < 126 ? Buffer.from([0x80 | op, data.length]) : Buffer.from([0x80 | op, 126, data.length >> 8, data.length & 255])
    return Buffer.concat([head, data])
  }
  const end = (why) => {
    if (busy) console.log('Closed:', why)
    busy = false
    car.destroy()
    ws.destroy()
  }
  car.setNoDelay(true)
  car.setTimeout(8000, () => !up && end('adapter not reachable'))
  car.on('connect', () => {
    up = true
    car.setTimeout(0)
    ws.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
    console.log(`Connected to ${host}:${port}`)
  })
  car.on('data', (d) => {
    for (let i = 0; i < d.length; i += 4096) ws.write(frame(d.subarray(i, i + 4096), 2))
  })
  car.on('error', (e) => end(e.message))
  car.on('close', () => end('adapter'))
  ws.on('error', () => end('browser'))
  ws.on('close', () => end('browser'))
  ws.on('data', (d) => {
    buf = Buffer.concat([buf, d])
    while (buf.length >= 6) {
      const op = buf[0] & 15
      const len = buf[1] & 127
      // The app only sends short masked frames.
      if (len > 125 || !(buf[1] & 128)) return end('unexpected frame')
      if (buf.length < 6 + len) return
      const mask = buf.subarray(2, 6)
      const data = Buffer.from(buf.subarray(6, 6 + len).map((b, i) => b ^ mask[i % 4]))
      buf = buf.subarray(6 + len)
      if (op === 8) return end('browser')
      if (op === 9) ws.write(frame(data, 10))
      if (op === 1 || op === 2) car.write(data)
    }
  })
})
server.listen(Number(local), '127.0.0.1', () => console.log(`Bridge ready on ws://localhost:${local}, adapter ${host}:${port}`))
