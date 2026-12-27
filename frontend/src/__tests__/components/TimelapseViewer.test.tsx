/**
 * The timelapse player fits the screen whatever the video's shape (#3281).
 *
 * The video was sized by the width of the dialog alone, and the dialog had no
 * height limit. A portrait timelapse -- a 16:9 camera turned to 9:16 with the
 * External Camera rotation -- came out taller than a landscape screen, and
 * pushed the play, seek and speed controls below the bottom edge where they
 * could not be reached.
 *
 * jsdom does no layout, so these pin the limits that make it fit: the dialog
 * is never taller than the screen, and the video leaves room for the header
 * and the controls under it.
 */

import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { render } from '../utils';
import i18n from '../../i18n';
import { TimelapseViewer } from '../../components/TimelapseViewer';
import { api } from '../../api/client';
import { frameAt } from '../../hooks/useFrameNavigation';

const sample = {
  duration: 1 / 6, fps: 24, frame_count: 4, frame_timestamps: [0, 1 / 24, 2 / 24, 3 / 24],
  width: 100, height: 100, file_size: 100, codec: 'h264', has_audio: false,
};

async function load(data: Partial<typeof sample> = {}) {
  const info = { ...sample, ...data };
  vi.mocked(api.getTimelapseInfo).mockResolvedValue(info);
  const view = renderViewer();
  const video = view.container.querySelector('video')!;
  Object.defineProperty(video, 'duration', { value: info.duration });
  await act(async () => { fireEvent.durationChange(video); fireEvent.loadedData(video); });
  return { ...view, video, slider: screen.getByRole('slider') };
}

function renderViewer() {
  return render(
    <TimelapseViewer src="/timelapse.mp4" title="Bracket - Timelapse" downloadFilename="bracket.mp4" archiveId={7} onClose={vi.fn()} />,
  );
}

describe('TimelapseViewer', () => {
  beforeAll(() => {
    vi.spyOn(api, 'getTimelapseInfo').mockRejectedValue(new Error('no ffprobe'));
    // jsdom has no media playback; autoPlay must not throw.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.mocked(api.getTimelapseInfo).mockRejectedValue(new Error('no ffprobe'));
    await i18n.changeLanguage('en');
  });

  it('keeps the dialog within the height of the screen', () => {
    renderViewer();
    const dialog = screen.getByTestId('timelapse-viewer');
    expect(dialog.className).toMatch(/max-h-\[calc\(100dvh-2rem\)\]/);
    expect(dialog.className).toContain('overflow-y-auto');
  });

  it('limits the video height and fits it inside that box', () => {
    const { container } = renderViewer();
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video!.className).toMatch(/max-h-\[calc\(100dvh-[0-9.]+rem\)\]/);
    expect(video!.className).toContain('object-contain');
  });

  it('labels its buttons in the language of the page', async () => {
    await i18n.loadLanguages('de');
    await i18n.changeLanguage('de');
    renderViewer();

    expect(screen.getByText(i18n.t('common.edit'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('common.download'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('timelapseViewer.speed'))).toBeInTheDocument();
    expect(screen.getByTitle(i18n.t('timelapseViewer.skipBack5s'))).toBeInTheDocument();
    expect(screen.getByTitle(i18n.t('timelapseViewer.skipForward5s'))).toBeInTheDocument();
    // German really was loaded, so the checks above did not pass on English.
    expect(i18n.t('common.download')).not.toBe('Download');
  });

  it('uses display timestamps and clamps a fractional rate at the end', () => {
    expect(frameAt(0.13, 30, 3, [0, 0.1, 0.4])).toBe(1);
    expect(frameAt(0.4, 30, 3, [0, 0.1, 0.4])).toBe(2);
    expect(frameAt(1, 24000 / 1001, 50)).toBe(23);
    expect(frameAt(2, 25, 50)).toBe(49);
  });

  it('retains rapid steps and seeks to the middle of the last frame', async () => {
    const { video, slider } = await load();
    expect(slider).toHaveAttribute('max', '3');
    expect(screen.getByText('0.167s')).toBeInTheDocument();
    expect(screen.getByTitle('Previous frame')).toBeDisabled();
    const next = screen.getByTitle('Next frame');
    act(() => { next.click(); next.click(); next.click(); });
    expect(next).toBeDisabled();
    expect(video.currentTime).toBeCloseTo(3.5 / 24, 6);
    fireEvent.click(screen.getByTitle('First frame'));
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
  });

  it('holds each frame for a second, replays, and cleans up on unmount', async () => {
    vi.useFakeTimers();
    const { unmount } = await load();
    for (let i = 1; i <= 4; i++) {
      expect(screen.getByText(`${i} / 4`)).toBeInTheDocument();
      expect(screen.getByLabelText('Pause')).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1000); });
    }
    fireEvent.click(screen.getByLabelText('Play'));
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    const clear = vi.spyOn(window, 'clearTimeout');
    unmount();
    expect(clear).toHaveBeenCalled();
    clear.mockRestore();
  });

  it('protects the drag position and keeps short clips paused across speed changes', async () => {
    const { video, slider } = await load();
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: '2' } });
    video.currentTime = 0;
    fireEvent.timeUpdate(video);
    expect(slider).toHaveValue('2');
    fireEvent.pointerUp(slider);
    fireEvent.click(screen.getByText('1x'));
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
    expect(screen.getByText('3 / 4')).toBeInTheDocument();
  });

  it('resumes a long video after dragging and preserves playback when changing modes', async () => {
    const { slider, video } = await load({ duration: 300, frame_count: 7200, frame_timestamps: undefined });
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: '84.01' } });
    fireEvent.pointerUp(slider);
    expect(screen.getByText('2017 / 7200')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Frame'));
    expect(screen.getByLabelText('Pause')).toBeInTheDocument();
    fireEvent.click(screen.getByText('2x'));
    expect(video.playbackRate).toBe(2);
    expect(video.currentTime).toBeCloseTo(84.01);
  });

  it('shows a single static frame', async () => {
    const { slider } = await load({ frame_count: 1, frame_timestamps: [0] });
    expect(slider).toBeDisabled();
    expect(screen.getByLabelText('Play')).toBeDisabled();
  });

  it('discards the previous timer and requests the selected run on a source change', async () => {
    vi.useFakeTimers();
    const { rerender } = await load();
    vi.mocked(api.getTimelapseInfo).mockResolvedValue({ ...sample, frame_count: 1, frame_timestamps: [0] });
    await act(async () => {
      rerender(
        <TimelapseViewer src="/run.mp4" title="Run" downloadFilename="run.mp4" archiveId={7} runId={8} onClose={vi.fn()} />,
      );
    });
    const video = document.querySelector('video')!;
    Object.defineProperty(video, 'duration', { value: sample.duration });
    fireEvent.durationChange(video);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(api.getTimelapseInfo).toHaveBeenLastCalledWith(7, 8);
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.queryByText('Edit')).toBeNull();
  });

  it('supports fractional seeking without metadata', async () => {
    const video = renderViewer().container.querySelector('video')!;
    Object.defineProperty(video, 'duration', { value: 0.167 });
    await act(async () => { fireEvent.durationChange(video); fireEvent.loadedData(video); });
    const slider = screen.getByRole('slider');
    expect(slider).toHaveAttribute('step', 'any');
    expect(screen.queryByText('Frame')).toBeNull();
    fireEvent.change(slider, { target: { value: '0.075' } });
    expect(video.currentTime).toBe(0.075);
  });
});
