import { useEffect, useRef, useState } from 'react'
import type { Ctx } from '../App'
import { Keyboard } from '../components/Keyboard'
import { Page } from '../components/Page'
import { Row, Slider, Toggle } from '../components/controls'
import { autostart, daemon, isNative, openReleases, pendingBoard, updateCheck, updateInstall, type Sleep } from '../lib/api'
import { getVersion } from '@tauri-apps/api/app'
import { Segmented } from '../components/controls'

type Func = { stabilization: number; disable_win: boolean; disable_alt_f4: boolean; disable_alt_tab: boolean }
import { useThrottle } from '../lib/useDaemon'
import { BOARDS, isLayout, variants, type LayoutId } from '../lib/layout'
import { useLayout } from '../lib/useLayout'
import { KEYBOARD_STYLES, setKeyboardStyle, useKeyboardStyle } from '../lib/keyboardStyle'

export function DevicePage({ ctx, updateRequest = 0 }: { ctx: Ctx; updateRequest?: number }) {
  const { state, send } = ctx
  const [login, setLogin] = useState<boolean | null>(null)
  const [func, setFunc] = useState<Func | null>(null)
  // Typing settings are read and written on the Air75 V3 only, for now.
  const supported = state.device.status === 'supported'
  useEffect(() => {
    if (state.connected && supported) daemon<Func>({ op: 'func' }).then(setFunc).catch(() => {})
    else setFunc(null)
  }, [state.connected, supported])
  const setFuncField = (patch: Partial<Func>) => {
    setFunc((f) => f && { ...f, ...patch })
    daemon<Func>({ op: 'func', ...patch }).then(setFunc).catch(() => {})
  }
  useEffect(() => void autostart().then(setLogin).catch(() => {}), [])
  const d = state.device
  const sleep = d.sleep
  const board = useLayout()
  const caps = useKeyboardStyle()
  const detected = isLayout(d.board) ? d.board : null
  const plugged = detected ? BOARDS[detected] : board
  const experimental = state.connected && plugged.status === 'experimental'
  const layouts = variants(plugged)
  const override = state.layout_override ?? null
  const setLayout = (v: LayoutId | 'auto') => {
    const layout_override = v === 'auto' ? null : v
    const layout = layout_override ?? detected ?? state.layout
    send({ op: 'layout', layout: layout_override }, (s) => ({ ...s, layout_override, layout }))
  }

  const setSleep = (patch: Partial<Sleep>) =>
    send({ op: 'sleep', ...patch }, (s) => ({ ...s, device: { ...s.device, sleep: s.device.sleep && { ...s.device.sleep, ...patch } } }))
  const setSleepSlow = useThrottle(setSleep, 600)

  const unsupported = !state.connected && state.error?.startsWith('unsupported: ') ? state.error.slice('unsupported: '.length) : null
  const pending = pendingBoard(state)
  const together = 'Quit NuPhy IO first: it and nuphy-config shouldn’t talk to the keyboard at the same time.'
  const link = !state.connected
    ? pending?.why === 'waiting'
      ? `nuphy-config found a ${plugged.title}. Support for it is experimental, so nuphy-config hasn’t talked to it yet. Click Connect to let it read the board; it changes nothing until you turn on experimental lighting. ${together}`
      : pending
        ? `Disconnected from the ${plugged.title} after an error, so nuphy-config won’t reconnect by itself. Connect again when you’re ready. ${together}`
        : state.error === 'bluetooth'
      ? 'Your keyboard is connected over Bluetooth. Settings need the USB cable: plug it in and flip the switch on the keyboard to wired. nuphy-config connects by itself.'
        : state.error === 'dongle'
      ? 'Typing through the 2.4G dongle. NuPhy’s dongle only carries keystrokes, so settings need the USB cable. Plug it in and nuphy-config connects by itself.'
      : unsupported
        ? `nuphy-config found a ${unsupported}. That board runs NuPhy’s QMK firmware, which nuphy-config doesn’t support yet, so it leaves it alone.`
        : 'Not connected. Check that the switch on the keyboard is on wired, and that the cable carries data, not just power. On a dock? Plug into the Mac directly once and click Allow when macOS asks about the accessory (System Settings → Privacy & Security → Allow accessories to connect), then move it back.'
    : experimental
      ? `Connected by USB cable. Support for the ${plugged.title} is new, so nuphy-config only reads it until you turn on experimental lighting below. Keep NuPhy IO closed while nuphy-config is connected.`
      : 'Connected by USB cable. Everything you set stays on the keyboard after you unplug; Hyper lighting needs the cable in.'
  const warnings = [
    state.unstable && 'The keyboard keeps dropping off USB. Some dock ports can’t power it: try a port on the Mac or another dock port.',
    state.keylight_running && 'Keylight is also running. Quit it so the two apps don’t write to the keyboard at the same time.',
  ].filter(Boolean)
  const linkText = [link, ...warnings].join(' ')

  return (
    <Page title="Device" meta="Your keyboard, and how nuphy-config talks to it." state={state} board={<Keyboard frame={state.frame} side={state.side} />}>
      <Row
        icon="keyboard"
        title={
          <>
            {d.board_name ?? plugged.title}
            {plugged.status === 'experimental' && <span className="badge">Experimental</span>}
          </>
        }
        aside={
          state.connected ? (
            <CopyDiagnostics />
          ) : (
            pending && (
              <button className="button small primary" onClick={() => send({ op: 'connect', board: pending.id })}>
                {pending.why === 'waiting' ? 'Connect' : 'Connect again'}
              </button>
            )
          )
        }
      >
        <p className="row-text">{linkText}</p>
        {state.connected && (
          <dl className="facts">
            <dt>Firmware</dt>
            <dd>{d.firmware ?? '—'}</dd>
            <dt>Mode</dt>
            <dd>{d.os === 'windows' ? 'Windows' : 'Mac'}</dd>
            <dt>Layout</dt>
            <dd>{detected ? BOARDS[detected].name : 'Unknown'}</dd>
            <dt>USB ID</dt>
            <dd>{d.pid ?? '—'}</dd>
            {experimental && (
              <>
                <dt>LEDs</dt>
                <dd>{d.lights ?? '—'}</dd>
                <dt>Key matrix</dt>
                <dd>{d.matrix ? `${d.matrix[0]} × ${d.matrix[1]}` : '—'}</dd>
              </>
            )}
          </dl>
        )}
      </Row>

      <Row icon="keyboard" title="Profile" aside={<span className="row-note">{plugged.title}</span>}>
        <p className="row-help">
          {state.connected && state.sync?.error
            ? `Couldn’t load the saved keys and settings onto this keyboard (${state.sync.error}). nuphy-config tries again the next time it connects.`
            : experimental
              ? `Lighting is saved on this Mac for the ${plugged.title} and used on every one you plug in.`
              : `Lighting, keys, macros, sleep and typing settings are saved on this Mac for the ${plugged.title}. Every one you plug in gets them by itself, after a backup of what was on it.${state.connected && state.sync?.changes ? ` This one needed ${state.sync.changes} ${state.sync.changes === 1 ? 'change' : 'changes'}.` : ''}`}
        </p>
      </Row>

      {experimental && <Experimental ctx={ctx} title={plugged.title} />}

      {layouts.length > 1 && (
      <Row
        icon="keyboard"
        title="Layout"
        aside={
          <Segmented
            value={override && layouts.some((b) => b.id === override) ? override : 'auto'}
            options={[{ value: 'auto', label: 'Auto' }, ...layouts.map((b) => ({ value: b.id, label: b.name }))]}
            onChange={setLayout}
          />
        }
      >
        <p className="row-help">
          {override
            ? `Drawn and mapped as ${board.name}, whatever the keyboard reports${detected && detected !== override ? ` (it says ${BOARDS[detected].name})` : ''}. Choose Auto to follow the keyboard again.`
            : state.connected && detected
              ? `${board.name}, as the keyboard reports it. If the keys on screen don’t match yours, pick your layout here.`
              : `Drawn as ${board.name}${state.layout && !state.connected ? ', the last layout nuphy-config saw' : ''}. nuphy-config picks the layout up from the keyboard when it’s plugged in.`}
        </p>
      </Row>
      )}

      <Row icon="keyboard" title="Keyboard colour" aside={<Segmented value={caps} options={KEYBOARD_STYLES} onChange={setKeyboardStyle} />}>
        <p className="row-help">Match the drawing to your keyboard.</p>
      </Row>

      <Row icon="moon" title="Sleep" aside={sleep && !experimental && <Toggle on={sleep.enabled} onChange={(enabled) => setSleep({ enabled })} label="Auto-sleep" />}>
        {!sleep ? (
          <p className="row-help">Shows up once the keyboard is plugged in with its USB cable.</p>
        ) : experimental ? (
          <p className="row-help">
            {sleep.enabled ? `Lights off after ${sleep.minutes} min, deep sleep after ${sleep.deep_minutes} min.` : 'Auto-sleep is off.'} nuphy-config can’t change this on the {plugged.title} yet.
          </p>
        ) : sleep.enabled ? (
          <div className="sleep-grid">
            <span>Lights off after</span>
            <Slider value={sleep.minutes} min={5} max={127} format={(v) => `${v} min`} onChange={(minutes) => setSleepSlow({ minutes })} />
            <span>Deep sleep after</span>
            <Slider value={sleep.deep_minutes} min={5} max={127} format={(v) => `${v} min`} onChange={(deep_minutes) => setSleepSlow({ deep_minutes })} />
          </div>
        ) : (
          <p className="row-help">The keyboard stays awake until you switch it off.</p>
        )}
      </Row>

      {!experimental && (
      <Row icon="keyboard" title="Typing" aside={func && <Segmented value={func.stabilization} options={[{ value: 1, label: 'Low' }, { value: 2, label: 'Medium' }, { value: 3, label: 'High' }]} onChange={(stabilization) => setFuncField({ stabilization })} />}>
        <p className="row-help">
          {func
            ? 'Chatter filter: how hard the keyboard works to ignore a switch bouncing (a key typing twice). Raise it if a key double-types.'
            : 'Shows up once the keyboard is plugged in with its USB cable.'}
        </p>
        {func && d.os === 'windows' && (
          <div className="func-toggles">
            <label>
              <Toggle on={func.disable_win} onChange={(disable_win) => setFuncField({ disable_win })} label="Lock the Windows key" /> Lock the Windows key
            </label>
            <label>
              <Toggle on={func.disable_alt_f4} onChange={(disable_alt_f4) => setFuncField({ disable_alt_f4 })} label="Block Alt+F4" /> Block Alt+F4
            </label>
            <label>
              <Toggle on={func.disable_alt_tab} onChange={(disable_alt_tab) => setFuncField({ disable_alt_tab })} label="Block Alt+Tab" /> Block Alt+Tab
            </label>
          </div>
        )}
      </Row>
      )}

      <Row
        icon="power"
        title="Open at login"
        aside={login !== null && <Toggle on={login} onChange={(on) => autostart(on).then(setLogin)} label="Open at login" />}
      >
        <p className="row-help">
          nuphy-config starts in the menu bar, without opening its window, and keeps the lights and Hyper working with its window closed. It has made {state.writes} {state.writes === 1 ? 'change' : 'changes'} on the keyboard since it started, writing only the keys that change.
        </p>
      </Row>

      <Updates request={updateRequest} />

      <Row icon="terminal" title="From the command line">
        <p className="row-help">
          Karabiner tells nuphy-config about Hyper with <code>nuphy-config hyper on</code>. Scripts can send anything the app can, e.g. <code>{`nuphy-config send '{"op":"base","name":"rainbow"}'`}</code>. The command lives at <code>/Applications/nuphy-config.app/Contents/MacOS/nuphy-config</code>.
        </p>
      </Row>

      <Row icon="shield" title="What nuphy-config sends">
        <p className="row-help">
          Lighting, side lights, sleep and typing settings, keymaps and macros, and nothing else. It never sends the commands for firmware updates, factory reset, or wiping keymaps, and it backs up your keymap before its first change. On experimental boards it sends lighting only, and only once you turn it on.
        </p>
      </Row>
    </Page>
  )
}

