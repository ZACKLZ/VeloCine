import { useEffect, useState } from 'react';
import { PlayerOverlay } from './components/PlayerOverlay';
import { ProbeModal } from './components/ProbeModal';
import { TopNav } from './components/TopNav';
import { api } from './lib/api';
import { loadSavedProbeResult, runClientCapabilityProbe } from './lib/probe';
import { DetailPage } from './pages/DetailPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { LoginPage } from './pages/LoginPage';
import type { AuthUser, ClientProbeResult, EmbyItem, PlayerMode } from './types';

type ViewState =
  | { page: 'home' }
  | { page: 'library'; libraryId: string; title: string }
  | { page: 'search'; query: string }
  | { page: 'detail'; itemId: string };

export function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [view, setView] = useState<ViewState>({ page: 'home' });
  const [history, setHistory] = useState<ViewState[]>([]);
  const [probe, setProbe] = useState<ClientProbeResult | null>(() => loadSavedProbeResult());
  const [probeOpen, setProbeOpen] = useState(false);

  const [playerState, setPlayerState] = useState<{
    item: EmbyItem;
    mode: PlayerMode;
    mediaSourceId?: string;
    startTicks?: number;
    episodes?: EmbyItem[];
  } | null>(null);

  useEffect(() => {
    api
      .getMe()
      .then((res) => {
        if (res.authenticated) setUser(res.user);
      })
      .catch(() => {})
      .finally(() => setAuthChecking(false));

    // Silently initialize capability probe if never probed before
    if (!loadSavedProbeResult()) {
      runClientCapabilityProbe()
        .then(setProbe)
        .catch(() => {});
    }
  }, []);

  const navigate = (next: ViewState) => {
    setHistory((h) => [...h, view]);
    setView(next);
  };

  const goBack = () => {
    setHistory((h) => {
      if (h.length === 0) {
        setView({ page: 'home' });
        return h;
      }
      const prev = h[h.length - 1];
      setView(prev);
      return h.slice(0, -1);
    });
  };

  const handleSelectItem = (item: EmbyItem) => {
    if (item.Type === 'Episode' && item.SeriesId) {
      navigate({ page: 'detail', itemId: item.SeriesId });
      return;
    }
    navigate({ page: 'detail', itemId: item.Id });
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090d16]">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-sky-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      {!user ? (
        <LoginPage
          onSuccess={(u) => {
            setUser(u);
            setView({ page: 'home' });
          }}
        />
      ) : (
        <>
          <TopNav
            user={user}
            probe={probe}
            canGoBack={view.page !== 'home'}
            onBack={goBack}
            onGoHome={() => {
              setHistory([]);
              setView({ page: 'home' });
            }}
            onSearch={(query) => navigate({ page: 'search', query })}
            onOpenProbe={() => setProbeOpen(true)}
            onLogout={async () => {
              await api.logout().catch(() => {});
              setUser(null);
              setPlayerState(null);
            }}
          />

          <main>
            {view.page === 'home' && (
              <HomePage
                onSelectLibrary={(lib) =>
                  navigate({ page: 'library', libraryId: lib.Id, title: lib.Name })
                }
                onSelectItem={handleSelectItem}
              />
            )}

            {view.page === 'library' && (
              <LibraryPage
                libraryId={view.libraryId}
                title={view.title}
                onSelectItem={handleSelectItem}
              />
            )}

            {view.page === 'search' && (
              <LibraryPage
                libraryId="all"
                title={`搜索：${view.query}`}
                searchQuery={view.query}
                onSelectItem={handleSelectItem}
              />
            )}

            {view.page === 'detail' && (
              <DetailPage
                itemId={view.itemId}
                probe={probe}
                onPlay={(params) => setPlayerState(params)}
              />
            )}
          </main>

          {playerState && (
            <PlayerOverlay
              item={playerState.item}
              initialMode={playerState.mode}
              initialMediaSourceId={playerState.mediaSourceId}
              startTicks={playerState.startTicks}
              episodes={playerState.episodes}
              onSelectEpisode={(ep) =>
                setPlayerState((prev) =>
                  prev
                    ? {
                        ...prev,
                        item: ep,
                        mediaSourceId: undefined,
                        startTicks: ep.UserData?.PlaybackPositionTicks || 0,
                      }
                    : null
                )
              }
              onOpenProbe={() => setProbeOpen(true)}
              onClose={() => setPlayerState(null)}
            />
          )}
        </>
      )}

      {user && (
        <ProbeModal
          open={probeOpen}
          probe={probe}
          sampleItemId={playerState?.item.Id || (view.page === 'detail' ? view.itemId : undefined)}
          onProbeUpdated={setProbe}
          onClose={() => setProbeOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
