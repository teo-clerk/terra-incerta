// A slower CPU for every thread of some processes: each is stopped (SIGSTOP) for (rate − 1) of every rate quanta and
// let run (SIGCONT) for one, so its main thread and its workers alike take about rate times as long in wall time.
// Chrome's own throttle (Emulation.setCPUThrottlingRate) slows only a page's main thread; on a worker it answers
// "Operation is only supported for pages, not workers", and the drawing happens in workers.
// Usage: node duty.mjs <rate> <quantumMs> <pid>...   (stops on SIGTERM, leaving every process running)

const [rate, quantum, ...asked] = process.argv.slice(2).map(Number);
// Only real process ids: 0 or −1 would signal a whole process group, or every process of the user.
const pids = asked.filter((pid) => Number.isInteger(pid) && pid > 1);
if (!(rate >= 1 && quantum > 0) || pids.length === 0) { console.error("usage: node duty.mjs <rate> <quantumMs> <pid>..."); process.exit(2); }
const sleeper = new Int32Array(new SharedArrayBuffer(4));
const nap = (ms) => Atomics.wait(sleeper, 0, 0, ms);
const send = (sig) => { for (const pid of pids) { try { process.kill(pid, sig); } catch { /* gone */ } } };
let running = true;
// However it is asked to stop, every process is left running.
for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(sig, () => { running = false; });
process.on("exit", () => send("SIGCONT"));
const loop = () => {
  // Short bursts, then back to the event loop so SIGTERM is seen.
  for (let i = 0; i < 25 && running; i++) {
    send("SIGSTOP");
    nap(quantum * (rate - 1));
    send("SIGCONT");
    nap(quantum);
  }
  if (running) setImmediate(loop);
  else send("SIGCONT");
};
loop();