/**
 * Read-only until the user says otherwise, and then only if the board answered as nuphy-config expects
 * (its LED count, key matrix and light state; src-tauri/src/boards.rs `Checks`).
 */
function Experimental({ ctx, title }: { ctx: Ctx; title: string }) {
  const { state, send } = ctx
  const problem = state.check_problem
  const on = !!state.experimental
  // Old firmware keeps per-key colours in memory only (BOARDS-2026-11.md §2.1).
  const dark = 'Per-key colours can go dark when nuphy-config isn’t running, such as on battery or after the keyboard restarts.'
  const toggle = (next: boolean) => send({ op: 'experimental', on: next }, (s) => ({ ...s, experimental: next, read_only: next ? null : 'Experimental lighting is off' }))
  return (
    <Row icon="shield" title="Experimental lighting" aside={!problem && <Toggle on={on} onChange={toggle} label="Experimental lighting" />}>
      <p className="row-help">
        {problem
          ? `The ${title} didn’t answer the way nuphy-config expects (${problem}), so it stays read-only. Copy the diagnostics above and send them to us, and we’ll sort it out.`
          : on
            ? `nuphy-config sets the lights on the ${title}: themes, shapes, effects and side lights. Keymaps, macros and settings aren’t available yet. If a key lights up in the wrong place, copy the diagnostics and tell us which one. Switching this off puts the lights back as nuphy-config found them. ${dark}`
            : `nuphy-config reads the ${title} but doesn’t change it. Turn this on to let it set the lights. The key map comes from NuPhy IO and hasn’t been checked on a real board yet, so some keys may light up in the wrong place. Keymaps, macros and settings aren’t available yet. ${dark}`}
      </p>
    </Row>
  )
}

