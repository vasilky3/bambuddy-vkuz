import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const SHORT_FRAMES = 100;
const SHORT_SECONDS = 5;
const AUTO_FRAME_LIMIT = 20;
export type Speed = number | 'Frame';
type Info = Awaited<ReturnType<typeof api.getTimelapseInfo>>;

export function frameAt(time: number, fps: number, count: number, times?: number[] | null) {
  if (!times) return Math.min(count - 1, Math.floor(time * fps));
  const next = times.findIndex(start => start > time);
  return next < 0 ? count - 1 : Math.max(0, next - 1);
}

export function useFrameNavigation(archiveId?: number, runId?: number) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [metadata, setMetadata] = useState<Info>();
  const [duration, setDuration] = useState(0);
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(0);
  const [speed, setSpeed] = useState<Speed>(1);
  const [playing, setPlaying] = useState(false);
  const dragging = useRef<boolean | null>(null);
  const position = useRef(0);
  const finished = useRef(false);
  const interacted = useRef(false);

  // Keep the slider's units stable if the probe finishes during a drag.
  const [dragInfo, setDragInfo] = useState<Info | null>();
  const info = dragInfo === undefined ? metadata : dragInfo;
  const times = info?.frame_timestamps;
  const fps = info?.fps ?? 0;
  const count = duration && info && Math.abs(info.duration - duration) < 0.05 &&
    (times ? times.length === info.frame_count && times[times.length - 1] < duration : fps > 0)
    ? info.frame_count ?? 0 : 0;
  const short = duration > 0 && (duration <= SHORT_SECONDS || (count > 0 && count <= SHORT_FRAMES));
  const byFrame = short && count > 0;
  const frame = count ? frameAt(time, fps, count, times) : 0;

  useEffect(() => {
    let active = true;
    const video = videoRef.current!;
    const start = () => {
      if (!active || interacted.current) return;
      interacted.current = true;
      setPlaying(true);
    };
    // Never hold native playback indefinitely while probing a remote file.
    const timeout = window.setTimeout(start, 1200);
    const load = async () => {
      const data = archiveId ? await api.getTimelapseInfo(archiveId, runId).catch(() => undefined) : undefined;
      if (!active) return;
      window.clearTimeout(timeout);
      setMetadata(data);
      if (!interacted.current && data?.frame_count && data.frame_count <= AUTO_FRAME_LIMIT &&
          (!video.duration || Math.abs(video.duration - data.duration) < 0.05)) {
        setSpeed('Frame');
        setPlaying(data.frame_count > 1);
      } else {
        start();
      }
    };
    void load();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      if (!video.paused) video.pause();
    };
  }, [archiveId, runId]);

  const seek = useCallback((target: number) => {
    const video = videoRef.current!;
    finished.current = false;
    position.current = Math.min(duration, Math.max(0, target));
    setTime(position.current);
    video.currentTime = position.current;
  }, [duration]);

  const midpoint = useCallback((index: number) => {
    const i = Math.max(0, Math.min(count - 1, index));
    const start = times?.[i] ?? i / fps;
    const end = i === count - 1 ? duration : times?.[i + 1] ?? (i + 1) / fps;
    return (start + end) / 2;
  }, [count, duration, fps, times]);

  function pause() {
    interacted.current = true;
    videoRef.current!.pause();
    setPlaying(false);
  }

  function step(delta: number) {
    pause();
    seek(midpoint(frameAt(position.current, fps, count, times) + delta));
  }

  function togglePlay() {
    interacted.current = true;
    if (count === 1) return;
    if (playing) return pause();
    if (finished.current || videoRef.current!.ended || position.current >= duration) seek(0);
    setPlaying(true);
  }

  useEffect(() => {
    const video = videoRef.current!;
    if (!playing || speed === 'Frame') {
      if (!video.paused) video.pause();
      return;
    }
    let active = true;
    video.playbackRate = speed;
    video.play().catch(() => {
      if (active && video.paused) setPlaying(false);
    });
    return () => { active = false; };
  }, [playing, speed]);

  useEffect(() => {
    if (!playing || speed !== 'Frame' || !duration || !ready) return;
    if (!count) {
      setSpeed(1);
      return;
    }
    const timer = window.setTimeout(() => {
      if (frame === count - 1) {
        finished.current = true;
        setPlaying(false);
      } else {
        seek(midpoint(frame + 1));
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [playing, speed, time, duration, count, frame, ready, seek, midpoint]);

  const sync = useCallback(() => {
    const video = videoRef.current!;
    if (dragging.current !== null || video.seeking || speed === 'Frame') return;
    position.current = video.currentTime;
    setTime(video.currentTime);
  }, [speed]);

  useEffect(() => {
    if (!playing || speed === 'Frame' || !count) return;
    let id: number;
    const tick = () => {
      sync();
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, speed, count, sync]);

  function release() {
    if (dragging.current === null) return;
    setPlaying(dragging.current && !short);
    dragging.current = null;
    setDragInfo(undefined);
  }

  return {
    videoRef, duration, time, frame, count, playing, speed, short, byFrame, togglePlay, step,
    changeSpeed(value: Speed) {
      interacted.current = true;
      if (value === 'Frame' && speed !== 'Frame') {
        sync();
        videoRef.current!.pause();
      }
      setSpeed(value);
    },
    skip(direction: number) {
      interacted.current = true;
      if (short) pause();
      seek(byFrame ? midpoint(direction < 0 ? 0 : count - 1) : position.current + direction * 5);
    },
    videoEvents: {
      onLoadedData() {
        setReady(true);
      },
      onPause() {
        const video = videoRef.current!;
        if (speed !== 'Frame' && video.paused && !video.ended) setPlaying(false);
      },
      onDurationChange() {
        const value = videoRef.current!.duration;
        if (!Number.isFinite(value)) return;
        setDuration(value);
        // Long videos can start before ffprobe returns.
        if (value > SHORT_SECONDS && !interacted.current && !info) {
          interacted.current = true;
          setPlaying(true);
        }
      },
      onTimeUpdate: sync,
      onEnded() {
        if (speed !== 'Frame' && dragging.current === null && videoRef.current!.ended) {
          sync();
          finished.current = true;
          setPlaying(false);
        }
      },
    },
    slider: {
      min: 0,
      max: byFrame ? count - 1 : duration || 100,
      step: byFrame ? 1 : 'any',
      value: byFrame ? frame : time,
      disabled: !duration || count === 1,
      onPointerDown(e: React.PointerEvent<HTMLInputElement>) {
        if (dragging.current !== null) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        dragging.current = playing;
        setDragInfo(info ?? null);
        pause();
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onBlur: release,
      onChange(e: React.ChangeEvent<HTMLInputElement>) {
        interacted.current = true;
        if (short) pause();
        const value = Number(e.target.value);
        seek(byFrame ? midpoint(value) : value);
      },
    },
  };
}
