import { describe, expect, it, vi } from 'vitest';
import { isRateLimited, normalizeIp } from './rateLimit';

describe('isRateLimited', () => {
  it('blocks after the limit within the window and recovers after it', () => {
    expect(isRateLimited('k', 2, 1000, 0)).toBe(false);
    expect(isRateLimited('k', 2, 1000, 1)).toBe(false);
    expect(isRateLimited('k', 2, 1000, 2)).toBe(true);
    expect(isRateLimited('k', 2, 1000, 2000)).toBe(false);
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

  it('keys an IPv4-mapped address on its IPv4 address, written either way, from 0.0.0.0 to 255.255.255.255', () => {
    expect(normalizeIp('::ffff:8.8.8.8')).toBe('8.8.8.8');
    expect(normalizeIp('::FFFF:0808:0808')).toBe('8.8.8.8');
    // Every byte over 127, so each keeps its high bit.
    expect(normalizeIp('::ffff:128.129.130.131')).toBe('128.129.130.131');
    // Unlike `::/96`, the mapped prefix has no exception at its low end.
    expect(normalizeIp('::ffff:0.0.0.0')).toBe('0.0.0.0');
    expect(normalizeIp('::ffff:0:1')).toBe('0.0.0.1');
    expect(normalizeIp('::ffff:255.255.255.255')).toBe('255.255.255.255');
    // The longest way to write an address: 45 characters.
    expect(normalizeIp('0000:0000:0000:0000:0000:ffff:255.255.255.255')).toBe('255.255.255.255');
  });

  it('keys an IPv4-compatible address on its IPv4 address, written either way, from 0.0.0.2 to 255.255.255.255', () => {
    expect(normalizeIp('::1.2.3.4')).toBe('1.2.3.4');
    expect(normalizeIp('::102:304')).toBe('1.2.3.4');
    expect(normalizeIp('::1.2.0.1')).toBe('1.2.0.1');
    expect(normalizeIp('::0.1.0.0')).toBe('0.1.0.0');
    // The lowest IPv4-compatible address past `::1`.
    expect(normalizeIp('::0.0.0.2')).toBe('0.0.0.2');
    expect(normalizeIp('::255.255.255.255')).toBe('255.255.255.255');
    // Each 16-bit half at `ffff` while the other is at 0, below `::/96`'s exception.
    expect(normalizeIp('::255.255.0.0')).toBe('255.255.0.0');
    expect(normalizeIp('::0.0.255.255')).toBe('0.0.255.255');
  });

  it('keys an address whose `::` stands for groups among its first four on those four', () => {
    expect(normalizeIp('1::4:5:6:7:8')).toBe('1:0:0:4::/64');
  });

  it('keys an address that differs from `::ffff:0:0/96` in any one of its first six groups on its /64', () => {
    expect(normalizeIp('1:0:0:0:0:ffff:808:808')).toBe('1:0:0:0::/64');
    expect(normalizeIp('0:1:0:0:0:ffff:808:808')).toBe('0:1:0:0::/64');
    expect(normalizeIp('0:0:1:0:0:ffff:808:808')).toBe('0:0:1:0::/64');
    expect(normalizeIp('0:0:0:1:0:ffff:808:808')).toBe('0:0:0:1::/64');
    expect(normalizeIp('::1:ffff:808:808')).toBe('0:0:0:0::/64');
    expect(normalizeIp('::fffe:808:808')).toBe('0:0:0:0::/64');
  });

  it('keys an address that differs from `::/96` in any one of its first six groups on its /64', () => {
    expect(normalizeIp('1::808:808')).toBe('1:0:0:0::/64');
    expect(normalizeIp('0:1::808:808')).toBe('0:1:0:0::/64');
    expect(normalizeIp('0:0:1::808:808')).toBe('0:0:1:0::/64');
    expect(normalizeIp('0:0:0:1::808:808')).toBe('0:0:0:1::/64');
    expect(normalizeIp('::1:0:808:808')).toBe('0:0:0:0::/64');
    expect(normalizeIp('::1:808:808')).toBe('0:0:0:0::/64');
  });

  it('leaves text that is not an IPv6 address alone', () => {
    expect(normalizeIp('fe80::1%eth0')).toBe('fe80::1%eth0');
    // Text that ends a URL's host, `]`, then lets the rest of the URL parse.
    expect(normalizeIp('::1]@[2001:db8::5')).toBe('::1]@[2001:db8::5');
    expect(normalizeIp('::1]/1')).toBe('::1]/1');
    expect(normalizeIp('::1]#1')).toBe('::1]#1');
    expect(normalizeIp('::1]?1')).toBe('::1]?1');
    expect(normalizeIp('::1]\\1')).toBe('::1]\\1');
    // A URL's parser strips a tab, line feed or carriage return anywhere in it.
    expect(normalizeIp('\t::1')).toBe('\t::1');
    expect(normalizeIp('::1\n')).toBe('::1\n');
    expect(normalizeIp('::\r1')).toBe('::\r1');
    expect(normalizeIp('1::2::3')).toBe('1::2::3');
    expect(normalizeIp('::ffff:01.2.3.4')).toBe('::ffff:01.2.3.4');
    expect(normalizeIp('1:2:3:4:5:6:7:8:9')).toBe('1:2:3:4:5:6:7:8:9');
    expect(normalizeIp('1:2:3:4:5:6:7')).toBe('1:2:3:4:5:6:7');
    expect(normalizeIp('::ffff:1.2.3.256')).toBe('::ffff:1.2.3.256');
    expect(normalizeIp('::ffff:1.2.3')).toBe('::ffff:1.2.3');
  });

  it('keys other mixed-notation addresses on their /64', () => {
    expect(normalizeIp('2001:db8:1:2:3:4:1.2.3.4')).toBe('2001:db8:1:2::/64');
  });

  it('keys `::` and `::1`, written either way, on their /64', () => {
    expect(normalizeIp('::')).toBe('0:0:0:0::/64');
    expect(normalizeIp('::1')).toBe('0:0:0:0::/64');
    expect(normalizeIp('::0.0.0.1')).toBe('0:0:0:0::/64');
  });
});
