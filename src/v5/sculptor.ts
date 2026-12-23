import SculptWorker from './sculpt.worker?worker&inline';
import { collectRelief, installRelief, sculpt, type ReliefData } from './relief';
import type { Rig } from './rig';
import type { Genome } from './types';

// One active preparation per stage. Retain the original input for a local fallback.
export class Sculptor {
  private worker?: Worker;
  private cancel?: () => void;

  async prepare(rig: Rig, g: Genome) {
    const { targets, input } = collectRelief(rig, g, g.skin, g.wear);
    try {
      const worker = this.worker ??= new SculptWorker();
      const data = await new Promise<ReliefData | null>((resolve, reject) => {
        this.cancel = () => resolve(null);
        worker.onmessage = e => resolve(e.data);
        worker.onerror = e => { e.preventDefault(); reject(e); };
        worker.onmessageerror = reject;
        worker.postMessage(input);
      });
      return data && installRelief(targets, data);
    } catch {
      this.dispose();
      return installRelief(targets, sculpt(input));
    } finally {
      this.cancel = undefined;
      if (this.worker) this.worker.onmessage = this.worker.onerror = this.worker.onmessageerror = null;
    }
  }

  dispose() {
    this.cancel?.();
    this.worker?.terminate();
    this.worker = undefined;
  }
}
