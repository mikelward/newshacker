import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { useEffect, useLayoutEffect } from 'react';
import { ScrollToTop } from './ScrollToTop';

function NavigateOnMount({ to }: { to: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigate(to);
  }, [navigate, to]);
  return null;
}

describe('<ScrollToTop>', () => {
  let scrollToSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scrollToSpy = vi.fn();
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      writable: true,
      value: scrollToSpy,
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scrolls to top on forward navigation to a new pathname', () => {
    render(
      <MemoryRouter initialEntries={['/top']}>
        <ScrollToTop />
        <Routes>
          <Route path="/top" element={<NavigateOnMount to="/item/1" />} />
          <Route path="/item/:id" element={<div>item</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
  });

  it('scrolls to top before the new page is laid out', () => {
    // The browser snapshots the new screen for the slide right after
    // React's layout effects (PageTransition). Scrolling later, in a
    // passive effect, made the page jump once the slide had finished.
    let scrolledByLayout: boolean | undefined;
    function Item() {
      useLayoutEffect(() => {
        scrolledByLayout = scrollToSpy.mock.calls.length > 0;
      }, []);
      return <div>item</div>;
    }
    render(
      <MemoryRouter initialEntries={['/top']}>
        <ScrollToTop />
        <Routes>
          <Route path="/top" element={<NavigateOnMount to="/item/1" />} />
          <Route path="/item/:id" element={<Item />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(scrolledByLayout).toBe(true);
  });

  it('scrolls to top on a PUSH to the same pathname', () => {
    // Regression: the effect used to be keyed on pathname, so tapping
    // a link to the page you're already on (new history entry, same
    // path, still PUSH) left the page scrolled down.
    function GoTop() {
      const navigate = useNavigate();
      return <button onClick={() => navigate('/top')}>go-top</button>;
    }
    render(
      <MemoryRouter initialEntries={['/top']}>
        <ScrollToTop />
        <GoTop />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('go-top')); // POP → PUSH
    scrollToSpy.mockClear();
    fireEvent.click(screen.getByText('go-top')); // PUSH → PUSH, same path
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
  });

  it('does not scroll on POP (back/forward) navigation', () => {
    render(
      <MemoryRouter
        initialEntries={['/top', '/item/1']}
        initialIndex={1}
      >
        <ScrollToTop />
        <Routes>
          <Route path="/top" element={<div>top</div>} />
          <Route path="/item/:id" element={<div>item</div>} />
        </Routes>
      </MemoryRouter>,
    );
    // Initial render is a POP from the MemoryRouter's perspective, so no scroll.
    expect(scrollToSpy).not.toHaveBeenCalled();
  });
});
