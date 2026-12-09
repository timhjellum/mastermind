// ---------------------------------------------------------------
// Mastermind — Codemaker (computer) vs Codebreaker (player)
// with a step-by-step "Codemaker logic" panel that shows how each
// guess is scored.
// ---------------------------------------------------------------

const COLORS = [
  { id: 'red',    hex: '#d32f2f' }, // E8637A' },
  { id: 'amber',  hex: '#f57c00' }, // F2B84B' },
  { id: 'lime',   hex: '#afb42b' }, // B7E86E' },
  { id: 'cyan',   hex: '#1976d2' }, // 4FD8E0' },
  { id: 'violet', hex: '#512da8' }, // B08CF0' },
  { id: 'phosph', hex: '#388e3c' }, // 6EE7A8' },
];

const CODE_LENGTH = 4;
const MAX_ATTEMPTS = 10;

const SPEEDS = { slow: 650, normal: 300, fast: 90 };

// The code shown in the logic panel. Each line has a key the trace points at.
const CODE_LINES = [
  ['sig',    'evaluate(guess) {'],
  ['init',   '  let black = 0, white = 0;'],
  ['c1',     '  // pass 1 — right color, right slot'],
  ['p1cmp',  '  for (i of slots) if (guess[i] === secret[i])'],
  ['p1hit',  '    black++, consume(i);'],
  ['c2',     '  // pass 2 — right color, wrong slot'],
  ['p2skip', '  for (i of slots) { if (matched(i)) continue;'],
  ['p2find', '    j = unconsumed.indexOf(guess[i]);'],
  ['p2hit',  '    if (j > -1) white++, consume(j); }'],
  ['ret',    '  return { black, white };'],
  ['end',    '}'],
];

const colorHex = id => COLORS.find(c => c.id === id)?.hex ?? '#333';

/** Generates and holds the secret code. Never exposes it until the game ends. */
class Codemaker {
  constructor(colors = COLORS, length = CODE_LENGTH) {
    this.colors = colors;
    this.length = length;
    this.secret = this.#generateSecret();
  }

  #generateSecret() {
    const secret = [];
    for (let i = 0; i < this.length; i++) {
      const pick = this.colors[Math.floor(Math.random() * this.colors.length)];
      secret.push(pick.id);
    }
    return secret;
  }

  /**
   * Classic Mastermind scoring:
   * blacks = exact color+position matches
   * whites = right color, wrong position (after removing exact matches)
   * Also records a step-by-step trace for the logic panel.
   */
  evaluate(guess) {
    const n = this.length;
    const secret = this.secret;
    const gMarks = new Array(n).fill(null); // guess slots: 'black' | 'white' | null
    const sMarks = new Array(n).fill(null); // secret slots consumed: 'black' | 'white' | null
    const trace = [];
    let black = 0;
    let white = 0;

    const snap = extra => trace.push({
      black, white,
      gMarks: [...gMarks],
      sMarks: [...sMarks],
      slot: null, sIdx: null, guess: null, secret: null,
      ...extra,
    });

    snap({ state: 'INIT', pass: 0, line: 'init', result: 'counters = 0' });

    // Pass 1 — exact matches
    for (let i = 0; i < n; i++) {
      const hit = guess[i] === secret[i];
      if (hit) {
        black++;
        gMarks[i] = 'black';
        sMarks[i] = 'black';
      }
      snap({
        state: `X${i + 1}`, pass: 1, line: hit ? 'p1hit' : 'p1cmp',
        slot: i, sIdx: i, guess: guess[i], secret: secret[i],
        result: hit ? 'exact → black +1' : 'no match',
      });
    }

    // Pass 2 — right color, wrong slot (only against unconsumed secret pegs)
    for (let i = 0; i < n; i++) {
      if (gMarks[i]) {
        snap({
          state: `P${i + 1}`, pass: 2, line: 'p2skip',
          slot: i, guess: guess[i], result: 'already matched — skip',
        });
        continue;
      }
      let j = -1;
      for (let k = 0; k < n; k++) {
        if (!sMarks[k] && secret[k] === guess[i]) { j = k; break; }
      }
      if (j !== -1) {
        white++;
        gMarks[i] = 'white';
        sMarks[j] = 'white';
      }
      snap({
        state: `P${i + 1}`, pass: 2, line: j !== -1 ? 'p2hit' : 'p2find',
        slot: i, sIdx: j !== -1 ? j : null, guess: guess[i],
        secret: j !== -1 ? secret[j] : null,
        result: j !== -1 ? `found in slot ${j + 1} → white +1` : 'not in pool',
      });
    }

    snap({ state: 'HALT', pass: 3, line: 'ret', result: `${black} black, ${white} white` });

    return { black, white, isWin: black === n, trace };
  }

  revealSecret() {
    return [...this.secret];
  }
}

