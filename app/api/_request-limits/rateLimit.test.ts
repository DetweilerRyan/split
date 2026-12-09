import { describe, expect, it, vi } from 'vitest';
import { isRateLimited, normalizeIp } from './rateLimit';

describe('isRateLimited', () => {
  it('blocks after the limit within the window and recovers after it', () => {
    expect(isRateLimited('k', 2, 1000, 0)).toBe(false);
    expect(isRateLimited('k', 2, 1000, 1)).toBe(false);
    expect(isRateLimited('k', 2, 1000, 2)).toBe(true);
    expect(isRateLimited('k', 2, 1000, 2000)).toBe(false);
  });

  it('lets a hit leave the window once exactly `windowMs` has passed', () => {
    expect(isRateLimited('edge', 1, 1000, 0)).toBe(false);
    expect(isRateLimited('edge', 1, 1000, 999)).toBe(true);
    expect(isRateLimited('edge', 1, 1000, 1000)).toBe(false);
  });

  it("doesn't count a refused call toward the window", () => {
    expect(isRateLimited('refused', 1, 1000, 0)).toBe(false);
    expect(isRateLimited('refused', 1, 1000, 500)).toBe(true);
    expect(isRateLimited('refused', 1, 1000, 1000)).toBe(false);
  });

  it('keeps at most 1000 keys, forgetting idle ones first and then the oldest', async () => {
    // A fresh module, so no other test's keys are in it.
    vi.resetModules();
    const { isRateLimited: limited } = await import('./rateLimit');
    for (let i = 0; i < 998; i++) limited(`ip-${i}`, 1, 1000, 5000);
    limited('idle-a', 1, 1000, 0);
    limited('idle-b', 1, 1000, 0);

    // Full: the two idle keys go, though they're the newest, and the active ones stay.
    limited('new-1', 1, 1000, 5000);
    expect(limited('ip-0', 1, 1000, 5001)).toBe(true);

    // Full of active keys: the oldest, ip-0, goes, so it starts afresh.
    limited('new-2', 1, 1000, 5002);
    limited('new-3', 1, 1000, 5003);
    expect(limited('ip-0', 1, 1000, 5004)).toBe(false);
  });
});

describe('normalizeIp', () => {
  it('collapses IPv6 to /64 and leaves IPv4 alone', () => {
    expect(normalizeIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(normalizeIp('2001:DB8:1:2::1'));
    expect(normalizeIp('1.2.3.4')).toBe('1.2.3.4');
  });

  it.each([
    ['::ffff:8.8.8.8', '8.8.8.8'],
    ['::FFFF:0808:0808', '8.8.8.8'],
    // Every byte over 127, so each keeps its high bit.
    ['::ffff:128.129.130.131', '128.129.130.131'],
    // Unlike `::/96`, the mapped prefix has no exception at its low end.
    ['::ffff:0.0.0.0', '0.0.0.0'],
    ['::ffff:0:1', '0.0.0.1'],
    ['::ffff:255.255.255.255', '255.255.255.255'],
    // The longest way to write an address: 45 characters.
    ['0000:0000:0000:0000:0000:ffff:255.255.255.255', '255.255.255.255'],
  ])('keys the IPv4-mapped address %j on its IPv4 address, %j', (address, key) => {
    expect(normalizeIp(address)).toBe(key);
  });

  it.each([
    ['::1.2.3.4', '1.2.3.4'],
    ['::102:304', '1.2.3.4'],
    ['::1.2.0.1', '1.2.0.1'],
    ['::0.1.0.0', '0.1.0.0'],
    // The lowest IPv4-compatible address past `::1`.
    ['::0.0.0.2', '0.0.0.2'],
    ['::255.255.255.255', '255.255.255.255'],
    // Each 16-bit half at `ffff` while the other is at 0: a zero half alone doesn't make `::` or
    // `::1`.
    ['::255.255.0.0', '255.255.0.0'],
    ['::0.0.255.255', '0.0.255.255'],
  ])('keys the IPv4-compatible address %j on its IPv4 address, %j', (address, key) => {
    expect(normalizeIp(address)).toBe(key);
  });

  it('keys an address whose `::` stands for groups among its first four on those four', () => {
    expect(normalizeIp('1::4:5:6:7:8')).toBe('1:0:0:4::/64');
  });

  it.each([
    ['1:0:0:0:0:ffff:808:808', '1:0:0:0::/64'],
    ['0:1:0:0:0:ffff:808:808', '0:1:0:0::/64'],
    ['0:0:1:0:0:ffff:808:808', '0:0:1:0::/64'],
    ['0:0:0:1:0:ffff:808:808', '0:0:0:1::/64'],
    ['::1:ffff:808:808', '0:0:0:0::/64'],
    ['::fffe:808:808', '0:0:0:0::/64'],
  ])('keys %j, one group away from `::ffff:0:0/96`, on its /64, %j', (address, key) => {
    expect(normalizeIp(address)).toBe(key);
  });

  it.each([
    ['1::808:808', '1:0:0:0::/64'],
    ['0:1::808:808', '0:1:0:0::/64'],
    ['0:0:1::808:808', '0:0:1:0::/64'],
    ['0:0:0:1::808:808', '0:0:0:1::/64'],
    ['::1:0:808:808', '0:0:0:0::/64'],
    ['::1:808:808', '0:0:0:0::/64'],
  ])('keys %j, one group away from `::/96`, on its /64, %j', (address, key) => {
    expect(normalizeIp(address)).toBe(key);
  });

  it.each([
    // A zone, which the URL parser rejects.
    'fe80::1%eth0',
    // `]` ends a URL's host, and what follows lets the rest of the URL parse.
    '::1]@[2001:db8::5',
    '::1]/1',
    '::1]#1',
    '::1]?1',
    '::1]\\1',
    // A URL's parser strips a tab, line feed or carriage return anywhere in it.
    '\t::1',
    '::1\n',
    '::\r1',
  ])('leaves %j alone, which holds a character no IPv6 address without a zone holds', (text) => {
    expect(normalizeIp(text)).toBe(text);
  });

  it.each([
    // A second `::`.
    '1::2::3',
    // A leading zero in a dotted byte.
    '::ffff:01.2.3.4',
    // Nine groups, and seven with no `::`.
    '1:2:3:4:5:6:7:8:9',
    '1:2:3:4:5:6:7',
    // A dotted byte over 255, and only three dotted bytes.
    '::ffff:1.2.3.256',
    '::ffff:1.2.3',
  ])('leaves %j alone, which breaks a rule of how an IPv6 address is written', (text) => {
    expect(normalizeIp(text)).toBe(text);
  });

  it('keys other mixed-notation addresses on their /64', () => {
    expect(normalizeIp('2001:db8:1:2:3:4:1.2.3.4')).toBe('2001:db8:1:2::/64');
  });

  it.each(['::', '::1', '::0.0.0.1'])('keys %j, which is `::` or `::1`, on its /64', (address) => {
    expect(normalizeIp(address)).toBe('0:0:0:0::/64');
  });
});
