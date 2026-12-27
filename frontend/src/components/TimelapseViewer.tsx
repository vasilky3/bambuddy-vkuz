import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Download, Film, Play, Pause, SkipBack, SkipForward, StepBack, StepForward, Pencil } from 'lucide-react';
import { Button } from './Button';
import { TimelapseEditorModal } from './TimelapseEditorModal';
import { formatMediaTime } from '../utils/date';
import { useFrameNavigation, type Speed } from '../hooks/useFrameNavigation';

interface TimelapseViewerProps {
  src: string;
  title: string;
  downloadFilename: string;
  archiveId?: number;
  runId?: number;
  readOnly?: boolean;
  onClose: () => void;
  onEdit?: () => void;
}

const SPEED_OPTIONS: Speed[] = ['Frame', 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

export function TimelapseViewer(props: TimelapseViewerProps) {
  return <Player key={props.src} {...props} />;
}

function Player({
  src,
  title,
  downloadFilename,
  archiveId,
  runId,
  readOnly,
  onClose,
  onEdit,
}: TimelapseViewerProps) {
  const { t } = useTranslation();
  const nav = useFrameNavigation(archiveId, runId);
  const { videoRef, duration, time, short, frame, count, playing, speed, togglePlay } = nav;
  const [showEditor, setShowEditor] = useState(false);
  const format = (seconds: number) => short ? `${seconds.toFixed(3)}s` : formatMediaTime(seconds);
  const controls = (direction: -1 | 1, single: boolean) => {
    if (single && !count) return null;
    const back = direction < 0;
    const atBoundary = back ? frame === 0 : frame === count - 1;
    const Icon = single ? (back ? StepBack : StepForward) : (back ? SkipBack : SkipForward);
    const label = single
      ? t(back ? 'timelapseViewer.previous' : 'timelapseViewer.next')
      : short
        ? t(back ? 'timelapseViewer.first' : 'timelapseViewer.last')
        : t(back ? 'timelapseViewer.skipBack5s' : 'timelapseViewer.skipForward5s');
    return (
      <button
        disabled={!duration || (count > 0 && (single || short) && atBoundary)}
        onClick={() => single ? nav.step(direction) : nav.skip(direction)}
        className="p-2 hover:bg-bambu-dark-tertiary rounded-lg transition-colors disabled:opacity-40"
        title={label}
        aria-label={label}
      >
        <Icon className="w-5 h-5 text-bambu-gray" />
      </button>
    );
  };

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = src;
    link.download = downloadFilename;
    link.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
      {/* Never taller than the screen, so the controls stay reachable whatever
          the video's shape -- a portrait timelapse from a rotated camera
          pushed them off the bottom (#3281). */}
      <div
        data-testid="timelapse-viewer"
        className="relative bg-bambu-dark-secondary rounded-xl max-w-4xl w-full mx-4 max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-2 p-4 border-b border-bambu-dark-tertiary">
          <h3 className="break-all text-lg font-semibold text-white flex items-center gap-2">
            <Film className="w-5 h-5 text-bambu-green" />
            {title}
          </h3>
          <div className="flex items-center gap-2">
            {archiveId && !readOnly && runId == null && (
              <Button variant="secondary" size="sm" onClick={() => setShowEditor(true)}>
                <Pencil className="w-4 h-4" />
                {t('common.edit')}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={handleDownload}>
              <Download className="w-4 h-4" />
              {t('common.download')}
            </Button>
            <button
              aria-label={t('common.close')}
              onClick={onClose}
              className="p-1 hover:bg-bambu-dark-tertiary rounded transition-colors"
            >
              <X className="w-5 h-5 text-bambu-gray" />
            </button>
          </div>
        </div>

        {/* Video */}
        <div className="p-4">
          <video
            ref={videoRef}
            src={src}
            playsInline
            preload="auto"
            {...nav.videoEvents}
            // Reserve room for the frame counter and wrapped playback controls.
            className="w-full max-h-[calc(100dvh-18rem)] object-contain bg-black rounded-lg"
            onClick={togglePlay}
          />

          {/* Custom Controls */}
          <div className="mt-4 space-y-3">
            {/* Progress bar */}
            <div className="flex items-center gap-3">
              <span className="text-xs text-bambu-gray w-12 text-right">
                {format(time)}
              </span>
              <input
                type="range"
                {...nav.slider}
                aria-label={t('timelapseViewer.seek')}
                aria-valuetext={nav.byFrame ? `${frame + 1} / ${count}` : format(time)}
                className="min-w-0 flex-1 h-1 bg-bambu-dark-tertiary rounded-lg appearance-none cursor-pointer
                  [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                  [&::-webkit-slider-thumb]:bg-bambu-green [&::-webkit-slider-thumb]:rounded-full
                  [&::-webkit-slider-thumb]:cursor-pointer"
              />
              <span className="text-xs text-bambu-gray w-12">
                {format(duration)}
              </span>
            </div>

            {count > 0 && (
              <div className="text-center text-xs tabular-nums text-bambu-gray">{frame + 1} / {count}</div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {controls(-1, false)}
                {controls(-1, true)}
                <button
                  onClick={togglePlay}
                  disabled={count === 1}
                  aria-label={t(playing ? 'timelapseViewer.pause' : 'timelapseViewer.play')}
                  className="p-2 bg-bambu-green hover:bg-bambu-green-dark rounded-lg transition-colors"
                >
                  {playing ? (
                    <Pause className="w-5 h-5 text-white" />
                  ) : (
                    <Play className="w-5 h-5 text-white" />
                  )}
                </button>
                {controls(1, true)}
                {controls(1, false)}
              </div>

              {count !== 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-bambu-gray whitespace-nowrap">{t('timelapseViewer.speed')}</span>
                  <div className="flex flex-wrap gap-1 max-sm:grid max-sm:grid-cols-5">
                    {SPEED_OPTIONS.filter(rate => count || rate !== 'Frame').map((rate) => (
                      <button
                        key={rate}
                        aria-pressed={speed === rate}
                        title={rate === 'Frame' ? t('timelapseViewer.frameMode') : undefined}
                        onClick={() => nav.changeSpeed(rate)}
                        className={`px-2 py-1 max-sm:py-2 text-xs rounded transition-colors ${
                          speed === rate
                            ? 'bg-bambu-green text-white'
                            : 'bg-bambu-dark-tertiary text-bambu-gray hover:bg-bambu-dark-tertiary/80'
                        }`}
                      >
                        {rate === 'Frame' ? rate : `${rate}x`}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Timelapse Editor Modal */}
      {showEditor && archiveId && (
        <TimelapseEditorModal
          archiveId={archiveId}
          timelapseSrc={src}
          onClose={() => setShowEditor(false)}
          onSave={onEdit}
        />
      )}
    </div>
  );
}