/** Tracks the player's guesses, current attempt, and game state. */
class Codebreaker {
  constructor(maxAttempts = MAX_ATTEMPTS, length = CODE_LENGTH) {
    this.maxAttempts = maxAttempts;
    this.length = length;
    this.history = [];       // { guess: [...], black, white, trace }
    this.currentGuess = new Array(length).fill(null);
  }

  setPeg(slotIndex, colorId) {
    this.currentGuess[slotIndex] = colorId;
  }

  clearCurrent() {
    this.currentGuess = new Array(this.length).fill(null);
  }

  isCurrentComplete() {
    return this.currentGuess.every(c => c !== null);
  }

  commitGuess(guess, result) {
    this.history.push({ guess: [...guess], ...result });
    this.clearCurrent();
  }

  attemptsUsed() { return this.history.length; }
  attemptsRemaining() { return this.maxAttempts - this.attemptsUsed(); }
  isOutOfAttempts() { return this.attemptsUsed() >= this.maxAttempts; }
}

/** Animates a scoring trace: tape, highlighted code, trace table, tallies, log. */
class LogicPanel {
  constructor() {
    this.stateEl = document.getElementById('logicState');
    this.noteEl = document.getElementById('logicNote');
    this.skipBtn = document.getElementById('logicSkip');
    this.speedEl = document.getElementById('logicSpeed');
    this.tapeGuess = document.getElementById('tapeGuess');
    this.tapeSecret = document.getElementById('tapeSecret');
    this.tallyBlack = document.getElementById('tallyBlack');
    this.tallyWhite = document.getElementById('tallyWhite');
    this.codeEl = document.getElementById('logicCode');
    this.traceWrap = document.getElementById('traceWrap');
    this.traceBody = document.getElementById('traceBody');
    this.logEl = document.getElementById('logicLog');

    this.runId = 0;
    this.skipping = false;
    this.wake = null;
    this.speed = this.#loadSpeed();

    this.#buildCode();
    this.#wireSpeed();
    this.skipBtn.addEventListener('click', () => this.skipNow());
  }

