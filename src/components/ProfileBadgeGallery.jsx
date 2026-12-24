import { useLayoutEffect, useRef, useState } from 'react';
import { AppModal } from './AppModal';
import { theme } from '../lib/platformTheme';
import { groupProfileBadgesByCategory } from '../lib/profileBadges';
import '../styles/maerker.css';

const PREVIEW_LIMIT = 5;

function badgeDetailBody(badge) {
  if (badge.description) return badge.description;
  return badge.earned ? 'Det mærke har du fået.' : 'Det mærke mangler du stadig.';
}

function BadgeDetailPanel({ badge }) {
  if (!badge) return null;

  return (
    <div className="pm-maerke-detalje" role="status">
      <span className={badge.earned ? 'pm-maerke-ikon pm-maerke-ikon--stor pm-maerke-ikon--opnaaet' : 'pm-maerke-ikon pm-maerke-ikon--stor'} aria-hidden>
        {badge.icon}
      </span>
      <div>
        <h3>{badge.label}</h3>
        <p>{badgeDetailBody(badge)}</p>
        <p><strong>Krav:</strong> {badge.hint}</p>
      </div>
    </div>
  );
}

function BadgeItem({ badge, compact = false, selected = false, onSelect }) {
  const icon = ['pm-maerke-ikon'];
  if (badge.earned) icon.push('pm-maerke-ikon--opnaaet');
  if (compact) icon.push('pm-maerke-ikon--lille');
  const content = (
    <>
      <span className={icon.join(' ')} aria-hidden>{badge.icon}</span>
      <b>{badge.label}</b>
      {compact ? null : <small>{badge.earned ? 'Opnået' : badge.hint}</small>}
    </>
  );
  const className = compact ? 'pm-maerke pm-maerke--lille' : 'pm-maerke';

  if (typeof onSelect !== 'function') {
    return (
      <div className={className} aria-label={badge.earned ? `${badge.label}, opnået` : `${badge.label}, ${badge.hint}`}>
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={className}
      onClick={() => onSelect(badge)}
      aria-label={badge.earned ? `${badge.label}, opnået. Tryk for detaljer.` : `${badge.label}, ${badge.hint}. Tryk for detaljer.`}
      aria-pressed={selected}
    >
      {content}
    </button>
  );
}

function pickPreviewBadges(badges, limit = PREVIEW_LIMIT) {
  const earned = badges.filter((b) => b.earned);
  const locked = badges.filter((b) => !b.earned);
  if (earned.length >= limit) return earned.slice(0, limit);
  return [...earned, ...locked.slice(0, limit - earned.length)];
}

function ProfileBadgeGalleryFull({ badges, selectedKey, onSelectBadge }) {
  const groups = groupProfileBadgesByCategory(badges);

  return groups.map((group) => (
    <section key={group.category}>
      <h3 className="pm-vindue-label">{group.label}</h3>
      <div className="pm-maerke-grid">
        {group.badges.map((badge) => (
          <BadgeItem
            key={badge.key}
            badge={badge}
            selected={selectedKey === badge.key}
            onSelect={onSelectBadge}
          />
        ))}
      </div>
    </section>
  ));
}

export function ProfileBadgeGallery({ badges, modeLabel }) {
  const [open, setOpen] = useState(false);
  const [selectedBadge, setSelectedBadge] = useState(null);
  const scrollRef = useRef(null);

  const closeModal = () => {
    setOpen(false);
    setSelectedBadge(null);
  };

  const openModal = (badge = null) => {
    setSelectedBadge(badge);
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !selectedBadge) return;
    scrollRef.current?.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    // `key` frem for hele objektet: effekten skal rulle naar der vaelges et ANDET
    // maerke, ikke hver gang foraelderen laver et nyt objekt for det samme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedBadge?.key]);

  if (!badges?.length) return null;

  const earnedCount = badges.filter((b) => b.earned).length;
  const previewBadges = pickPreviewBadges(badges);
  const hasMore = badges.length > previewBadges.length;

  const handleSelectBadge = (badge) => {
    setSelectedBadge((prev) => (prev?.key === badge.key ? null : badge));
  };

  return (
    <>
      <div style={{ marginTop: 4, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8 }}>
          <h3 style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: theme.text, margin: 0 }}>
            Mærker
          </h3>
          <button
            className="pm-hit-44"
            type="button"
            onClick={() => openModal()}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              fontFamily: 'inherit',
              fontSize: 13,
              lineHeight: 1.38,
              fontWeight: 700,
              color: theme.accent,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Se alle ({earnedCount}/{badges.length})
          </button>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 6,
            overflowX: 'auto',
            paddingBottom: 2,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {previewBadges.map((badge) => (
            <BadgeItem key={badge.key} badge={badge} compact onSelect={(b) => openModal(b)} />
          ))}
          {hasMore ? (
            <button
              type="button"
              onClick={() => openModal()}
              aria-label={`Se alle ${badges.length} badges`}
              style={{
                flex: '0 0 56px',
                minWidth: 56,
                textAlign: 'center',
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  margin: '0 auto',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: theme.surfaceAlt,
                  border: `1px dashed ${theme.border}`,
                  color: theme.textMid,
                  fontSize: 13,
                  lineHeight: 1.38,
                  fontWeight: 800,
                }}
              >
                +{badges.length - previewBadges.length}
              </div>
              <span style={{ display: 'block', fontSize: 12, lineHeight: 1.34, fontWeight: 600, marginTop: 4, color: theme.textLight }}>
                Flere
              </span>
            </button>
          ) : null}
        </div>
      </div>

      <AppModal open={open} onClose={closeModal} title={`Mærker · ${modeLabel}`} showClose maxWidthPreset="sm">
        <div ref={scrollRef} className="pm-vindue">
          <p className="pm-vindue-lead">
            {earnedCount} af {badges.length} opnået. Tryk på et mærke for at læse mere.
          </p>
          <BadgeDetailPanel badge={selectedBadge} />
          <ProfileBadgeGalleryFull
            badges={badges}
            selectedKey={selectedBadge?.key}
            onSelectBadge={handleSelectBadge}
          />
        </div>
      </AppModal>
    </>
  );
}
