import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useHotFeedItems } from './useHotFeedItems';

function newClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0, networkMode: 'always' },
    },
  });
}

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

describe('useHotFeedItems', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('degrades to /top when /new fails instead of rendering empty', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('topstories.json')) {
        return new Response(JSON.stringify([101]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('newstories.json')) {
        return new Response('upstream error', { status: 500 });
      }
      if (url.includes('/api/items')) {
        return new Response(
          JSON.stringify([
            {
              id: 101,
              type: 'story',
              title: 'Hot Surviving Story',
              by: 'alice',
              score: 250,
              time: Math.floor(Date.now() / 1000),
              descendants: 40,
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/item/101.json')) {
        return new Response(
          JSON.stringify({
            id: 101,
            type: 'story',
            title: 'Hot Surviving Story',
            by: 'alice',
            score: 250,
            time: Math.floor(Date.now() / 1000),
            descendants: 40,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const client = newClient();
    const { result } = renderHook(() => useHotFeedItems(() => true), {
      wrapper: wrapperFor(client),
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
      expect(result.current.items).toHaveLength(1);
    });
    expect(result.current.isError).toBe(false);
    expect(result.current.items[0]?.id).toBe(101);
  });
});
