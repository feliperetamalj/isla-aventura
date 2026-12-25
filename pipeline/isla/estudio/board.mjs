import fs from 'node:fs';
const { parseBRRES } = await import(process.env.BRRES_JS ?? new URL('../../../../wiiparty-web-viejo/pipeline/brres/brres.js', import.meta.url).href); // BRRES_JS = lector BRRES del proyecto viejo
const res = parseBRRES(fs.readFileSync(process.env.HOME + '/WiiPartyRE/x/mr001/map.brres'));
const out = {};
for (const m of res.models) {
  if (!['m001_77', 'm001_78'].includes(m.name)) continue;
  const nodes = m.nodes || m.bones || [];
  out[m.name] = nodes.filter((n) => n.userData).map((n) => ({ name: n.name, t: n.translation.map((v) => Math.round(v)), ud: n.userData }));
  console.log(m.name, Object.keys(m), nodes.length);
}
fs.writeFileSync('/tmp/isla-re/board_userdata.json', JSON.stringify(out, null, 0));
for (const [k, v] of Object.entries(out)) { console.log(k, v.length); for (const n of v) console.log(' ', n.name, JSON.stringify(n.ud), n.t.join(',')); }
