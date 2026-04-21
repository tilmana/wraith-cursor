/**
 * WraithCursor — Mouse & Click Tracker
 */

import { useState, useEffect, useRef } from 'react'
import { Panel, StatCard, HeatmapView } from '@framework/ui'

const BUTTON_LABEL = { 0: 'left', 1: 'middle', 2: 'right' }
const BUTTON_COLOR = { 0: 'rgb(200,200,200)', 1: 'rgb(0,210,255)', 2: 'rgb(255,140,0)' }
const BUTTONS = [0, 1, 2]

function fmt(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

// Pill button — active state uses the provided color, inactive is muted
function ClickPill({ active, color, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className="text-xs px-2 py-0.5 rounded border transition-colors whitespace-nowrap"
      style={active
        ? { borderColor: color, color }
        : { borderColor: 'rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.35)' }
      }
    >
      {children}
    </button>
  )
}

function exportJSON(allMoves, allClicks) {
  const data = {
    moves:  allMoves.map(m => ({ x: m.x, y: m.y, buttons: m.buttons, t: m.t, time: new Date(m.t).toISOString() })),
    clicks: allClicks.map(c => ({ x: c.x, y: c.y, button: BUTTON_LABEL[c.button ?? 0], t: c.t, time: new Date(c.t).toISOString() })),
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = `wraith-cursor-${Date.now()}.json`
  a.click()
  URL.revokeObjectURL(url)
}

function exportCSV(allMoves, allClicks) {
  const header = 'type,x,y,button,timestamp,time'
  const rows = [
    ...allMoves.map(m =>
      `mousemove,${m.x},${m.y},,${m.t},"${fmt(m.t)}"`
    ),
    ...allClicks.map(c =>
      `click,${c.x},${c.y},${BUTTON_LABEL[c.button ?? 0]},${c.t},"${fmt(c.t)}"`
    ),
  ].sort((a, b) => {
    const tA = Number(a.split(',')[4])
    const tB = Number(b.split(',')[4])
    return tA - tB
  })
  const csv  = [header, ...rows].join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = `wraith-cursor-${Date.now()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default {
  id:          'wraith-cursor',
  name:        'Mouse & Click Tracker',
  version:     '1.0.0',
  author:      'tilmana',
  date:        '2026-04-19',
  description: 'Tracks mouse movement and clicks. Renders a live heatmap with replay.',
  permissions: ['mouse_tracking'],

  capture: {
    init: [
      {
        key:     'screen',
        persist: true,
        collect: () => ({
          innerWidth:  window.innerWidth,
          innerHeight: window.innerHeight,
          width:       screen.width,
          height:      screen.height,
          pixelRatio:  window.devicePixelRatio,
        }),
      },
    ],

    events: [
      {
        event:    'mousemove',
        throttle: 50,
        persist:  true,
        payload:  e => ({ x: Math.round(e.clientX), y: Math.round(e.clientY), buttons: e.buttons, t: Date.now() }),
      },
      {
        // pointerdown fires for all buttons reliably; 'click' misses right-click in Chrome
        event:   'pointerdown',
        persist: true,
        payload: e => ({ x: Math.round(e.clientX), y: Math.round(e.clientY), button: e.button, t: Date.now() }),
      },
    ],
  },

  live: (state = { clickCount: 0, lastPos: null }, event) => {
    switch (event.type) {
      case 'pointerdown': return { ...state, clickCount: state.clickCount + 1 }
      case 'mousemove':   return { ...state, lastPos: event.payload }
      default:            return state
    }
  },

  ui: {
    panel: ({ live }) => (
      <Panel title="Mouse & Click Tracker">
        <StatCard label="Clicks"   value={live.clickCount ?? 0} />
        <StatCard label="Last pos" value={live.lastPos ? `${Math.round(live.lastPos.x)}, ${Math.round(live.lastPos.y)}` : '—'} />
      </Panel>
    ),

    view: ({ data }) => {
      // ── Replay state ──────────────────────────────────────────────────────
      const [replayAt,  setReplayAt]  = useState(null)  // null = live
      const [isPlaying, setIsPlaying] = useState(false)
      // Frozen snapshot taken when replay is entered — prevents slider drift
      // as live events keep arriving during replay
      const snapshotRef = useRef(null)

      // ── Click visibility, cursor toggle, clear ────────────────────────────
      const [showBtn,    setShowBtn]    = useState({ 0: true, 1: true, 2: true })
      const [showCursor, setShowCursor] = useState(true)
      const [clearedAt,  setClearedAt]  = useState(null)  // hide clicks at or before this ts

      // ── Raw sorted data (accept legacy 'click' alongside 'pointerdown') ───
      const allMoves  = (data.events?.filter(e => e.type === 'mousemove')
        .map(e => e.payload) ?? []).sort((a, b) => a.t - b.t)
      const allClicks = (data.events?.filter(e => e.type === 'pointerdown' || e.type === 'click')
        .map(e => e.payload) ?? []).sort((a, b) => a.t - b.t)
      const screen = data.initData?.find(d => d.key === 'screen')?.value

      const allTs    = [...allMoves.map(m => m.t), ...allClicks.map(c => c.t)].filter(Boolean)
      const liveMinT = allTs.length ? allTs.reduce((a, b) => Math.min(a, b)) : 0
      const liveMaxT = allTs.length ? allTs.reduce((a, b) => Math.max(a, b)) : 0
      const hasData  = allTs.length > 0

      const inReplay = replayAt !== null
      const snap     = inReplay ? snapshotRef.current : null

      // During replay work from the frozen snapshot — live additions don't affect the slider
      const replayMoves  = snap?.moves  ?? allMoves
      const replayClicks = snap?.clicks ?? allClicks
      const snapMinT     = snap?.minT   ?? liveMinT
      const snapMaxT     = snap?.maxT   ?? liveMaxT

      const cutoff        = replayAt ?? snapMaxT

      // Full point sets for HeatmapView — cutoffTime handles replay filtering internally
      const heatMoves     = inReplay ? replayMoves : allMoves
      const heatClicks    = (inReplay ? replayClicks : allClicks).filter(c =>
        showBtn[c.button ?? 0] && (clearedAt === null || c.t > clearedAt)
      )

      // Filtered sets for this component's own UI (click log, etc.)
      const displayClicks = heatClicks.filter(c =>
        !inReplay || c.t <= cutoff
      )

      // Live mode: last known position. Replay mode: last move at or before cutoff.
      let cursorPos = null
      if (showCursor) {
        const src = inReplay ? replayMoves : allMoves
        if (inReplay) {
          for (let i = src.length - 1; i >= 0; i--) {
            if (src[i].t <= cutoff) { cursorPos = src[i]; break }
          }
        } else {
          cursorPos = src.length > 0 ? src[src.length - 1] : null
        }
      }

      // ── Auto-play (rAF-driven, real-time speed at ~60 fps) ───────────────
      const rafRef   = useRef(null)
      const prevTRef = useRef(null)
      useEffect(() => {
        if (!isPlaying) { prevTRef.current = null; return }
        function tick(now) {
          if (prevTRef.current === null) { prevTRef.current = now }
          const dt = now - prevTRef.current
          prevTRef.current = now
          setReplayAt(prev => {
            const next = (prev ?? snapMinT) + dt
            if (next >= snapMaxT) { setIsPlaying(false); return snapMaxT }
            return next
          })
          rafRef.current = requestAnimationFrame(tick)
        }
        rafRef.current = requestAnimationFrame(tick)
        return () => { cancelAnimationFrame(rafRef.current); prevTRef.current = null }
      }, [isPlaying, snapMinT, snapMaxT])

      // ── Helpers ───────────────────────────────────────────────────────────
      function snapshot() {
        snapshotRef.current = {
          moves: [...allMoves], clicks: [...allClicks],
          minT: liveMinT,       maxT:   liveMaxT,
        }
      }

      function enterReplay() {
        snapshot()
        setReplayAt(liveMinT)
        setIsPlaying(true)
      }

      function goLive() {
        snapshotRef.current = null
        setReplayAt(null)
        setIsPlaying(false)
      }

      function scrub(value) {
        if (!inReplay) snapshot()
        setIsPlaying(false)
        setReplayAt(value)
      }

      const allVisible = BUTTONS.every(b => showBtn[b])

      function toggleBtn(btn) {
        setShowBtn(p => ({ ...p, [btn]: !p[btn] }))
      }

      const recentClicks = displayClicks.slice(-8).reverse()
      const duration     = liveMaxT > liveMinT ? Math.round((liveMaxT - liveMinT) / 1000) : 0

      return (
        <div className="space-y-4">
          <HeatmapView
            points={heatMoves}
            clicks={heatClicks}
            screenSize={screen}
            cursorPos={cursorPos}
            cutoffTime={inReplay ? cutoff : undefined}
          />

          {hasData && (
            <div className="space-y-3" style={{ maxWidth: 700 }}>

              {/* ── Replay row ── */}
              {!inReplay ? (
                // Live mode — no range input so no jitter on mouse move
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted tabular-nums">
                    {fmt(liveMinT)} – {fmt(liveMaxT)}
                    {duration > 0 && <> · {duration}s</>}
                  </span>
                  <button
                    onClick={enterReplay}
                    disabled={!hasData}
                    className="text-xs px-3 py-1 rounded border border-border text-muted hover:text-gray-200 transition-colors disabled:opacity-40"
                  >▶ Replay</button>
                </div>
              ) : (
                // Replay mode — slider is over a frozen snapshot, no drift
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { setReplayAt(snapMinT); setIsPlaying(false) }}
                    className="text-xs px-2 py-1 rounded border border-border text-muted hover:text-gray-200 transition-colors"
                    title="Jump to start"
                  >⏮</button>

                  <button
                    onClick={() => setIsPlaying(p => !p)}
                    className="text-xs px-2 py-1 rounded border border-border text-muted hover:text-gray-200 transition-colors w-8 text-center"
                  >{isPlaying ? '⏸' : '▶'}</button>

                  <input
                    type="range"
                    min={snapMinT} max={snapMaxT} step={16}
                    value={cutoff}
                    onChange={e => scrub(Number(e.target.value))}
                    className="flex-1 accent-accent"
                  />

                  <span className="text-xs text-muted tabular-nums whitespace-nowrap w-20 text-right">
                    {fmt(cutoff)}
                  </span>

                  <button
                    onClick={goLive}
                    className="text-xs px-2 py-1 rounded bg-accent text-black font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                  >↩ Live</button>
                </div>
              )}

              {/* ── Options: cursor · clicks · export ── */}
              <div className="flex items-center gap-2 flex-wrap">
                <ClickPill
                  active={showCursor}
                  color="rgb(200,200,200)"
                  onClick={() => setShowCursor(p => !p)}
                >cursor</ClickPill>

                <span className="text-xs text-muted mx-1">|</span>
                <span className="text-xs text-muted">clicks</span>

                <ClickPill
                  active={allVisible}
                  color="rgb(160,160,160)"
                  onClick={() => setShowBtn({ 0: !allVisible, 1: !allVisible, 2: !allVisible })}
                >all</ClickPill>

                {BUTTONS.map(btn => (
                  <ClickPill
                    key={btn}
                    active={showBtn[btn]}
                    color={BUTTON_COLOR[btn]}
                    onClick={() => toggleBtn(btn)}
                  >● {BUTTON_LABEL[btn]}</ClickPill>
                ))}

                {clearedAt === null ? (
                  <button
                    onClick={() => setClearedAt(liveMaxT)}
                    className="text-xs px-2 py-0.5 rounded border border-border text-muted hover:text-gray-200 transition-colors"
                    title="Hide existing clicks (kept in database)"
                  >clear</button>
                ) : (
                  <button
                    onClick={() => setClearedAt(null)}
                    className="text-xs px-2 py-0.5 rounded border border-border text-muted hover:text-gray-200 transition-colors"
                  >restore</button>
                )}

                <span className="text-xs text-muted mx-1">|</span>

                <button
                  onClick={() => exportCSV(allMoves, allClicks)}
                  className="text-xs px-2 py-1 rounded border border-border text-muted hover:text-gray-200 transition-colors"
                >Export CSV</button>
                <button
                  onClick={() => exportJSON(allMoves, allClicks)}
                  className="text-xs px-2 py-1 rounded border border-border text-muted hover:text-gray-200 transition-colors"
                >Export JSON</button>
              </div>

              {/* ── Recent click log ── */}
              {recentClicks.length > 0 && (
                <div className="rounded border border-border bg-surface overflow-hidden">
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted px-3 py-1.5 border-b border-border">
                    Recent clicks
                  </p>
                  <div className="divide-y divide-border">
                    {recentClicks.map((c, i) => (
                      <div key={i} className="flex items-center gap-3 px-3 py-1.5 text-xs">
                        <span style={{ color: BUTTON_COLOR[c.button ?? 0] }}>●</span>
                        <span className="text-muted w-12">{BUTTON_LABEL[c.button ?? 0]}</span>
                        <span className="tabular-nums text-gray-300">{Math.round(c.x)}, {Math.round(c.y)}</span>
                        <span className="ml-auto tabular-nums text-muted">{fmt(c.t)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>
          )}
        </div>
      )
    },

    nav: { label: 'Mouse Tracker', icon: 'cursor' },
  },

  lifecycle: {
    onSessionStart: (session) => {
      console.log(`[wraith-cursor] session started: ${session.id}`)
    },
    onSessionEnd: (session) => {
      console.log(`[wraith-cursor] session ended: ${session.id}`)
    },
  },
}