  #loadSpeed() {
    try {
      const saved = localStorage.getItem('mastermind-logic-speed');
      if (saved && SPEEDS[saved]) return saved;
    } catch (e) { /* storage unavailable */ }
    return 'normal';
  }

  #wireSpeed() {
    const buttons = [...this.speedEl.querySelectorAll('button')];
    const mark = () => buttons.forEach(b => {
      const on = b.dataset.speed === this.speed;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    buttons.forEach(b => b.addEventListener('click', () => {
      this.speed = b.dataset.speed;
      try { localStorage.setItem('mastermind-logic-speed', this.speed); } catch (e) { /* ignore */ }
      mark();
    }));
    mark();
  }

  #buildCode() {
    this.codeEl.innerHTML = '';
    this.codeLines = {};
    CODE_LINES.forEach(([key, text], idx) => {
      const line = document.createElement('div');
      line.className = 'code-line' + (key.startsWith('c') && key.length === 2 ? ' comment' : '');
      const num = document.createElement('span');
      num.className = 'ln';
      num.textContent = String(idx + 1).padStart(2, ' ');
      const src = document.createElement('span');
      src.className = 'src';
      src.textContent = text;
      line.append(num, src);
      this.codeEl.appendChild(line);
      this.codeLines[key] = line;
    });
  }

  /** Turn a full trace into one that hides the secret and every per-slot outcome. */
  #seal(trace) {
    const blank = new Array(CODE_LENGTH).fill(null);
    return trace.map(s => {
      if (s.state === 'INIT') return { ...s };
      if (s.state === 'HALT') return { ...s, gMarks: blank, sMarks: blank };
      return {
        state: s.state, pass: s.pass,
        line: s.pass === 1 ? 'p1cmp' : 'p2find',
        slot: s.slot, sIdx: null, guess: s.guess, secret: null,
        result: 'sealed', black: null, white: null,
        gMarks: blank, sMarks: blank,
      };
    });
  }

  reset(note) {
    this.cancel();
    this.sealed = true;
    this.guess = new Array(CODE_LENGTH).fill(null);
    this.secret = null;
    this.stateEl.textContent = 'IDLE';
    this.stateEl.className = 'logic-state';
    this.noteEl.textContent = note;
    this.traceBody.innerHTML = '';
    this.logEl.innerHTML = '';
    this.tallyBlack.textContent = '–';
    this.tallyWhite.textContent = '–';
    this.#highlight(null);
    this.#renderTape(null);
  }

  setNote(text) {
    this.noteEl.textContent = text;
  }

  log(text, kind = '') {
    const line = document.createElement('div');
    line.className = 'log-line' + (kind ? ' log-' + kind : '');
    line.textContent = text;
    this.logEl.appendChild(line);
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  cancel() {
    this.runId++;
    this.skipNow();
    this.skipBtn.classList.remove('show');
  }

  skipNow() {
    this.skipping = true;
    if (this.wake) this.wake();
  }

  #wait(ms) {
    if (this.skipping) return Promise.resolve();
    return new Promise(resolve => {
      const done = () => {
        clearTimeout(timer);
        if (this.wake === done) this.wake = null;
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.wake = done;
    });
  }

  /**
   * Play a trace. Resolves true when it finishes, false if cancelled.
   * sealed: hide the secret and per-slot results (used while the case is open).
   */
  async play(trace, { guess, secret, sealed }) {
    const run = ++this.runId;
    if (this.wake) this.wake(); // release any wait left over from a previous run
    this.skipping = false;
    this.sealed = sealed;
    this.guess = guess;
    this.secret = sealed ? null : secret;
    const steps = sealed ? this.#seal(trace) : trace;

    this.#renderTable(steps);
    this.skipBtn.classList.add('show');
    this.stateEl.className = 'logic-state running' + (sealed ? ' sealed' : '');

    for (let k = 0; k < steps.length; k++) {
      if (run !== this.runId) return false;
      this.#renderStep(steps[k], k);
      await this.#wait(SPEEDS[this.speed]);
    }
    if (run !== this.runId) return false;

    this.skipping = false;
    this.skipBtn.classList.remove('show');
    this.stateEl.className = 'logic-state halted';
    return true;
  }

  #renderStep(step, index) {
    this.stateEl.textContent = step.state;
    this.#highlight(step.line);
    this.#renderTape(step);

    [...this.traceBody.children].forEach((tr, i) => {
      tr.classList.toggle('current', i === index);
      tr.classList.toggle('done', i < index);
    });
    const row = this.traceBody.children[index];
    if (row) {
      const wrap = this.traceWrap;
      const top = row.offsetTop - wrap.clientHeight / 2 + row.offsetHeight / 2;
      wrap.scrollTop = Math.max(0, top);
    }

    this.tallyBlack.textContent = step.black ?? '?';
    this.tallyWhite.textContent = step.white ?? '?';
  }

  #highlight(key) {
    Object.entries(this.codeLines).forEach(([k, el]) => {
      el.classList.toggle('active', k === key);
    });
  }

  #renderTape(step) {
    const build = (host, values, headIdx, marks, masked) => {
      host.innerHTML = '';
      for (let i = 0; i < CODE_LENGTH; i++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        const mark = marks ? marks[i] : null;
        if (mark) cell.classList.add('mark-' + mark);
        if (i === headIdx) cell.classList.add('head');

        const idx = document.createElement('span');
        idx.className = 'cell-idx';
        idx.textContent = i + 1;
        cell.appendChild(idx);

        if (masked) {
          const seal = document.createElement('span');
          seal.className = 'cell-sealed';
          seal.textContent = '?';
          cell.appendChild(seal);
        } else if (values && values[i]) {
          const peg = document.createElement('span');
          peg.className = 'cell-peg';
          peg.style.background = colorHex(values[i]);
          cell.appendChild(peg);
        }
        host.appendChild(cell);
      }
    };

    const gHead = step ? step.slot : null;
    const sHead = step ? step.sIdx : null;
    build(this.tapeGuess, this.guess, gHead, step?.gMarks, false);
    build(this.tapeSecret, this.secret, this.sealed ? null : sHead, step?.sMarks, this.sealed || !this.secret);
  }

  #renderTable(steps) {
    this.traceBody.innerHTML = '';
    const swatch = id => {
      if (!id) return '<span class="dim">—</span>';
      return `<span class="dot" style="background:${colorHex(id)}"></span>${id}`;
    };
    steps.forEach((s, i) => {
      const tr = document.createElement('tr');
      if (s.pass === 1) tr.classList.add('pass-1');
      if (s.pass === 2) tr.classList.add('pass-2');
      if (s.state === 'HALT') tr.classList.add('halt');
      const secretCell = s.result === 'sealed'
        ? '<span class="sealed-chip">sealed</span>'
        : swatch(s.secret);
      tr.innerHTML = `
        <td>${i + 1}</td>
        <td class="st">${s.state}</td>
        <td>${s.slot === null ? '—' : s.slot + 1}</td>
        <td>${swatch(s.guess)}</td>
        <td>${s.pass === 1 || s.pass === 2 ? secretCell : '<span class="dim">—</span>'}</td>
        <td class="res">${s.result}</td>
        <td>${s.black ?? '·'}</td>
        <td>${s.white ?? '·'}</td>`;
      this.traceBody.appendChild(tr);
    });
    this.traceWrap.scrollTop = 0;
  }
}

