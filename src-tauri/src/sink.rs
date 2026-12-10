//! Where a session's output goes: a target that streams it (the pane's channel), or, while the pane moves to another
//! window, a buffer that keeps it until the pane's new target attaches. No Tauri types, so it tests without a window.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use crate::pty::SessionId;

/// Receives a session's output, chunk by chunk. An empty chunk asks a target that holds output back
/// ([`batched`]) to hand it on now.
pub type SinkTarget = Box<dyn FnMut(&[u8]) + Send>;

/// The most output bytes one channel message carries. Tauri (2.12) evaluates a channel message whose JSON is under
/// 8192 characters straight into the webview; a larger one is parked and fetched over the `ipc://` protocol, and when
/// that fetch fails (seen on WebKitGTK as a restored window starts) the message is lost. The channel delivers in
/// order, so it then holds back everything after the lost message and the pane shows no more output. A piece goes as
/// base64 ([`base64`]), four characters for every three bytes, so this many stay under the limit with the quotes:
/// 8000 characters. (As a JSON array of numbers, up to four characters a byte, only 2000 did.)
pub const OUTPUT_PIECE: usize = 6000;

/// A target handing `send` the output in pieces of at most [`OUTPUT_PIECE`] bytes, each as base64, in order.
pub fn in_pieces(mut send: impl FnMut(String) + Send + 'static) -> SinkTarget {
    Box::new(move |data| {
        for piece in data.chunks(OUTPUT_PIECE) {
            send(base64(piece));
        }
    })
}

/// `data` in standard base64, with padding.
pub fn base64(data: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for group in data.chunks(3) {
        let b = [
            group[0],
            *group.get(1).unwrap_or(&0),
            *group.get(2).unwrap_or(&0),
        ];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        for (i, shift) in [18, 12, 6, 0].into_iter().enumerate() {
            out.push(if i <= group.len() {
                ALPHABET[(n >> shift & 63) as usize] as char
            } else {
                '='
            });
        }
    }
    out
}

/// How often at most a [`batched`] target hands output on while it keeps coming: about a display frame, since the
/// terminal draws no more often than that anyway.
pub const OUTPUT_FRAME: Duration = Duration::from_millis(16);

/// Held-back output this large is handed on at once rather than at the end of the frame.
const BATCH_MAX: usize = 64 * 1024;

/// A target handing output on to `target` at most about once every [`OUTPUT_FRAME`], or every
/// [`crate::quiet::QUIET_FRAME`] while tiili is quiet ([`crate::quiet::output_frame`]). Output after a quiet frame goes
/// at once, so typing echoes without delay; output that follows within the frame is held and goes, gathered, when it
/// ends. Each channel message costs the webview a script to run and the terminal a write, whatever its size, so a
/// program that writes in many small pieces (an agent streaming, a spinner, a progress bar) costs far less this way.
/// An empty chunk, and dropping the target, hand on whatever is held at once.
pub fn batched(target: SinkTarget) -> SinkTarget {
    batched_with(target, crate::quiet::output_frame)
}

/// [`batched`] with a frame of `frame`.
#[cfg(test)]
pub fn batched_every(target: SinkTarget, frame: Duration) -> SinkTarget {
    batched_with(target, move || frame)
}

/// [`batched`] with the frame `frame` gives each time it is needed.
fn batched_with(
    target: SinkTarget,
    frame: impl Fn() -> Duration + Send + Sync + 'static,
) -> SinkTarget {
    let batcher = Arc::new(Batcher {
        batch: Mutex::new(Batch {
            target,
            pending: Vec::new(),
            sent: None,
            direct: false,
            closed: false,
        }),
        wake: Condvar::new(),
        frame: Box::new(frame),
    });
    if let Ok(mut all) = BATCHERS.lock() {
        all.retain(|b| b.strong_count() > 0);
        all.push(Arc::downgrade(&batcher));
    }
    let flusher = Arc::clone(&batcher);
    let spawned = std::thread::Builder::new()
        .name("pty-output".into())
        .spawn(move || flusher.run());
    if spawned.is_err() {
        // Without a thread to hand on what is held, nothing is held.
        if let Ok(mut batch) = batcher.batch.lock() {
            batch.direct = true;
        }
    }
    let handle = BatchHandle(batcher);
    Box::new(move |data| handle.write(data))
}

struct Batch {
    target: SinkTarget,
    pending: Vec<u8>,
    /// When output was last handed on.
    sent: Option<Instant>,
    /// Hand everything on at once: there is no thread to do it later.
    direct: bool,
    /// The target has been dropped; the thread ends.
    closed: bool,
}

