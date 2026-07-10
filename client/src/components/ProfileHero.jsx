import React from "react";

// Steam-style profile banner: animated background video (falls back to image or
// a gradient), avatar with equipped frame, Steam level, and favorite badge.
export default function ProfileHero({ profile, subtitle }) {
  if (!profile) return null;
  return (
    <div className="hero">
      {profile.backgroundVideo ? (
        <video className="hero-bg" autoPlay loop muted playsInline poster={profile.backgroundImage || undefined}>
          <source src={profile.backgroundVideo} type="video/webm" />
        </video>
      ) : profile.backgroundImage ? (
        <img className="hero-bg" src={profile.backgroundImage} alt="" />
      ) : (
        <div className="hero-bg hero-bg-fallback" />
      )}
      <div className="hero-scrim" />

      <div className="hero-content">
        <div className="hero-avatar-wrap">
          <img className="hero-avatar" src={profile.avatar} alt="" />
          {profile.avatarFrame && (
            <img className="hero-frame" src={profile.avatarFrame} alt="" />
          )}
        </div>
        <div className="hero-text">
          <div className="hero-name-row">
            <h2 className="hero-name">{profile.name}</h2>
            {profile.level != null && (
              <span className="hero-level" title="Steam level">
                {profile.level}
              </span>
            )}
          </div>
          {subtitle && <div className="hero-sub">{subtitle}</div>}
          {profile.favoriteBadge && (
            <div className="hero-badge" title={`Favorite badge: ${profile.favoriteBadge.name}`}>
              {profile.favoriteBadge.icon && (
                <img src={profile.favoriteBadge.icon} alt="" />
              )}
              <span>{profile.favoriteBadge.name}</span>
            </div>
          )}
        </div>
        {profile.profileUrl && (
          <a className="hero-link" href={profile.profileUrl} target="_blank" rel="noreferrer">
            View on Steam ↗
          </a>
        )}
      </div>
    </div>
  );
}