/** Orchestrates a full game: wires Codemaker + Codebreaker to the DOM. */
class MastermindGame {
  constructor() {
    this.boardEl = document.getElementById('board');
    this.paletteEl = document.getElementById('palette');
    this.submitBtn = document.getElementById('submitBtn');
    this.clearBtn = document.getElementById('clearBtn');
    this.newGameBtn = document.getElementById('newGameBtn');
    this.bannerEl = document.getElementById('banner');
    this.bannerTitle = document.getElementById('bannerTitle');
    this.bannerReveal = document.getElementById('bannerReveal');
    this.bannerSub = document.getElementById('bannerSub');
    this.currentAttemptEl = document.getElementById('currentAttempt');
    this.attemptsLeftEl = document.getElementById('attemptsLeft');
    this.maxAttemptsEl = document.getElementById('maxAttempts');
    this.clockLine = document.getElementById('clockLine');

    this.logic = new LogicPanel();

    this.selectedColor = COLORS[0].id;
    this.gameOver = false;
    this.busy = false;
    this.replayIndex = null;

    this.maxAttemptsEl.textContent = MAX_ATTEMPTS;

    this.submitBtn.addEventListener('click', () => this.submitGuess());
    this.clearBtn.addEventListener('click', () => this.clearRow());
    this.newGameBtn.addEventListener('click', () => this.startNewGame());

    this.startNewGame();
  }

  colorHex(id) {
    return colorHex(id);
  }

