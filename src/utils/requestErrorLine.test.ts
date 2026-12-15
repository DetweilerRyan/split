import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { requestErrorLine } from './requestErrorLine';

const route = {
  path: '/orders/42',
  routePath: '/orders/[order]',
  routeType: 'render',
  method: 'GET',
} as const;

/** An error with the stack it would print, fixed so the expected line can name it. */
function withStack<E extends Error>(error: E, stack: string): E {
  Object.defineProperty(error, 'stack', { value: stack });
  return error;
}

class CouponExpiredError extends Error {
  override readonly name = 'CouponExpiredError';
}

describe('requestErrorLine', () => {
  it('logs the error, its digest and the route as one line of JSON', () => {
    const error = Object.assign(
      withStack(new CouponExpiredError('Coupon "SPRING" expired.'), 'CouponExpiredError: at a'),
      { digest: '2913467' },
    );

    const line = requestErrorLine(error, route);

    expect(line).not.toContain('\n');
    expect(JSON.parse(line)).toStrictEqual({
      name: 'CouponExpiredError',
      message: 'Coupon "SPRING" expired.',
      stack: 'CouponExpiredError: at a',
      digest: '2913467',
      causes: [],
      path: '/orders/42',
      routePath: '/orders/[order]',
      routeType: 'render',
      method: 'GET',
    });
  });

  it('logs each cause the error wraps, outermost first', () => {
    const timeout = withStack(new Error('The fare service timed out.'), 'Error: at c');
    const lookup = withStack(
      new TypeError('Could not read fare "F-12".', { cause: timeout }),
      'TypeError: at b',
    );
    const error = withStack(new Error('Could not price the order.', { cause: lookup }), 'at a');

    expect(JSON.parse(requestErrorLine(error, route))).toMatchObject({
      causes: [
        { name: 'TypeError', message: 'Could not read fare "F-12".', stack: 'TypeError: at b' },
        { name: 'Error', message: 'The fare service timed out.', stack: 'Error: at c' },
      ],
    });
  });

  it('ends the causes at one that repeats an earlier error, so a cycle ends', () => {
    const inner = new Error('inner');
    const outer = new Error('outer', { cause: inner });
    inner.cause = outer;

    expect(JSON.parse(requestErrorLine(outer, route))).toMatchObject({
      message: 'outer',
      causes: [{ name: 'Error', message: 'inner' }],
    });
  });

  it('logs a thrown value that is not an Error by its type and text', () => {
    expect(JSON.parse(requestErrorLine('the queue is full', route))).toStrictEqual({
      name: 'string',
      message: 'the queue is full',
      causes: [],
      ...route,
    });
  });

  it('logs a cause that is not an Error by its type and text, and ends the chain there', () => {
    const error = withStack(new Error('Could not send the receipt.', { cause: 503 }), 'at a');

    expect(JSON.parse(requestErrorLine(error, route))).toMatchObject({
      causes: [{ name: 'number', message: '503' }],
    });
  });

  it('leaves out a digest the error lacks, and a cause it sets to undefined', () => {
    const error = withStack(new Error('No seat was free.', { cause: undefined }), 'at a');

    expect(JSON.parse(requestErrorLine(error, route))).toStrictEqual({
      name: 'Error',
      message: 'No seat was free.',
      stack: 'at a',
      causes: [],
      ...route,
    });
  });

  it('writes a digest that is not a string as text', () => {
    const error = Object.assign(withStack(new Error('Render failed.'), 'at a'), { digest: 42 });

    expect(JSON.parse(requestErrorLine(error, route))).toMatchObject({ digest: '42' });
  });
  it('logs a thrown object with no prototype as JSON, without throwing', () => {
    const thrown: unknown = Object.assign(Object.create(null), { code: 'E_FULL' });

    expect(JSON.parse(requestErrorLine(thrown, route))).toStrictEqual({
      name: 'object',
      message: '{"code":"E_FULL"}',
      causes: [],
      ...route,
    });
  });

  it('logs a null cause as null', () => {
    const error = withStack(new Error('Could not send the receipt.', { cause: null }), 'at a');

    expect(JSON.parse(requestErrorLine(error, route))).toMatchObject({
      causes: [{ name: 'null', message: 'null' }],
    });
  });

  it('logs a plain-object cause as JSON, and one JSON can’t write by its tag', () => {
    const plain = withStack(new Error('Plain.', { cause: { status: 409 } }), 'at a');
    const withBigint = { size: BigInt(10) };
    const unwritable = withStack(new Error('Unwritable.', { cause: withBigint }), 'at a');

    expect(JSON.parse(requestErrorLine(plain, route))).toMatchObject({
      causes: [{ name: 'object', message: '{"status":409}' }],
    });
    expect(JSON.parse(requestErrorLine(unwritable, route))).toMatchObject({
      causes: [{ name: 'object', message: '[object Object]' }],
    });
    const silent = withStack(new Error('Silent.', { cause: { toJSON: () => undefined } }), 'at a');
    expect(JSON.parse(requestErrorLine(silent, route))).toMatchObject({
      causes: [{ name: 'object', message: '[object Object]' }],
    });
  });

  it('logs the errors an AggregateError gathers, each with its causes', () => {
    const timeout = withStack(new Error('The fare service timed out.'), 'at c');
    const first = withStack(new TypeError('Fare "F-1" is unreadable.'), 'at b1');
    const second = withStack(new Error('Fare "F-2" failed.', { cause: timeout }), 'at b2');
    const error = withStack(new AggregateError([first, second], 'Two fares failed.'), 'at a');

    expect(JSON.parse(requestErrorLine(error, route))).toStrictEqual({
      name: 'AggregateError',
      message: 'Two fares failed.',
      stack: 'at a',
      errors: [
        { name: 'TypeError', message: 'Fare "F-1" is unreadable.', stack: 'at b1', causes: [] },
        {
          name: 'Error',
          message: 'Fare "F-2" failed.',
          stack: 'at b2',
          causes: [{ name: 'Error', message: 'The fare service timed out.', stack: 'at c' }],
        },
      ],
      causes: [],
      ...route,
    });
  });

  it('logs an error from another realm as an error, with its cause', () => {
    const error: unknown = runInNewContext(
      'new RangeError("Seat 99 is out of range.", { cause: new Error("Row 9 has 8 seats.") })',
    );

    expect(JSON.parse(requestErrorLine(error, route))).toMatchObject({
      name: 'RangeError',
      message: 'Seat 99 is out of range.',
      causes: [{ name: 'Error', message: 'Row 9 has 8 seats.' }],
    });
  });

  it("logs the request's path without its query, so the line shows which page failed", () => {
    const line = requestErrorLine(new Error('Render failed.'), {
      ...route,
      path: '/orders/42?coupon=SPRING&tab=items',
    });

    expect(JSON.parse(line)).toMatchObject({ path: '/orders/42' });
  });

  it('logs the details a route that handles the error gives', () => {
    const line = requestErrorLine(new Error('Pricing failed.'), route, {
      orderId: '42',
      coupon: 'SPRING',
    });

    expect(line).not.toContain('\n');
    expect(JSON.parse(line)).toMatchObject({
      message: 'Pricing failed.',
      path: '/orders/42',
      details: { orderId: '42', coupon: 'SPRING' },
    });
  });

  it('logs each of an AggregateError’s equal primitive errors, and each equal primitive cause', () => {
    const error = withStack(new AggregateError(['x', 'x'], 'Two refusals.'), 'at a');
    const first = withStack(new Error('First.', { cause: 'x' }), 'at b');
    const second = withStack(new Error('Second.', { cause: 'x' }), 'at c');
    const both = withStack(new AggregateError([first, second], 'Both.'), 'at d');

    expect(JSON.parse(requestErrorLine(error, route))).toMatchObject({
      errors: [
        { name: 'string', message: 'x', causes: [] },
        { name: 'string', message: 'x', causes: [] },
      ],
    });
    expect(JSON.parse(requestErrorLine(both, route))).toMatchObject({
      errors: [
        { message: 'First.', causes: [{ name: 'string', message: 'x' }] },
        { message: 'Second.', causes: [{ name: 'string', message: 'x' }] },
      ],
    });
  });

  it('logs what a throwing getter threw in place of its value, without throwing', () => {
    const error = withStack(new Error('Outer.'), 'at a');
    Object.defineProperty(error, 'cause', {
      get: () => {
        throw new Error('No cause here.');
      },
    });
    Object.defineProperty(error, 'name', {
      get: () => {
        throw new Error('No name here.');
      },
    });

    expect(JSON.parse(requestErrorLine(error, route))).toMatchObject({
      name: '(reading "name" threw: No name here.)',
      message: 'Outer.',
      causes: [{ name: 'string', message: '(reading "cause" threw: No cause here.)' }],
    });
  });

  it('logs a value whose type tag throws to read by its type and JSON, without throwing', () => {
    const thrown: unknown = Object.defineProperty({ code: 7 }, Symbol.toStringTag, {
      get: () => {
        throw new Error('Unreadable.');
      },
    });

    expect(JSON.parse(requestErrorLine(thrown, route))).toMatchObject({
      name: 'object',
      message: '{"code":7}',
    });
  });
});
