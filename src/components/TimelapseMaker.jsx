import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  useDispatch,
  useSelector,
  shallowEqual,
} from '../store/react-redux/index.js';
import { t } from 'ttag';

import { api } from '../utils/utag.js';
import { notify } from '../store/actions/thunks.js';
import { pickOnMap, cancelMapPick } from '../ui/mapPick.js';
import {
  generateClientId,
  getViewportSize,
  safeRequestNotificationPermission,
  safeShowNotification,
} from '../utils/browserCompat.js';
import {
  TIMELAPSE_MAX_DAYS,
  TIMELAPSE_MAX_DIMENSION,
  TIMELAPSE_MAX_AREA_PIXELS,
  TIMELAPSE_MAX_FRAMES,
  TIMELAPSE_MIN_FPS,
  TIMELAPSE_MAX_FPS,
  TIMELAPSE_MIN_FRAMESKIP,
  TIMELAPSE_MAX_FRAMESKIP,
  formatCoordinatePair,
  normalizeTimelapseArea,
  computeViewportArea,
  computeDateRangePreset,
  buildDateList,
  estimateTimelapseStats,
  formatUtcIsoDate,
  formatTimelapseFilename,
} from '../utils/timelapseRules.js';

/* eslint-disable jsx-a11y/media-has-caption */

const PLAYBACK_RATES = [0.5, 1, 1.5, 2];

function formatBytes(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) {
    return '';
  }
  if (num < 1024 * 1024) {
    return `${Math.max(1, Math.round(num / 1024))} KB`;
  }
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function getTodayUtcIso() {
  return formatUtcIsoDate(Date.now());
}