  startNewGame() {
    this.codemaker = new Codemaker();
    this.codebreaker = new Codebreaker();
    this.gameOver = false;
    this.busy = false;
    this.replayIndex = null;
    this.bannerEl.classList.remove('show', 'win', 'lose');
    this.clockLine.textContent = 'STATUS: ACTIVE';
    this.logic.reset('Sealed: while the case is open, you can watch the Codemaker score each guess, but its sequence and the result for each slot stay hidden. When the case closes, click any row to replay it in full.');
    this.logic.log('New case opened. The Codemaker has sealed a 4-peg sequence.', 'sys');
    this.renderPalette();
    this.renderBoard();
    this.updateStatus();
  }

  renderPalette() {
    this.paletteEl.innerHTML = '';
    COLORS.forEach(c => {
      const sw = document.createElement('div');
      sw.className = 'swatch' + (c.id === this.selectedColor ? ' selected' : '');
      sw.style.background = c.hex;
      sw.title = c.id;
      sw.addEventListener('click', () => {
        this.selectedColor = c.id;
        this.renderPalette();
      });
      this.paletteEl.appendChild(sw);
    });
  }

  renderBoard() {
    this.boardEl.innerHTML = '';

    // Past guesses, most recent on top for readability
    for (let i = this.codebreaker.history.length - 1; i >= 0; i--) {
      this.boardEl.appendChild(this.buildRow(i + 1, this.codebreaker.history[i], true, i));
    }

    // Current active row (if game not over)
    if (!this.gameOver) {
      const rowNum = this.codebreaker.attemptsUsed() + 1;
      this.boardEl.appendChild(this.buildRow(rowNum, null, false, null));
    }
  }

