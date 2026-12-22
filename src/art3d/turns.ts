/** Heavy jobs take turns, one per task, so the page can answer clicks and draw frames in between. */
let line: Promise<unknown> = Promise.resolve();

/** Lets the browser do whatever else is waiting. */
export const breathe = () => new Promise<void>((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(0);
});

export function inTurn<T>(job: () => T | Promise<T>): Promise<T> {
  const mine = line.then(breathe).then(job);
  line = mine.catch(() => {});
  return mine;
}

/** Waits until the graphics card has caught up. Handing it more while it is busy can stop the page until it is not. */
export async function caughtUp(gl: WebGL2RenderingContext): Promise<void> {
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  for (let i = 0; mark && i < 200; i++) {
    await new Promise((done) => setTimeout(done, 4));
    if (gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.SIGNALED || gl.isContextLost()) break;
  }
  if (mark) gl.deleteSync(mark);
}