impl Batch {
    fn flush(&mut self, now: Instant) {
        if !self.pending.is_empty() {
            let data = std::mem::take(&mut self.pending);
            (self.target)(&data);
            self.sent = Some(now);
        }
    }
}

struct Batcher {
    batch: Mutex<Batch>,
    wake: Condvar,
    frame: Box<dyn Fn() -> Duration + Send + Sync>,
}

/// Every batcher, so that a shorter frame ([`wake_batches`]) reaches the ones waiting out a longer one.
static BATCHERS: Mutex<Vec<std::sync::Weak<Batcher>>> = Mutex::new(Vec::new());

/// The frame has just got shorter (tiili is no longer quiet): every batcher hands on what it holds now and goes on
/// with the new frame.
pub fn wake_batches() {
    let all: Vec<Arc<Batcher>> = BATCHERS
        .lock()
        .map(|all| all.iter().filter_map(std::sync::Weak::upgrade).collect())
        .unwrap_or_default();
    for batcher in all {
        if let Ok(mut batch) = batcher.batch.lock() {
            batch.flush(Instant::now());
        }
    }
}

impl Batcher {
    /// Hands on held output at the end of each frame, until the target is dropped. The target is called under the
    /// lock, so output handed on here and by [`write`](Self::write) stays in order.
    fn run(&self) {
        let Ok(mut batch) = self.batch.lock() else {
            return;
        };
        loop {
            if batch.closed {
                return;
            }
            if batch.pending.is_empty() {
                batch = match self.wake.wait(batch) {
                    Ok(guard) => guard,
                    Err(_) => return,
                };
                continue;
            }
            let now = Instant::now();
            let due = batch.sent.map_or(now, |at| at + (self.frame)());
            if now < due {
                batch = match self.wake.wait_timeout(batch, due - now) {
                    Ok((guard, _)) => guard,
                    Err(_) => return,
                };
                continue;
            }
            batch.flush(now);
        }
    }

    fn write(&self, data: &[u8]) {
        let Ok(mut batch) = self.batch.lock() else {
            return;
        };
        let now = Instant::now();
        if data.is_empty() {
            batch.flush(now);
            return;
        }
        let quiet = batch.pending.is_empty()
            && batch
                .sent
                .is_none_or(|at| now.duration_since(at) >= (self.frame)());
        if batch.direct || quiet {
            (batch.target)(data);
            batch.sent = Some(now);
            return;
        }
        let was_empty = batch.pending.is_empty();
        batch.pending.extend_from_slice(data);
        if batch.pending.len() >= BATCH_MAX {
            batch.flush(now);
        } else if was_empty {
            self.wake.notify_one();
        }
    }
}

/// The writing end of a [`batched`] target; dropping it hands on what is held and ends the thread.
struct BatchHandle(Arc<Batcher>);

impl BatchHandle {
    fn write(&self, data: &[u8]) {
        self.0.write(data);
    }
}

impl Drop for BatchHandle {
    fn drop(&mut self) {
        if let Ok(mut batch) = self.0.batch.lock() {
            batch.flush(Instant::now());
            batch.closed = true;
        }
        self.0.wake.notify_one();
    }
}

/// A session's output sink: streams to its target, or buffers between [`detach`](Self::detach) and
/// [`attach`](Self::attach), so nothing is lost or repeated while the pane changes windows.
pub struct OutputSink {
    target: Option<SinkTarget>,
    buffer: Vec<u8>,
}

impl OutputSink {
    /// A sink streaming to `target`.
    pub fn new(target: SinkTarget) -> Self {
        Self {
            target: Some(target),
            buffer: Vec::new(),
        }
    }

    /// Hands `data` to the target, or keeps it while detached.
    pub fn write(&mut self, data: &[u8]) {
        match self.target.as_mut() {
            Some(target) => target(data),
            None => self.buffer.extend_from_slice(data),
        }
    }

    /// Hands on at once whatever the target holds back (see [`batched`]).
    pub fn flush(&mut self) {
        if let Some(target) = self.target.as_mut() {
            target(&[]);
        }
    }

    /// Drops the target, which first hands on what it holds back; output is buffered from now until the next
    /// [`attach`](Self::attach).
    pub fn detach(&mut self) {
        self.target = None;
    }

    /// Streams to `target` from now on, after handing it everything buffered since [`detach`](Self::detach).
    pub fn attach(&mut self, mut target: SinkTarget) {
        if !self.buffer.is_empty() {
            target(&std::mem::take(&mut self.buffer));
        }
        self.target = Some(target);
    }
}

/// A sink shared between its session's output thread and the commands that move it.
pub type SharedSink = Arc<Mutex<OutputSink>>;

