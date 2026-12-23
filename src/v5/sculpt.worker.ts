import { sculpt, type ReliefInput } from './relief';

self.onmessage = ({ data }: MessageEvent<ReliefInput>) => {
  const result = sculpt(data);
  const transfer = result.flatMap(({ position, cavity, normal, index }) =>
    [position.buffer, cavity.buffer, normal.buffer, ...(index ? [index.buffer] : [])]);
  self.postMessage(result, { transfer });
};
