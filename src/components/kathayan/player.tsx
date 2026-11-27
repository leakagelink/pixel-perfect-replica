import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize,
  Subtitles,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPlayback, rememberProgress } from "@/lib/backend";
import { useCatalogue } from "@/lib/use-app";
import { EmptyState } from "./shell";
import { EpisodeRows } from "./detail";
import { NoteRail } from "./home";

const time = (s: number) =>
  `${Math.floor(s / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(s % 60)
    .toString()
    .padStart(2, "0")}`;

type Grant = Awaited<ReturnType<typeof getPlayback>>;

export function PlayerPage({
  id,
  episode = 1,
  season = 1,
  trailer = false,
}: {
  id: string;
  episode?: number;
  season?: number;
  trailer?: boolean;
}) {
  const { findTitle, episodesFor } = useCatalogue();
  const title = findTitle(id);
  const episodes = episodesFor(id, season);
  const ep = episodes[episode - 1] ?? episodes[0];
  const videoRef = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [grant, setGrant] = useState<Grant | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(75);
  const [tab, setTab] = useState("Episodes");
  const [subtitles, setSubtitles] = useState(false);
  const [audio, setAudio] = useState("Hindi");
  const [quality, setQuality] = useState("Auto");
  const [levels, setLevels] = useState<string[]>(["Auto"]);
  const hlsRef = useRef<{ destroy: () => void; currentLevel: number; levels: { height: number }[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setGrant(null);
    setPlaying(false);
    setPosition(0);
    getPlayback({ data: { titleId: id, season, episode } }).then((result) => {
      if (!cancelled) {
        setGrant(result);
        if (result.allowed) {
          setDuration(result.durationSec);
          setPosition(result.resumeAt);
          setAudio(result.audio[0] ?? "Hindi");
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id, episode, season]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !grant?.allowed || !grant.streamUrl) return;
    let destroyed = false;
    const source = grant.streamUrl;
    const startAt = grant.resumeAt;
    const attach = async () => {
      if (source.endsWith(".m3u8") && !video.canPlayType("application/vnd.apple.mpegurl")) {
        const { default: Hls } = await import("hls.js");
        if (destroyed || !Hls.isSupported()) return;
        const hls = new Hls();
        hls.loadSource(source);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          const names = ["Auto", ...hls.levels.map((level) => `${level.height}p`)];
          setLevels(names);
          if (startAt > 0) video.currentTime = startAt;
        });
        hlsRef.current = hls;
      } else {
        video.src = source;
        video.addEventListener("loadedmetadata", () => {
          if (startAt > 0) video.currentTime = startAt;
        }, { once: true });
      }
    };
    void attach();
    return () => {
      destroyed = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [grant]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume / 100;
  }, [volume]);

  useEffect(() => {
    if (!grant?.allowed || !grant.episodeId) return;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.paused) return;
      void rememberProgress({
        data: {
          episodeId: grant.episodeId,
          positionSec: video.currentTime,
          durationSec: video.duration || grant.durationSec,
        },
      });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [grant]);

  if (!title || !ep) {
    return (
      <EmptyState title="This story is unavailable" description="Choose another title from the catalogue." action />
    );
  }

  const locked = grant && !grant.allowed;
  const caption =
    audio === "Hindi" || subtitles
      ? grant?.allowed
        ? (audio === "Hindi" ? grant.subtitles.hi : grant.subtitles.en)?.split("\n").filter(Boolean).at(-1)
        : ""
      : "";

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video || !grant?.allowed || !grant.streamUrl) return;
    if (video.paused) await video.play();
    else video.pause();
  };

  const fullscreen = async () => {
    if (!stage.current) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.current.requestFullscreen();
    } catch {
      /* fullscreen can be refused by the browser */
    }
  };

  const seek = (next: number) => {
    const video = videoRef.current;
    if (video && grant?.allowed && grant.streamUrl) video.currentTime = next;
    setPosition(next);
  };

  return (
    <>
      <Button asChild variant="icon" className="mb-4 px-0">
        <Link to="/title/$id" params={{ id }}>
          <ArrowLeft size={16} />
          Back to {title.title}
        </Link>
      </Button>
      <div ref={stage} className="player-stage" aria-label="KATHAYAN player">
        {!grant?.allowed || !grant.streamUrl ? <img src={title.image} alt={title.title} /> : null}
        <video
          ref={videoRef}
          className={grant?.allowed && grant.streamUrl ? "absolute inset-0 h-full w-full object-cover" : "hidden"}
          poster={title.image}
          playsInline
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
          onDurationChange={(event) => setDuration(event.currentTarget.duration || duration)}
        />
        <div className="player-center">
          <Button variant="icon" size="icon" title={playing ? "Pause" : "Play"} aria-label={playing ? "Pause" : "Play"} onClick={() => void togglePlay()}>
            {playing ? <Pause size={28} /> : <Play size={28} fill="currentColor" />}
          </Button>
        </div>
        <span className="absolute left-5 top-4 eyebrow">
          KATHAYAN · {trailer ? "TRAILER" : grant?.allowed && grant.streamUrl ? "PLAYING" : "MASTER"}
        </span>
        {subtitles && caption && (
          <div className="absolute bottom-24 left-0 right-0 text-center text-sm">
            <span className="bg-background/80 p-2 rounded">{caption}</span>
          </div>
        )}
        <div className="player-controls">
          <input
            type="range"
            aria-label="Playback progress"
            min={0}
            max={duration || 1}
            value={Math.min(position, duration || 1)}
            onChange={(event) => seek(Number(event.target.value))}
          />
          <div className="control-row">
            <div className="control-group">
              <Button variant="icon" size="icon" aria-label={playing ? "Pause playback" : "Resume playback"} title={playing ? "Pause" : "Play"} onClick={() => void togglePlay()}>
                {playing ? <Pause /> : <Play />}
              </Button>
              <Button variant="icon" size="icon" aria-label="Back 10 seconds" title="Back 10 seconds" onClick={() => seek(Math.max(0, position - 10))}>
                <RotateCcw />
              </Button>
              <Button variant="icon" size="icon" aria-label="Forward 10 seconds" title="Forward 10 seconds" onClick={() => seek(Math.min(duration || position + 10, position + 10))}>
                <RotateCw />
              </Button>
              <span aria-live="off">
                {time(position)} / {time(duration)}
              </span>
              <Button className="volume-icon" variant="icon" size="icon" aria-label={volume ? "Mute" : "Unmute"} title={volume ? "Mute" : "Unmute"} onClick={() => setVolume((value) => (value ? 0 : 75))}>
                {volume ? <Volume2 /> : <VolumeX />}
              </Button>
              <input className="volume-slider" type="range" min={0} max={100} value={volume} aria-label="Volume" onChange={(event) => setVolume(Number(event.target.value))} />
            </div>
            <div className="control-group">
              <select
                aria-label="Video quality"
                value={quality}
                onChange={(event) => {
                  const next = event.target.value;
                  setQuality(next);
                  const hls = hlsRef.current;
                  if (!hls) return;
                  hls.currentLevel = next === "Auto" ? -1 : hls.levels.findIndex((level) => `${level.height}p` === next);
                }}
              >
                {levels.map((level) => (
                  <option key={level}>{level}</option>
                ))}
              </select>
              <Button variant="icon" size="icon" aria-label="Subtitles" title="Subtitles" aria-pressed={subtitles} className={subtitles ? "text-primary" : ""} onClick={() => setSubtitles(!subtitles)}>
                <Subtitles />
              </Button>
              <select aria-label="Audio track" value={audio} onChange={(event) => setAudio(event.target.value)}>
                {(grant?.allowed ? grant.audio : ["Hindi"]).map((language) => (
                  <option key={language}>{language}</option>
                ))}
              </select>
              <Button variant="icon" size="icon" title="Fullscreen" aria-label="Fullscreen" onClick={() => void fullscreen()}>
                <Maximize />
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div className="player-info">
        <div>
          <div className="eyebrow">
            {title.title} · {trailer ? "TRAILER" : `S${season} E${episode}`}
          </div>
          <h1 className="text-2xl font-serif mt-2 mb-2">{trailer ? `${title.title} — Trailer` : ep.title}</h1>
          <p className="meta">{ep.synopsis}</p>
          {locked && grant.reason === "auth" && (
            <p className="meta mt-3">
              Sign in to watch. <Link to="/login">Sign in</Link>
            </p>
          )}
          {locked && grant.reason === "premium" && (
            <p className="meta mt-3">
              This film is in the premium catalogue. <Link to="/profile">View plans</Link>
            </p>
          )}
          {grant?.allowed && grant.reason === "no_master" && (
            <p className="meta mt-3">The licensed master is not attached yet. Add an HLS URL in the studio workspace.</p>
          )}
          {grant?.allowed && grant.resumeAt > 0 && <p className="meta mt-3">Resuming from {time(grant.resumeAt)}.</p>}
        </div>
        {episode < episodes.length && !trailer && title.seasons > 0 && (
          <Link to="/watch/$id" params={{ id }} search={{ episode: episode + 1, season, trailer: false }} className="next-episode">
            <img src={title.image} alt="Next episode" />
            <div>
              <div className="eyebrow">UP NEXT</div>
              <p className="text-xs mt-2">{episodes[episode]?.title}</p>
              <span className="meta">Play next episode →</span>
            </div>
          </Link>
        )}
      </div>
      <div className="filter-row" role="tablist" aria-label="Player information">
        {["Episodes", "Notes"].map((item) => (
          <Button variant="glass" key={item} className={tab === item ? "active" : ""} role="tab" aria-selected={tab === item} onClick={() => setTab(item)}>
            {item}
          </Button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "Episodes" ? (
          title.seasons > 0 ? (
            <EpisodeRows id={id} season={season} />
          ) : (
            <EmptyState title="A complete film" description="This title has no additional episodes." />
          )
        ) : (
          <NoteRail />
        )}
      </div>
    </>
  );
}
