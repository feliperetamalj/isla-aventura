import { gzip } from './gzip.js';

onmessage = (e) => gzip(e.data).then((b) => postMessage(b, [b]), () => postMessage(null));