  buildRow(rowNum, historyEntry, isLocked, historyIndex) {
    const row = document.createElement('div');
    row.className = 'row' + (historyEntry ? '' : ' empty');
    if (!isLocked && this.busy) row.classList.add('scoring');

    if (historyEntry && this.gameOver) {
      row.classList.add('replayable');
      if (historyIndex === this.replayIndex) row.classList.add('replaying');
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-label', `Replay the Codemaker's logic for guess ${rowNum}`);
      row.title = 'Replay the Codemaker\'s logic for this guess';
      row.addEventListener('click', () => this.replay(historyIndex));
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.replay(historyIndex); }
      });
    }

    const num = document.createElement('div');
    num.className = 'row-num' + (isLocked ? '' : ' active');
    num.textContent = rowNum;
    row.appendChild(num);

    const slots = document.createElement('div');
    slots.className = 'slots';

    const guessArr = historyEntry ? historyEntry.guess : this.codebreaker.currentGuess;

    for (let i = 0; i < CODE_LENGTH; i++) {
      const slot = document.createElement('div');
      slot.className = 'slot' + (isLocked || this.busy ? ' locked' : '') + (guessArr[i] ? ' filled' : '');
      if (guessArr[i]) {
        const peg = document.createElement('div');
        peg.className = 'peg';
        peg.style.background = this.colorHex(guessArr[i]);
        peg.style.boxShadow = `0 0 10px ${this.colorHex(guessArr[i])}66`;
        slot.appendChild(peg);
      }
      if (!isLocked) {
        slot.addEventListener('click', () => {
          if (this.busy || this.gameOver) return;
          this.codebreaker.setPeg(i, this.selectedColor);
          this.renderBoard();
          this.updateStatus();
        });
      }
      slots.appendChild(slot);
    }
    row.appendChild(slots);

    const feedback = document.createElement('div');
    feedback.className = 'feedback';
    if (historyEntry) {
      const pins = [
        ...Array(historyEntry.black).fill('black'),
        ...Array(historyEntry.white).fill('white'),
      ];
      while (pins.length < CODE_LENGTH) pins.push('empty');
      pins.forEach(kind => {
        const pin = document.createElement('div');
        pin.className = 'pin' + (kind !== 'empty' ? ' ' + kind : '');
        feedback.appendChild(pin);
      });
    } else {
      for (let i = 0; i < CODE_LENGTH; i++) {
        const pin = document.createElement('div');
        pin.className = 'pin';
        feedback.appendChild(pin);
      }
    }
    row.appendChild(feedback);

    return row;
  }

  updateStatus() {
    const used = this.codebreaker.attemptsUsed();
    const remaining = this.codebreaker.attemptsRemaining();
    this.currentAttemptEl.textContent = Math.min(used + 1, MAX_ATTEMPTS);
    this.attemptsLeftEl.textContent = `${remaining} REMAINING`;
    this.attemptsLeftEl.classList.toggle('low', remaining <= 3 && remaining > 0);
    this.submitBtn.disabled = this.gameOver || this.busy || !this.codebreaker.isCurrentComplete();
    this.clearBtn.disabled = this.gameOver || this.busy;
  }

  clearRow() {
    if (this.gameOver || this.busy) return;
    this.codebreaker.clearCurrent();
    this.renderBoard();
    this.updateStatus();
  }

  async submitGuess() {
    if (this.gameOver || this.busy || !this.codebreaker.isCurrentComplete()) return;

    const guess = [...this.codebreaker.currentGuess];
    const attempt = this.codebreaker.attemptsUsed() + 1;
    const result = this.codemaker.evaluate(guess);

    this.busy = true;
    this.renderBoard();
    this.updateStatus();
    this.logic.log(`Guess ${attempt}: ${guess.join(' · ')} → scoring…`, 'you');

    const finished = await this.logic.play(result.trace, { guess, sealed: true });
    if (!finished) return; // a new case was opened mid-scoring

    this.busy = false;
    this.codebreaker.commitGuess(guess, result);
    this.logic.log(
      `Guess ${attempt} scored: ${result.black} black, ${result.white} white.`,
      'machine'
    );

    if (result.isWin) {
      this.endGame(true);
    } else if (this.codebreaker.isOutOfAttempts()) {
      this.endGame(false);
    } else {
      this.renderBoard();
      this.updateStatus();
    }
  }

  async replay(index) {
    if (!this.gameOver) return;
    const entry = this.codebreaker.history[index];
    if (!entry) return;
    this.replayIndex = index;
    this.renderBoard();
    this.logic.setNote(`Unsealed: replaying guess ${index + 1} with the Codemaker's sequence visible. Click any row to replay it.`);
    this.logic.log(`Replaying guess ${index + 1} in full.`, 'sys');
    await this.logic.play(entry.trace, {
      guess: entry.guess,
      secret: this.codemaker.revealSecret(),
      sealed: false,
    });
  }

  endGame(won) {
    this.gameOver = true;
    this.renderBoard();
    this.updateStatus();

    const secret = this.codemaker.revealSecret();
    this.bannerReveal.innerHTML = '';
    secret.forEach(id => {
      const peg = document.createElement('div');
      peg.className = 'peg';
      peg.style.background = this.colorHex(id);
      peg.style.boxShadow = `0 0 10px ${this.colorHex(id)}88`;
      this.bannerReveal.appendChild(peg);
    });

    this.bannerEl.classList.add('show', won ? 'win' : 'lose');
    this.bannerTitle.textContent = won ? 'CASE CLOSED — CODE BROKEN' : 'CASE COLD — OUT OF ATTEMPTS';
    this.bannerSub.textContent = won
      ? `Cracked it in ${this.codebreaker.attemptsUsed()} attempt${this.codebreaker.attemptsUsed() === 1 ? '' : 's'}.`
      : 'The Codemaker\'s sequence is revealed above.';
    this.clockLine.textContent = won ? 'STATUS: SOLVED' : 'STATUS: FAILED';

    this.logic.log(`Case ${won ? 'closed' : 'gone cold'}. Sequence: ${secret.join(' · ')}.`, 'sys');
    this.replay(this.codebreaker.history.length - 1);
  }
}

document.addEventListener('DOMContentLoaded', () => new MastermindGame());
