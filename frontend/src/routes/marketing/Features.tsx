import {
  Award,
  Coins,
  MonitorPlay,
  Radio,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import { Link } from "react-router";

import { CtaRow, H2, P, PageHead, Prose } from "@/components/layout/Marketing";
import { Button } from "@/components/ui/Button";
import { Badge, Panel, Seam, SectionTitle } from "@/components/ui/Surface";

const FEATURES = [
  {
    icon: Smartphone,
    badge: "Free forever",
    title: "Ball-by-Ball Live Scoring",
    body: "Score every delivery with one thumb from a phone at the boundary. Automatic strike rotation on odd runs and over ends, wides, no-balls, free hits, byes, leg-byes, 12 dismissal types, partnerships, and fall of wickets.",
    to: "/features/score",
    cta: "How scoring works",
  },
  {
    icon: WifiOff,
    badge: "Offline-first",
    title: "Offline Scoring & Instant Auto-Sync",
    body: "If mobile data drops at the ground, scoring never stops. Every ball is saved on your phone first and updates the scorecard immediately, then auto-syncs to the live server in order the moment internet returns.",
    to: "/features/score",
    cta: "See offline engine",
  },
  {
    icon: RotateCcw,
    badge: "Multi-ball undo",
    title: "Multi-Ball Undo & Full Log Replay",
    body: "Undo 1, 2, 3 or more balls in a row—even across over changes or wickets—or edit any past ball in the match. The engine replays the innings from ball one so batter cards, bowler figures, and NRR fix themselves.",
    to: "/features/score",
    cta: "Corrections guide",
  },
  {
    icon: Radio,
    badge: "720p30 HD",
    title: "Facebook & YouTube Live Broadcast",
    body: "Stream directly from a phone camera or OBS Studio to a Facebook Page, Timeline, or YouTube channel. Tuned for smooth 720p30 cricket action with 2-second keyframes and automatic reconnect.",
    to: "/broadcast",
    cta: "Explore broadcasting",
  },
  {
    icon: MonitorPlay,
    badge: "TV graphics",
    title: "International TV Score Overlays",
    body: "Multiple broadcast lower-third themes (ICC, Split, Classic, Emerald, Tournament, Clean), burned onto the camera stream or keyed into OBS via one transparent URL, with ODCC LIVE and custom sponsor branding.",
    to: "/broadcast",
    cta: "See overlay themes",
  },
  {
    icon: Award,
    badge: "Live deck",
    title: "Live Info Deck, Worm Charts & Match Awards",
    body: "Put full batting and bowling cards, squad sheets, Manhattan over analysis, worm & run-rate graphs, and post-match Man of the Match / Best Batter / Best Bowler awards on air from your phone.",
    to: "/broadcast",
    cta: "Broadcast features",
  },
  {
    icon: Trophy,
    badge: "ICC NRR",
    title: "Tournaments, Fixtures & Points Table",
    body: "Run leagues, group + knockout cups, or straight knockouts. Automatic fixture generation, live standings with ICC Net Run Rate rules (including all-out full quota), and auto-seeded brackets.",
    to: "/features/tournament",
    cta: "Tournament details",
  },
  {
    icon: Users,
    badge: "Clubs & stats",
    title: "Teams, Squads & Player Career Profiles",
    body: "Save clubs with logos and home grounds, build reusable player rosters, track career batting, bowling, and fielding statistics, and share public club and player profile links.",
    to: "/register",
    cta: "Create your club",
  },
];

export default function Features() {
  return (
    <>
      <PageHead
        eyebrow="Platform features"
        title="Everything a cricket match, tournament, and live broadcast needs."
        lede="Built for club, turf, box, tape-ball, and league cricket. Score ball-by-ball offline or online, run tournaments with automatic NRR, and put TV-grade live score overlays on Facebook and YouTube."
      />

      <Seam />

      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-4 md:grid-cols-2">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <Panel key={item.title} className="flex flex-col justify-between gap-4 p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-9 items-center justify-center rounded-[4px] border border-flip/35 bg-flip/10 text-flip">
                        <Icon className="size-4" />
                      </span>
                      <SectionTitle>{item.title}</SectionTitle>
                    </div>
                    <Badge tone="live">{item.badge}</Badge>
                  </div>
                  <p className="mt-3 font-sans text-sm leading-relaxed text-willow-soft">
                    {item.body}
                  </p>
                </div>
                <div>
                  <Link to={item.to}>
                    <Button size="sm" variant="secondary">
                      {item.cta}
                    </Button>
                  </Link>
                </div>
              </Panel>
            );
          })}
        </div>
      </section>

      <Seam />

      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-4 md:grid-cols-2">
          <Panel className="flex flex-col justify-between gap-4 p-5">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-[4px] border border-willow/35 bg-pitch text-flip">
                  <Coins className="size-4" />
                </span>
                <SectionTitle>Verified Toss Tools (Coin Flip & Spin Wheel)</SectionTitle>
              </div>
              <p className="mt-3 font-sans text-sm leading-relaxed text-willow-soft">
                Need a fair toss at the ground? Use the server-stamped Coin Flip or Spin the Wheel
                with an HMAC receipt so both captains can verify the result.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/tools/coin-flip">
                <Button size="sm" variant="ghost">
                  Open Coin Flip
                </Button>
              </Link>
              <Link to="/tools/spin-wheel">
                <Button size="sm" variant="ghost">
                  Open Spin Wheel
                </Button>
              </Link>
            </div>
          </Panel>

          <Panel className="flex flex-col justify-between gap-4 p-5">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 items-center justify-center rounded-[4px] border border-willow/35 bg-pitch text-flip">
                  <ShieldCheck className="size-4" />
                </span>
                <SectionTitle>Instant Public Scorecards & Share Links</SectionTitle>
              </div>
              <p className="mt-3 font-sans text-sm leading-relaxed text-willow-soft">
                Every match, tournament, club, and player gets a clean public link that updates in
                real time over SSE—viewers never need an account or app install to follow every ball.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/pricing">
                <Button size="sm" variant="secondary">
                  View Pricing & Plans
                </Button>
              </Link>
            </div>
          </Panel>
        </div>
      </section>

      <Seam />

      <Prose>
        <H2>Designed for real cricket grounds</H2>
        <P>
          Most club and tournament matches are scored in bright sun on spotty mobile data. ODCC LIVE
          keeps high-contrast score pads, instant local storage on every delivery, automatic
          background sync when connection returns, and one-link live overlays for both phone cameras
          and OBS Studio.
        </P>
      </Prose>

      <CtaRow
        title="Ready to score or broadcast your next match?"
        body="Scoring is free forever. Go live on Facebook or YouTube whenever your match is ready."
        primary={{ to: "/register", label: "Start scoring free" }}
        secondary={{ to: "/pricing", label: "See plans" }}
      />
    </>
  );
}