const TimelapseMaker = () => {
  const [
    storeCanvasId,
    storeCanvases,
    currentView,
    currentViewscale,
  ] = useSelector((state) => [
    state.canvas?.canvasId,
    state.canvas?.canvases,
    state.canvas?.view,
    state.canvas?.viewscale,
  ], shallowEqual);

  const [canvases, setCanvases] = useState([]);
  const [canvasId, setCanvasId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startXY, setStartXY] = useState('');
  const [endXY, setEndXY] = useState('');
  const [fps, setFps] = useState('12');
  const [frameskip, setFrameskip] = useState('3');
  const [scaleOption, setScaleOption] = useState('auto');
  const [format, setFormat] = useState('mp4');
  const [showTimestamp, setShowTimestamp] = useState(true);

  const [pickingStep, setPickingStep] = useState(0); // 0 = idle, 1 = corner 1, 2 = corner 2
  const [availability, setAvailability] = useState({
    loading: false,
    checked: false,
    totalSnapshots: null,
    daysWithSnapshots: 0,
    error: '',
  });

  const [loading, setLoading] = useState(false);
  const [activeJobId, setActiveJobId] = useState('');
  const [progress, setProgress] = useState({
    percent: 0,
    stage: '',
    processedFrames: 0,
    frameCount: 0,
  });
  const [error, setError] = useState('');
  const [videoResult, setVideoResult] = useState(null);
  const [playbackRate, setPlaybackRate] = useState(1);

  const dispatch = useDispatch();
  const mountedRef = useRef(true);
  const pollTimerRef = useRef(null);
  const videoRef = useRef(null);
  const blobUrlRef = useRef('');
  const initializedAreaRef = useRef(false);

  const todayIso = useMemo(() => getTodayUtcIso(), []);

  const selectedCanvas = useMemo(
    () => canvases.find((c) => c.id === String(canvasId)) || null,
    [canvases, canvasId],
  );
  const canvasSize = Number(
    selectedCanvas?.size || storeCanvases?.[canvasId]?.size || 65536,
  );
  const canvasMinDate = selectedCanvas?.sd || '';

  const getLocalizedStage = (stage) => {
    switch (stage) {
      case 'Preparing history':
        return t`Preparing history`;
      case 'Scanning backups':
        return t`Scanning backups`;
      case 'Loading historical frames':
        return t`Loading historical frames`;
      case 'Creating video':
        return t`Creating video`;
      case 'Finishing up':
        return t`Finishing up`;
      case 'Completed':
        return t`Completed`;
      case 'Cancelled':
        return t`Cancelled`;
      default:
        return stage || t`Preparing history`;
    }
  };

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const revokeOldBlobUrl = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = '';
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
      cancelMapPick();
      revokeOldBlobUrl();
    };
  }, []);

  // Load eligible 2D canvases and initialize sensible defaults
  useEffect(() => {
    let cancelled = false;
    fetch(api`/api/canvases`, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(t`Could not load canvases`);
        }
        return response.json();
      })
      .then(({ canvases: data, defaultCanvas }) => {
        if (cancelled) {
          return;
        }
        const available = Object.entries(data || {})
          .filter(([, canvas]) => !canvas.v && !canvas.hid && !canvas.ed)
          .map(([id, canvas]) => ({
            id: String(id),
            title: canvas.title || t`Canvas ${id}`,
            size: Number(canvas.size) || 65536,
            sd: typeof canvas.sd === 'string' ? canvas.sd : '',
          }));
        setCanvases(available);

        const activeStoreId = storeCanvasId !== undefined && storeCanvasId !== null
          ? String(storeCanvasId)
          : '';
        const preferred = available.find((c) => c.id === activeStoreId)
          || available.find((c) => c.id === String(defaultCanvas))
          || available[0];

        if (preferred) {
          setCanvasId((prev) => prev || preferred.id);
          const preset = computeDateRangePreset(3, todayIso, preferred.sd);
          setStartDate((prev) => prev || preset.startDate);
          setEndDate((prev) => prev || preset.endDate);
          if (!initializedAreaRef.current) {
            initializedAreaRef.current = true;
            const vp = getViewportSize();
            const area = computeViewportArea({
              view: currentView || [0, 0],
              viewscale: currentViewscale || 1,
              viewportWidth: vp.width || 800,
              viewportHeight: vp.height || 600,
              canvasSize: preferred.size,
            });
            if (area.valid) {
              setStartXY(formatCoordinatePair(area.x, area.y));
              setEndXY(formatCoordinatePair(area.endX, area.endY));
            } else {
              setStartXY('-64, -64');
              setEndXY('64, 64');
            }
          }
        }
      })
      .catch((fetchError) => {
        if (!cancelled) {
          setError(fetchError.message);
        }
      });
    return () => {
      cancelled = true;
    };
    // Initialize once on mount using current map state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep playback rate synced on video element
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, videoResult]);

  const parsedArea = useMemo(
    () => normalizeTimelapseArea(startXY, endXY, canvasSize),
    [startXY, endXY, canvasSize],
  );

  const parsedDates = useMemo(
    () => buildDateList(startDate, endDate, TIMELAPSE_MAX_DAYS),
    [startDate, endDate],
  );

  // Debounced availability check against /api/timelapse/dates
  useEffect(() => {
    if (!canvasId || !parsedDates.valid) {
      setAvailability({
        loading: false,
        checked: false,
        totalSnapshots: null,
        daysWithSnapshots: 0,
        error: '',
      });
      return undefined;
    }

    let aborted = false;
    const controller = typeof AbortController === 'function'
      ? new AbortController()
      : null;

    const timer = window.setTimeout(async () => {
      setAvailability((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const qs = new URLSearchParams({
          canvasId: String(canvasId),
          startDate,
          endDate,
        }).toString();
        const res = await fetch(`${api`/api/timelapse/progress/dates`}?${qs}`, {
          credentials: 'include',
          signal: controller?.signal,
        });
        if (!res.ok) {
          if (!aborted) {
            setAvailability({
              loading: false,
              checked: false,
              totalSnapshots: null,
              daysWithSnapshots: 0,
              error: '',
            });
          }
          return;
        }
        const data = await res.json();
        if (!aborted) {
          setAvailability({
            loading: false,
            checked: true,
            totalSnapshots: Number(data.totalSnapshots) || 0,
            daysWithSnapshots: Number(data.daysWithSnapshots) || 0,
            error: '',
          });
        }
      } catch {
        if (!aborted) {
          setAvailability({
            loading: false,
            checked: false,
            totalSnapshots: null,
            daysWithSnapshots: 0,
            error: '',
          });
        }
      }
    }, 350);

    return () => {
      aborted = true;
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [canvasId, startDate, endDate, parsedDates.valid]);

  const previewStats = useMemo(() => {
    if (!parsedArea.valid || !parsedDates.valid) {
      return null;
    }
    return estimateTimelapseStats({
      width: parsedArea.width,
      height: parsedArea.height,
      dayCount: parsedDates.dayCount,
      fps: Number(fps),
      frameskip: Number(frameskip),
      scaleOption,
      actualSnapshotCount: availability.checked ? availability.totalSnapshots : null,
    });
  }, [parsedArea, parsedDates, fps, frameskip, scaleOption, availability]);

  const applyDatePreset = (days) => {
    const preset = computeDateRangePreset(days, todayIso, canvasMinDate);
    setStartDate(preset.startDate);
    setEndDate(preset.endDate);
    setError('');
  };

  const handleUseCurrentView = () => {
    cancelMapPick();
    setPickingStep(0);
    const vp = getViewportSize();
    const area = computeViewportArea({
      view: currentView || [0, 0],
      viewscale: currentViewscale || 1,
      viewportWidth: vp.width || 800,
      viewportHeight: vp.height || 600,
      canvasSize,
    });
    if (area.valid) {
      setStartXY(formatCoordinatePair(area.x, area.y));
      setEndXY(formatCoordinatePair(area.endX, area.endY));
      setError('');
    }
  };

  const handlePickOnMap = async () => {
    if (pickingStep > 0) {
      cancelMapPick();
      setPickingStep(0);
      return;
    }
    setError('');
    setPickingStep(1);
    dispatch(notify(t`Click the first corner of your timelapse area on the map.`));
    const first = await pickOnMap();
    if (!mountedRef.current || !first) {
      if (mountedRef.current) {
        setPickingStep(0);
      }
      return;
    }
    setStartXY(formatCoordinatePair(first[0], first[1]));
    setPickingStep(2);
    dispatch(notify(t`Now click the opposite corner on the map.`));
    const second = await pickOnMap();
    if (!mountedRef.current) {
      return;
    }
    setPickingStep(0);
    if (!second) {
      return;
    }
    const normalized = normalizeTimelapseArea(first, second, canvasSize);
    if (normalized.x !== undefined && normalized.endX !== undefined) {
      setStartXY(formatCoordinatePair(normalized.x, normalized.y));
      setEndXY(formatCoordinatePair(normalized.endX, normalized.endY));
    } else {
      setEndXY(formatCoordinatePair(second[0], second[1]));
    }
  };

  const handleCancelJob = async () => {
    const jobId = activeJobId;
    stopPolling();
    setLoading(false);
    setActiveJobId('');
    setProgress({ percent: 0, stage: t`Cancelled`, processedFrames: 0, frameCount: 0 });
    if (jobId) {
      try {
        await fetch(api`/api/timelapse`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'cancel', jobId }),
        });
      } catch {
        // Ignore network errors while cancelling
      }
    }
  };

  const notifyTimelapseDone = async (permissionPromise) => {
    dispatch(notify(t`Your timelapse is ready to view and download.`));
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }
    try {
      const permission = permissionPromise
        ? await permissionPromise
        : Notification.permission;
      if (permission === 'granted') {
        const browserNotification = safeShowNotification(
          t`Your timelapse is ready`,
          { body: t`Return to the game to watch or download it.` },
        );
        if (browserNotification) {
          browserNotification.onclick = () => {
            window.focus();
            browserNotification.close();
          };
        }
      }
    } catch {
      // Ignore notification errors on restricted browsers
    }
  };

  const startPollingJob = (jobId, permissionPromise, fallbackFilename) => {
    let consecutiveErrors = 0;

    const pollOnce = async () => {
      if (!mountedRef.current) {
        return;
      }
      try {
        const progressResponse = await fetch(
          api`/api/timelapse/progress/${jobId}`,
          { credentials: 'include' },
        );
        if (!mountedRef.current) {
          return;
        }
        if (progressResponse.status === 404) {
          consecutiveErrors += 1;
          if (consecutiveErrors >= 6) {
            setError(t`Timelapse job expired or could not be found. Please try again.`);
            setLoading(false);
            setActiveJobId('');
            return;
          }
          pollTimerRef.current = window.setTimeout(pollOnce, 1500);
          return;
        }
        if (!progressResponse.ok) {
          throw new Error(`HTTP ${progressResponse.status}`);
        }
        consecutiveErrors = 0;
        const data = await progressResponse.json();
        setProgress({
          percent: Number(data.percent) || 0,
          stage: getLocalizedStage(data.stage),
          processedFrames: Number(data.processedFrames) || 0,
          frameCount: Number(data.frameCount) || 0,
        });

        if (data.status === 'completed') {
          const baseProgressUrl = api`/api/timelapse/progress/${jobId}`;
          const streamUrl = `${baseProgressUrl}?stream=1`;
          const downloadUrl = `${baseProgressUrl}?download=1`;
          revokeOldBlobUrl();
          setVideoResult({
            previewUrl: streamUrl,
            downloadUrl,
            filename: data.filename || fallbackFilename,
            width: data.width,
            height: data.height,
            frameCount: data.frameCount,
            durationSeconds: data.durationSeconds,
            fileSize: data.fileSize,
            format: data.format || format,
          });
          setLoading(false);
          setActiveJobId('');
          notifyTimelapseDone(permissionPromise);
          return;
        }

        if (data.status === 'failed' || data.status === 'cancelled') {
          setError(
            data.status === 'cancelled'
              ? t`Timelapse creation was cancelled.`
              : (data.error || t`Could not create the timelapse`),
          );
          setLoading(false);
          setActiveJobId('');
          return;
        }

        pollTimerRef.current = window.setTimeout(pollOnce, 1200);
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 6) {
          if (mountedRef.current) {
            setError(t`Lost connection while checking timelapse progress. Please try again.`);
            setLoading(false);
            setActiveJobId('');
          }
          return;
        }
        pollTimerRef.current = window.setTimeout(pollOnce, 2000);
      }
    };

    pollTimerRef.current = window.setTimeout(pollOnce, 900);
  };

  async function submit(event) {
    event.preventDefault();
    if (loading) {
      return;
    }
    cancelMapPick();
    setPickingStep(0);

    if (!parsedArea.valid) {
      if (parsedArea.error === 'area_too_small') {
        setError(t`Selected area must be at least 2x2 pixels.`);
      } else if (parsedArea.error === 'area_too_large') {
        setError(
          t`Selected area is too large (max ${TIMELAPSE_MAX_DIMENSION}px side and 1,048,576 total pixels).`,
        );
      } else {
        setError(t`Enter valid coordinates as X, Y or paste a map link.`);
      }
      return;
    }

    if (!parsedDates.valid) {
      if (parsedDates.error === 'start_after_end') {
        setError(t`Start date must be on or before end date.`);
      } else if (parsedDates.error === 'range_too_long') {
        setError(t`You can export at most ${TIMELAPSE_MAX_DAYS} days per timelapse.`);
      } else {
        setError(t`Select a valid start and end date.`);
      }
      return;
    }

    if (availability.checked && availability.totalSnapshots === 0) {
      setError(t`No historical backups exist for this canvas and date range.`);
      return;
    }

    if (previewStats?.exceedsMaxFrames) {
      setError(
        t`Too many frames (${previewStats.estimatedFrames} > ${TIMELAPSE_MAX_FRAMES}). Increase Frame skip or shorten the date range.`,
      );
      return;
    }

    // Normalize display inputs so reversed corners look clean
    setStartXY(formatCoordinatePair(parsedArea.x, parsedArea.y));
    setEndXY(formatCoordinatePair(parsedArea.endX, parsedArea.endY));

    setLoading(true);
    setProgress({
      percent: 2,
      stage: t`Preparing history`,
      processedFrames: 0,
      frameCount: 0,
    });
    setError('');
    revokeOldBlobUrl();
    setVideoResult(null);

    let notificationPermission = null;
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      notificationPermission = safeRequestNotificationPermission();
    }

    const progressId = generateClientId();
    const fallbackFilename = formatTimelapseFilename({
      canvasId,
      startDate,
      endDate,
      format,
    });

    try {
      const response = await fetch(api`/api/timelapse`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          canvasId,
          startDate,
          endDate,
          x: parsedArea.x,
          y: parsedArea.y,
          endX: parsedArea.endX,
          endY: parsedArea.endY,
          fps: Number(fps),
          frameskip: Number(frameskip),
          scale: scaleOption === 'auto' ? 'auto' : Number(scaleOption),
          format,
          showTimestamp,
          progressId,
          async: true,
        }),
      });

      const contentType = response.headers.get('content-type') || '';

      if (!response.ok) {
        let message = t`Could not create the timelapse`;
        try {
          const data = await response.json();
          message = data.errors?.[0] || data.error || message;
        } catch {
          if (response.status === 504 || response.status === 524) {
            message = t`The server timed out while rendering. Try a smaller area or higher frame skip.`;
          }
        }
        throw new Error(message);
      }

      if (contentType.includes('application/json')) {
        const data = await response.json();
        const jobId = data.jobId || progressId;
        setActiveJobId(jobId);
        startPollingJob(jobId, notificationPermission, fallbackFilename);
        return;
      }

      // Backward compatibility if server streamed the video synchronously
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      blobUrlRef.current = blobUrl;
      setVideoResult({
        previewUrl: blobUrl,
        downloadUrl: blobUrl,
        filename: fallbackFilename,
        fileSize: blob.size,
        format,
      });
      setProgress({
        percent: 100,
        stage: t`Completed`,
        processedFrames: 0,
        frameCount: 0,
      });
      setLoading(false);
      notifyTimelapseDone(notificationPermission);
    } catch (requestError) {
      stopPolling();
      setError(requestError.message || t`Could not create the timelapse`);
      setLoading(false);
      setActiveJobId('');
    }
  }

  const areaErrorText = useMemo(() => {
    if (!startXY && !endXY) {
      return '';
    }
    if (parsedArea.valid) {
      return '';
    }
    if (parsedArea.error === 'area_too_small') {
      return t`Area must be at least 2×2 pixels.`;
    }
    if (parsedArea.error === 'area_too_large') {
      const maxAreaLabel = TIMELAPSE_MAX_AREA_PIXELS.toLocaleString();
      return t`Area exceeds max size (${parsedArea.width}×${parsedArea.height}; limit ${TIMELAPSE_MAX_DIMENSION}px side, ${maxAreaLabel} px total).`;
    }
    return t`Enter coordinates as X, Y (or paste a map URL).`;
  }, [startXY, endXY, parsedArea]);

  const dateErrorText = useMemo(() => {
    if (!startDate || !endDate || parsedDates.valid) {
      return '';
    }
    if (parsedDates.error === 'start_after_end') {
      return t`Start date must be before or equal to end date.`;
    }
    if (parsedDates.error === 'range_too_long') {
      return t`Maximum range is ${TIMELAPSE_MAX_DAYS} days.`;
    }
    return t`Invalid date range.`;
  }, [startDate, endDate, parsedDates]);

  return (
    <section className="userarea-panel timelapse-panel">
      <div className="timelapse-header">
        <div>
          <h3>{t`Timelapse maker`}</h3>
          <p className="timelapse-subtitle">
            {t`Export any canvas region up to ${TIMELAPSE_MAX_DAYS} days as a crisp pixel-art video (1 export every 30 min).`}
          </p>
        </div>
      </div>

      <form className="timelapse-form" onSubmit={submit}>
        <label className="timelapse-field">
          <span>{t`Canvas`}</span>
          <select
            value={canvasId}
            onChange={(event) => {
              const nextId = event.currentTarget.value;
              setCanvasId(nextId);
              const target = canvases.find((c) => c.id === nextId);
              if (target?.sd && startDate && startDate < target.sd) {
                const preset = computeDateRangePreset(3, todayIso, target.sd);
                setStartDate(preset.startDate);
                setEndDate(preset.endDate);
              }
            }}
            disabled={loading}
            required
          >
            {canvases.map(({ id, title }) => (
              <option key={id} value={id}>{title}</option>
            ))}
          </select>
        </label>

        <div className="timelapse-section-head">
          <span>{t`Area selection`}</span>
          <div className="timelapse-quick-actions">
            <button
              type="button"
              className={`timelapse-mini-btn${pickingStep > 0 ? ' active' : ''}`}
              onClick={handlePickOnMap}
              disabled={loading}
            >
              {pickingStep === 1
                ? t`Cancel (pick corner 1)`
                : pickingStep === 2
                  ? t`Cancel (pick corner 2)`
                  : t`Pick on map`}
            </button>
            <button
              type="button"
              className="timelapse-mini-btn"
              onClick={handleUseCurrentView}
              disabled={loading}
            >
              {t`Use current view`}
            </button>
          </div>
        </div>

        <div className="timelapse-grid-2">
          <label className="timelapse-field">
            <span>{t`Corner 1 (X, Y)`}</span>
            <input
              type="text"
              value={startXY}
              onInput={(event) => setStartXY(event.currentTarget.value)}
              onChange={(event) => setStartXY(event.currentTarget.value)}
              placeholder={t`X, Y or map link`}
              disabled={loading}
              required
            />
          </label>
          <label className="timelapse-field">
            <span>{t`Corner 2 (X, Y)`}</span>
            <input
              type="text"
              value={endXY}
              onInput={(event) => setEndXY(event.currentTarget.value)}
              onChange={(event) => setEndXY(event.currentTarget.value)}
              placeholder={t`X, Y or map link`}
              disabled={loading}
              required
            />
          </label>
        </div>
        {areaErrorText && <p className="timelapse-inline-warn">{areaErrorText}</p>}

        <div className="timelapse-section-head">
          <span>{t`Date range (UTC)`}</span>
          <div className="timelapse-quick-actions">
            <button
              type="button"
              className="timelapse-mini-btn"
              onClick={() => applyDatePreset(1)}
              disabled={loading}
            >
              {t`24h`}
            </button>
            <button
              type="button"
              className="timelapse-mini-btn"
              onClick={() => applyDatePreset(3)}
              disabled={loading}
            >
              {t`3 days`}
            </button>
            <button
              type="button"
              className="timelapse-mini-btn"
              onClick={() => applyDatePreset(7)}
              disabled={loading}
            >
              {t`7 days`}
            </button>
          </div>
        </div>

        <div className="timelapse-grid-2">
          <label className="timelapse-field">
            <span>{t`Start date`}</span>
            <input
              type="date"
              value={startDate}
              min={canvasMinDate || undefined}
              max={endDate || todayIso}
              onInput={(event) => setStartDate(event.currentTarget.value)}
              onChange={(event) => setStartDate(event.currentTarget.value)}
              disabled={loading}
              required
            />
          </label>
          <label className="timelapse-field">
            <span>{t`End date`}</span>
            <input
              type="date"
              value={endDate}
              min={startDate || canvasMinDate || undefined}
              max={todayIso}
              onInput={(event) => setEndDate(event.currentTarget.value)}
              onChange={(event) => setEndDate(event.currentTarget.value)}
              disabled={loading}
              required
            />
          </label>
        </div>
        {dateErrorText && <p className="timelapse-inline-warn">{dateErrorText}</p>}

        <div className="timelapse-grid-4">
          <label className="timelapse-field">
            <span>{t`FPS`}</span>
            <input
              type="number"
              min={TIMELAPSE_MIN_FPS}
              max={TIMELAPSE_MAX_FPS}
              value={fps}
              onInput={(event) => setFps(event.currentTarget.value)}
              onChange={(event) => setFps(event.currentTarget.value)}
              disabled={loading}
              required
            />
          </label>
          <label className="timelapse-field">
            <span>{t`Frame skip`}</span>
            <input
              type="number"
              min={TIMELAPSE_MIN_FRAMESKIP}
              max={TIMELAPSE_MAX_FRAMESKIP}
              value={frameskip}
              onInput={(event) => setFrameskip(event.currentTarget.value)}
              onChange={(event) => setFrameskip(event.currentTarget.value)}
              disabled={loading}
              required
            />
          </label>
          <label className="timelapse-field">
            <span>{t`Pixel scale`}</span>
            <select
              value={String(scaleOption)}
              onChange={(event) => setScaleOption(event.currentTarget.value)}
              disabled={loading}
            >
              <option value="auto">{t`Auto (crisp)`}</option>
              <option value="1">1×</option>
              <option value="2">2×</option>
              <option value="4">4×</option>
            </select>
          </label>
          <label className="timelapse-field">
            <span>{t`Format`}</span>
            <select
              value={format}
              onChange={(event) => setFormat(event.currentTarget.value)}
              disabled={loading}
            >
              <option value="mp4">{t`MP4 (Universal)`}</option>
              <option value="webm">{t`WebM`}</option>
            </select>
          </label>
        </div>

        <label className="timelapse-checkbox">
          <input
            type="checkbox"
            checked={showTimestamp}
            onChange={(event) => setShowTimestamp(event.currentTarget.checked)}
            disabled={loading}
          />
          <span>{t`Show UTC date & time overlay on frames`}</span>
        </label>

        {previewStats && (
          <div className="timelapse-summary">
            <div>
              <strong>{t`Region`}</strong>
              <span>{`${parsedArea.width} × ${parsedArea.height} px`}</span>
            </div>
            <div>
              <strong>{t`Output`}</strong>
              <span>{`${previewStats.output.outputWidth} × ${previewStats.output.outputHeight} (${previewStats.output.scale}×)`}</span>
            </div>
            <div>
              <strong>{t`Frames`}</strong>
              <span>
                {availability.loading
                  ? t`Checking backups...`
                  : availability.checked
                    ? (availability.totalSnapshots === 0
                        ? t`No backups found`
                        : t`${previewStats.estimatedFrames} frames (~${previewStats.durationSeconds}s)`)
                    : t`~${previewStats.estimatedFrames} frames (~${previewStats.durationSeconds}s)`}
              </span>
            </div>
          </div>
        )}

        {previewStats?.exceedsMaxFrames && (
          <p className="timelapse-inline-warn">
            {t`Estimated frames (${previewStats.estimatedFrames}) exceed the ${TIMELAPSE_MAX_FRAMES} frame limit. Increase Frame skip or shorten the date range.`}
          </p>
        )}

        <div className="timelapse-submit-row">
          <button
            type="submit"
            disabled={
              loading
              || !canvases.length
              || !parsedArea.valid
              || !parsedDates.valid
              || Boolean(previewStats?.exceedsMaxFrames)
              || (availability.checked && availability.totalSnapshots === 0)
            }
          >
            {loading ? t`Creating timelapse...` : t`Create timelapse`}
          </button>
          {loading && (
            <button
              type="button"
              className="timelapse-cancel-btn"
              onClick={handleCancelJob}
            >
              {t`Cancel`}
            </button>
          )}
        </div>
      </form>

      {loading && (
        <div className="timelapse-progress" aria-live="polite">
          <div className="timelapse-progress-label">
            <span>
              {progress.stage}
              {progress.frameCount > 0 && progress.processedFrames > 0
                ? ` (${progress.processedFrames}/${progress.frameCount})`
                : ''}
            </span>
            <span>{progress.percent}%</span>
          </div>
          <progress
            max="100"
            value={progress.percent}
            aria-label={t`Timelapse creation progress`}
          />
        </div>
      )}

      {error && <p className="timelapse-error" role="alert">{error}</p>}

      {videoResult && (
        <div className="timelapse-result">
          <video
            ref={videoRef}
            key={videoResult.previewUrl}
            src={videoResult.previewUrl}
            controls
            playsInline
            loop
            preload="metadata"
            className="timelapse-video"
          >
            {t`Your browser cannot preview this timelapse video.`}
          </video>

          <div className="timelapse-result-controls">
            <div className="timelapse-speed-group">
              <span>{t`Speed:`}</span>
              {PLAYBACK_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  className={`timelapse-mini-btn${playbackRate === rate ? ' active' : ''}`}
                  onClick={() => setPlaybackRate(rate)}
                >
                  {`${rate}×`}
                </button>
              ))}
            </div>

            <a
              href={videoResult.downloadUrl}
              download={videoResult.filename}
              className="button timelapse-download-btn"
            >
              {t`Download timelapse`}
            </a>
          </div>

          <p className="timelapse-result-meta">
            {[
              videoResult.width && videoResult.height
                ? `${videoResult.width}×${videoResult.height}`
                : '',
              videoResult.frameCount
                ? t`${videoResult.frameCount} frames`
                : '',
              videoResult.durationSeconds
                ? `${videoResult.durationSeconds}s`
                : '',
              formatBytes(videoResult.fileSize),
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
      )}
    </section>
  );
};

export default TimelapseMaker;
