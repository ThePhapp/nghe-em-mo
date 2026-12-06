import { useEffect, useRef, useState } from "react";

export function useWaitingMusic() {
  const audio = useRef<HTMLAudioElement | undefined>(undefined);
  const wanted = useRef(false);
  const muted = useRef(false);
  const alive = useRef(true);
  const [active, setActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  function player() {
    if (!audio.current) {
      audio.current = new Audio("/media/loading-music.mp4");
      audio.current.loop = true;
      audio.current.volume = 0.35;
      audio.current.preload = "none";
    }
    return audio.current;
  }
  function play() {
    const element = player();
    element.muted = false;
    void element
      .play()
      .then(() => {
        if (
          !wanted.current ||
          muted.current ||
          !alive.current ||
          document.hidden
        )
          element.pause();
        else setPlaying(true);
      })
      .catch(() => {
        if (alive.current) setPlaying(false);
      });
  }
  function prepare() {
    // Unlock media from the actual button gesture, before asynchronous login/work.
    if (wanted.current) return;
    const element = player();
    element.muted = true;
    void element
      .play()
      .then(() => {
        if (
          !wanted.current ||
          muted.current ||
          !alive.current ||
          document.hidden
        )
          element.pause();
        else element.muted = false;
      })
      .catch(() => {});
  }
  function start() {
    wanted.current = true;
    setActive(true);
    if (!muted.current && !document.hidden) play();
  }
  function stop() {
    wanted.current = false;
    audio.current?.pause();
    if (audio.current) audio.current.currentTime = 0;
    if (alive.current) {
      setActive(false);
      setPlaying(false);
    }
  }
  function toggle() {
    if (playing) {
      muted.current = true;
      audio.current?.pause();
      setPlaying(false);
    } else {
      muted.current = false;
      if (wanted.current) play();
    }
  }
  useEffect(() => {
    alive.current = true;
    const visibility = () => {
      if (document.hidden) {
        audio.current?.pause();
        setPlaying(false);
      } else if (wanted.current && !muted.current) play();
    };
    const leaving = () => stop();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leaving);
    return () => {
      alive.current = false;
      wanted.current = false;
      audio.current?.pause();
      audio.current?.removeAttribute("src");
      audio.current?.load();
      audio.current = undefined;
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leaving);
    };
  }, []);
  return { prepare, start, stop, toggle, active, playing };
}
