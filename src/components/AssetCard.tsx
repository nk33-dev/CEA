import { uiText, useUi } from '../lib/uiI18n.ts';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import Check from 'lucide-react/icons/check';
import Heart from 'lucide-react/icons/heart';
import Pause from 'lucide-react/icons/pause';
import Play from 'lucide-react/icons/play';
import RotateCcw from 'lucide-react/icons/rotate-ccw';
import Trash2 from 'lucide-react/icons/trash-2';
import { frameworkLabel } from '../../shared/frameworks.ts';
import type { AssetSummary } from '../../shared/types.ts';
import { api, errorMessage, fileUrl } from '../lib/api.ts';
import { useLibrary } from '../lib/store.tsx';
import { FitStage, PreviewLoading, useInView } from './Stage.tsx';
import { localizedTitle, translatedValue } from '../../shared/contentLocale.ts';
import { preloadDetailPage } from '../lib/detailRoute.ts';
import { usePreviewActivity, usePreviewSuspended, useRetainedPreview } from './PreviewActivity.tsx';
import { previewKind, previewScale } from '../../shared/preview.ts';

interface CardProps {
  asset: AssetSummary;
  live: boolean;
  onLiveChange: (id: string | null) => void;
  locale: string;
  tagLabels?: Record<string, string>;
  activeTags: string[];
  selecting: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onFavorite: (id: string, favorite: boolean) => void;
  onTag: (tag: string) => void;
  onDelete: (id: string) => void;
}

const MAX_TAGS = 3;

/**
 * 预览区可以直接操作组件；点下面的文字区打开详情。
 * 播放、重播和收藏放在标签行右端的固定位置：不遮挡预览和文字，也不额外占一行。
 * 平时只显示已收藏的心形，悬停或键盘聚焦时其余按钮浮现。
 */
