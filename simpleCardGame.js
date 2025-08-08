const readline = require('readline');
const chalk = require('chalk');

class DynamicBaseCapture {
  constructor() {
    this.suits = ['♠', '♥', '♦', '♣'];
    this.values = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
    this.deck = [];
    this.players = [
      { name: chalk.green('You'), hand: [], captured: [] },
      { name: chalk.blue('CPU'), hand: [], captured: [] }
    ];
    this.table = [];
    this.currentPlayer = Math.random() < 0.5 ? 0 : 1;
    this.round = 1;
    this.gameOver = false;
    this.playHistory = [];

    // CPU memory for strategy
    this.cpuMemory = {
      playerPlayed: [],
      playerCaptured: [],
      knownUnavailable: [],
      strongNumbers: {}
    };
  }

  // Initialize and shuffle deck
  setupGame() {
    this.deck = [];
    for (const suit of this.suits) {
      for (const value of this.values) {
        this.deck.push({ value, suit });
      }
    }

    // Fisher-Yates shuffle
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }

    // Deal cards
    this.players[0].hand = this.deck.slice(0, 10);
    this.players[1].hand = this.deck.slice(10, 20);
  }

  // Color-coded card display
  formatCard(card) {
    if (!card) return chalk.gray('none');
    const color = card.suit === '♥' || card.suit === '♦' ? chalk.red : chalk.white;
    return color(`${card.value}${card.suit}`);
  }

  // Display game state
  showGame() {
    console.log(chalk.bold.yellow('\n=== GAME STATE ==='));
    console.log(chalk.bold(`Round ${this.round} | ${this.players[this.currentPlayer].name}'s turn`));

    // Show last 3 moves
    if (this.playHistory.length > 0) {
      console.log(chalk.underline('\nLast moves:'));
      const recentMoves = this.playHistory.slice(-3).reverse();
      recentMoves.forEach(move => {
        console.log(`- ${move.player} ${move.action} ${this.formatCard(move.card)}`);
      });
    }

    // Show table
    console.log(chalk.underline('\nTable cards:'));
    if (this.table.length === 0) console.log(chalk.gray('(empty)'));
    else this.table.forEach((card, i) => {
      console.log(`${i}: ${this.formatCard(card)}`);
    });

    // Show player's hand
    console.log(chalk.underline('\nYour hand:'));
    this.players[0].hand.forEach((card, i) => {
      console.log(`${i}: ${this.formatCard(card)}`);
    });

    // Show captured piles
    console.log(chalk.underline('\nCaptured cards:'));
    const yourTop = this.players[0].captured.slice(-1)[0];
    const cpuTop = this.players[1].captured.slice(-1)[0];
    console.log(`${this.players[0].name}: ${this.formatCard(yourTop)} (${chalk.bold(this.players[0].captured.length)} total)`);
    console.log(`${this.players[1].name}: ${this.formatCard(cpuTop)} (${chalk.bold(this.players[1].captured.length)} total)`);
  }

  // Log a move to history
  logMove(player, action, card) {
    this.playHistory.push({
      player: player.name,
      action,
      card,
      turn: this.playHistory.length + 1
    });
  }

  // Track player actions for CPU intelligence
  trackPlayerMove(card, captured = false) {
    if (captured) {
      this.cpuMemory.playerCaptured.push(card);
    } else {
      this.cpuMemory.playerPlayed.push(card);
    }
    // Count strong numbers
    this.cpuMemory.strongNumbers[card.value] =
      (this.cpuMemory.strongNumbers[card.value] || 0) + 1;
    // Mark card as unavailable
    this.cpuMemory.knownUnavailable.push(card.value);
  }

  // Player move
  playerMove(choice, index) {
    const player = this.players[0];

    try {
      if (choice === 'play') {
        if (index < 0 || index >= player.hand.length) throw 'Invalid card selection';

        const card = player.hand[index];
        this.table.push(card);
        player.hand.splice(index, 1);
        this.logMove(player, 'played', card);
        this.trackPlayerMove(card, false);
        console.log(`\nYou played ${this.formatCard(card)}`);

      } else if (choice === 'capture') {
        if (index < 0 || index >= player.hand.length) throw 'Invalid card selection';
        if (this.table.length === 0) throw 'No cards to capture';

        const card = player.hand[index];
        const matchingIndex = this.table.findIndex(t => t.value === card.value);
        if (matchingIndex === -1) throw 'No matching card on table';

        player.captured.push(card, ...this.table.splice(matchingIndex, 1));
        player.hand.splice(index, 1);
        this.logMove(player, 'captured with', card);
        this.trackPlayerMove(card, true);
        console.log(`\nYou captured with ${this.formatCard(card)}`);
      }

      // Switch turn
      this.currentPlayer = 1;
      this.checkRoundEnd();

      if (!this.gameOver) {
        setTimeout(() => {
          this.cpuMove();
        }, 1000);
      }

    } catch (error) {
      console.log(chalk.red(`\nError: ${error}`));
      this.showGame();
      this.promptPlayer();
    }
  }

  // CPU smarter move
  cpuMove() {
    const cpu = this.players[1];
    let action = null, card = null;

    // Identify player's strong number
    const strongNum = Object.entries(this.cpuMemory.strongNumbers)
      .sort((a, b) => b[1] - a[1])[0]?.[0];

    // 1. Try to capture first
    for (let i = 0; i < cpu.hand.length; i++) {
      let c = cpu.hand[i];
      const tableIndex = this.table.findIndex(t => t.value === c.value);
      if (tableIndex !== -1) {
        cpu.captured.push(c, ...this.table.splice(tableIndex, 1));
        cpu.hand.splice(i, 1);
        action = 'captured with';
        card = c;
        break;
      }
    }

    // 2. If no capture, play strategically
    if (!action) {
      // Avoid cards that help strong number
      let safeCards = cpu.hand.filter(c => {
        if (!strongNum) return true;
        // Check if playing this card would enable player to reach strongNum
        let targetDiff = this.getBuildValue(strongNum) - this.getBuildValue(c.value);
        if (targetDiff <= 0) return true;
        // If required card to complete strongNum is already unavailable, safe
        return this.cpuMemory.knownUnavailable.includes(this.getValueFromBuild(targetDiff));
      });

      if (safeCards.length === 0) safeCards = cpu.hand;

      card = safeCards.shift();
      cpu.hand = cpu.hand.filter(c => c !== card);
      this.table.push(card);
      action = 'played';
    }

    if (card) {
      this.logMove(cpu, action, card);
      console.log(`\nCPU ${action} ${this.formatCard(card)}`);
      this.cpuMemory.knownUnavailable.push(card.value);
    }

    this.currentPlayer = 0;
    this.checkRoundEnd();

    if (!this.gameOver) {
      this.showGame();
      this.promptPlayer();
    }
  }

  getBuildValue(val) {
    if (val === 'A') return 1;
    return parseInt(val);
  }

  getValueFromBuild(num) {
    if (num === 1) return 'A';
    return num.toString();
  }

  // Check if round/game ended
  checkRoundEnd() {
    if (this.players[0].hand.length === 0 && this.players[1].hand.length === 0) {
      if (this.round === 1) {
        this.round = 2;
        this.setupGame();
        console.log(chalk.bold.yellow('\n=== ROUND 2 ==='));
      } else {
        this.endGame();
      }
    }
  }

  // End game
  endGame() {
    this.gameOver = true;

    const calculateScore = (captured) => {
      return captured.reduce((score, card) => {
        if (card.value === 'A') return score + 1;
        if (card.value === '2' && card.suit === '♠') return score + 1;
        if (card.value === '10' && card.suit === '♦') return score + 2;
        return score;
      }, 0);
    };

    const yourScore = calculateScore(this.players[0].captured);
    const cpuScore = calculateScore(this.players[1].captured);

    console.log(chalk.bold.yellow('\n=== FINAL RESULTS ==='));
    console.log(`${this.players[0].name}: ${chalk.bold(yourScore)} points`);
    console.log(`${this.players[1].name}: ${chalk.bold(cpuScore)} points`);

    if (yourScore > cpuScore) {
      console.log(chalk.green.bold('\nYOU WIN!'));
    } else if (cpuScore > yourScore) {
      console.log(chalk.red.bold('\nCPU WINS!'));
    } else {
      console.log(chalk.yellow.bold("\nIT'S A TIE!"));
    }

    process.exit();
  }

  // Prompt player for action
  promptPlayer() {
    if (this.currentPlayer !== 0 || this.gameOver) return;

    rl.question('\nChoose: (P)lay card or (C)apture? ', (choice) => {
      switch (choice.toLowerCase()) {
        case 'p':
          rl.question('Which card? (enter number): ', (index) => {
            this.playerMove('play', parseInt(index));
          });
          break;
        case 'c':
          rl.question('Which card to capture with? (enter number): ', (index) => {
            this.playerMove('capture', parseInt(index));
          });
          break;
        default:
          console.log(chalk.red('Please enter P or C'));
          this.promptPlayer();
      }
    });
  }
}

// Initialize game
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

console.log(chalk.bold.yellow('\n=== DYNAMIC BASE CAPTURE ==='));
console.log(chalk.italic('Capture matching cards to win!'));

const game = new DynamicBaseCapture();
game.setupGame();

if (game.currentPlayer === 1) {
  console.log(chalk.blue('\nCPU goes first!'));
  game.cpuMove();
} else {
  console.log(chalk.green('\nYou go first!'));
  game.showGame();
  game.promptPlayer();
}
