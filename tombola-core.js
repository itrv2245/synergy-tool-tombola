// Synergy Tool Tombola - logica di gioco (cartelle valide + premi)
// Modulo puro, senza dipendenze, usabile anche fuori dal server (per i test).
'use strict';

// Decade di ogni colonna: col 0 = 1..9, col j = j0..j9, col 8 = 80..90
function colRange(j) {
  if (j === 0) return { min: 1, max: 9 };
  if (j === 8) return { min: 80, max: 90 };
  return { min: j * 10, max: j * 10 + 9 };
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

function pickDistinct(min, max, n) {
  const pool = [];
  for (let v = min; v <= max; v++) pool.push(v);
  shuffle(pool);
  return pool.slice(0, n).sort((a, b) => a - b);
}

// Costruisce la matrice 3x9 di presenze (1 = cella piena), con:
//  - 5 celle piene per riga
//  - per ogni colonna j, counts[j] celle (1 o 2) su righe distinte
function buildMatrix(counts) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const M = [[0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0]];
    const cap = [5, 5, 5];
    // colonne con count 2 per prime (più vincolanti)
    const order = counts.map((c, j) => ({ c, j })).sort((a, b) => b.c - a.c);
    let ok = true;
    for (const { c, j } of order) {
      const rows = [0, 1, 2].filter((r) => cap[r] > 0);
      if (rows.length < c) { ok = false; break; }
      shuffle(rows);
      for (let k = 0; k < c; k++) { M[rows[k]][j] = 1; cap[rows[k]]--; }
    }
    if (ok && cap[0] === 0 && cap[1] === 0 && cap[2] === 0) return M;
  }
  return null;
}

function makeCounts() {
  // 6 colonne con 2 numeri, 3 colonne con 1 → totale 15
  const counts = [2, 2, 2, 2, 2, 2, 1, 1, 1];
  return shuffle(counts);
}

// Genera una cartella valida. Ritorna { grid:[3][9] (0 = vuoto), numbers:[15], rows:[[...],[...],[...]], sig }
function generateCard() {
  let M = null;
  while (!M) M = buildMatrix(makeCounts());
  const grid = [[0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0]];
  for (let j = 0; j < 9; j++) {
    const need = M[0][j] + M[1][j] + M[2][j];
    const { min, max } = colRange(j);
    const nums = pickDistinct(min, max, need); // già ordinati crescenti
    let k = 0;
    for (let r = 0; r < 3; r++) if (M[r][j]) grid[r][j] = nums[k++]; // dall'alto in basso, crescenti
  }
  const rows = grid.map((row) => row.filter((n) => n > 0));
  const numbers = rows.flat();
  const sig = grid.map((row) => row.join('.')).join('|');
  return { grid, numbers, rows, sig };
}

// Premi raggiunti da una cartella dato l'insieme dei numeri estratti (Set).
// ambo/terno/quaterna/cinquina sono sulla RIGA migliore; tombola = tutta la cartella.
function cardPrizes(card, extractedSet) {
  let bestRow = 0;
  let total = 0;
  for (const row of card.rows) {
    let m = 0;
    for (const n of row) if (extractedSet.has(n)) m++;
    if (m > bestRow) bestRow = m;
    total += m;
  }
  return {
    bestRow,
    total,
    ambo: bestRow >= 2,
    terno: bestRow >= 3,
    quaterna: bestRow >= 4,
    cinquina: bestRow >= 5,
    tombola: total === 15,
  };
}

const PRIZES = ['ambo', 'terno', 'quaterna', 'cinquina', 'tombola'];

module.exports = { generateCard, cardPrizes, PRIZES, colRange };