/// Every session's output sink, by session id.
#[derive(Default)]
pub struct SessionSinks(Mutex<HashMap<SessionId, SharedSink>>);

impl SessionSinks {
    /// A new sink streaming to `target`, not yet registered: the session's id is known only once it runs.
    pub fn create(target: SinkTarget) -> SharedSink {
        Arc::new(Mutex::new(OutputSink::new(target)))
    }

    pub fn add(&self, id: SessionId, sink: SharedSink) {
        if let Ok(mut map) = self.0.lock() {
            map.insert(id, sink);
        }
    }

    /// Session `id` has ended; its sink goes with it.
    pub fn remove(&self, id: SessionId) {
        if let Ok(mut map) = self.0.lock() {
            map.remove(&id);
        }
    }

    fn with(&self, id: SessionId, f: impl FnOnce(&mut OutputSink)) -> Result<(), String> {
        let sink = self
            .0
            .lock()
            .ok()
            .and_then(|map| map.get(&id).cloned())
            .ok_or_else(|| "Could not move the pane: its shell has ended.".to_string())?;
        let mut sink = sink.lock().map_err(|e| e.to_string())?;
        f(&mut sink);
        Ok(())
    }

    /// Session `id`'s held-back output goes to its target now; nothing happens for an unknown session.
    pub fn flush(&self, id: SessionId) {
        let _ = self.with(id, OutputSink::flush);
    }

    /// Session `id`'s output is buffered from now on.
    pub fn detach(&self, id: SessionId) -> Result<(), String> {
        self.with(id, OutputSink::detach)
    }

    /// Session `id`'s buffered output, then everything after, goes to `target`.
    pub fn attach(&self, id: SessionId, target: SinkTarget) -> Result<(), String> {
        self.with(id, |sink| sink.attach(target))
    }
}

/// Unacknowledged output, in bytes, at which a session's reader stops until the terminal catches up.
pub const FLOW_HIGH: usize = 1 << 20;

/// A session's output flow control: counts bytes sent but not yet acknowledged by the terminal, and holds the reader
/// back while [`FLOW_HIGH`] of them are pending, until acknowledged or [`close`](Self::close)d.
pub struct FlowGate {
    unacked: Mutex<usize>,
    closed: AtomicBool,
    cv: Condvar,
}

impl FlowGate {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            unacked: Mutex::new(0),
            closed: AtomicBool::new(false),
            cv: Condvar::new(),
        })
    }

    /// `n` more bytes have been sent to the terminal.
    pub fn sent(&self, n: usize) {
        if let Ok(mut unacked) = self.unacked.lock() {
            *unacked = unacked.saturating_add(n);
        }
    }

    /// Blocks while [`FLOW_HIGH`] or more bytes are unacknowledged and the gate is open.
    pub fn wait(&self) {
        let Ok(mut unacked) = self.unacked.lock() else {
            return;
        };
        while *unacked >= FLOW_HIGH && !self.closed.load(Ordering::SeqCst) {
            unacked = match self.cv.wait(unacked) {
                Ok(guard) => guard,
                Err(_) => return,
            };
        }
    }

    /// The terminal has drawn `n` bytes.
    pub fn ack(&self, n: usize) {
        if let Ok(mut unacked) = self.unacked.lock() {
            *unacked = unacked.saturating_sub(n);
        }
        self.cv.notify_all();
    }

    /// The terminal that was to acknowledge the pending bytes has let go of the session and never will: counting
    /// starts again from zero, and a waiting reader reads on.
    pub fn reset(&self) {
        if let Ok(mut unacked) = self.unacked.lock() {
            *unacked = 0;
        }
        self.cv.notify_all();
    }

    /// The session is going away: releases a waiting reader, and [`wait`](Self::wait) never blocks again.
    pub fn close(&self) {
        // Under the lock, so a reader between its check and its wait cannot miss the wake-up.
        let _guard = self.unacked.lock();
        self.closed.store(true, Ordering::SeqCst);
        self.cv.notify_all();
    }
}

/// Every session's flow gate, by session id.
#[derive(Default)]
pub struct FlowGates(Mutex<HashMap<SessionId, Arc<FlowGate>>>);

impl FlowGates {
    pub fn add(&self, id: SessionId, gate: Arc<FlowGate>) {
        if let Ok(mut map) = self.0.lock() {
            map.insert(id, gate);
        }
    }

    pub fn get(&self, id: SessionId) -> Option<Arc<FlowGate>> {
        self.0.lock().ok().and_then(|map| map.get(&id).cloned())
    }

