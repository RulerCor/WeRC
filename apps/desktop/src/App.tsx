import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CircleHelp,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { StartupGate } from './components/StartupGate';
import { DesktopNotification, type NotificationNavigation } from './components/DesktopNotification';
import { DesktopLockGate } from './components/DesktopLock';
import { ClosePrompt } from './components/ClosePrompt';
import { CommandMenu } from './components/CommandMenu';
import { QuickStart } from './components/QuickStart';
import { Dialog } from './components/Dialog';
import { ConnectionEmpty } from './components/ConnectionEmpty';
import { useListMotion } from './hooks/useListMotion';
import { useOnboarding } from './hooks/useOnboarding';
import { useConnectionResume, useNativeConnectionStatus } from './hooks/useConnectionResume';
import { useWorkbench } from './hooks/useWorkbench';
import { useMotionPolicy, revealTheme } from './lib/motion';
import { command, desktopAvailable } from './lib/desktop';
import { applyTheme, readTheme, followSystem, effectiveTheme } from './lib/theme';
import { firstRunShouldOpen, saveFirstRun } from './lib/first-run';
import {
  PageActive,
  Workspace,
  changePage,
  initialTrail,
  navigation,
  pageItem,
  type Navigate,
  type Page,
} from './lib/workspace';
import { Connections } from './pages/Connections';
import { Audio } from './pages/Audio';
import { Chat } from './pages/Chat';
import { ApiSettings } from './pages/ApiSettings';
import { Capabilities } from './pages/Capabilities';
import { Outbox } from './pages/Outbox';
import { Settings } from './pages/Settings';
import { Library } from './pages/Library';
import { ModelManager } from './pages/ModelManager';
import { FirstRun } from './pages/FirstRun';
import { Onboarding } from './pages/Onboarding';
import appIcon from '../src-tauri/icons/128x128.png';

export default function App() {
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('notification') === '1') {
    return <DesktopNotification />;
  }
  return (
    <StartupGate>
      <DesktopLockGate>
        <WorkbenchApp />
      </DesktopLockGate>
    </StartupGate>
  );
}

type Overlay = 'guide' | 'commands' | 'menu' | null;
const retained: Page[] = ['history', 'outbox', 'library', 'capabilities'];
const requiresAccount: Page[] = ['history', 'outbox', 'audio', 'library'];

