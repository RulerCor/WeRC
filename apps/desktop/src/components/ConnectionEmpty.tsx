import { ArrowRight, ShieldCheck, Monitor, MessagesSquare, Database, AudioLines, Send } from 'lucide-react';
import relay from '../assets/relay.webp';
import { desktopAvailable } from '../lib/desktop';

const content = {
  会话: { icon: MessagesSquare, title: '查看会话', note: '查看聊天记录和连接期间收到的新消息。' },
  资料库: { icon: Database, title: '管理资料', note: '归档聊天、导出资料，保留文章和转写稿。' },
  音频: { icon: AudioLines, title: '处理音频', note: '导入语音、预听和转写本地文件。' },
  发送队列: { icon: Send, title: '准备发送', note: '核对收件人和内容，再批准发送。' },
};
export function RelayArt() {
  return (
    <div className="relay-art" aria-hidden="true">
      <div className="relay-orbit" />
      <img src={relay} alt="" draggable="false" />
    </div>
  );
}
export function ConnectionEmpty({ workspace, connect }: { workspace: string; connect: () => void }) {
  const { icon: Icon, title, note } = content[workspace as keyof typeof content] ?? content.会话;
  return (
    <section className="connection-empty" aria-label={workspace + '准备连接'}>
      <div className="connection-stage">
        <div className="connection-copy">
          <div className="feature-label">
            <Icon size={22} />
            {title}
          </div>
          <h2>
            连接微信<span>.</span>
          </h2>
          <p>先登录电脑微信，连接后即可{note}</p>
          <button type="button" className="button primary action-start" onClick={connect}>
            连接当前微信 <ArrowRight size={22} />
          </button>
          {!desktopAvailable && (
            <p className="preview-note">
              <Monitor size={18} />
              界面预览，连接需使用桌面版
            </p>
          )}
        </div>
        <RelayArt />
      </div>
      <div className="connection-footer">
        <ShieldCheck size={21} />
        本机资料加密保存
        <span />
        无需导入全部聊天记录
      </div>
    </section>
  );
}
