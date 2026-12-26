import { gzip, gzipYSube } from './gzip.js';

// solo las partes (también Atletismo): las comprime; { partes, url }: además las manda
onmessage = ({ data }) => (data.url ? gzipYSube(data.partes, data.url).then((n) => postMessage(n)) : gzip(data).then((b) => postMessage(b, [b])))
  .catch(() => postMessage(null));
