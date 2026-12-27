"""Frame metadata must be trustworthy even when the editor has a fallback fps."""

import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from backend.app.services.timelapse_processor import TimelapseProcessor


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("duration", "count", "rate", "average", "pts", "expected"),
    [
        (1, 3, "24/1", "3/1", [0, 0.6, 0.1], 3),
        (1, None, "3/1", "3/1", [0, 0.1, 0.6], 3),
        (1, 1, "1/1", "1/1", [0], 1),
        (1, 3, "3/1", "3/1", [0, 0, 0.1], None),
        (1, 3, "3/1", "3/1", [0, 0.5], None),
        (300, 7200, "24/1", "24/1", None, 7200),
        (300, 7200, "30/1", "24/1", None, None),
        (300, None, "30/1", "30/1", None, None),
        (300, 9000, "0/0", "0/0", None, None),
    ],
)
async def test_frame_metadata(tmp_path, duration, count, rate, average, pts, expected):
    stream = {"codec_type": "video", "nb_frames": count, "r_frame_rate": rate, "avg_frame_rate": average}
    responses = [{"format": {"duration": duration}, "streams": [stream]}]
    if pts and not count:
        responses.append({"frames": [{"best_effort_timestamp_time": t} for t in pts]})
    elif pts:
        responses.append({"packets": [{"pts_time": t} for t in pts]})
    process = MagicMock(returncode=0)
    process.communicate = AsyncMock(side_effect=[(json.dumps(r).encode(), b"") for r in responses])
    with (
        patch("backend.app.services.timelapse_processor.get_ffmpeg_path", return_value="ffmpeg"),
        patch("asyncio.create_subprocess_exec", return_value=process) as probe,
    ):
        info = await TimelapseProcessor(tmp_path / "test.mp4").get_info()
    assert info["frame_count"] == expected
    assert info["frame_timestamps"] == (sorted(pts) if expected and pts else None)
    assert probe.call_count == len(responses)
