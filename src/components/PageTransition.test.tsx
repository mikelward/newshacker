import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  BrowserRouter,
  Link,
  MemoryRouter,
  Route,
  Routes,
  useSearchParams,
} from 'react-router';
import { useState } from 'react';
import { PageTransition } from './PageTransition';

type Update = () => unknown;

// jsdom has no view transitions. A stand-in that runs the update at
// once lets React go through its view-transition path, and records
// each one React starts.
function fakeStartViewTransition(arg: Update | { update: Update }) {
  const update = typeof arg === 'function' ? arg : arg.update;
  const done = Promise.resolve(update());
  return {
    finished: done,
    ready: done,
    updateCallbackDone: done,
    skipTransition: () => {},
    types: new Set<string>(),
  };
}

function Search() {
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState('');
  return (
    <div>
      <input
        aria-label="Search"
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setParams({ q: e.target.value }, { replace: true });
        }}
      />
      <p>query: {params.get('q') ?? ''}</p>
    </div>
  );
}

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/top']}>
      <PageTransition>
        <main>
          <Routes>
            <Route path="/top" element={<Link to="/item/1">a story</Link>} />
            <Route path="/item/:id" element={<p>the thread</p>} />
            <Route path="/search" element={<Search />} />
          </Routes>
        </main>
      </PageTransition>
    </MemoryRouter>,
  );
}

describe('<PageTransition>', () => {
  let start: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    start = vi.fn(fakeStartViewTransition);
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      writable: true,
      value: start,
    });
  });
  afterEach(() => {
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it('animates opening a story', async () => {
    renderApp();
    await act(async () => {
      fireEvent.click(screen.getByText('a story'));
    });
    expect(await screen.findByText('the thread')).toBeInTheDocument();
    expect(start).toHaveBeenCalled();
  });

  it('turns the slide off for Back', async () => {
    // On phones the browser draws its own back-swipe animation, and a
    // forward slide would point the wrong way. global.css turns the
    // slide off for a page marked as moving through history.
    window.history.replaceState(null, '', '/top');
    render(
      <BrowserRouter>
        <PageTransition>
          <main>
            <Routes>
              <Route path="/top" element={<Link to="/item/1">a story</Link>} />
              <Route path="/item/:id" element={<p>the thread</p>} />
            </Routes>
          </main>
        </PageTransition>
      </BrowserRouter>,
    );
    await act(async () => {
      fireEvent.click(screen.getByText('a story'));
    });
    await screen.findByText('the thread');
    expect(start).toHaveBeenCalled();
    expect(document.documentElement.dataset.nhPageNav).toBe('forward');
    const popped = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    );
    await act(async () => {
      window.history.back();
      await popped;
    });
    expect(await screen.findByText('a story')).toBeInTheDocument();
    expect(document.documentElement.dataset.nhPageNav).toBe('history');
  });
});

describe('<PageTransition> on Search', () => {
  it('keeps the page as the query in the URL changes', async () => {
    render(
      <MemoryRouter initialEntries={['/search']}>
        <PageTransition>
          <main>
            <Routes>
              <Route path="/search" element={<Search />} />
            </Routes>
          </main>
        </PageTransition>
      </MemoryRouter>,
    );
    const box = screen.getByLabelText('Search');
    box.focus();
    await act(async () => {
      fireEvent.change(box, { target: { value: 'rust' } });
    });
    expect(await screen.findByText('query: rust')).toBeInTheDocument();
    expect(screen.getByLabelText('Search')).toHaveValue('rust');
    expect(screen.getByLabelText('Search')).toHaveFocus();
  });
});
