import { useEffect, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { StorageManager } from './StorageManager';
import { Diagnostics } from './Diagnostics';
import { WeChatScreenCaptureCheck } from './WeChatScreenCaptureCheck';
import { AppLockSettings } from '../components/DesktopLock';
import type { Workbench } from '../hooks/useWorkbench';
import { command, desktopAvailable } from '../lib/desktop';
import type { MotionMode } from '../lib/motion';
import { DesktopPreferences } from './DesktopPreferences';
import type { Theme } from '../lib/theme';
import { UpdateSettings } from './UpdateSettings';
import { useDestination, type SettingView } from '../lib/workspace';

const sections = [
  ['appearance', '外观'],
  ['desktop', '本机运行'],
  ['storage', '存储'],
  ['privacy', '隐私与锁'],
  ['diagnostics', '诊断'],
  ['about', '关于与更新'],
] as const;
const themes = [
  ['light', '浅色', Sun],
  ['dark', '深色', Moon],
  ['system', '跟随系统', Monitor],
] as const;
const motions = [
  ['full', '完整'],
  ['calm', '简洁'],
  ['off', '关闭'],
] as const;

type Props = Workbench & {
  theme?: Theme;
  setTheme?: (value: Theme) => void;
  motion?: MotionMode;
  setMotion?: (value: MotionMode) => void;
  startSetup?: () => void;
  startFirstRun?: () => void;
};

export function Settings({
  data,
  motion = 'full',
  setMotion,
  startSetup,
  startFirstRun,
  theme = 'light',
  setTheme,
}: Props) {
  const [section, setSection] = useState<SettingView>('appearance');
  const [location, setLocation] = useState('');
  useDestination('settings', setSection);
  useEffect(() => {
    if (!desktopAvailable || section !== 'about') return;
    let current = true;
    void command<{ executable: string }>('runtime_location')
      .then((value) => {
        if (current) setLocation(value.executable);
      })
      .catch(() => {
        if (current) setLocation('无法读取程序位置');
      });
    return () => {
      current = false;
    };
  }, [section]);
  return (
    <div className="settings-workspace">
      <nav className="settings-workspace-nav" aria-label="设置分类">
        {sections.map(([id, label]) => (
          <button key={id} className="button" aria-pressed={section === id} onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </nav>
      {section === 'desktop' && <DesktopPreferences />}
      {section === 'privacy' && (
        <section className="panel">
          <div className="section-title">
            <h2>本机隐私与应用锁</h2>
          </div>
          <AppLockSettings />
        </section>
      )}
      {section === 'storage' && <StorageManager />}
      {section === 'diagnostics' && (
        <>
          <WeChatScreenCaptureCheck />
          <Diagnostics />
        </>
      )}
      {section === 'appearance' && (
        <div className="appearance-pane">
          <fieldset className="appearance-choices">
            <legend>主题</legend>
            {themes.map(([key, name, Icon]) => (
              <label key={key}>
                <input
                  className="sr-only"
                  type="radio"
                  name="theme"
                  value={key}
                  checked={theme === key}
                  onChange={() => setTheme?.(key)}
                />
                <span className="theme-tile">
                  <span className="theme-sample" data-variant={key} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>
                    <Icon size={20} />
                    {name}
                    {theme === key && <Check size={19} />}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="motion-choices">
            <legend>动画效果</legend>
            <div className="segmented">
              {motions.map(([key, label]) => (
                <label key={key}>
                  <input
                    className="sr-only"
                    name="motion"
                    type="radio"
                    value={key}
                    checked={motion === key}
                    onChange={() => setMotion?.(key)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <p className="field">系统的减少动态效果设置优先。</p>
          </fieldset>
        </div>
      )}
      {section === 'about' && (
        <>
          <section className="panel">
            <div className="section-title">
              <h2>WeRC</h2>
              <span>Windows · v{data.status.version}</span>
            </div>
            <details>
              <summary>程序位置与使用说明</summary>
              <p>
                <code>{location || (desktopAvailable ? '正在读取…' : '仅桌面应用可查看')}</code>
              </p>
              <p>
                使用说明位于程序目录的 <code>usage.md</code>。
              </p>
            </details>
            <div className="actions">
              <button className="button" disabled={!desktopAvailable || !startFirstRun} onClick={startFirstRun}>
                重新运行首次设置
              </button>
              <button className="button" disabled={!desktopAvailable || !startSetup} onClick={startSetup}>
                导入快照 / 查看进度
              </button>
            </div>
          </section>
          <UpdateSettings />
        </>
      )}
    </div>
  );
}
