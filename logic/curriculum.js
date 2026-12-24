// A small mental arithmetic selection from LehrplanPLUS Bayern.
// Keep answers compatible with the numeric keypad in all three game modes.
const pick = list => list[Math.floor(Math.random() * list.length)];
const int = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

function arithmetic(limit, step = 1) {
  return hard => {
    const n = limit / step;
    const total = int(hard ? Math.ceil(n * .7) : 2, n) * step;
    const a = int(1, total / step - 1) * step;
    return pick([[ `${a} + ${total-a}`, total ], [`${total} − ${a}`, total-a]]);
  };
}

function products(factors, scale = 1, divide = false) {
  return hard => {
    const a = pick(factors), b = int(hard ? 6 : 1, 10) * scale;
    return divide ? [`${a*b} : ${a}`, b] : [`${a} · ${b}`, a*b];
  };
}

const superscript = n => '⁰¹²³⁴⁵⁶⁷⁸⁹'[n];
const rows = [2,3,4,5,6,7,8,9,10];
export const topics = {
  five: ['Plus bis 5', '+', hard => {
    const total = int(hard ? 3 : 2, 5), a = int(1,total-1);
    return [`${a} + ${total-a}`,total];
  }],
  minus: ['Minus bis 5', '−', () => {
    const total = int(2,5), a = int(1,total-1);
    return [`${total} − ${a}`,total-a];
  }],
  ten: ['Plus & Minus bis 10', '±', arithmetic(10)],
  twenty: ['Plus & Minus bis 20', '±', arithmetic(20)],
  hundred: ['Bis 100', '±', arithmetic(100)],
  easyTimes: ['2er, 5er, 10er', '×', products([2,5,10])],
  times: ['Einmaleins', '×', products(rows)],
  divide: ['Teilen', '÷', products(rows,1,true)],
  thousand: ['Bis 1 000', '±', arithmetic(1000,10)],
  tens: ['Mal Zehner', '×', products(rows,10)],
  split: ['Zehner teilen', '÷', products(rows,10,true)],
  million: ['Bis 1 Million', '±', arithmetic(1000000,10000)],
  hundreds: ['Mal Hunderter', '×', products(rows,100)],
  splitBig: ['Hunderter teilen', '÷', products(rows,100,true)],
  signed: ['Ganze Zahlen', '±', (_,a,b) => [`−${a} + ${a+b}`, b]],
  signs: ['Vorzeichen', '×', (_,a,b) => [`(−${a}) · (−${b})`, a*b]],
  order: ['Punkt vor Strich', '×', (_,a,b,c) => [`${a} + ${b} · ${c}`, a+b*c]],
  fraction: ['Bruchteile', '½', (_,a,b) => [`1/${a} von ${a*b}`, b]],
  decimal: ['Dezimalzahlen', ',', (_,a,b) => [`${a},${b} + 0,${10-b}`, a+1]],
  percent: ['Prozente', '%', (_,a,b) => [`${a*10} % von ${b*10}`, a*b]],
  term: ['Terme', 'x', (_,a,b,c) => [`x = ${a} → ${b}x + ${c}`, a*b+c]],
  equation: ['Gleichungen', 'x', (_,a,b,c) => [`${a}x + ${c} = ${a*b+c}, x = ?`, b]],
  angle: ['Dreieckswinkel', '°', (_,a,b) => [`180° − ${a*10}° − ${b*10}°`, 180-10*(a+b)]],
  linear: ['Lineare Funktion', 'ƒ', (_,a,b,c) => [`f(x) = ${a}x − ${b}, f(${b+c})`, a*(b+c)-b]],
  rational: ['Bruchgleichung', 'x', (_,a,b) => [`${a*b}/x = ${b}, x = ?`, a]],
  system: ['Zwei Gleichungen', 'x', (_,a,b) => [`x + y = ${2*a+b}, x − y = ${b}, x = ?`, a+b]],
  root: ['Wurzeln', '√', (_,a,b) => [`√${(a+b)**2}`, a+b]],
  square: ['Quadratische Terme', '²', (_,a,b) => [`x = ${a} → x² + ${b}x`, a*a+b*a]],
  pyth: ['Pythagoras', '△', (_,a) => [`√(${3*a}² + ${4*a}²)`, 5*a]],
  growth: ['Wachstum', '²', (_,a,b) => [`${a} · 2${superscript(b%5+1)}`, a*2**(b%5+1)]],
  log: ['Logarithmen', 'log', (_,a) => [`log₂(${2**a})`, a]],
  cubic: ['Polynome', '³', (_,a,b) => [`x = ${a} → x³ + ${b}`, a**3+b]],
  symmetry: ['Symmetrie', 'ƒ', (_,a,b) => [`f gerade, f(${a}) = ${b}, f(−${a})`, b]],
  derivative: ['Ableitungen', 'ƒ′', (_,a,b) => [`f(x) = ${a}x², f′(${b})`, 2*a*b]],
  slope: ['Steigung', 'ƒ′', (_,a,b) => [`f(x) = x³ + ${a}x, f′(${b})`, 3*b*b+a]],
  exp: ['e-Funktion', 'e', (_,a,b) => [`f(x) = ${a}·e^(${b}x), f′(0)`, a*b]],
  expectation: ['Erwartungswert', 'E', (_,a,b) => [`X ~ B(${a*10}; 0,${b}), E(X)`, a*b]],
  dot: ['Skalarprodukt', '·', (_,a,b,c) => [`(${a}|${b}|1) · (1|${c}|${a})`, 2*a+b*c]],
  integral: ['Integrale', '∫', (_,a,b) => [`∫₀${superscript(a)} ${2*b}x dx`, b*a*a]],
  area: ['Flächeninhalt', '∫', (_,a,b) => [`∫₀${superscript(a)} (${b} + 2x) dx`, a*b+a*a]],
  plane: ['Ebenen', 'E', (_,a,b,c) => [`x + y + z = ${a+b+c}, P(${a}|${b}|?)`, c]]
};