export const AssetCard = memo(function AssetCard({ asset, live, onLiveChange, locale, tagLabels, activeTags, selecting, selected, onToggleSelect, onFavorite, onTag, onDelete }: CardProps) {
  useUi();
  const { ref, inView } = useInView<HTMLDivElement>();
  const { ref: visibleRef, inView: visible } = useInView<HTMLDivElement>('0px', 0.1);
  const stageRef = useCallback((element: HTMLDivElement | null) => { ref.current = element; visibleRef.current = element; }, [ref, visibleRef]);
  const { activity } = usePreviewActivity();
  const suspended = usePreviewSuspended(asset.id);
  const { notify } = useLibrary();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [replay, setReplay] = useState(0);
  const [pendingFavorite, setPendingFavorite] = useState<boolean | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  const [warmedVersion, setWarmedVersion] = useState<string | null>(null);
  const favoriteBusy = useRef(false);
  const enterTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(enterTimer.current), []);
  const wantsLive = !selecting && !paused && (live || hovered || focused);
  const runnable = asset.frameworks.length > 0;
  useEffect(() => setCoverFailed(false), [asset.cover, asset.updatedAt]);
  const hasCover = !!asset.cover && !coverFailed;
  const retained = useRetainedPreview(asset.id, runnable && inView && wantsLive,
    runnable && visible && !selecting && (!hasCover || warmedVersion !== asset.updatedAt));
  const mounted = retained && runnable;
  const active = mounted && inView && wantsLive;
  useEffect(() => {
    activity?.activate(asset.id, active);
    return () => activity?.activate(asset.id, false);
  }, [activity, asset.id, active]);
  const resume = useCallback(() => { setPaused(false); setFocused(true); }, []);
  const hover = useCallback((value: boolean) => {
    if (value) {
      if (enterTimer.current !== undefined) return;
      enterTimer.current = setTimeout(() => {
        enterTimer.current = undefined;
        setHovered(true); setPaused(false);
      }, 100);
    } else {
      clearTimeout(enterTimer.current);
      enterTimer.current = undefined;
      setHovered(false); setFocused(false);
    }
  }, []);
  useEffect(() => {
    if (!hovered && !focused) return;
    const leave = () => {
      if (ref.current?.matches(':hover')) return;
      clearTimeout(enterTimer.current);
      enterTimer.current = undefined;
      setHovered(false);
      setFocused(false);
    };
    document.addEventListener('pointermove', leave);
    window.addEventListener('cea:preview-hover', leave);
    return () => {
      document.removeEventListener('pointermove', leave);
      window.removeEventListener('cea:preview-hover', leave);
    };
  }, [hovered, focused, ref]);
  const start = () => { setPaused(false); onLiveChange(asset.id); };
  const summary = translatedValue(asset.summaries, locale, text => text);
  const extraTags = asset.tags.length - MAX_TAGS;
  const title = localizedTitle(asset, locale);
  const favorite = pendingFavorite ?? asset.favorite;

  const toggleFavorite = async () => {
    if (favoriteBusy.current) return;
    favoriteBusy.current = true;
    const next = !asset.favorite;
    setPendingFavorite(next);
    try {
      const saved = await api.setFavorite(asset.id, next);
      onFavorite(asset.id, saved.favorite);
    } catch (e) {
      notify(uiText("收藏没有保存：{{value0}}", {value0: errorMessage(e)}));
    } finally {
      favoriteBusy.current = false;
      setPendingFavorite(null);
    }
  };

  return (
    <article data-asset-id={asset.id} className={`card${selected ? ' is-selected' : ''}${favorite ? ' is-fav' : ''}`}>
      <div className="card-stage" ref={stageRef}
        onPointerMove={e => { if (e.isTrusted && e.pointerType === 'mouse') hover(true); }}
        onPointerLeave={() => hover(false)}
        onClick={selecting ? undefined : resume}
        onFocusCapture={() => setFocused(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}>
        {hasCover && <img className="card-cover" data-kind={previewKind(asset.previewViewport)}
          style={{ transform: `scale(${previewScale(asset.previewScale)})` }}
          src={`${fileUrl(asset.cover!)}?v=${encodeURIComponent(asset.updatedAt)}`} alt="" loading="lazy" decoding="async" onError={() => setCoverFailed(true)} />}
        {runnable && !mounted && !hasCover && <PreviewLoading busy={visible && !selecting} />}
        {mounted && <FitStage assetId={asset.id} framework={asset.frameworks[0]} version={asset.updatedAt} title={title} viewport={asset.previewViewport} zoom={asset.previewScale}
          active={active} suspended={suspended} onResume={resume} onHoverChange={hover} reloadKey={replay}
          loadingIndicator={!hasCover || wantsLive}
          onWarm={() => { setWarmedVersion(asset.updatedAt); activity?.ready(asset.id); }}
          onResources={contexts => activity?.resources(asset.id, contexts)}
          onError={() => { setWarmedVersion(asset.updatedAt); activity?.ready(asset.id); }} />}
        {selecting ? (
          <button type="button" className="card-select" aria-pressed={selected} aria-label={uiText("选择「{{value0}}」", {value0: title})} onClick={() => onToggleSelect(asset.id)}>
            <span className="card-check">{selected && <Check size={13} strokeWidth={3} aria-hidden="true" />}</span>
          </button>
        ) : null}
      </div>
      <Link to={`/a/${asset.id}`} className="card-meta" onFocus={preloadDetailPage} onPointerEnter={preloadDetailPage}>
        <span className="card-head">
          <span className="card-title">{title}</span>
          <span className="card-fw">{asset.frameworks.map(frameworkLabel).join(' · ')}</span>
        </span>
        {summary && summary.trim().toLowerCase() !== title.trim().toLowerCase() && <span className="card-sub">{summary}</span>}
      </Link>
      <div className="card-foot">
        <div className="card-tags">
          {asset.tags.slice(0, MAX_TAGS).map(t => (
            <button key={t} type="button" className="card-tag" title={tagLabels?.[t.toLowerCase()] ?? t} aria-pressed={activeTags.includes(t.toLowerCase())} onClick={() => onTag(t)}>{tagLabels?.[t.toLowerCase()] ?? t}</button>
          ))}
          {extraTags > 0 && <span className="card-more" title={asset.tags.slice(MAX_TAGS, MAX_TAGS + 8).map(t => tagLabels?.[t.toLowerCase()] ?? t).join('、') + (extraTags > 8 ? '…' : '')}>+{extraTags}</span>}
        </div>
        {!selecting && (
          <div className={`card-actions${live ? ' is-live' : ''}`}>
            <button type="button" className="card-act" aria-label={active ? uiText("暂停预览") : uiText("播放预览")} title={active ? uiText("暂停预览") : uiText("播放预览")}
              aria-pressed={active} onClick={() => { if (active) { setPaused(true); onLiveChange(null); } else start(); }}>
              {active ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
            </button>
            <button type="button" className="card-act" aria-label={uiText("重播预览")} title={uiText("重播预览")} onClick={() => { start(); setReplay(k => k + 1); }}>
              <RotateCcw size={15} aria-hidden="true" />
            </button>
            <button type="button" className={`card-act fav${favorite ? ' is-on' : ''}`} aria-pressed={favorite}
              aria-label={favorite ? uiText("取消收藏") : uiText("收藏")} title={favorite ? uiText("取消收藏") : uiText("收藏")} onClick={toggleFavorite} disabled={pendingFavorite !== null}>
              <Heart size={15} strokeWidth={2} aria-hidden="true" />
            </button>
            <button type="button" className="card-act icon-btn-danger" aria-label={uiText("删除「{{value0}}」", {value0: title})} title={uiText("删除组件")} onClick={() => onDelete(asset.id)}><Trash2 size={15} aria-hidden="true" /></button>
          </div>
        )}
      </div>
    </article>
  );
});
