// Works out a brand, model number and device for PDFs that have none, from their name, their folder and their first pages. Only ever a suggestion.
const BRANDS = `3M|Acer|AEG|Alpine|AMD|Anker|Apple|Asus|Audi|Baby Jogger|BaByliss|Bauknecht|Beko|Bissell|Black & Decker|Black+Decker|BMW|Bosch|Bose|Braun|Breville|Brother|Britax|Bugaboo|Canon|Carrier|Casio|Chevrolet|Chicco|Chrysler|Citroen|Corsair|Craftsman|Creative|Cuisinart|Cybex|Daewoo|Daihatsu|Daikin|Dell|DeLonghi|Denon|DeWalt|DJI|Dodge|Dremel|Dyson|Ecovacs|Electrolux|Epson|Evenflo|Fender|Fiat|Fisher-Price|Fitbit|Ford|Frigidaire|Fuji|Fujifilm|Fujitsu|Garmin|General Electric|Gigabyte|GoPro|Graco|Grundig|Haier|Hamilton Beach|Harman Kardon|Hisense|Hitachi|Honda|Honeywell|Hoover|Hotpoint|HP|HTC|Huawei|Husqvarna|Hyundai|Indesit|Infantino|Instant Pot|iRobot|Isuzu|Jaguar|JBL|Jeep|Karcher|Kärcher|Kawasaki|Kenmore|Kenwood|Kia|KitchenAid|Kodak|Krups|Kubota|Land Rover|Lego|Lenovo|Lexus|LG|Liebherr|Linksys|Logitech|Mackie|Magic Bullet|Makita|Marantz|Maytag|Mazda|Mercedes-Benz|Microsoft|Miele|Milwaukee|Mitsubishi|Moen|Motorola|MSI|Munchkin|Neff|Nespresso|Netgear|Nikon|Ninja|Nintendo|Nissan|Nokia|Nuna|NVIDIA|Olympus|OnePlus|Onkyo|Oral-B|Panasonic|Peg Perego|Peugeot|Philips|Pioneer|Polaroid|Porsche|QNAP|Razer|Renault|Ricoh|Roborock|Roku|Roland|Rowenta|Russell Hobbs|Ryobi|Samsung|Seagate|Seiko|Sennheiser|Siemens|Singer|Skoda|Smeg|Sonos|Sony|Stanley|Stihl|Subaru|Suzuki|Synology|Tefal|Tesla|Thule|TomTom|Toshiba|Toyota|TP-Link|Vauxhall|Vitamix|Volkswagen|Volvo|Weber|Western Digital|Whirlpool|Xerox|Xiaomi|Yamaha|Zanussi|Zyxel|Uniden|Sharp`.split('|');
// Also ordinary words or people's names, so they only count in the name of a file or folder, not in its text.
const PLAIN = new Set(['Apple', 'Brother', 'Canon', 'Carrier', 'Creative', 'Craftsman', 'Fender', 'Ford', 'Fuji', 'Jaguar', 'Jeep', 'Mackie', 'Neff', 'Ninja', 'Pioneer', 'Roland', 'Sharp', 'Singer', 'Stanley', 'Weber', 'Honeywell', 'Kenwood', 'Hoover', 'HP', 'LG', 'Alpine', 'Tesla', 'Lego', 'Microsoft', '3M', 'Munchkin', 'Instant Pot', 'Milwaukee', 'Casio']);
const GUIDE = /\b(manuals?|user'?s? ?(guide|manual)|guide|instructions?|handbook|datasheet|data sheet|spec(s|ifications?)?|quick ?(start|setup)|set-?up|workshop|service|foreword|wiring|parts list|troubleshooting|ug|safety information|assembly)\b/i;
const PAPER = /\b(invoices?|receipts?|statement|quot(e|ation)|proposal|contract|agreement|application|resume|cv|curriculum|transcript|certificate|insurance|payslip|payroll|tax|tickets?|itinerary|boarding|passport|bank|loan|letter|order|bill|minutes|report|thesis|assignment|lecture|novel)\b/i;
const NOISE = /\b(owner'?s?|user'?s?|service|repair|workshop|instructions?|quick|start|set-?up|manuals?|guides?|handbook|booklet|leaflet|data ?sheet|spec(ification)?s?|pdf|english|eng|en|us|usa|uk|rev[a-z]?\d*|reva|final|copy|resized|scan(ned)?|fillable|repaired|complete|care|and|&|use|of|the|for|printer basics|download)\b/gi;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tidy = (s) => s.replace(/[_\s]+/g, ' ').trim();
const low = (s) => s.toLowerCase();
/** Takes apart names written with hyphens for spaces, but leaves NB255-N245, 3-in-1 and Full-Size whole. */
const loosen = (s) => tidy(s).split(' ').map((w) => { const p = w.split('-'); return /^\d+-in-\d+$/i.test(w) || p.length < 2 || !(p.length > 2 || /\d/.test(w)) || !p.some((x) => /^\p{L}{3,}$/u.test(x)) ? w : p.join(' '); }).join(' ').replace(/ +/g, ' ').trim();

/** A finder for brands: those above, and any already used in the library, spelled as they are there. */
export function brandFinder(used = []) {
  const all = new Map(BRANDS.map((b) => [low(b), b])), counts = new Map();
  for (const u of used.map((b) => b.trim()).filter((b) => b.length > 1)) counts.set(u, (counts.get(u) ?? 0) + 1);
  for (const [u] of [...counts].sort((a, b) => a[1] - b[1])) all.set(low(u), u); // The spelling used most wins.
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${[...all.keys()].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return (text) => [...text.matchAll(re)].map((m) => ({ brand: all.get(low(m[1])), at: m.index, plain: PLAIN.has(all.get(low(m[1]))) }));
}

/** Whether a word looks like a model number, such as WRF560SEHZ00 or NB255-N245, and not like a date, a version, a size or a document number. */
export function isModel(w) {
  if (!/^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9]+(?:[-/][A-Za-z0-9]+)*$/.test(w) || w.length < 3 || w.length > 22 || !(/[A-Z]/.test(w) || /^[a-z]{1,3}\d{2,5}[a-z]?$/.test(w))) return false;
  if ((w.match(/\d/g).length) < 2 && w.length < 5) return false;
  return !(/^(v|ver|rev|p|pg|page|vol|no|fig|ch|sec|a|b|usb|mp|ps|hdmi|wifi|iso|en|iec|win|rs|ip|type|model)-?\d{1,5}[a-z]?$/i.test(w) || /^\d+(st|nd|rd|th|mm|cm|kg|lbs?|oz|w|kw|v|hz|mhz|ghz|gb|mb|tb|in|ft|ml|l|x\d+|p|k|d|m|s|h|am|pm)$/i.test(w)
    || /^\d+-in-\d+$/i.test(w) || /^w1[01]\d{6}/i.test(w) || /^\d{1,2}-?[a-z]{3,9}-?\d{2,4}$/i.test(w) || /^[0-9a-f]{12,}$/i.test(w) || /^nwl\d+/i.test(w));
}
function modelIn(name, brand) {
  const words = loosen(name.replace(/[()[\],]/g, ' ')).split(' ').filter((w) => isModel(w));
  const best = words.filter((w) => low(w) !== low(brand ?? '')).sort((a, b) => b.match(/\d/g).length - a.match(/\d/g).length)[0];
  return best === low(best ?? '') ? best?.toUpperCase() : best;
}
function modelInText(text) {
  const m = text.match(/\b(?:[Mm]odel|MODEL)(?:\s*(?:no|number|name|nr|#))?\.?\s*[:#]?\s*([A-Z0-9][A-Za-z0-9/-]{3,21})\b/);
  return m && isModel(m[1]) ? m[1] : undefined;
}
const capital = (s) => (s === low(s) ? s.replace(/(^| )\p{L}/gu, (c) => c.toUpperCase()) : s);
/** What the PDF is about, when its name says so in words. */
function deviceIn(name, brand) {
  const words = tidy(loosen(name.replace(/[([{][^)\]}]*[)\]}]/g, ' ').replace(/ - /g, ' ')).replace(NOISE, ' ')).split(' ').filter((w) => w && !/^[^\p{L}\p{N}]+$/u.test(w) && !/^(v\d+|rev.?|w1[01]\d{6}|\d{4}-\d\d(\d\d)?|nwl\d+\w*)$/i.test(w));
  const at = words.findIndex((w) => low(w) === low(brand.split(' ')[0]) || low(w) === low(brand));
  if (at < 0) return;
  const rest = words.slice(at, at + 9);
  return rest.length > brand.split(' ').length ? capital(rest.join(' ').replace(/'s?$/, '')) : undefined;
}

/**
 * items: [{ id, name, folders: [names, outermost first], dir, brand, model, device, text }]. text: the first pages, or ''.
 * Returns [{ id, brand, model, device, why, sure }] with only the fields that are empty now. why says where each came from.
 */
export function suggest(items) {
  const find = brandFinder(items.map((m) => m.brand)), out = [], filled = Map.groupBy(items.filter((m) => m.brand || m.device), (m) => m.dir);
  /** What the filled-in PDFs of the same folder agree on. */
  const shared = (m, k) => {
    const near = (filled.get(m.dir) ?? []).filter((x) => x.id !== m.id && x[k]), by = Map.groupBy(near, (x) => x[k]), best = [...by].sort((a, b) => b[1].length - a[1].length)[0];
    return best && best[1].length >= 2 && best[1].length >= near.length * 0.8 ? { value: best[0], n: best[1].length } : null;
  };
  for (const m of items) {
    if (m.brand && m.model && m.device) continue;
    const got = {}, why = {}, put = (k, v, from) => { if (v && !m[k] && !got[k]) { got[k] = v; why[k] = from; } }, name = m.name.replace(/_/g, ' ');
    let sure = false;
    for (const k of ['brand', 'model', 'device']) { const s = shared(m, k); if (s) { put(k, s.value, `${s.n} others in its folder`); sure = true; } }
    if (!PAPER.test(name)) {
      const inName = find(name)[0], guide = GUIDE.test(name), around = [...m.folders].reverse().find((f) => find(f).length), inFolder = around && find(around)[0], about = guide || GUIDE.test(m.text.slice(0, 1500)), head = m.text.slice(0, 1500);
      // A paper that only mentions a brand, such as a bill, isn't about the thing itself.
      if (guide || m.brand || m.device || (GUIDE.test(head) && !PAPER.test(head.slice(0, 400)))) {
        const site = m.text.match(/\bwww\.([a-z0-9-]{3,30})\.(?:com|co\.|net|org|de)/i)?.[1], inText = find(m.text.slice(0, 6000)).filter((b) => !b.plain), most = [...Map.groupBy(inText, (b) => b.brand)].sort((a, b) => b[1].length - a[1].length)[0];
        const bySite = site && inText.find((b) => low(b.brand).replace(/[^a-z0-9]/g, '') === low(site).replace(/-/g, ''));
        if (inName) { put('brand', inName.brand, 'file name'); sure ||= got.brand === inName.brand; }
        else if (inFolder) { put('brand', inFolder.brand, 'folder name'); sure ||= got.brand === inFolder.brand && !inFolder.plain && about; }
        else if (bySite) put('brand', bySite.brand, 'its first pages');
        else if (most && (most[1].length >= 3 || (guide && most[1][0].at < 300))) put('brand', most[0], 'its first pages');
        const brand = m.brand || got.brand;
        if (brand) {
          const model = modelIn(m.name, brand);
          if (!inName && inFolder) { /* One of many files about the same thing, whose names are often codes of their own. */ } else if (model) put('model', model, 'file name'); else put('model', modelInText(m.text.slice(0, 6000)), 'its first pages');
          if (inName && about) put('device', deviceIn(name, inName.brand), 'file name'); else if (about && inFolder && inFolder.brand === brand) put('device', deviceIn(around, brand), 'folder name');
        }
      }
    }
    if (Object.keys(got).length) out.push({ id: m.id, ...got, why, sure });
  }
  return out;
}