/**
 * Reads the keyboard (device info, LED count, key matrix, light state, stock keymap)
 * and copies it as JSON, for testers to paste into an issue. Shows it too, in case the clipboard says no.
 */
function CopyDiagnostics() {
  const [status, setStatus] = useState<'idle' | 'reading' | 'copied' | 'failed'>('idle')
  const [text, setText] = useState<string | null>(null)
  const copy = () => {
    setStatus('reading')
    const json = daemon<unknown>({ op: 'diagnostics' }).then((d) => JSON.stringify(d, null, 2))
    json.then(setText, () => {})
    // WebKit only lets a click write to the clipboard right away, so hand it the promise.
    const write =
      typeof ClipboardItem !== 'undefined'
        ? navigator.clipboard.write([new ClipboardItem({ 'text/plain': json.then((t) => new Blob([t], { type: 'text/plain' })) })])
        : json.then((t) => navigator.clipboard.writeText(t))
    write.then(
      () => setStatus('copied'),
      () => json.then(() => setStatus('failed'), () => setStatus('failed')),
    )
  }
  return (
    <div className="diagnostics">
      <button className="button small" disabled={status === 'reading'} onClick={copy}>
        {status === 'reading' ? 'Reading…' : status === 'copied' ? 'Copied' : 'Copy diagnostics'}
      </button>
      {status === 'failed' && text && <textarea className="diagnostics-text" readOnly value={text} onFocus={(e) => e.currentTarget.select()} />}
    </div>
  )
}