    /// Session `id` has ended: its gate goes, closed so its reader is not left waiting.
    pub fn remove(&self, id: SessionId) {
        let gate = self.0.lock().ok().and_then(|mut map| map.remove(&id));
        if let Some(gate) = gate {
            gate.close();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    /// A target recording what it receives in `log`.
    fn recorder(log: &Arc<Mutex<Vec<u8>>>) -> SinkTarget {
        let log = Arc::clone(log);
        Box::new(move |data| log.lock().unwrap().extend_from_slice(data))
    }

    /// `text` decoded from standard base64.
    fn unbase64(text: &str) -> Vec<u8> {
        const ALPHABET: &[u8; 64] =
            b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let digits: Vec<u32> = text
            .bytes()
            .filter(|&b| b != b'=')
            .map(|b| ALPHABET.iter().position(|&a| a == b).unwrap() as u32)
            .collect();
        let mut out = Vec::new();
        for group in digits.chunks(4) {
            let n = group
                .iter()
                .enumerate()
                .fold(0, |n, (i, d)| n | d << (18 - 6 * i));
            out.extend(n.to_be_bytes()[1..group.len()].iter());
        }
        out
    }

    #[test]
    fn base64_matches_the_standard_alphabet_and_padding() {
        let cases: [(&[u8], &str); 6] = [
            (b"", ""),
            (b"f", "Zg=="),
            (b"fo", "Zm8="),
            (b"foo", "Zm9v"),
            (b"foobar", "Zm9vYmFy"),
            (&[0xfb, 0xff, 0xbf], "+/+/"),
        ];
        for (data, expected) in cases {
            assert_eq!(base64(data), expected);
            assert_eq!(unbase64(expected), data);
        }
    }

    #[test]
    fn output_goes_in_order_in_pieces_each_under_the_direct_message_limit() {
        let data: Vec<u8> = (0..OUTPUT_PIECE * 3 + 7).map(|i| (i * 7) as u8).collect();
        let pieces = Arc::new(Mutex::new(Vec::<String>::new()));
        let log = Arc::clone(&pieces);
        let mut target = in_pieces(move |piece| log.lock().unwrap().push(piece));
        target(&data);
        target(&[]);
        let pieces = pieces.lock().unwrap();
        let sizes: Vec<usize> = pieces.iter().map(|p| unbase64(p).len()).collect();
        assert_eq!(sizes, [OUTPUT_PIECE, OUTPUT_PIECE, OUTPUT_PIECE, 7]);
        assert_eq!(
            pieces.iter().flat_map(|p| unbase64(p)).collect::<Vec<u8>>(),
            data
        );
        let json = serde_json::to_string(&pieces[0]).unwrap();
        assert!(json.len() < 8192, "{} characters", json.len());
    }

    /// A target recording each chunk it receives, as text.
    fn chunks(log: &Arc<Mutex<Vec<String>>>) -> SinkTarget {
        let log = Arc::clone(log);
        Box::new(move |data| {
            log.lock()
                .unwrap()
                .push(String::from_utf8_lossy(data).into_owned())
        })
    }

    #[test]
    fn batched_output_after_a_quiet_frame_goes_at_once_and_what_follows_is_gathered() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        // A frame far longer than the test, so only writes, flushes and the drop hand anything on.
        let mut target = batched_every(chunks(&seen), Duration::from_secs(600));
        target(b"a");
        assert_eq!(*seen.lock().unwrap(), ["a"], "typing echoes at once");
        target(b"b");
        target(b"c");
        assert_eq!(*seen.lock().unwrap(), ["a"], "held within the frame");
        target(&[]);
        assert_eq!(
            *seen.lock().unwrap(),
            ["a", "bc"],
            "an empty chunk hands it on, gathered"
        );
        target(b"d");
        drop(target);
        assert_eq!(
            *seen.lock().unwrap(),
            ["a", "bc", "d"],
            "dropping hands on what is held"
        );
    }

    #[test]
    fn batched_output_held_in_a_frame_goes_when_the_frame_ends() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let mut target = batched_every(chunks(&seen), Duration::from_millis(20));
        target(b"a");
        target(b"b");
        target(b"c");
        let deadline = Instant::now() + Duration::from_secs(5);
        while seen.lock().unwrap().len() < 2 && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(*seen.lock().unwrap(), ["a", "bc"]);
    }

