// The fake Open Dental behind a real local HTTP server, so the real binary can be run against it.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fakeOd } from './fake-od.js';
import type { FakeOdOptions } from './fake-od.js';

export interface FakeServer {
  readonly url: string;
  readonly methods: string[];
  readonly close: () => Promise<void>;
}

export async function serveFakeOd(options: FakeOdOptions): Promise<FakeServer> {
  const od = fakeOd(options);
  const methods: string[] = [];
  const server = createServer((req, res) => {
    methods.push(req.method ?? '');
    const headers: Record<string, string> = {};
    if (req.headers.authorization !== undefined) headers['Authorization'] = req.headers.authorization;
    od.transport(`http://127.0.0.1${req.url ?? '/'}`, headers).then((reply) => {
      res.writeHead(reply.status, { 'Content-Type': 'application/json' });
      res.end(reply.body);
    }, () => {
      res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/api/v1`, methods, close: () => new Promise((resolve) => server.close(() => resolve())) };
}
