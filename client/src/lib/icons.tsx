import React, { useEffect, useRef } from "react";

const PATHS: Record<string, string> = {
  camoff: '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5 21 7.5v9l-5.5-3"/><path d="M3 3l18 18"/>',
  screen: '<rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M8.5 20.5h7M12 17v3.5"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v11h13V9"/>',
  room: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
  live: '<circle cx="12" cy="12" r="2.5"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15"/>',
  party: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10.5 9.5v5l4-2.5z"/>',
  sessions: '<path d="M4 19V10M9.3 19V5M14.7 19v-7M20 19V8"/>',
  profile: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  micoff: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16"/>',
  cam: '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5 21 7.5v9l-5.5-3"/>',
  chat: '<path d="M4 5.5h16v10.5H9.5L5 19.5v-3.5H4z"/>',
  more: '<circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/>',
  leave: '<path d="M4 12h11M11 8l4 4-4 4M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M8 5.5v13l10-6.5z"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  users: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.9-3 3-4.5 5.5-4.5s4.6 1.5 5.5 4.5"/><path d="M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.9c1.6.6 2.6 2 3.1 4.1"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17.5" cy="6" r="2.5"/><circle cx="17.5" cy="18" r="2.5"/><path d="m8.3 10.8 7-3.6M8.3 13.2l7 3.6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  flame: '<path d="M12 3.5c.6 3.2 4.5 4.8 4.5 9.3a4.5 4.5 0 0 1-9 0c0-2 .9-3.2 1.8-4.3.3 1.2 1 1.9 1.7 2.1-.3-2.6.2-5 .9-7.1z"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  sync: '<path d="M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6"/><path d="M17.5 3v3.5H14M6.5 21v-3.5H10"/>',
  hand: '<path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5a1.5 1.5 0 0 1 3 0V11m0-4a1.5 1.5 0 0 1 3 0v6c0 4-2.2 7-6 7-2.6 0-4-1.2-5.3-3.4L4 13.5a1.5 1.5 0 0 1 2.5-1.6L8 13.5"/>',
  send: '<path d="M4 12 20 4l-4 16-4-6.5z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
};

export function Icon({ name, fill = false, size = 18 }: { name: string; fill?: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke={fill ? "none" : "currentColor"}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: PATHS[name] || "" }}
    />
  );
}

const INK = new Set(["cursor", "codex", "github", "openai", "v0", "neovim", "vercel", "rust", "nextjs"]);

export function BrandIcon({ name }: { name: string }) {
  if (!name) return null;
  const clean = name.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return (
    <img
      className={"ic" + (INK.has(clean) ? " ink" : "")}
      src={`/assets/icons/${clean}.svg`}
      alt=""
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.display = "none";
      }}
    />
  );
}

export function Avatar({ avatar = "p02", size = 32 }: { avatar?: string; size?: number }) {
  return (
    <span className="av" style={{ width: size, height: size }}>
      <img src={`/assets/avatars/${avatar}.jpg`} alt="" />
    </span>
  );
}

export interface MonitorTileProps {
  name: string;
  avatar?: string;
  isYou?: boolean;
  isHost?: boolean;
  isTerminal?: boolean;
  terminalFile?: string;
  terminalHtml?: string;
  muted?: boolean;
  talking?: boolean;
  handRaised?: boolean;
  agentIcon?: string | null;
  projectLabel?: string | null;
  stream?: MediaStream | null;
  mutedVideo?: boolean;
  onClick?: () => void;
}

export function MonitorTile({
  name,
  avatar = "p02",
  isYou,
  isHost,
  isTerminal,
  terminalFile,
  terminalHtml,
  muted,
  talking,
  handRaised,
  agentIcon,
  projectLabel,
  stream,
  mutedVideo = true,
  onClick,
}: MonitorTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <figure className={"mon" + (talking ? " talk" : "")} onClick={onClick}>
      <div className="bz">
        <div className="scr">
          {stream ? (
            <video ref={videoRef} autoPlay playsInline muted={mutedVideo} />
          ) : isTerminal ? (
            <div className={"term" + (terminalFile && terminalFile !== "zsh" ? " wt" : "")}>
              {terminalFile && terminalFile !== "zsh" && (
                <div className="ttl">
                  <i />
                  <i />
                  <i />
                  <span>{terminalFile}</span>
                </div>
              )}
              <span dangerouslySetInnerHTML={{ __html: terminalHtml || "$ focusing..." }} />
            </div>
          ) : (
            <img className="ph" src={`/assets/people/${avatar}.jpg`} alt={name} />
          )}
          {handRaised && (
            <span className="hand-badge">
              <Icon name="hand" size={12} /> hand
            </span>
          )}
          {muted && (
            <span className="muted">
              <Icon name="micoff" size={14} />
            </span>
          )}
        </div>
        <figcaption className="chin">
          <i className={"led" + (isTerminal && !stream ? " off" : "")} />
          <span className="nm">{name}</span>
          {isYou && <span className="you">you</span>}
          {isHost && <span className="you">host</span>}
          {(agentIcon || projectLabel) && (
            <span className="rt">
              {agentIcon && <BrandIcon name={agentIcon} />}
              {projectLabel && <span>{projectLabel}</span>}
            </span>
          )}
        </figcaption>
      </div>
    </figure>
  );
}