function WorkbenchApp() {
  const workbench = useWorkbench();
  const { data, loaded, busy, error, setError, act } = workbench;
  const onboarding = useOnboarding(workbench);
  const motion = useMotionPolicy();
  const [firstRun, setFirstRun] = useState(() => desktopAvailable && firstRunShouldOpen());
  useListMotion(!firstRun);
  const [theme, setTheme] = useState(readTheme);
  const [appearance, setAppearance] = useState(() => effectiveTheme(theme));
  const [trail, dispatch] = useReducer(changePage, initialTrail);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [notification, setNotification] = useState<NotificationNavigation | null>(null);
  const delayedNotification = useRef<NotificationNavigation | null>(null);
  const working = useRef(false);
  working.current = busy;
  const guide = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLElement>(null);
  const { route } = trail;
  const page = route.destination.page;
  const current = pageItem(page);
  const account = data.accounts.find((item) => item.id === data.current_connection.account_id);
  const nativeStatus = useNativeConnectionStatus(data.current_connection.account_id, loaded && !firstRun);
  const resumeNotice = useConnectionResume(loaded && !firstRun, data, nativeStatus, workbench.refresh);
  const connected = Boolean(account && nativeStatus?.connected && nativeStatus.account_id === account.id);
  const pending = desktopAvailable && !loaded;

  useLayoutEffect(() => {
    const sync = () => setAppearance(effectiveTheme(theme));
    applyTheme(theme);
    sync();
    return followSystem(theme, sync);
  }, [theme]);
  useEffect(() => {
    if (!desktopAvailable || !loaded || firstRun || onboarding.visible) return;
    let alive = true,
      reading = false;
    const blocked = () => working.current || !!document.querySelector('dialog[open],.secret-box');
    const read = async () => {
      if (reading || blocked()) return;
      reading = true;
      try {
        const target =
          delayedNotification.current ??
          (await command<NotificationNavigation | null>('take_notification_navigation'));
        if (!target) return;
        if (!alive || blocked()) {
          delayedNotification.current = target;
          return;
        }
        delayedNotification.current = null;
        setOverlay(null);
        setNotification(target);
        dispatch({ page: target.page === 'audio' ? 'audio' : target.page === 'library' ? 'library' : 'history' });
      } catch {
        /* A locked window cannot take notifications. */
      } finally {
        reading = false;
      }
    };
    void read();
    const timer = window.setInterval(() => void read(), 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [loaded, firstRun, onboarding.visible]);

  function startFirstRun() {
    saveFirstRun('wechat');
    setFirstRun(true);
    setOverlay(null);
  }
  const closeGuide = useCallback(() => {
    setOverlay(null);
    guide.current?.focus({ preventScroll: true });
  }, []);
  const leaveSetup = useCallback(async () => {
    if (!onboarding.visible) return true;
    try {
      await onboarding.close();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }, [onboarding.visible, onboarding.close, setError]);
  const navigate: Navigate = (destination) => {
    const go = () => {
      setNotification(null);
      setOverlay(null);
      setError('');
      dispatch(typeof destination === 'string' ? { page: destination } : destination);
    };
    if (onboarding.visible)
      void leaveSetup().then((ok) => {
        if (ok) go();
      });
    else go();
  };

  useLayoutEffect(() => {
    if (firstRun || !route.serial) return;
    if (route.destination.view) content.current?.querySelector('.desk-page:not([hidden])')?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [route, firstRun]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        firstRun ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        document.querySelector('dialog[open]')
      )
        return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOverlay('commands');
      } else if (event.key === 'Escape' && overlay === 'guide' && !document.querySelector('[role="tooltip"]')) {
        event.preventDefault();
        closeGuide();
      } else if (
        event.altKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        ['ArrowLeft', 'ArrowRight'].includes(event.key) &&
        !onboarding.visible &&
        !(event.target instanceof Element && event.target.closest('input,select,textarea,[contenteditable]'))
      ) {
        event.preventDefault();
        setNotification(null);
        setOverlay(null);
        dispatch(event.key === 'ArrowLeft' ? 'back' : 'forward');
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [firstRun, overlay, closeGuide, onboarding.visible]);
  useEffect(() => {
    if (overlay !== 'guide') return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.guide-entry,.quick-start,.help-content'))
        setOverlay(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [overlay]);

  if (firstRun)
    return (
      <>
        <ClosePrompt />
        {loaded ? (
          <FirstRun
            workbench={workbench}
            finish={(target, complete, prepared) => {
              if (!complete) saveFirstRun('dismissed');
              if (complete)
                try {
                  localStorage.setItem('werc.chat.mode', prepared ? 'live_window' : 'native');
                } catch {
                  /* Session only. */
                }
              setFirstRun(false);
              navigate(target);
            }}
          />
        ) : (
          <main className="app-lock-screen">
            <section className="panel">
              <p role="status">正在准备首次设置…</p>
              {error && (
                <>
                  <p role="alert">{error}</p>
                  <button className="button" disabled={busy} onClick={() => void act()}>
                    重试
                  </button>
                </>
              )}
            </section>
          </main>
        )}
      </>
    );

  const side = (
    <>
      <div className="brand-row">
        <button type="button" className="brand" onClick={() => navigate('history')} aria-label="WeRC 首页">
          <img className="brand-mark" src={appIcon} alt="" width={42} height={42} />
          <strong>WeRC</strong>
        </button>
        <button
          type="button"
          className="mobile-only icon-button"
          aria-label="关闭导航"
          onClick={() => setOverlay(null)}
        >
          <X />
        </button>
      </div>
      <button
        type="button"
        className="quick-find"
        aria-label="查找功能"
        aria-keyshortcuts="Control+k"
        onClick={() => setOverlay('commands')}
      >
        <Search size={18} />
        <span>查找功能</span>
        <kbd>Ctrl K</kbd>
      </button>
      <nav aria-label="主导航">
        {navigation.map(({ id, label, icon: Icon }) => (
          <div key={id} className={'nav-slot nav-' + id}>
            {id === 'library' && <span className="sr-only">工具与诊断</span>}
            <button
              type="button"
              className="nav-item"
              onClick={() => navigate(id)}
              aria-label={label}
              title={label}
              aria-current={page === id ? 'page' : undefined}
            >
              <Icon size={21} strokeWidth={1.9} />
              <span>{label}</span>
              {page === id && <ChevronRight size={17} />}
            </button>
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <span className="version">{pending ? 'WeRC' : 'v' + data.status.version}</span>
        <button
          type="button"
          className="icon-button"
          aria-label={appearance === 'dark' ? '切换浅色主题' : '切换深色主题'}
          onClick={(e) => {
            const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            revealTheme(e.currentTarget, () => {
              applyTheme(next);
              setTheme(next);
            });
          }}
        >
          {appearance === 'dark' ? <Sun size={21} /> : <Moon size={20} />}
        </button>
      </div>
    </>
  );

  function renderPage(id: Page) {
    const empty = data.accounts.length === 0 && requiresAccount.includes(id);
    if (empty)
      return (
        <>
          <ConnectionEmpty
            workspace={pageItem(id).label}
            connect={() => (desktopAvailable ? startFirstRun() : navigate('connect'))}
          />
          {id === 'audio' && <ModelManager />}
        </>
      );
    switch (id) {
      case 'history':
        return <Chat {...workbench} notificationTarget={notification} onConnect={() => navigate('connect')} />;
      case 'outbox':
        return <Outbox {...workbench} />;
      case 'library':
        return <Library {...workbench} />;
      case 'audio':
        return <Audio {...workbench} />;
      case 'api':
        return <ApiSettings {...workbench} />;
      case 'capabilities':
        return <Capabilities {...workbench} />;
      case 'connect':
        return (
          <Connections
            {...workbench}
            startFirstRun={startFirstRun}
            startSetup={onboarding.status ? onboarding.open : undefined}
          />
        );
      case 'settings':
        return (
          <Settings
            {...workbench}
            theme={theme}
            setTheme={setTheme}
            motion={motion.mode}
            setMotion={motion.setMode}
            startSetup={onboarding.open}
            startFirstRun={startFirstRun}
          />
        );
    }
  }

  return (
    <Workspace.Provider value={{ route, navigate }}>
      <div className="ef app-shell" data-workspace={page}>
        <ClosePrompt />
        <aside className="sidebar">{side}</aside>
        {overlay === 'menu' && (
          <Dialog className="mobile-nav" titleId="nav-title" onDismiss={() => setOverlay(null)}>
            <h2 id="nav-title" className="sr-only">
              工作区导航
            </h2>
            {side}
          </Dialog>
        )}
        {overlay === 'commands' && (
          <CommandMenu navigate={navigate} close={() => setOverlay(null)} hasAccounts={data.accounts.length > 0} />
        )}
        <div className="main-shell">
          <header className="topbar">
            <button
              type="button"
              className="mobile-only icon-button"
              onClick={() => setOverlay('menu')}
              aria-label="打开导航"
            >
              <Menu />
            </button>
            <h1 ref={heading} tabIndex={-1}>
              {onboarding.visible ? '导入快照' : current.label}
            </h1>
            <div className="travel-controls">
              <button
                type="button"
                className="icon-button"
                aria-label="后退"
                title="后退 (Alt + ←)"
                disabled={!trail.previous.length || onboarding.visible}
                onClick={() => {
                  setNotification(null);
                  dispatch('back');
                }}
              >
                <ArrowLeft size={19} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="前进"
                title="前进 (Alt + →)"
                disabled={!trail.next.length || onboarding.visible}
                onClick={() => {
                  setNotification(null);
                  dispatch('forward');
                }}
              >
                <ArrowRight size={19} />
              </button>
            </div>
            <div className="workspace-status">
              <button
                type="button"
                className="status-link"
                onClick={() => navigate('connect')}
                data-on={connected}
                title={account?.label}
              >
                <i />
                {pending ? '正在读取' : account ? (connected ? account.label : '微信未连接') : '微信待连接'}
              </button>
              <button
                type="button"
                className="status-link"
                onClick={() => navigate('api')}
                data-on={data.status.api_enabled}
              >
                <i />
                API {pending ? '读取中' : data.status.api_enabled ? '已启动' : '未启动'}
              </button>
            </div>
            <button
              type="button"
              className="mobile-only icon-button"
              onClick={() => setOverlay('commands')}
              aria-label="搜索功能"
            >
              <Search size={21} />
            </button>
            {desktopAvailable && (
              <button
                type="button"
                className="icon-button refresh-button"
                aria-label="刷新状态"
                title="刷新状态"
                disabled={busy}
                aria-busy={busy}
                onClick={() => void act()}
              >
                <RefreshCw size={19} />
              </button>
            )}
            <button
              type="button"
              ref={guide}
              className="guide-entry"
              onClick={() => setOverlay(overlay === 'guide' ? null : 'guide')}
              aria-label="使用指南"
              aria-expanded={overlay === 'guide'}
            >
              <CircleHelp size={20} />
              <span>使用指南</span>
            </button>
          </header>
          {overlay === 'guide' && <QuickStart navigate={navigate} close={closeGuide} />}
          {resumeNotice && (
            <div className="system-notice" role="status">
              <span>{resumeNotice}</span>
              <button className="button" onClick={() => navigate('connect')}>
                查看连接
              </button>
            </div>
          )}
          {error && (
            <div className="error-notice system-notice" role="alert">
              <span>{error}</span>
              <button className="icon-button" aria-label="关闭错误" onClick={() => setError('')}>
                <X size={18} />
              </button>
            </div>
          )}
          <main id="workspace-main" ref={content}>
            {pending && (
              <div className="empty-state" role="status">
                {error ? '暂时无法加载工作区' : '正在读取本机配置…'}
                {error && (
                  <button className="button" disabled={busy} onClick={() => void act()}>
                    重新加载
                  </button>
                )}
              </div>
            )}
            {onboarding.visible && (
              <div className="desk-page">
                <div className="page-content">
                  <Onboarding flow={onboarding} navigate={navigate} />
                </div>
              </div>
            )}
            {!pending &&
              trail.visited.map((id) => {
                const active = id === page && !onboarding.visible;
                if (!active && !retained.includes(id)) return null;
                return (
                  <div
                    className="desk-page"
                    key={id}
                    data-page={id}
                    hidden={!active}
                    ref={(node) => {
                      if (node && !active)
                        node
                          .querySelectorAll('audio,video')
                          .forEach((media) => (media as HTMLMediaElement).pause());
                    }}
                  >
                    <div
                      className="page-content"
                      key={id === 'connect' ? id : (data.current_connection.account_id ?? 'unconfigured')}
                    >
                      <PageActive.Provider value={active}>{renderPage(id)}</PageActive.Provider>
                    </div>
                  </div>
                );
              })}
          </main>
        </div>
      </div>
    </Workspace.Provider>
  );
}