type UpdateState =
  | { step: 'idle' | 'checking' | 'latest' }
  | { step: 'found' | 'installing'; version: string }
  | { step: 'failed'; error: string; version?: string }

/** The app's version, and an update in place. Nothing is asked of GitHub until a button (or the menu bar item) is clicked. */
function Updates({ request }: { request: number }) {
  const [version, setVersion] = useState<string | null>(null)
  const [state, setState] = useState<UpdateState>({ step: 'idle' })
  const row = useRef<HTMLParagraphElement>(null)

  const check = () => {
    setState({ step: 'checking' })
    updateCheck().then(
      (found) => setState(found ? { step: 'found', version: found.version } : { step: 'latest' }),
      (e) => setState({ step: 'failed', error: String(e) }),
    )
  }
  const install = (next: string) => {
    setState({ step: 'installing', version: next })
    updateInstall(next).catch((e) => setState({ step: 'failed', error: String(e), version: next }))
  }

  useEffect(() => {
    if (!isNative) return
    getVersion().then(setVersion).catch(() => {})
  }, [])
  // "Check for Updates…" in the menu bar.
  useEffect(() => {
    if (!version || !request) return
    row.current?.scrollIntoView({ block: 'center' })
    check()
  }, [version, request])
  if (!version) return null

  const text = {
    idle: `You have ${version}. nuphy-config only checks for a new version when you ask.`,
    checking: `You have ${version}. Checking…`,
    latest: `${version} is the latest version.`,
    found: `nuphy-config ${'version' in state ? state.version : ''} is out. You have ${version}. Updating takes a moment and restarts the app. Your settings stay.`,
    installing: `Installing ${'version' in state ? state.version : ''}. nuphy-config restarts by itself when it’s done.`,
    failed: state.step === 'failed' ? `Couldn’t ${state.version ? `install ${state.version}` : 'check for updates'}: ${state.error}.` : '',
  }[state.step]
  const busy = state.step === 'checking' || state.step === 'installing'

  return (
    <Row
      icon="update"
      title="Updates"
      aside={
        <span className="update-buttons">
          {state.step === 'failed' && (
            <button className="button small" onClick={() => void openReleases()}>
              Releases page
            </button>
          )}
          {state.step === 'found' ? (
            <button className="button small primary" onClick={() => install(state.version)}>
              Update and restart
            </button>
          ) : (
            <button className="button small" disabled={busy} onClick={check}>
              {state.step === 'installing' ? 'Installing…' : busy ? 'Checking…' : 'Check for updates'}
            </button>
          )}
        </span>
      }
    >
      <p className="row-help" ref={row}>{text}</p>
    </Row>
  )
}
