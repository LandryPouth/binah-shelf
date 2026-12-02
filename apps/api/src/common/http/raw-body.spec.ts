import { PassThrough } from 'node:stream';
import type { ServerResponse } from 'node:http';
import { type RawBodyRequest, rawBodyFor } from './raw-body.js';

/** A request stream with the fields the reader reads, the body written by the test. */
function request(headers: Record<string, string> = {}, url = '/hook'): RawBodyRequest & PassThrough {
  return Object.assign(new PassThrough(), { method: 'POST', url, headers }) as unknown as RawBodyRequest & PassThrough;
}

function response() {
  const headers = new Map<string, unknown>();
  const res = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    body: '',
    setHeader: (name: string, value: unknown) => headers.set(name.toLowerCase(), value),
    getHeader: (name: string) => headers.get(name.toLowerCase()),
    end(chunk?: string) {
      this.body = chunk ?? '';
      this.writableEnded = true;
    },
  };
  return res as typeof res & ServerResponse;
}

const read = rawBodyFor(['/hook'], 10);
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('rawBodyFor', () => {
  it('keeps the exact bytes of a POST to a listed path, then calls next', async () => {
    const req = request({ 'content-length': '7' }, '/hook/?x=1');
    const next = vi.fn();
    read(req, response(), next);
    req.end(Buffer.from('{"a":1}'));
    await settle();
    expect(next).toHaveBeenCalledOnce();
    expect(Buffer.isBuffer(req.body) && req.body.toString()).toBe('{"a":1}');
  });

  it('leaves other paths and methods to the JSON parser', () => {
    const next = vi.fn();
    read(request({}, '/v1/hook'), response(), next);
    read(Object.assign(request(), { method: 'GET' }), response(), next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('a chunked body over the limit with no Content-Length: 413, nothing kept, next never called', async () => {
    const req = request({ 'transfer-encoding': 'chunked' });
    const res = response();
    const next = vi.fn();
    read(req, res, next);
    req.write(Buffer.from('123456'));
    req.write(Buffer.from('7890ab'));
    req.end(Buffer.from('cd'));
    await settle();
    expect(res.statusCode).toBe(413);
    expect(JSON.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(res.getHeader('connection')).toBe('close');
    expect(next).not.toHaveBeenCalled();
    expect(req.body).toBeUndefined();
  });

  it('a declared Content-Length over the limit: 413 before reading', () => {
    const res = response();
    read(request({ 'content-length': '11' }), res, vi.fn());
    expect(res.statusCode).toBe(413);
  });

  it('a compressed body: 415', () => {
    const res = response();
    read(request({ 'content-encoding': 'gzip' }), res, vi.fn());
    expect(res.statusCode).toBe(415);
  });

  it('a stream error (the client went away): 400 once, next never called', async () => {
    const req = request({ 'transfer-encoding': 'chunked' });
    const res = response();
    const next = vi.fn();
    read(req, res, next);
    req.write(Buffer.from('12'));
    req.destroy(new Error('aborted'));
    await settle();
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error.code).toBe('BAD_REQUEST');
    expect(next).not.toHaveBeenCalled();
  });
});
