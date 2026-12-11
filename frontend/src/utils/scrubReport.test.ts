import { describe, expect, it } from 'vitest';
import { scrubEvent, scrubText } from './scrubReport';

describe('scrubEvent', () => {
  it('keeps the page path and drops the query, headers, user and breadcrumbs', () => {
    const event = scrubEvent({
      request: {
        url: 'https://example.com/reset-password?token=abc#top',
        headers: { Referer: 'https://example.com/?code=1' },
      },
      user: { email: 'farmer@example.com' },
      extra: { form: 'x' },
      breadcrumbs: [{ message: 'x' }],
      exception: { values: [{ value: 'no listing for farmer@example.com, 077 123 4567' }] },
    });
    expect(event).toEqual({
      request: { url: 'https://example.com/reset-password' },
      exception: { values: [{ value: 'no listing for [email], [phone]' }] },
    });
  });

  it('removes tokens written into a message', () => {
    expect(scrubText('GET /x?token=s3cr3t failed')).toBe('GET /x?token=[removed] failed');
  });
});
