// Una semilla fija por sí sola deja la fecha de creación, y por tanto la identidad, variable.
import { baseMiis } from '../../../web/app/isla/shell/miis.js';
import { makeCreateId, miiToJSON, randomMii, seededRng } from '../../../web/app/mii/charData.js';

export function baseDePrueba(n) {
  return baseMiis([13, 17, 23, 27].slice(0, n).map(semilla => {
    const mii = randomMii({ rng: seededRng(semilla) });
    mii.createId = makeCreateId(seededRng(semilla), new Date(1600000000000 + semilla * 10000));
    return { humano: true, mii: miiToJSON(mii) };
  }));
}
