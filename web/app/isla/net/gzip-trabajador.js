import { gzip, gzipYSube } from './gzip.js';

onmessage = ({ data: { partes, url } }) => (url ? gzipYSube(partes, url).then((n) => postMessage(n)) : gzip(partes).then((b) => postMessage(b, [b])))
  .catch(() => postMessage(null));