// First group is the recommended starting point. Each item can also be practised alone.
export const grades = [
  null,
  [['five'], ['minus','ten','twenty']],
  [['twenty'], ['hundred','easyTimes','times','divide']],
  [['hundred','times','divide'], ['thousand','tens','split']],
  [['thousand','tens','split'], ['million','hundreds','splitBig']],
  [['million','hundreds','splitBig'], ['signed','signs','order']],
  [['signed','signs','order'], ['fraction','decimal','percent']],
  [['fraction','decimal','percent'], ['term','equation','angle']],
  [['term','equation','percent'], ['linear','rational','system']],
  [['linear','rational','system'], ['root','square','pyth']],
  [['root','square','pyth'], ['growth','log','cubic']],
  [['growth','log','cubic'], ['symmetry','derivative','slope']],
  [['derivative','slope'], ['exp','expectation','dot']],
  [['exp','expectation','dot'], ['integral','area','plane']]
];

export function normalizeProfile(value) {
  const grade = value?.grade;
  if (!Number.isInteger(grade) || !grades[grade] || !Array.isArray(value.topics)) return null;
  const selected = grades[grade].flat().filter(id => value.topics.includes(id));
  return selected.length ? {grade, topics: selected} : null;
}

export function practiceTasks(ids, count, hard = false) {
  const result = [];
  let bag = [];
  while (result.length < count) {
    if (!bag.length) bag = [...ids];
    const id = bag.splice(int(0,bag.length-1),1)[0];
    const number = () => int(hard ? 5 : 2, 8);
    let question, answer;
    for (let attempt = 0; attempt < 8; attempt++) {
      [question, answer] = topics[id][2](hard, number(), number(), number());
      if (!result.some(t => t.question === question)) break;
    }
    result.push({question, answer, metadata: {operation:id, isKopfnuss:hard}});
  }
  return result;
}
