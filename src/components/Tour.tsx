"use client";
import { useEffect, useState } from "react";
import type { DriveStep } from "driver.js";
import "driver.js/dist/driver.css";

const SEEN = "tour-seen";

const STEPS: DriveStep[] = [
  {
    element: "[data-tour='what']",
    popover: { title: "What this is", description: "A pretend bank full of money-laundering traps. 6 AI agents investigated it." },
  },
  {
    element: "[data-testid='trap-map']",
    popover: { title: "The traps", description: "Each red number is a trap that trips up real investigations." },
  },
  {
    element: "[data-testid='scorecard']",
    popover: { title: "The scorecard", description: "✓ means always right. 1/3 means right in 1 of 3 runs. Click red to see what went wrong." },
  },
  {
    element: "#video",
    popover: { title: "The short version", description: "A minute and change, from me." },
  },
  {
    element: "[data-tour='run']",
    popover: { title: "Watch a run", description: "Replay any agent's investigation, step by step." },
  },
  {
    element: "[data-tour='cta']",
    popover: { title: "That's it", description: "Code is public. Let's talk." },
  },
];

async function start() {
  const { driver } = await import("driver.js");
  driver({
    steps: STEPS,
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: "Done",
    popoverClass: "tour-pop",
    stagePadding: 6,
    stageRadius: 8,
  }).drive();
}

function remember() {
  try {
    localStorage.setItem(SEEN, "1");
  } catch {}
}

export function TourButton() {
  return (
    <button
      onClick={() => {
        remember();
        start();
      }}
      className="rounded-full border border-line px-3 py-1 hover:bg-panel-2"
      data-testid="tour-button"
    >
      Take the tour
    </button>
  );
}

// First visit only: a centred welcome card over a dimmed page.
export function TourOffer() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(SEEN)) setShow(true);
    } catch {}
  }, []);
  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!show) return null;
  function close() {
    remember();
    setShow(false);
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tour offer"
        data-testid="tour-offer"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] rounded-2xl border border-line bg-panel shadow-2xl p-6 text-center"
      >
        <p className="font-serif text-[24px] font-semibold leading-tight">New here?</p>
        <p className="text-ink-2 mt-2 text-[15px]">Take a 30-second tour of what you&apos;re looking at.</p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            autoFocus
            onClick={() => {
              close();
              start();
            }}
            className="rounded-full bg-ink text-bg px-5 py-2.5 font-medium text-[15px]"
          >
            Take the tour
          </button>
          <button onClick={close} className="rounded-full px-5 py-2 text-ink-2 hover:bg-panel-2 text-[14px]">
            No thanks, I&apos;ll look around
          </button>
        </div>
      </div>
    </div>
  );
}