    #[test]
    fn batched_output_past_the_limit_goes_at_once() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let mut target = batched_every(chunks(&seen), Duration::from_secs(600));
        target(b"a");
        target(&vec![b'x'; BATCH_MAX]);
        assert_eq!(seen.lock().unwrap().len(), 2);
    }

    #[test]
    fn a_sink_flushes_its_batched_target_and_detaching_hands_on_what_it_held() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let mut sink = OutputSink::new(batched_every(chunks(&seen), Duration::from_secs(600)));
        sink.write(b"a");
        sink.write(b"b");
        sink.flush();
        sink.write(b"c");
        sink.detach();
        sink.write(b"d");
        assert_eq!(
            *seen.lock().unwrap(),
            ["a", "b", "c"],
            "nothing held is lost when the pane moves"
        );
    }

    enum Step {
        Write(&'static str),
        Detach,
        AttachNew,
    }
    use Step::*;

    #[test]
    fn scrollback_and_output_during_the_move_nothing_lost_or_repeated() {
        // (name, steps, what the first target got, what the second target got)
        let cases: [(&str, Vec<Step>, &str, &str); 5] = [
            (
                "streams while attached",
                vec![Write("ab"), Write("c")],
                "abc",
                "",
            ),
            (
                "buffers between detach and attach, in order",
                vec![
                    Write("a"),
                    Detach,
                    Write("b"),
                    Write("c"),
                    AttachNew,
                    Write("d"),
                ],
                "a",
                "bcd",
            ),
            (
                "nothing written during the move",
                vec![Write("a"), Detach, AttachNew, Write("b")],
                "a",
                "b",
            ),
            (
                "detach twice keeps one buffer",
                vec![Detach, Write("a"), Detach, Write("b"), AttachNew],
                "",
                "ab",
            ),
            (
                "buffer is flushed once only",
                vec![Detach, Write("a"), AttachNew, Detach, AttachNew, Write("b")],
                "",
                "ab",
            ),
        ];
        for (name, steps, first, second) in cases {
            let first_log = Arc::new(Mutex::new(Vec::new()));
            let second_log = Arc::new(Mutex::new(Vec::new()));
            let mut sink = OutputSink::new(recorder(&first_log));
            for step in steps {
                match step {
                    Write(text) => sink.write(text.as_bytes()),
                    Detach => sink.detach(),
                    AttachNew => sink.attach(recorder(&second_log)),
                }
            }
            assert_eq!(&*first_log.lock().unwrap(), first.as_bytes(), "{name}");
            assert_eq!(&*second_log.lock().unwrap(), second.as_bytes(), "{name}");
        }
    }

    #[test]
    fn session_sinks_detach_and_attach_by_id() {
        let first = Arc::new(Mutex::new(Vec::new()));
        let second = Arc::new(Mutex::new(Vec::new()));
        let sinks = SessionSinks::default();
        let sink = SessionSinks::create(recorder(&first));
        sinks.add(7, Arc::clone(&sink));
        sinks.detach(7).unwrap();
        sink.lock().unwrap().write(b"x");
        sinks.attach(7, recorder(&second)).unwrap();
        assert_eq!(&*second.lock().unwrap(), b"x");
        sinks.remove(7);
        assert!(sinks.detach(7).is_err());
        assert!(sinks.attach(8, recorder(&second)).is_err());
    }

    /// Starts a thread that waits on `gate` and reports on the returned receiver when the wait returns.
    fn waiter(gate: &Arc<FlowGate>) -> std::sync::mpsc::Receiver<()> {
        let (tx, rx) = std::sync::mpsc::channel();
        let gate = Arc::clone(gate);
        std::thread::spawn(move || {
            gate.wait();
            let _ = tx.send(());
        });
        rx
    }

    #[test]
    fn flow_gate_wait_returns_at_once_below_the_high_mark() {
        let gate = FlowGate::new();
        gate.sent(FLOW_HIGH - 1);
        let done = waiter(&gate);
        assert!(done.recv_timeout(Duration::from_secs(5)).is_ok());
    }

    type Release = fn(&FlowGates, &FlowGate);

    #[test]
    fn flow_gate_waiter_at_the_high_mark_wakes_on_ack_reset_or_close() {
        let release: [(&str, Release); 4] = [
            ("ack", |_, gate| gate.ack(1)),
            ("reset on detach", |_, gate| gate.reset()),
            ("close", |_, gate| gate.close()),
            ("removed from the map", |gates, _| gates.remove(1)),
        ];
        for (name, release) in release {
            let gates = FlowGates::default();
            let gate = FlowGate::new();
            gates.add(1, Arc::clone(&gate));
            gate.sent(FLOW_HIGH);
            let done = waiter(&gate);
            assert!(
                done.recv_timeout(Duration::from_millis(100)).is_err(),
                "{name}: blocked before release"
            );
            release(&gates, &gate);
            assert!(done.recv_timeout(Duration::from_secs(5)).is_ok(), "{name}");
        }
    }
}
